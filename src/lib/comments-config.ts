import { site } from '../site.config';
import { resolveFirebaseConfig } from './comments';

/**
 * True when this build points comments at the local emulators instead of the real
 * Firebase project. Set PUBLIC_COMMENTS_EMULATOR=true before starting Docker Compose.
 */
export const useEmulator = import.meta.env.PUBLIC_COMMENTS_EMULATOR === 'true';

/** The Firebase project comments use in this build, or null when comments are off. */
export const firebaseConfig = resolveFirebaseConfig(site.comments.firebase, useEmulator);
