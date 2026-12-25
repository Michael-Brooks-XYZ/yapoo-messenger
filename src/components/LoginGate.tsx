import { useState } from 'react';
import {
  ExternalLink,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Mail,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { getStandaloneUrl } from '../firebase';

export type InviteGateMode = 'signed_out' | 'checking' | 'joining' | 'invite_required';

interface LoginGateProps {
  loading: boolean;
  signingIn: boolean;
  mode: InviteGateMode;
  signedInEmail?: string | null;
  invitePreview: {
    code: string;
    inviterName: string;
    valid: boolean;
    status?: string;
  } | null;
  inviteError: string | null;
  authNotice: { message: string; showStandaloneLink?: boolean } | null;
  onSignIn: () => void;
  onSubmitInviteCode: (rawInput: string) => Promise<void>;
  onSignOut: () => void;
}

export function LoginGate({
  loading,
  signingIn,
  mode,
  signedInEmail,
  invitePreview,
  inviteError,
  authNotice,
  onSignIn,
  onSubmitInviteCode,
  onSignOut,
}: LoginGateProps) {
  const [manualCode, setManualCode] = useState('');
  const [submittingCode, setSubmittingCode] = useState(false);

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim() || submittingCode) return;
    setSubmittingCode(true);
    try {
      await onSubmitInviteCode(manualCode.trim());
    } finally {
      setSubmittingCode(false);
    }
  };

  return (
    <div className="login-gate-shell">
      <main className="login-gate-card" aria-label="Sign in to YaPoo Messenger">
        <img src="/icon-512.png" alt="YaPoo! Messenger" className="login-gate-logo" />
        <h1 className="login-gate-title">
          YaPoo<span className="brand-bang">!</span> Messenger
        </h1>

        {/* Invited Friend Welcome Banner */}
        {invitePreview && invitePreview.valid && mode !== 'invite_required' && (
          <div className="invite-welcome-banner" role="status">
            <Sparkles size={16} color="var(--brand)" />
            <div style={{ textAlign: 'left' }}>
              <strong>{invitePreview.inviterName} invited you to join!</strong>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                Sign in with Google below. We&apos;ll automatically notify{' '}
                <strong>{invitePreview.inviterName}</strong> so you can finish setting up your
                private chat.
              </div>
            </div>
          </div>
        )}

        {invitePreview && !invitePreview.valid && mode === 'signed_out' && (
          <div className="login-gate-alert" role="alert" style={{ marginTop: 0, marginBottom: 14 }}>
            <p style={{ margin: 0 }}>
              {invitePreview.status === 'claimed'
                ? 'This invite link has already been used. Ask your friend for a fresh invite, or sign in if you already have an account.'
                : 'This invite link is no longer valid. Ask your friend for a fresh invite link.'}
            </p>
          </div>
        )}

        {loading || mode === 'checking' || mode === 'joining' ? (
          <>
            <p className="login-gate-subtitle">
              {mode === 'joining'
                ? 'Setting up your private account and notifying your friend...'
                : 'Checking your account...'}
            </p>
            <div className="login-loading-pill">
              {mode === 'joining' ? 'Finalizing your invite...' : 'Just a moment...'}
            </div>
          </>
        ) : mode === 'invite_required' ? (
          <>
            <p className="login-gate-subtitle" style={{ marginBottom: 14 }}>
              <strong>Invite Required to Join.</strong> YaPoo! Messenger is private and invite-only.
              Ask a friend who already uses YaPoo! to send you an invite by email or text message,
              or paste your invite link below.
            </p>

            {signedInEmail && (
              <div className="settings-row-sub" style={{ marginBottom: 12 }}>
                Signed in as <strong>{signedInEmail}</strong>
              </div>
            )}

            <form onSubmit={handleManualSubmit} style={{ textAlign: 'left' }}>
              <div className="field-group">
                <label className="field-label" htmlFor="manual-invite-input">
                  Paste Invite Link or Code
                </label>
                <input
                  id="manual-invite-input"
                  className="field-input"
                  placeholder="Paste invite link or 12-letter code"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  required
                />
              </div>

              {inviteError && (
                <div className="login-gate-alert" role="alert" style={{ marginTop: 0, marginBottom: 12 }}>
                  <p style={{ margin: 0 }}>{inviteError}</p>
                </div>
              )}

              <button
                type="submit"
                className="welcome-cta"
                style={{ width: '100%', justifyContent: 'center' }}
                disabled={!manualCode.trim() || submittingCode}
                id="submit-invite-code-btn"
              >
                <KeyRound size={16} />
                <span>{submittingCode ? 'Checking Invite...' : 'Join with Invite'}</span>
              </button>
            </form>

            <button
              type="button"
              className="ghost-btn"
              style={{ width: '100%', justifyContent: 'center', marginTop: 10 }}
              onClick={onSignOut}
              id="invite-gate-signout-btn"
            >
              <LogOut size={14} /> Sign Out or Switch Account
            </button>
          </>
        ) : (
          <>
            <p className="login-gate-subtitle">
              Simple, private messaging for friends and family. Sign in with Google if you already
              have an account, or use an invite link from a friend to join.
            </p>

            <button
              type="button"
              className="welcome-cta"
              onClick={onSignIn}
              disabled={signingIn}
              id="login-gate-signin-btn"
            >
              <LogIn size={18} />
              <span>
                {signingIn
                  ? 'Signing in...'
                  : invitePreview?.valid
                    ? 'Accept Invite & Sign in with Google'
                    : 'Sign in with Google'}
              </span>
            </button>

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
                  <strong>Completely Private Chats</strong>
                  <span>Messages and photos are locked on your device—only you and your friend can read them.</span>
                </div>
              </div>
              <div className="login-pillar">
                <Mail size={16} color="var(--brand)" />
                <div>
                  <strong>Invite-Only by Email or Text</strong>
                  <span>No public user directory. Join only when a friend invites you, then confirm a quick safety code.</span>
                </div>
              </div>
              <div className="login-pillar">
                <ShieldCheck size={16} color="var(--brand)" />
                <div>
                  <strong>Direct Photos, Retro Cam &amp; BUZZ!!</strong>
                  <span>Share photos directly between devices, start retro webcam chats, and customize alerts.</span>
                </div>
              </div>
            </div>
          </>
        )}

        {mode === 'invite_required' && (
          <div className="login-gate-pillars" style={{ marginTop: 16 }}>
            <div className="login-pillar">
              <UserCheck size={16} color="var(--brand)" />
              <div>
                <strong>How Invites Work</strong>
                <span>
                  Your friend taps <strong>Invite Friend</strong> in YaPoo! and sends you a link by
                  email or text. Opening it connects you both automatically.
                </span>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
