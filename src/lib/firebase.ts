import { getStorage } from 'firebase/storage';
import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore';

const cleanEnv = (val?: string): string =>
  (val || '').trim().replace(/,$/, '').trim().replace(/^["']+|["']+$/g, '').trim();

const firebaseConfig = {
  const firebaseConfig = {
  apiKey: "AIzaSyBwj4eeEZ4mG7uBJ162UchkUc9HAvQOTrI",
  authDomain: "agrifarm-management-system.firebaseapp.com",
  projectId: "agrifarm-management-system",
  storageBucket: "agrifarm-management-system.firebasestorage.app",
  messagingSenderId: "218610140216",
  appId: "1:218610140216:web:3aeddc2c3d4324b25e52cd"
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.apiKey !== 'dummy-key'
);

// Initialize Firebase using Vite env vars (never permits Demo Admin login when missing)
const app = initializeApp(
  isFirebaseConfigured
    ? firebaseConfig
    : {
        apiKey: 'dummy-key',
        authDomain: 'dummy.firebaseapp.com',
        projectId: 'dummy-project',
      }
);

export const auth = getAuth(app);
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  experimentalForceLongPolling: cleanEnv(import.meta.env.VITE_FORCE_LONG_POLLING) === 'true',
});
export const storage = getStorage(app);
