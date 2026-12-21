import { ExternalLink, Lock, LogIn, ShieldCheck, UserCheck } from 'lucide-react';
import { getStandaloneUrl } from '../firebase';

interface LoginGateProps {
  loading: boolean;
  signingIn: boolean;
  authNotice: { message: string; showStandaloneLink?: boolean } | null;
  onSignIn: () => void;
}

export function LoginGate({
  loading,
  signingIn,
  authNotice,
  onSignIn,
}: LoginGateProps) {
  return (
    <div className="login-gate-shell">
      <main className="login-gate-card" aria-label="Sign in to YaPoo Messenger">
        <img src="/icon-512.png" alt="YaPoo! Messenger" className="login-gate-logo" />
        <h1 className="login-gate-title">
          YaPoo<span className="brand-bang">!</span> Messenger
        </h1>
        <p className="login-gate-subtitle">
          Private, post-quantum encrypted instant messaging for desktop and mobile. Sign in with
          your Google account to access your friends, rooms, and settings.
        </p>

        {loading ? (
          <div className="login-loading-pill">Checking your session...</div>
        ) : (
          <button
            type="button"
            className="welcome-cta"
            onClick={onSignIn}
            disabled={signingIn}
            id="login-gate-signin-btn"
          >
            <LogIn size={18} />
            <span>{signingIn ? 'Signing in...' : 'Sign in with Google'}</span>
          </button>
        )}

        {authNotice && (
          <div className="login-gate-alert" role="alert">
            <p style={{ margin: 0 }}>{authNotice.message}</p>
            {authNotice.showStandaloneLink && (
              <a
                href={getStandaloneUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="standalone-link"
                style={{ marginTop: 10 }}
              >
                <ExternalLink size={13} /> Open in Browser to Sign In
              </a>
            )}
          </div>
        )}

        <div className="login-gate-pillars">
          <div className="login-pillar">
            <Lock size={16} color="var(--brand)" />
            <div>
              <strong>Post-Quantum E2EE</strong>
              <span>Hybrid ML-KEM-768 + ECDH P-256 + AES-256-GCM on your device.</span>
            </div>
          </div>
          <div className="login-pillar">
            <UserCheck size={16} color="var(--brand)" />
            <div>
              <strong>No Public Directory</strong>
              <span>Invite friends by exact @handle and verify E2EE codes before accepting.</span>
            </div>
          </div>
          <div className="login-pillar">
            <ShieldCheck size={16} color="var(--brand)" />
            <div>
              <strong>You Control Access</strong>
              <span>Mute notifications, block unwanted users, and customize MP3 alerts.</span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
