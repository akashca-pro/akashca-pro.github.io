// The comments section's browser code. Comments.astro loads it only when a reader gets
// near the section, because it brings the Firebase libraries with it.
//
// Everything a visitor wrote is put on the page with textContent, never as HTML.
import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  connectAuthEmulator,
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
  SECONDS_BETWEEN_COMMENTS,
  secondsUntilNextComment,
  signInProblem,
  type Viewer,
} from './comments';
import { firebaseConfig, useEmulator } from './comments-config';
import { formatDate, isoDate } from './format';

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
  const status = part('status');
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
    connectAuthEmulator(auth, 'http://localhost:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, 'localhost', 8085);
  }
  const comments = collection(db, 'posts', postId, 'comments');

  let user: User | null = null;
  let viewer: Viewer | null = null;
  let loaded: Comment[] = [];
  let lastPostedAt: number | null = null;

  const showProblem = (message: string | null) => {
    problem.textContent = message ?? '';
    problem.hidden = message === null;
  };

  const showStatus = (message: string | null) => {
    status.textContent = message ?? '';
    status.hidden = message === null;
  };

  function item(comment: Comment): HTMLLIElement {
    const meta = document.createElement('p');
    meta.className = 'meta';

    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = comment.name;
    meta.append(name);

    if (comment.author) {
      const mark = document.createElement('span');
      mark.className = 'author-mark';
      mark.textContent = 'author';
      meta.append(' ', mark);
    }

    const time = document.createElement('time');
    time.dateTime = isoDate(comment.createdAt);
    time.textContent = formatDate(comment.createdAt);
    meta.append(' · ', time);

    if (canDelete(comment, viewer)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'text-button';
      button.textContent = 'delete';
      // Starts with the visible word, so "click delete" works with voice control.
      button.setAttribute('aria-label', `delete comment by ${comment.name}`);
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

  function render(): void {
    list.replaceChildren(...loaded.map(item));
    showStatus(loaded.length === 0 ? 'No comments yet.' : null);
  }

  async function load(): Promise<void> {
    // Oldest first. A post with more than COMMENTS_PER_REQUEST comments shows the first ones only.
    const page = await getDocs(query(comments, orderBy('createdAt', 'asc'), limit(COMMENTS_PER_REQUEST)));
    loaded = page.docs.flatMap((snapshot) => toComment(snapshot.id, snapshot.data()) ?? []);
    render();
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
  }

  signInButton.addEventListener('click', async () => {
    showProblem(null);
    const provider = new GoogleAuthProvider();
    // Always offer the account chooser, for people signed in to more than one Google account.
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      await signInWithPopup(auth, provider);
    } catch (error) {
      const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
      showProblem(signInProblem(code));
    }
  });

  signOutButton.addEventListener('click', () => {
    showProblem(null);
    void signOut(auth);
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (user === null) return;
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
    const name = user.displayName ?? '';
    if (name === '') {
      showProblem('Your Google account has no name to show with a comment, so it cannot post one.');
      return;
    }

    submitButton.disabled = true;
    try {
      // One write for both, as firestore.rules requires: the comment, and the time stamp
      // that enforces the wait between comments.
      const batch = writeBatch(db);
      batch.set(doc(comments), {
        uid: user.uid,
        name,
        text: check.text,
        createdAt: serverTimestamp(),
        author: viewer?.isAuthor ?? false,
      });
      batch.set(doc(db, 'throttle', user.uid), { at: serverTimestamp() });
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
    // Delete links depend on who is looking.
    render();
  });

  showStatus('Loading comments…');
  load().catch(() => showStatus('Comments could not load. Please try again later.'));
}
