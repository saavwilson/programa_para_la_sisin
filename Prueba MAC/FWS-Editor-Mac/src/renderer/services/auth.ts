import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signOut,
  type User
} from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import type { UserProfile } from '@shared/types';
import { auth, db, isFirebaseConfigured, publicFirebaseConfig } from './firebase';

function toUserProfile(user: User): UserProfile {
  return {
    uid: user.uid,
    displayName: user.displayName || user.email?.split('@')[0] || 'Creador',
    email: user.email || '',
    photoURL: user.photoURL,
    mode: 'firebase'
  };
}

export async function syncUserProfileToFirestore(user: User): Promise<void> {
  if (!db) {
    return;
  }

  const userRef = doc(db, 'users', user.uid);
  await setDoc(
    userRef,
    {
      uid: user.uid,
      displayName: user.displayName || user.email?.split('@')[0] || 'Creador',
      email: user.email || '',
      photoURL: user.photoURL ?? null,
      lastLoginAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );
}

export function subscribeToAuthState(
  callback: (profile: UserProfile | null) => void
): () => void {
  if (!auth || !isFirebaseConfigured) {
    callback(null);
    return () => undefined;
  }

  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      callback(null);
      return;
    }

    const profile = toUserProfile(user);
    callback(profile);
    void syncUserProfileToFirestore(user).catch((err) => {
      console.warn('No se pudo sincronizar el perfil en Firestore:', err);
    });
  });
}

export async function loginWithGoogle(): Promise<UserProfile> {
  if (!auth || !isFirebaseConfigured) {
    throw new Error('FIREBASE_NOT_CONFIGURED');
  }

  let signedInUser: User;

  if (window.lumacut) {
    const tokens = await window.lumacut.signInWithGoogle(publicFirebaseConfig);
    if (!tokens.idToken && !tokens.accessToken) {
      throw new Error('MISSING_GOOGLE_CREDENTIAL');
    }
    const credential = GoogleAuthProvider.credential(
      tokens.idToken ?? null,
      tokens.accessToken ?? null
    );
    const result = await signInWithCredential(auth, credential);
    signedInUser = result.user;
  } else {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const result = await signInWithPopup(auth, provider);
    signedInUser = result.user;
  }

  await syncUserProfileToFirestore(signedInUser).catch((err) => {
    console.warn('Perfil autenticado pero pendiente de guardar en Firestore:', err);
  });

  return toUserProfile(signedInUser);
}

export async function cancelGoogleLogin(): Promise<void> {
  if (!window.lumacut) {
    return;
  }
  await window.lumacut.cancelGoogleSignIn();
}

export async function logoutFromApp(): Promise<void> {
  if (!auth) {
    return;
  }
  await signOut(auth);
}
