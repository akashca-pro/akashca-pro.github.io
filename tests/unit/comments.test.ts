import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  canDelete,
  checkComment,
  EMULATOR_CONFIG,
  MAX_COMMENT_LENGTH,
  resolveFirebaseConfig,
  SECONDS_BETWEEN_COMMENTS,
  secondsUntilNextComment,
  signInProblem,
} from '../../src/lib/comments';
import { site } from '../../src/site.config';

const real = { apiKey: 'key', authDomain: 'p.firebaseapp.com', projectId: 'p', appId: 'app' };
const unset = { apiKey: '', authDomain: '', projectId: '', appId: '' };

describe('resolveFirebaseConfig', () => {
  it('turns comments off while no project is set', () => {
    expect(resolveFirebaseConfig(unset, false)).toBeNull();
  });

  it('turns comments off when the settings are only partly filled in', () => {
    expect(resolveFirebaseConfig({ ...real, apiKey: '' }, false)).toBeNull();
    expect(resolveFirebaseConfig({ ...real, appId: '' }, false)).toBeNull();
  });

  it('uses the project that is set', () => {
    expect(resolveFirebaseConfig(real, false)).toEqual(real);
  });

  it('uses the stand-in project with the emulators, whatever is set', () => {
    expect(resolveFirebaseConfig(unset, true)).toEqual(EMULATOR_CONFIG);
    expect(resolveFirebaseConfig(real, true)).toEqual(EMULATOR_CONFIG);
    // The "demo-" prefix is what keeps the emulators away from a real project.
    expect(EMULATOR_CONFIG.projectId.startsWith('demo-')).toBe(true);
  });
});

describe('checkComment', () => {
  it('accepts text and trims the space around it', () => {
    expect(checkComment('  Nice post.\n')).toEqual({ ok: true, text: 'Nice post.' });
  });

  it('keeps line breaks inside the text', () => {
    expect(checkComment('one\n\ntwo')).toEqual({ ok: true, text: 'one\n\ntwo' });
  });

  it('refuses empty and blank text', () => {
    expect(checkComment('').ok).toBe(false);
    expect(checkComment(' \n\t ').ok).toBe(false);
  });

  it('accepts text at the limit and refuses text over it, saying the limit', () => {
    expect(checkComment('x'.repeat(MAX_COMMENT_LENGTH)).ok).toBe(true);
    const tooLong = checkComment('x'.repeat(MAX_COMMENT_LENGTH + 1));
    expect(tooLong).toEqual({ ok: false, message: expect.stringContaining('2,000') });
  });

  it('measures the length after trimming', () => {
    expect(checkComment(` ${'x'.repeat(MAX_COMMENT_LENGTH)} `).ok).toBe(true);
  });
});

describe('canDelete', () => {
  const comment = { uid: 'alice' };

  it('shows no delete link to a visitor who is not signed in', () => {
    expect(canDelete(comment, null)).toBe(false);
  });

  it('shows it to the person who wrote the comment', () => {
    expect(canDelete(comment, { uid: 'alice', isAuthor: false })).toBe(true);
  });

  it('does not show it to another commenter', () => {
    expect(canDelete(comment, { uid: 'bob', isAuthor: false })).toBe(false);
  });

  it('shows it to the blog’s author on every comment', () => {
    expect(canDelete(comment, { uid: 'owner', isAuthor: true })).toBe(true);
  });
});

describe('signInProblem', () => {
  it('says nothing when the visitor closed or cancelled the sign-in window', () => {
    expect(signInProblem('auth/popup-closed-by-user')).toBeNull();
    expect(signInProblem('auth/cancelled-popup-request')).toBeNull();
    expect(signInProblem('auth/user-cancelled')).toBeNull();
  });

  it('explains a blocked pop-up', () => {
    expect(signInProblem('auth/popup-blocked')).toContain('pop-ups');
  });

  it('has a message for a network failure and for anything unexpected', () => {
    expect(signInProblem('auth/network-request-failed')).toContain('connection');
    expect(signInProblem('auth/something-new')).toContain('Sign-in did not work');
    expect(signInProblem('')).toContain('Sign-in did not work');
  });
});

describe('secondsUntilNextComment', () => {
  const now = 1_000_000;

  it('is 0 for someone who has not commented yet', () => {
    expect(secondsUntilNextComment(null, now)).toBe(0);
  });

  it('counts down the wait, rounding up', () => {
    expect(secondsUntilNextComment(now, now)).toBe(SECONDS_BETWEEN_COMMENTS);
    expect(secondsUntilNextComment(now - 10_500, now)).toBe(SECONDS_BETWEEN_COMMENTS - 10);
  });

  it('is 0 once the wait is over', () => {
    expect(secondsUntilNextComment(now - SECONDS_BETWEEN_COMMENTS * 1000, now)).toBe(0);
    expect(secondsUntilNextComment(now - 120_000, now)).toBe(0);
  });
});

// The page checks a comment before sending it, and firestore.rules checks it again on
// Firebase's side. These fail if the two are changed apart.
describe('firestore.rules', () => {
  const rules = readFileSync('firestore.rules', 'utf8');

  it('has the same length limit as the page', () => {
    expect(rules).toContain(`request.resource.data.text.size() <= ${MAX_COMMENT_LENGTH}`);
  });

  it('has the same wait between comments as the page', () => {
    expect(rules).toContain(`duration.value(${SECONDS_BETWEEN_COMMENTS}, 's')`);
  });

  it('names the same author as the site settings', () => {
    expect(rules).toContain(`request.auth.token.email == '${site.comments.authorEmail}'`);
  });
});
