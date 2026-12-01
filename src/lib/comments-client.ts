// The comments section's browser code. Comments.astro loads it only when a reader gets
// near the section, because it brings the Firebase libraries with it.
//
// Everything a visitor wrote is put on the page with textContent, never as HTML.
import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  connectAuthEmulator,
  getIdTokenResult,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore/lite';
import { site } from '../site.config';
import {
  canDelete,
  checkComment,
  COMMENTS_PER_REQUEST,
  countLabel,
  deleteLabel,
  EMULATOR_AUTH_URL,
  EMULATOR_FIRESTORE,
  listStatus,
  localDay,
  SECONDS_BETWEEN_COMMENTS,
  secondsUntilNextComment,
  signInProblem,
  type LoadPhase,
  type Viewer,
} from './comments';
import { firebaseConfig, useEmulator } from './comments-config';
import { formatDate } from './format';

interface Comment {
  id: string;
  uid: string;
  name: string;
  text: string;
  createdAt: Date;
  author: boolean;
}

/** A stored comment, or null if it is not shaped like one. */
function toComment(id: string, data: DocumentData): Comment | null {
  const { uid, name, text, createdAt, author } = data;
  if (typeof uid !== 'string' || typeof name !== 'string' || typeof text !== 'string') return null;
  if (!(createdAt instanceof Timestamp)) return null;
  return { id, uid, name, text, createdAt: createdAt.toDate(), author: author === true };
}

