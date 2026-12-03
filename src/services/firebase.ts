import { FirebaseApp, getApp, getApps, initializeApp } from 'firebase/app';
import { Auth, getAuth } from 'firebase/auth';
import { doc, Firestore, getDocFromServer, getFirestore } from 'firebase/firestore';
import { FirebaseStorage, getStorage } from 'firebase/storage';
import firebaseConfigJson from '../../firebase-applet-config.json';
import { logError, logInfo, logWarn } from './logger';

interface AppletFirebaseConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  measurementId?: string;
}

const viteEnv: Partial<ImportMetaEnv> =
  typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};

const resolvedFirebaseConfig: AppletFirebaseConfig = {
  projectId: viteEnv.VITE_FIREBASE_PROJECT_ID || firebaseConfigJson.projectId || '',
  appId: viteEnv.VITE_FIREBASE_APP_ID || firebaseConfigJson.appId || '',
  apiKey: viteEnv.VITE_FIREBASE_API_KEY || firebaseConfigJson.apiKey || '',
  authDomain: viteEnv.VITE_FIREBASE_AUTH_DOMAIN || firebaseConfigJson.authDomain || '',
  firestoreDatabaseId:
    viteEnv.VITE_FIREBASE_DATABASE_ID ||
    firebaseConfigJson.firestoreDatabaseId ||
    '(default)',
  storageBucket:
    viteEnv.VITE_FIREBASE_STORAGE_BUCKET || firebaseConfigJson.storageBucket || '',
  messagingSenderId:
    viteEnv.VITE_FIREBASE_MESSAGING_SENDER_ID ||
    firebaseConfigJson.messagingSenderId ||
    '',
  measurementId:
    viteEnv.VITE_FIREBASE_MEASUREMENT_ID || firebaseConfigJson.measurementId || '',
};

let firebaseApp: FirebaseApp | null = null;
let firestoreDb: Firestore | null = null;
let firebaseAuth: Auth | null = null;
let firebaseStorage: FirebaseStorage | null = null;
let initErrorMessage: string | null = null;
let firestoreReachable: boolean | null = null;

function hasRequiredConfig(cfg: AppletFirebaseConfig): boolean {
  return Boolean(cfg.projectId && cfg.appId && cfg.apiKey && cfg.authDomain);
}

try {
  if (!hasRequiredConfig(resolvedFirebaseConfig)) {
    throw new Error(
      'Incomplete Firebase client configuration (missing projectId, appId, apiKey, or authDomain).'
    );
  }
  firebaseApp = getApps().length > 0 ? getApp() : initializeApp(resolvedFirebaseConfig);
  firestoreDb = resolvedFirebaseConfig.firestoreDatabaseId
    ? getFirestore(firebaseApp, resolvedFirebaseConfig.firestoreDatabaseId)
    : getFirestore(firebaseApp);
  firebaseAuth = getAuth(firebaseApp);
  firebaseStorage = getStorage(firebaseApp);
} catch (err) {
  initErrorMessage = err instanceof Error ? err.message : String(err);
  logError('Firebase', 'Firebase client initialization failed.', err, {
    projectId: resolvedFirebaseConfig.projectId || 'missing',
    databaseId: resolvedFirebaseConfig.firestoreDatabaseId || 'missing',
    storageBucket: resolvedFirebaseConfig.storageBucket || 'missing',
  });
}

export const app = firebaseApp;
export const db = firestoreDb;
export const auth = firebaseAuth;
export const storage = firebaseStorage;

export const BOOTSTRAPPED_ADMIN_EMAIL = 'nureaai04@gmail.com';

export interface FirebaseDiagnosticStatus {
  initialized: boolean;
  storageInitialized: boolean;
  hasConfig: boolean;
  projectId: string;
  databaseId: string;
  storageBucket: string;
  authDomain: string;
  firestoreReachable: boolean | null;
  initError: string | null;
}

export function getFirebaseStatus(): FirebaseDiagnosticStatus {
  return {
    initialized: Boolean(firebaseApp && firestoreDb && firebaseAuth),
    storageInitialized: Boolean(firebaseStorage),
    hasConfig: hasRequiredConfig(resolvedFirebaseConfig),
    projectId: resolvedFirebaseConfig.projectId || 'unconfigured',
    databaseId: resolvedFirebaseConfig.firestoreDatabaseId || '(default)',
    storageBucket: resolvedFirebaseConfig.storageBucket || 'unconfigured',
    authDomain: resolvedFirebaseConfig.authDomain || 'unconfigured',
    firestoreReachable,
    initError: initErrorMessage,
  };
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
  const currentUser = firebaseAuth?.currentUser ?? null;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid ?? null,
      email: currentUser?.email ?? null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      tenantId: currentUser?.tenantId ?? null,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  logError('Firestore', 'Firestore operation rejected.', errInfo, {
    operationType,
    path: path ?? 'unknown',
  });
  throw new Error(JSON.stringify(errInfo));
}

let connectionCheckPromise: Promise<boolean> | null = null;

export async function testFirestoreConnection(): Promise<boolean> {
  if (connectionCheckPromise) return connectionCheckPromise;
  connectionCheckPromise = (async () => {
    if (!firestoreDb) {
      firestoreReachable = false;
      logWarn('Firebase', 'Skipping Firestore connection test because Firestore is not initialized.', {
        status: getFirebaseStatus(),
      });
      return false;
    }
    try {
      await getDocFromServer(doc(firestoreDb, 'test', 'connection'));
      firestoreReachable = true;
      logInfo('Firebase', 'Firebase initialized and Firestore endpoint verified.', {
        projectId: resolvedFirebaseConfig.projectId,
        databaseId: resolvedFirebaseConfig.firestoreDatabaseId,
      });
      return true;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('the client is offline')) {
        firestoreReachable = false;
        logWarn('Firebase', 'Firestore server unreachable (client offline). Static/local fallback remains active.', {
          projectId: resolvedFirebaseConfig.projectId,
          databaseId: resolvedFirebaseConfig.firestoreDatabaseId,
        });
        return false;
      }
      // Permission/missing-doc errors still confirm network connectivity to Firestore
      firestoreReachable = true;
      logInfo('Firebase', 'Firebase network connection reached Firestore backend.', {
        projectId: resolvedFirebaseConfig.projectId,
        databaseId: resolvedFirebaseConfig.firestoreDatabaseId,
      });
      return true;
    }
  })();
  return connectionCheckPromise;
}
