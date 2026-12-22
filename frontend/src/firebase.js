import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  getDocFromServer,
  query,
  orderBy,
  limit,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore';

const firebaseConfig = {
  apiKey: (import.meta.env.VITE_FIREBASE_API_KEY || '').trim(),
  authDomain: (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '').trim(),
  projectId: (import.meta.env.VITE_FIREBASE_PROJECT_ID || '').trim(),
  storageBucket: (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '').trim(),
  messagingSenderId: (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '').trim(),
  appId: (import.meta.env.VITE_FIREBASE_APP_ID || '').trim(),
};

const REQUIRED_ENV_MAP = [
  ['VITE_FIREBASE_API_KEY', firebaseConfig.apiKey],
  ['VITE_FIREBASE_AUTH_DOMAIN', firebaseConfig.authDomain],
  ['VITE_FIREBASE_PROJECT_ID', firebaseConfig.projectId],
  ['VITE_FIREBASE_STORAGE_BUCKET', firebaseConfig.storageBucket],
  ['VITE_FIREBASE_MESSAGING_SENDER_ID', firebaseConfig.messagingSenderId],
  ['VITE_FIREBASE_APP_ID', firebaseConfig.appId],
];

export const missingFirebaseEnvVars = REQUIRED_ENV_MAP.filter(([, value]) => !value).map(
  ([name]) => name
);

export const isFirebaseConfigured = missingFirebaseEnvVars.length === 0;

const firestoreDatabaseId = (import.meta.env.VITE_FIREBASE_DATABASE_ID || '').trim();

let app = null;
export let db = null;
export let auth = null;
export let googleProvider = null;

if (isFirebaseConfigured) {
  app = initializeApp(firebaseConfig);
  db = firestoreDatabaseId ? getFirestore(app, firestoreDatabaseId) : getFirestore(app);
  auth = getAuth(app);
  googleProvider = new GoogleAuthProvider();
  googleProvider.setCustomParameters({ prompt: 'select_account' });
} else {
  console.warn(
    `Firebase is not configured. Missing required Vite environment variables: ${missingFirebaseEnvVars.join(
      ', '
    )}. Anonymous URL/SMS scanning and local Scan History remain available.`
  );
}

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
};

export function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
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

// Startup connection check (non-blocking)
async function testConnection() {
  if (!db) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export async function signInWithGoogle() {
  if (!isFirebaseConfigured || !auth || !googleProvider) {
    throw new Error(
      `Firebase sign-in is not configured. Missing: ${missingFirebaseEnvVars.join(', ')}`
    );
  }
  return signInWithPopup(auth, googleProvider);
}

export async function signOutUser() {
  if (!auth) return;
  return signOut(auth);
}

export function subscribeToAuth(callback) {
  if (!auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}

export async function getOrCreateUserAccess(user) {
  if (!db || !user?.uid || !user?.email) return null;
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data();
    }
    const payload = {
      uid: user.uid,
      email: user.email,
      displayName: (user.displayName || '').slice(0, 120),
      is_paid: false,
      paid_amount_inr: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return {
      ...payload,
      is_paid: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function getUserScanHistory(uid, maxRecords = 100) {
  if (!db || !uid) return [];
  const safeLimit = Math.min(Math.max(Number(maxRecords) || 50, 1), 100);
  try {
    const colRef = collection(db, 'users', uid, 'scan_history');
    const q = query(colRef, orderBy('created_at', 'desc'), limit(safeLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...d.data(),
      source: 'cloud',
      synced: true,
    }));
  } catch (err) {
    // Fail gracefully if Firestore rules do not yet enable scan_history or client is offline.
    console.warn('Cloud scan history unavailable; keeping local & server history:', err?.message || err);
    return [];
  }
}

export async function syncScanHistoryToFirestore(uid, records = []) {
  if (!db || !uid || !Array.isArray(records) || records.length === 0) {
    return [];
  }

  const syncedIds = [];
  const batch = records.slice(0, 20);

  for (const item of batch) {
    if (!item || !item.target_input) continue;
    const rawId = String(item.id || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
    if (!rawId) continue;

    try {
      const ref = doc(db, 'users', uid, 'scan_history', rawId);
      await setDoc(
        ref,
        {
          id: rawId,
          scan_type: String(item.scan_type || 'url').toLowerCase().slice(0, 20),
          target_input: String(item.target_input || '').slice(0, 2000),
          target_brand: String(item.target_brand || '').slice(0, 120),
          is_brand_impersonation: Boolean(item.is_brand_impersonation),
          impersonation_technique: String(item.impersonation_technique || '').slice(0, 80),
          risk_score: typeof item.risk_score === 'number' ? item.risk_score : null,
          risk_level: String(item.risk_level || 'SAFE').slice(0, 32),
          is_phishing: Boolean(item.is_phishing),
          created_at: String(item.created_at || new Date().toISOString()).slice(0, 64),
          reasons: Array.isArray(item.reasons)
            ? item.reasons.slice(0, 10).map((r) => String(r).slice(0, 500))
            : [],
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      syncedIds.push(item.id);
    } catch (err) {
      // Stop early on permission denial so we don't spam failed writes
      if (err?.code === 'permission-denied') {
        console.warn('Cloud scan history sync skipped (rules do not allow scan_history writes).');
        break;
      }
      console.warn('Failed to sync scan record to Firestore:', err?.message || err);
    }
  }

  return syncedIds;
}

