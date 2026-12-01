// Rules for comments that need no browser and no Firebase, so they can be unit-tested.
// firestore.rules enforces the same limits on Firebase's side; tests/unit/comments.test.ts
// fails if the two drift apart.

export const MAX_COMMENT_LENGTH = 2000;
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

/** The Firebase project comments use, or null when comments are off. */
export function resolveFirebaseConfig(config: FirebaseConfig, useEmulator: boolean): FirebaseConfig | null {
  if (useEmulator) return EMULATOR_CONFIG;
  const complete = Object.values(config).every((value) => value !== '');
  return complete ? config : null;
}

export type CommentCheck = { ok: true; text: string } | { ok: false; message: string };

/** Trims a comment and checks it before it is sent. */
export function checkComment(input: string): CommentCheck {
  const text = input.trim();
  if (text === '') return { ok: false, message: 'Write something first.' };
  if (text.length > MAX_COMMENT_LENGTH) {
    const limit = MAX_COMMENT_LENGTH.toLocaleString('en-US');
    return { ok: false, message: `A comment can be up to ${limit} characters. This one has ${text.length.toLocaleString('en-US')}.` };
  }
  return { ok: true, text };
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
