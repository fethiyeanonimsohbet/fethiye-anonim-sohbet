import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, initializeFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
const firestoreSettings =
  typeof window !== 'undefined'
    ? { experimentalForceLongPolling: true }
    : {};

function createFirestoreInstance() {
  try {
    return initializeFirestore(
      app,
      firestoreSettings,
      firebaseConfig.firestoreDatabaseId
    ); /* CRITICAL: The app will break without this line */
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);
export const storage = getStorage(app);

export const ADMIN_UID = 'v21ZV26ofah06zKqFlyaJPcwCo63';
export const ADMIN_DISPLAY_USERNAME = 'YÖNETİCİ';
export const PROTECTED_USER_UID = 'oGf21NV1VnaLH9k5JHc4aLlp7SD3';

export const isProtectedAccountUid = (uid?: string | null): boolean =>
  Boolean(uid && (uid === ADMIN_UID || uid === PROTECTED_USER_UID));

export const getDisplayUsername = (
  uid?: string | null,
  username?: string | null,
  fallback = 'Anonim'
): string => {
  if (uid && uid === ADMIN_UID) {
    return ADMIN_DISPLAY_USERNAME;
  }
  const cleaned = username ? username.replace(/^@+/, '').trim() : '';
  return cleaned || fallback;
};

export const normalizeSearchUsername = (value: string): string =>
  value
    .trim()
    .replace(/^@+/, '')
    .trim()
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLocaleLowerCase('tr-TR');

export const matchesUsernameSearch = (
  queryText: string,
  uid?: string | null,
  rawUsername?: string | null
): boolean => {
  const q = normalizeSearchUsername(queryText);
  if (!q) return true;

  const display = normalizeSearchUsername(getDisplayUsername(uid, rawUsername, ''));
  const raw = rawUsername ? normalizeSearchUsername(rawUsername) : '';
  if ((display && display.includes(q)) || (raw && raw.includes(q))) {
    return true;
  }

  const toAsciiTr = (s: string) =>
    s
      .replace(/ğ/g, 'g')
      .replace(/ü/g, 'u')
      .replace(/ş/g, 's')
      .replace(/ı/g, 'i')
      .replace(/ö/g, 'o')
      .replace(/ç/g, 'c');

  return Boolean(display && toAsciiTr(display).includes(toAsciiTr(q)));
};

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

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

// Initial boot connection test
testConnection();
