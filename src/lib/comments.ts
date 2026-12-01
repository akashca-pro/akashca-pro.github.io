// Rules for comments that need no browser and no Firebase, so they can be unit-tested.
// firestore.rules enforces the same limits on Firebase's side; tests/unit/comments.test.ts
// fails if the two drift apart.

export const MAX_COMMENT_LENGTH = 2000;
export const MAX_COMMENT_LINES = 60;
export const SECONDS_BETWEEN_COMMENTS = 30;
/** The most comments one request may read. firestore.rules refuses a larger page. */
export const COMMENTS_PER_REQUEST = 500;

export interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
}

/** The stand-in project the local emulators serve. A "demo-" project can never reach a real one. */
export const EMULATOR_CONFIG: FirebaseConfig = {
  apiKey: 'demo-key',
  authDomain: 'demo-blog.firebaseapp.com',
  projectId: 'demo-blog',
  appId: 'demo-app',
};

/** Where the local emulators listen. The ports are set in firebase.json. */
export const EMULATOR_AUTH_URL = 'http://localhost:9099';
export const EMULATOR_FIRESTORE = { host: 'localhost', port: 8085 };

/** The Firebase project comments use, or null when comments are off. */
export function resolveFirebaseConfig(config: FirebaseConfig, useEmulator: boolean): FirebaseConfig | null {
  if (useEmulator) return EMULATOR_CONFIG;
  const complete = Object.values(config).every((value) => value !== '');
  return complete ? config : null;
}

/**
 * The id of the comments section, which the link under a post's title jumps to. A post
 * heading gets an id from its text, lowercased and without punctuation, so the dot here
 * means no heading can ever have the same id.
 */
export const COMMENTS_ANCHOR = 'post.comments';

/** The text of the link under a post's title that jumps to the comments. */
export function countLabel(total: number): string {
  if (total <= 0) return 'add a comment';
  if (total >= COMMENTS_PER_REQUEST) return `${COMMENTS_PER_REQUEST}+ comments`;
  return total === 1 ? '1 comment' : `${total} comments`;
}

/**
 * The request that asks the database how many comments a post has. It goes straight to
 * Firestore's web API, so the count needs none of the Firebase libraries.
 */
export function commentCountRequest(
  config: FirebaseConfig,
  useEmulator: boolean,
  postId: string,
): { url: string; body: string } {
  const origin = useEmulator
    ? `http://${EMULATOR_FIRESTORE.host}:${EMULATOR_FIRESTORE.port}`
    : 'https://firestore.googleapis.com';
  const post = `projects/${config.projectId}/databases/(default)/documents/posts/${encodeURIComponent(postId)}`;
  return {
    url: `${origin}/v1/${post}:runAggregationQuery?key=${encodeURIComponent(config.apiKey)}`,
    body: JSON.stringify({
      structuredAggregationQuery: {
        // firestore.rules refuses a request that does not say how many comments it may cover.
        structuredQuery: { from: [{ collectionId: 'comments' }], limit: COMMENTS_PER_REQUEST },
        aggregations: [{ alias: 'total', count: {} }],
      },
    }),
  };
}

/** The number in the database's reply to commentCountRequest(), or null if it is not such a reply. */
export function readCommentCount(reply: unknown): number | null {
  if (!Array.isArray(reply)) return null;
  const value: unknown = reply[0]?.result?.aggregateFields?.total?.integerValue;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
  return Number(value);
}

export type CommentCheck = { ok: true; text: string } | { ok: false; message: string };

const count = (value: number) => value.toLocaleString('en-US');

/**
 * Trims a comment and checks it before it is sent. Length is JavaScript's string length,
 * which counts an emoji as two: never more generous than firestore.rules.
 */
export function checkComment(input: string): CommentCheck {
  const text = input.trim();
  if (text === '') return { ok: false, message: 'Write something first.' };
  if (text.length > MAX_COMMENT_LENGTH) {
    return {
      ok: false,
      message: `A comment can be up to ${count(MAX_COMMENT_LENGTH)} characters. This one has ${count(text.length)}.`,
    };
  }
  const lines = text.split('\n').length;
  if (lines > MAX_COMMENT_LINES) {
    return { ok: false, message: `A comment can be up to ${MAX_COMMENT_LINES} lines. This one has ${count(lines)}.` };
  }
  return { ok: true, text };
}

export type LoadPhase = 'loading' | 'ready' | 'failed';

/**
 * The line shown above the list of comments, or null for none. Only a load that
 * finished can say there are no comments.
 */
export function listStatus(phase: LoadPhase, loaded: number): string | null {
  if (phase === 'loading') return 'Loading comments…';
  if (phase === 'failed') return 'Comments could not load. Please try again later.';
  return loaded === 0 ? 'No comments yet.' : null;
}

/**
 * The reader's own calendar day for a moment in time, as a date that formatDate()
 * prints unchanged. A comment posted at 00:30 then shows today's date, not yesterday's.
 */
export function localDay(moment: Date): Date {
  return new Date(Date.UTC(moment.getFullYear(), moment.getMonth(), moment.getDate()));
}

export interface Viewer {
  uid: string;
  /** Signed in as the blog's author. */
  isAuthor: boolean;
}

/** Whether to show the viewer a delete link. firestore.rules has the final say. */
export function canDelete(comment: { uid: string }, viewer: Viewer | null): boolean {
  return viewer !== null && (viewer.isAuthor || viewer.uid === comment.uid);
}

/**
 * The accessible name of a comment's delete link. It starts with the visible word, so
 * "click delete" works with voice control, and the position tells one person's comments apart.
 */
export function deleteLabel(position: number, total: number, name: string): string {
  return `delete comment ${position} of ${total}, by ${name}`;
}

/**
 * What to tell someone whose Google sign-in did not finish, from Firebase's error code.
 * Null when there is nothing to say, such as when they closed the sign-in window themselves.
 */
export function signInProblem(code: string): string | null {
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
    case 'auth/user-cancelled':
      return null;
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in window. Allow pop-ups for this site and try again.';
    case 'auth/network-request-failed':
      return 'Sign-in could not reach Google. Check your connection and try again.';
    default:
      return 'Sign-in did not work. If you opened this page inside another app, open it in your browser and try again.';
  }
}

/** Seconds the viewer still has to wait before commenting again. Times are in milliseconds. */
export function secondsUntilNextComment(lastPostedAt: number | null, now: number): number {
  if (lastPostedAt === null) return 0;
  const remaining = SECONDS_BETWEEN_COMMENTS * 1000 - (now - lastPostedAt);
  return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
}
