import { initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithCredential,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { isAndroidNativeApp } from './nativeBridge';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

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
    providerInfo?: { providerId?: string | null; email?: string | null }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const u = auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid,
      email: u?.email,
      emailVerified: u?.emailVerified,
      isAnonymous: u?.isAnonymous,
      tenantId: u?.tenantId,
      providerInfo:
        u?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function getStandaloneUrl(): string {
  const url = new URL(window.location.href);
  if (url.hostname === '127.0.0.1') {
    url.hostname = 'localhost';
  }
  return url.toString();
}

export function isEmbeddedPreview(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export interface SignInResult {
  user: User | null;
  pendingAndroidAuth?: boolean;
  needsStandaloneBrowser?: boolean;
  errorMessage?: string;
}

const POPUP_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/unauthorized-domain',
]);

export async function signInWithGoogle(): Promise<SignInResult> {
  // Inside our native Android app, Google requires OAuth to run in the system sign-in sheet
  // rather than an embedded WebView; once complete, Android hands the credential back immediately.
  if (isAndroidNativeApp() && window.YaPooAndroid?.startGoogleSignIn) {
    const authUrl = `${window.location.origin}/?android_auth=1`;
    window.YaPooAndroid.startGoogleSignIn(authUrl);
    return { user: null, pendingAndroidAuth: true };
  }

  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    return { user: null };
  }

  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const credential = await signInWithPopup(auth, provider);
    return { user: credential.user };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    const message = err instanceof Error ? err.message : String(err);
    if (POPUP_FALLBACK_CODES.has(code) || isEmbeddedPreview()) {
      return {
        user: null,
        needsStandaloneBrowser: true,
        errorMessage:
          code === 'auth/unauthorized-domain'
            ? 'This server domain is not authorized for Google Sign-In in Firebase yet.'
            : 'Google Sign-In popup could not open here. Open YaPoo Messenger in a full browser tab to sign in.',
      };
    }
    return {
      user: null,
      errorMessage: message || 'Unable to sign in with Google right now.',
    };
  }
}

/** Completes sign-in inside the native Android WebView using the credential handed back by Android. */
export async function completeAndroidGoogleSignIn(
  idToken: string,
  accessToken: string
): Promise<User> {
  const cred = GoogleAuthProvider.credential(idToken || null, accessToken || null);
  const res = await signInWithCredential(auth, cred);
  return res.user;
}

/** Runs inside the brief Android system sign-in sheet (?android_auth=1) and hands tokens right back to the app. */
export async function runAndroidAuthSheetSignIn(): Promise<{ redirected: boolean; error?: string }> {
  try {
    const redirectRes = await getRedirectResult(auth).catch(() => null);
    const result =
      redirectRes ||
      (await signInWithPopup(
        auth,
        (() => {
          const p = new GoogleAuthProvider();
          p.setCustomParameters({ prompt: 'select_account' });
          return p;
        })()
      ));
    const oauthCred = GoogleAuthProvider.credentialFromResult(result);
    const idToken = oauthCred?.idToken || '';
    const accessToken = oauthCred?.accessToken || '';
    if (!idToken && !accessToken) {
      return { redirected: false, error: 'Could not retrieve Google sign-in token. Please try again.' };
    }
    const params = new URLSearchParams();
    if (idToken) params.set('id_token', idToken);
    if (accessToken) params.set('access_token', accessToken);
    window.location.href = `yapoomessenger://auth-callback#${params.toString()}`;
    return { redirected: true };
  } catch (err) {
    return {
      redirected: false,
      error: err instanceof Error ? err.message : 'Google Sign-In was cancelled or failed.',
    };
  }
}

export async function signOutUser(): Promise<void> {
  await firebaseSignOut(auth);
}
