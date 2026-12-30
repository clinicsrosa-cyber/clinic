import { deleteApp, initializeApp, getApps } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
  GoogleAuthProvider,
  signOut as fbSignOut,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);

function createFirestoreDb(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreDb();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

/**
 * Creates a Firebase Auth email/password account using a throwaway secondary Firebase App
 * so the currently signed-in manager session on the primary app is never disturbed.
 */
export async function createSecondaryStaffAuthUser(
  email: string,
  tempPassword: string
): Promise<{
  uid: string;
  rollback: () => Promise<void>;
  dispose: () => Promise<void>;
}> {
  const appName = `rosa-staff-creator-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const secondaryApp = initializeApp(firebaseConfig, appName);
  const secondaryAuth = getAuth(secondaryApp);
  let disposed = false;

  const dispose = async () => {
    if (disposed) return;
    disposed = true;
    try {
      await fbSignOut(secondaryAuth).catch(() => undefined);
    } finally {
      await deleteApp(secondaryApp).catch(() => undefined);
    }
  };

  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, email, tempPassword);
    const rollback = async () => {
      try {
        await deleteUser(cred.user).catch(() => undefined);
      } finally {
        await dispose();
      }
    };
    return {
      uid: cred.user.uid,
      rollback,
      dispose,
    };
  } catch (err) {
    await dispose();
    throw err;
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  const attempt = async (): Promise<boolean> => {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  };

  try {
    return await attempt();
  } catch (error) {
    const isOffline =
      error instanceof Error &&
      (error.message.includes('the client is offline') ||
        error.message.includes('Could not reach Cloud Firestore backend'));
    if (!isOffline) {
      // Permission denied on default-deny test doc still proves connectivity to Firestore
      return true;
    }

    // Retry once after a short delay to avoid false alarms during reconnects/cold loads
    await new Promise((resolve) => setTimeout(resolve, 1500));
    try {
      return await attempt();
    } catch (retryError) {
      if (retryError instanceof Error && retryError.message.includes('the client is offline')) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          console.warn('Firestore check skipped: browser is currently offline.');
        } else {
          console.error('Please check your Firebase configuration.');
        }
        return false;
      }
      return true;
    }
  }
}
