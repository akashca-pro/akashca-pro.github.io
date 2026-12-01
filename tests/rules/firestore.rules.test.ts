// Tests for firestore.rules, the rules Firebase enforces on the comments database.
// They need the Firestore emulator, so they are not part of `npm run verify`:
//
//   docker compose run --rm emulators npm run test:rules
import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const POST = 'hello-world';

interface Person {
  uid: string;
  name: string;
  email: string;
  verified?: boolean;
  /** How they signed in. The real project only offers Google. */
  provider?: 'google.com' | 'password';
}

const alice: Person = { uid: 'alice', name: 'Alice A', email: 'alice@example.com' };
const bob: Person = { uid: 'bob', name: 'Bob B', email: 'bob@example.com' };
const author: Person = { uid: 'owner', name: 'Akash C A', email: 'akashca656@gmail.com' };

let env: RulesTestEnvironment;

/** The database as seen by a signed-in person. */
function as(person: Person): Firestore {
  return env
    .authenticatedContext(person.uid, {
      name: person.name,
      email: person.email,
      email_verified: person.verified ?? true,
      firebase: { sign_in_provider: person.provider ?? 'google.com', identities: {} },
    })
    .firestore() as unknown as Firestore;
}

/** The database as seen by a visitor who has not signed in. */
function asVisitor(): Firestore {
  return env.unauthenticatedContext().firestore() as unknown as Firestore;
}

interface PostOptions {
  /** Fields that replace or add to the valid comment. */
  fields?: Record<string, unknown>;
  /** Whether the same write also stamps the time in throttle/{uid}. */
  stamp?: boolean;
  postId?: string;
}

/** Posts a comment the way the site does: the comment and the time stamp in one write. */
function post(db: Firestore, person: Person, options: PostOptions = {}): Promise<void> {
  const { fields = {}, stamp = true, postId = POST } = options;
  const batch = writeBatch(db);
  batch.set(doc(collection(db, 'posts', postId, 'comments')), {
    uid: person.uid,
    name: person.name,
    text: 'Nice post.',
    createdAt: serverTimestamp(),
    author: false,
    ...fields,
  });
  if (stamp) batch.set(doc(db, 'throttle', person.uid), { at: serverTimestamp() });
  return batch.commit();
}

/** Writes straight to the database, past the rules, to set a scene. */
async function seed(write: (db: Firestore) => Promise<unknown>): Promise<void> {
  await env.withSecurityRulesDisabled(async (context) => {
    await write(context.firestore() as unknown as Firestore);
  });
}

function seedComment(id: string, person: Person): Promise<void> {
  return seed((db) =>
    setDoc(doc(db, 'posts', POST, 'comments', id), {
      uid: person.uid,
      name: person.name,
      text: 'Seeded.',
      createdAt: Timestamp.now(),
      author: false,
    }),
  );
}

function seedStamp(person: Person, secondsAgo: number): Promise<void> {
  return seed((db) =>
    setDoc(doc(db, 'throttle', person.uid), { at: Timestamp.fromMillis(Date.now() - secondsAgo * 1000) }),
  );
}

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-blog',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
});

describe('reading comments', () => {
  it('lets a visitor who is not signed in read a comment and a page of comments', async () => {
    await seedComment('c1', alice);
    const db = asVisitor();
    await assertSucceeds(getDoc(doc(db, 'posts', POST, 'comments', 'c1')));
    const page = await assertSucceeds(getDocs(query(collection(db, 'posts', POST, 'comments'), limit(500))));
    expect(page.size).toBe(1);
  });

  it('refuses a list request with no limit or a limit above 500', async () => {
    const db = asVisitor();
    await assertFails(getDocs(collection(db, 'posts', POST, 'comments')));
    await assertFails(getDocs(query(collection(db, 'posts', POST, 'comments'), limit(501))));
  });
});

