import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  canDelete,
  checkComment,
  COMMENTS_PER_REQUEST,
  deleteLabel,
  EMULATOR_CONFIG,
  listStatus,
  localDay,
  MAX_COMMENT_LENGTH,
  MAX_COMMENT_LINES,
  resolveFirebaseConfig,
  SECONDS_BETWEEN_COMMENTS,
  secondsUntilNextComment,
  signInProblem,
} from '../../src/lib/comments';
import { formatDate } from '../../src/lib/format';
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

  // JavaScript counts an emoji as two. firestore.rules may count it as one or two, so
  // counting two here means the page never sends what the rules would refuse.
  it('counts an emoji as two characters', () => {
    expect(checkComment('😀'.repeat(MAX_COMMENT_LENGTH / 2)).ok).toBe(true);
    expect(checkComment('😀'.repeat(MAX_COMMENT_LENGTH / 2 + 1)).ok).toBe(false);
  });

  it('accepts text at the line limit and refuses text over it, saying the limit', () => {
    const lines = (count: number) => Array.from({ length: count }, () => 'a').join('\n');
    expect(checkComment(lines(MAX_COMMENT_LINES)).ok).toBe(true);
    expect(checkComment(lines(MAX_COMMENT_LINES + 1))).toEqual({ ok: false, message: expect.stringContaining('60 lines') });
  });
});

describe('listStatus', () => {
  it('says the comments are loading until the first load ends', () => {
    expect(listStatus('loading', 0)).toBe('Loading comments…');
  });

  it('says there are none only after a load that found none', () => {
    expect(listStatus('ready', 0)).toBe('No comments yet.');
  });

  it('says nothing above a list that has comments', () => {
    expect(listStatus('ready', 3)).toBeNull();
  });

  it('says the load failed, and never that there are no comments', () => {
    expect(listStatus('failed', 0)).toContain('could not load');
  });
});

describe('localDay', () => {
  // Built from local date parts, so these hold in any time zone the tests run in.
  it('gives the reader’s own calendar day just after and just before midnight', () => {
    expect(formatDate(localDay(new Date(2026, 11, 2, 0, 30)))).toBe('02 Dec 2026');
    expect(formatDate(localDay(new Date(2026, 11, 2, 23, 30)))).toBe('02 Dec 2026');
  });
});

describe('deleteLabel', () => {
  it('starts with the visible word and tells one person’s comments apart', () => {
    expect(deleteLabel(2, 5, 'Alice A')).toBe('delete comment 2 of 5, by Alice A');
    expect(deleteLabel(2, 5, 'Alice A')).not.toBe(deleteLabel(3, 5, 'Alice A'));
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

  it('has the same line limit as the page', () => {
    expect(rules).toContain(`request.resource.data.text.split('\\n').size() <= ${MAX_COMMENT_LINES}`);
  });

  it('has the same wait between comments as the page', () => {
    expect(rules).toContain(`duration.value(${SECONDS_BETWEEN_COMMENTS}, 's')`);
  });

  it('allows a page of comments as large as the page asks for', () => {
    expect(rules).toContain(`allow list: if request.query.limit <= ${COMMENTS_PER_REQUEST};`);
  });

  it('names the same author as the site settings', () => {
    expect(rules).toContain(`request.auth.token.email == '${site.comments.authorEmail}'`);
  });
});
