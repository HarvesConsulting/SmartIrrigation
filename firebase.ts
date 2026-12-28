import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
} from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from './firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

/**
 * Shared Harvest Consulting Firestore database (same Firebase project & Google Auth session)
 * hosting unified `farm_profiles`, `fields`, and `field_seasons` collections across
 * Crop Protection, Tomato Disease Forecaster, Fertilizer Calculator, and Smart Irrigation.
 */
const sharedDbEnv = (
  import.meta as unknown as { env?: Record<string, string | undefined> }
).env?.VITE_HARVEST_SHARED_FIELDS_DB_ID;

export const SHARED_HARVEST_FIELDS_DB_ID =
  sharedDbEnv?.trim() || 'ai-studio-6083b7ac-dc85-45f7-99e3-185de9cc83f5';

export const sharedFieldsDb = getFirestore(app, SHARED_HARVEST_FIELDS_DB_ID);
export const auth = getAuth(app);

// Keep signed-in sessions persisted in the browser across visits
setPersistence(auth, browserLocalPersistence).catch((err) => {
  console.warn('Could not set browser local auth persistence:', err);
});

export const createGoogleProvider = (options?: {
  loginHint?: string;
  forceSelectAccount?: boolean;
}): GoogleAuthProvider => {
  const provider = new GoogleAuthProvider();
  const params: Record<string, string> = {};
  if (options?.loginHint) {
    params.login_hint = options.loginHint;
  } else if (options?.forceSelectAccount) {
    params.prompt = 'select_account';
  }
  if (Object.keys(params).length > 0) {
    provider.setCustomParameters(params);
  }
  return provider;
};

export const googleProvider = createGoogleProvider();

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
  errorCode?: string;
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
  const errorCode =
    typeof error === 'object' && error !== null && 'code' in error && typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code
      : undefined;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    ...(errorCode ? { errorCode } : {}),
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

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

testConnection();