describe('posting a comment', () => {
  it('lets a signed-in person post', async () => {
    await assertSucceeds(post(as(alice), alice));
  });

  it('refuses a visitor who is not signed in', async () => {
    const db = asVisitor();
    await assertFails(
      setDoc(doc(collection(db, 'posts', POST, 'comments')), {
        uid: 'nobody',
        name: 'Nobody',
        text: 'Hi',
        createdAt: serverTimestamp(),
        author: false,
      }),
    );
  });

  it('refuses a comment under another person’s id or name', async () => {
    await assertFails(post(as(alice), alice, { fields: { uid: bob.uid } }));
    await assertFails(post(as(alice), alice, { fields: { name: 'Akash C A' } }));
  });

  it('refuses a person whose sign-in has no name', async () => {
    const nameless = env.authenticatedContext('nameless', { email: 'n@example.com', email_verified: true });
    const db = nameless.firestore() as unknown as Firestore;
    await assertFails(post(db, { uid: 'nameless', name: '', email: 'n@example.com' }));
  });

  it('refuses empty, blank and over-long text, and text that is not a string', async () => {
    const db = as(alice);
    await assertFails(post(db, alice, { fields: { text: '' } }));
    await assertFails(post(db, alice, { fields: { text: '   \n ' } }));
    await assertFails(post(db, alice, { fields: { text: 'x'.repeat(2001) } }));
    await assertFails(post(db, alice, { fields: { text: 42 } }));
  });

  it('accepts text of exactly 2000 characters', async () => {
    await assertSucceeds(post(as(alice), alice, { fields: { text: 'x'.repeat(2000) } }));
  });

  it('refuses a missing field and an extra field', async () => {
    const db = as(alice);
    const batch = writeBatch(db);
    batch.set(doc(collection(db, 'posts', POST, 'comments')), {
      uid: alice.uid,
      name: alice.name,
      text: 'No author field.',
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'throttle', alice.uid), { at: serverTimestamp() });
    await assertFails(batch.commit());
    await assertFails(post(db, alice, { fields: { pinned: true } }));
  });

  it('refuses a date chosen by the visitor', async () => {
    await assertFails(post(as(alice), alice, { fields: { createdAt: Timestamp.fromMillis(0) } }));
    await assertFails(post(as(alice), alice, { fields: { createdAt: Timestamp.now() } }));
  });

  it('refuses a post id that could not be a post’s folder name', async () => {
    const db = as(alice);
    await assertFails(post(db, alice, { postId: 'Hello World' }));
    await assertFails(post(db, alice, { postId: 'hello_world' }));
    await assertFails(post(db, alice, { postId: '-hello' }));
  });
});

describe('the author mark', () => {
  it('is required on the author’s own comments and refused on anyone else’s', async () => {
    await assertSucceeds(post(as(author), author, { fields: { author: true } }));
    await assertFails(post(as(alice), alice, { fields: { author: true } }));
  });

  it('cannot be left off by the author', async () => {
    await assertFails(post(as(author), author, { fields: { author: false } }));
  });

  it('is refused when the author’s address is not verified or did not come from Google', async () => {
    const unverified: Person = { ...author, uid: 'fake1', verified: false };
    const password: Person = { ...author, uid: 'fake2', provider: 'password' };
    await assertFails(post(as(unverified), unverified, { fields: { author: true } }));
    await assertFails(post(as(password), password, { fields: { author: true } }));
    // Without the mark they are ordinary commenters.
    await assertSucceeds(post(as(unverified), unverified));
  });
});

describe('one comment per 30 seconds', () => {
  it('refuses a comment that does not stamp the time', async () => {
    await assertFails(post(as(alice), alice, { stamp: false }));
  });

  it('refuses a second comment straight after the first', async () => {
    const db = as(alice);
    await assertSucceeds(post(db, alice));
    await assertFails(post(db, alice));
  });

  it('refuses a comment 5 seconds after the last and accepts one a minute after', async () => {
    await seedStamp(alice, 5);
    await assertFails(post(as(alice), alice));
    await seedStamp(alice, 60);
    await assertSucceeds(post(as(alice), alice));
  });

  it('does not let one person’s comment hold back another person', async () => {
    await assertSucceeds(post(as(alice), alice));
    await assertSucceeds(post(as(bob), bob));
  });

  it('keeps the time stamps private and tamper-proof', async () => {
    await seedStamp(alice, 5);
    const db = as(alice);
    await assertFails(getDoc(doc(db, 'throttle', alice.uid)));
    await assertFails(deleteDoc(doc(db, 'throttle', alice.uid)));
    await assertFails(setDoc(doc(db, 'throttle', alice.uid), { at: Timestamp.fromMillis(0) }));
    await assertFails(setDoc(doc(db, 'throttle', bob.uid), { at: serverTimestamp() }));
    await assertFails(setDoc(doc(db, 'throttle', alice.uid), { at: serverTimestamp(), extra: 1 }));
  });
});

describe('changing and deleting comments', () => {
  beforeEach(async () => {
    await seedComment('by-alice', alice);
  });

  it('lets nobody edit a comment, not even its writer or the author', async () => {
    await assertFails(updateDoc(doc(as(alice), 'posts', POST, 'comments', 'by-alice'), { text: 'Edited.' }));
    await assertFails(updateDoc(doc(as(author), 'posts', POST, 'comments', 'by-alice'), { text: 'Edited.' }));
  });

  it('lets a person delete their own comment', async () => {
    await assertSucceeds(deleteDoc(doc(as(alice), 'posts', POST, 'comments', 'by-alice')));
  });

  it('refuses to let someone else or a visitor delete it', async () => {
    await assertFails(deleteDoc(doc(as(bob), 'posts', POST, 'comments', 'by-alice')));
    await assertFails(deleteDoc(doc(asVisitor(), 'posts', POST, 'comments', 'by-alice')));
  });

  it('lets the author delete anyone’s comment', async () => {
    await assertSucceeds(deleteDoc(doc(as(author), 'posts', POST, 'comments', 'by-alice')));
  });
});

describe('everything else', () => {
  it('is closed', async () => {
    const db = as(alice);
    await assertFails(setDoc(doc(db, 'posts', POST), { title: 'x' }));
    await assertFails(getDoc(doc(db, 'posts', POST)));
    await assertFails(setDoc(doc(db, 'anything', 'else'), { a: 1 }));
  });
});
