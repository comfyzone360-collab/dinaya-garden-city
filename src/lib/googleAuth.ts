import { FirebaseError, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { AppLang } from './format.ts';

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
provider.addScope('https://www.googleapis.com/auth/spreadsheets');
provider.setCustomParameters({ prompt: 'select_account' });

let isSigningIn = false;
let cachedAccessToken: string | null = null;

function formatGoogleAuthError(err: unknown, lang: AppLang): Error {
  const isEn = lang === 'en';
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  const code = err instanceof FirebaseError ? err.code : '';

  if (code === 'auth/popup-closed-by-user') {
    return new Error(
      isEn
        ? 'Google sign-in window was closed before finishing. Please click "Sign in with Google" again and complete login without closing the popup.'
        : 'Jendela login Google ditutup sebelum proses masuk selesai. Klik "Sign in with Google" lagi dan selesaikan login tanpa menutup pop-up.',
    );
  }
  if (code === 'auth/cancelled-popup-request') {
    return new Error(
      isEn
        ? 'Previous sign-in request was cancelled. Please try clicking "Sign in with Google" once.'
        : 'Permintaan login sebelumnya dibatalkan. Silakan klik "Sign in with Google" satu kali saja.',
    );
  }
  if (code === 'auth/popup-blocked') {
    return new Error(
      isEn
        ? 'Sign-in popup was blocked by your browser. Allow pop-ups for this site in browser settings and try again.'
        : 'Pop-up login Google diblokir oleh browser. Izinkan pop-up untuk situs ini di pengaturan browser lalu coba lagi.',
    );
  }
  if (code === 'auth/unauthorized-domain') {
    return new Error(
      isEn
        ? `Domain "${host}" is not registered yet in Firebase Console (Authentication → Settings → Authorized domains).`
        : `Domain "${host}" belum didaftarkan di Firebase Console (Authentication → Settings → Authorized domains).`,
    );
  }
  if (code === 'auth/network-request-failed') {
    return new Error(
      isEn
        ? 'Network error while connecting to Google sign-in. Please check your internet connection and retry.'
        : 'Gangguan jaringan saat menghubungi login Google. Periksa koneksi internet lalu coba lagi.',
    );
  }

  if (err instanceof Error) {
    return new Error(err.message);
  }
  return new Error(isEn ? 'Failed to sign in with Google.' : 'Gagal masuk dengan Google.');
}

export function initGoogleAuth(
  onUserChange: (user: User | null, token: string | null) => void,
) {
  return onAuthStateChanged(auth, (user) => {
    if (user && cachedAccessToken) {
      onUserChange(user, cachedAccessToken);
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      onUserChange(user, null);
    }
  });
}

export async function googleSignIn(
  lang: AppLang = 'id',
): Promise<{ user: User; accessToken: string }> {
  if (isSigningIn) {
    throw formatGoogleAuthError(
      new FirebaseError('auth/cancelled-popup-request', 'Popup already in progress'),
      lang,
    );
  }
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        lang === 'en'
          ? 'Google access token was not received. Please try signing in again.'
          : 'Token akses Google tidak diterima. Silakan coba masuk kembali.',
      );
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (err) {
    throw formatGoogleAuthError(err, lang);
  } finally {
    isSigningIn = false;
  }
}

export async function googleSignOut(): Promise<void> {
  cachedAccessToken = null;
  await auth.signOut();
}

export function getCachedAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearCachedAccessToken(): void {
  cachedAccessToken = null;
}
