import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { CreatorKillSwitchView } from './components/CreatorKillSwitchView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { auth, googleProvider } from './firebase';
import './index.css';

function CreatorConsoleRoot() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  return (
    <CreatorKillSwitchView
      user={user}
      authReady={authReady}
      signingIn={signingIn}
      authError={authError}
      onSignIn={handleSignIn}
      onSignOut={handleSignOut}
    />
  );
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <CreatorConsoleRoot />
  </ErrorBoundary>
);
