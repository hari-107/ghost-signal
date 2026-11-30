import { initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider, ReCaptchaV3Provider } from 'firebase/app-check';
import { getAuth, onAuthStateChanged, signInAnonymously, type User } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore';
import { getAI, GoogleAIBackend } from 'firebase/ai';
import { getRemoteConfig } from 'firebase/remote-config';

const env = import.meta.env;

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
};

export const app = initializeApp(firebaseConfig);

// App Check is required by Firebase AI Logic. Only the local dev server uses a debug token;
// production builds always use reCAPTCHA, so a token in .env.local can never ship to the public site.
const debugToken: string | undefined = env.VITE_APPCHECK_DEBUG_TOKEN || undefined;
if (env.DEV) {
  (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN?: string | boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN = debugToken ?? true;
}
const siteKey: string = env.VITE_RECAPTCHA_SITE_KEY ?? '';
export const appCheck = initializeAppCheck(app, {
  provider: env.VITE_APPCHECK_PROVIDER === 'v3' ? new ReCaptchaV3Provider(siteKey) : new ReCaptchaEnterpriseProvider(siteKey),
  isTokenAutoRefreshEnabled: true,
});

export const auth = getAuth(app);

// Persistent cache: history keeps working offline and syncs when the connection returns.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

export const ai = getAI(app, { backend: new GoogleAIBackend() });

export const remoteConfig = getRemoteConfig(app);
remoteConfig.settings.minimumFetchIntervalMillis = env.DEV ? 60_000 : 3_600_000;
remoteConfig.settings.fetchTimeoutMillis = 8_000;

let signingIn: Promise<unknown> | null = null;

/** Signs in anonymously so each person's history is private to them. */
export function watchUser(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (user) {
      cb(user);
      return;
    }
    // Guard against two anonymous accounts when React mounts effects twice in development.
    signingIn ??= signInAnonymously(auth).finally(() => {
      signingIn = null;
    });
    signingIn.catch(() => cb(null));
  });
}