export function mountComments(section: HTMLElement): void {
  const postId = section.dataset.postId;
  if (firebaseConfig === null || !postId) return;

  const part = <T extends HTMLElement>(name: string): T => {
    const found = section.querySelector<T>(`[data-${name}]`);
    if (!found) throw new Error(`The comments section has no [data-${name}] element.`);
    return found;
  };
  const heading = part('heading');
  const status = part('status');
  const announcer = part('announce');
  const list = part('list');
  const signedOut = part('signed-out');
  const signInButton = part<HTMLButtonElement>('sign-in');
  const form = part<HTMLFormElement>('form');
  const textarea = part<HTMLTextAreaElement>('text');
  const submitButton = part<HTMLButtonElement>('submit');
  const userName = part('user');
  const signOutButton = part<HTMLButtonElement>('sign-out');
  const problem = part('error');

  const app = initializeApp(firebaseConfig);
  // Only the pieces sign-in with a popup needs, which keeps the download small.
  const auth = initializeAuth(app, {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence],
    popupRedirectResolver: browserPopupRedirectResolver,
  });
  const db = getFirestore(app);
  if (useEmulator) {
    connectAuthEmulator(auth, EMULATOR_AUTH_URL, { disableWarnings: true });
    connectFirestoreEmulator(db, EMULATOR_FIRESTORE.host, EMULATOR_FIRESTORE.port);
  }
  const comments = collection(db, 'posts', postId, 'comments');
  // The link under the post's title that says how many comments there are (CommentsLink.astro).
  const countLink = document.querySelector<HTMLElement>('[data-comments-link]');

  let user: User | null = null;
  let viewer: Viewer | null = null;
  let loaded: Comment[] = [];
  let phase: LoadPhase = 'loading';
  let lastPostedAt: number | null = null;
  // True between a click on "sign in" or "sign out" and the change it causes, so the
  // keyboard focus follows that change but is left alone when the page first loads.
  let moveFocusOnAuthChange = false;

  const showProblem = (message: string | null) => {
    problem.textContent = message ?? '';
    problem.hidden = message === null;
  };

  /** Tells a screen reader what just happened. Nothing is shown. */
  const announce = (message: string) => {
    // Emptied first, so the same message twice in a row is read twice.
    announcer.textContent = '';
    requestAnimationFrame(() => {
      announcer.textContent = message;
    });
  };

  function item(comment: Comment, index: number): HTMLLIElement {
    const meta = document.createElement('p');
    meta.className = 'meta';

    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = comment.name;
    meta.append(name);

    if (comment.author) {
      // A bordered badge: something a name that merely ends in "author" cannot imitate.
      const badge = document.createElement('span');
      badge.className = 'author-badge';
      badge.textContent = 'author';
      const spoken = document.createElement('span');
      spoken.className = 'visually-hidden';
      spoken.textContent = ' of this blog, verified';
      badge.append(spoken);
      meta.append(' ', badge);
    }

    const time = document.createElement('time');
    time.dateTime = comment.createdAt.toISOString();
    time.textContent = formatDate(localDay(comment.createdAt));
    meta.append(' · ', time);

    if (canDelete(comment, viewer)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'text-button';
      button.textContent = 'delete';
      button.setAttribute('aria-label', deleteLabel(index + 1, loaded.length, comment.name));
      button.addEventListener('click', () => void remove(comment));
      meta.append(' · ', button);
    }

    const text = document.createElement('p');
    text.className = 'text';
    text.textContent = comment.text;

    const li = document.createElement('li');
    li.append(meta, text);
    return li;
  }

  const renderList = () => list.replaceChildren(...loaded.map(item));

  const renderStatus = () => {
    const message = listStatus(phase, loaded.length);
    status.textContent = message ?? '';
    status.hidden = message === null;
  };

  async function load(): Promise<void> {
    // Oldest first. A post with more than COMMENTS_PER_REQUEST comments shows the first ones only.
    const page = await getDocs(query(comments, orderBy('createdAt', 'asc'), limit(COMMENTS_PER_REQUEST)));
    loaded = page.docs.flatMap((snapshot) => toComment(snapshot.id, snapshot.data()) ?? []);
    phase = 'ready';
    renderList();
    renderStatus();
    if (countLink) {
      // Keeps the count under the title in step with the list, also after a post or a delete.
      countLink.textContent = countLabel(loaded.length);
      countLink.dataset.counted = 'list';
    }
  }

  /** Reloads after a change that already went through, so a failure here is only a stale list. */
  async function reload(): Promise<void> {
    try {
      await load();
    } catch {
      showProblem('Done, but the list could not be refreshed. Reload the page to see it.');
    }
  }

  async function remove(comment: Comment): Promise<void> {
    if (!confirm('Delete this comment?')) return;
    showProblem(null);
    try {
      await deleteDoc(doc(comments, comment.id));
    } catch {
      showProblem('The comment could not be deleted. Please try again.');
      return;
    }
    await reload();
    // The link that was clicked is gone with its comment, so focus goes somewhere that stays.
    heading.focus();
    announce('Comment deleted.');
  }

  signInButton.addEventListener('click', async () => {
    showProblem(null);
    const provider = new GoogleAuthProvider();
    // Always offer the account chooser, for people signed in to more than one Google account.
    provider.setCustomParameters({ prompt: 'select_account' });
    moveFocusOnAuthChange = true;
    try {
      await signInWithPopup(auth, provider);
    } catch (error) {
      moveFocusOnAuthChange = false;
      const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
      showProblem(signInProblem(code));
    }
  });

  signOutButton.addEventListener('click', () => {
    showProblem(null);
    moveFocusOnAuthChange = true;
    signOut(auth).catch(() => {
      moveFocusOnAuthChange = false;
      showProblem('Signing out did not work. Please try again.');
    });
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (user === null) return;
    const poster = user;
    showProblem(null);

    const wait = secondsUntilNextComment(lastPostedAt, Date.now());
    if (wait > 0) {
      showProblem(`You can post again in ${wait} ${wait === 1 ? 'second' : 'seconds'}.`);
      return;
    }
    const check = checkComment(textarea.value);
    if (!check.ok) {
      showProblem(check.message);
      return;
    }

    submitButton.disabled = true;
    try {
      // The name and the author mark come from the sign-in token, because that is what
      // firestore.rules compares them with.
      const token = await getIdTokenResult(poster);
      const name = typeof token.claims.name === 'string' ? token.claims.name : '';
      if (name === '') {
        showProblem('Your Google account has no name to show with a comment, so it cannot post one.');
        return;
      }
      const isAuthor =
        token.signInProvider === 'google.com' &&
        token.claims.email === site.comments.authorEmail &&
        token.claims.email_verified === true;

      // One write for both, as firestore.rules requires: the comment, and the record of
      // it as this person's latest, which enforces the wait between comments.
      const target = doc(comments);
      const batch = writeBatch(db);
      batch.set(target, {
        uid: poster.uid,
        name,
        text: check.text,
        createdAt: serverTimestamp(),
        author: isAuthor,
      });
      batch.set(doc(db, 'throttle', poster.uid), { at: serverTimestamp(), post: postId, comment: target.id });
      await batch.commit();
    } catch {
      showProblem(
        `The comment could not be posted. If you posted one in the last ${SECONDS_BETWEEN_COMMENTS} seconds, wait a moment and try again.`,
      );
      return;
    } finally {
      submitButton.disabled = false;
    }
    lastPostedAt = Date.now();
    textarea.value = '';
    await reload();
    announce('Comment posted.');
  });

  onAuthStateChanged(auth, (next) => {
    user = next;
    viewer = next && {
      uid: next.uid,
      isAuthor: next.emailVerified && next.email === site.comments.authorEmail,
    };
    signedOut.hidden = next !== null;
    form.hidden = next === null;
    userName.textContent = next?.displayName ?? '';
    // Delete links depend on who is looking. The status line does not, so it is left alone.
    renderList();

    if (moveFocusOnAuthChange) {
      moveFocusOnAuthChange = false;
      // The button that was clicked has just been hidden.
      if (next) {
        textarea.focus();
        announce(`Signed in as ${next.displayName ?? 'yourself'}. You can write a comment.`);
      } else {
        signInButton.focus();
        announce('Signed out.');
      }
    }
  });

  renderStatus();
  load().catch(() => {
    phase = 'failed';
    renderStatus();
  });
}
