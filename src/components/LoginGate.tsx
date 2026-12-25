import { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Mail,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import { getStandaloneUrl } from '../firebase';

export type InviteGateMode =
  | 'signed_out'
  | 'checking'
  | 'joining'
  | 'invite_required'
  | 'consent_required';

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
  onAcceptConsent: () => Promise<void>;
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
  onAcceptConsent,
  onSignOut,
}: LoginGateProps) {
  const [manualCode, setManualCode] = useState('');
  const [submittingCode, setSubmittingCode] = useState(false);
  const [age18Checked, setAge18Checked] = useState(false);
  const [consentChecked, setConsentChecked] = useState(false);
  const [savingConsent, setSavingConsent] = useState(false);

  const consentComplete = age18Checked && consentChecked;

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim() || submittingCode || !consentComplete) return;
    setSubmittingCode(true);
    try {
      await onSubmitInviteCode(manualCode.trim());
    } finally {
      setSubmittingCode(false);
    }
  };

  const handleAcceptConsentSubmit = async () => {
    if (!consentComplete || savingConsent) return;
    setSavingConsent(true);
    try {
      await onAcceptConsent();
    } finally {
      setSavingConsent(false);
    }
  };

  const renderLegalConsentBox = (idPrefix: string) => (
    <div className="legal-consent-box" role="region" aria-label="18+ Age & Service Consent">
      <div className="legal-consent-header">
        <ShieldCheck size={16} color="var(--brand)" />
        <strong>18+ Only • Nostalgia Notice &amp; Privacy Consent</strong>
      </div>
      <ul className="legal-consent-list">
        <li>
          <strong>Adults 18+ Only:</strong> You must be <strong>18 years of age or older</strong> to
          register or use YaPoo! Messenger.
        </li>
        <li>
          <strong>Nostalgia Purposes:</strong> This application is created for nostalgia and personal
          retro messaging enjoyment. You must consent before using the application and services.
        </li>
        <li>
          <strong>Zero Chat Logging • E2EE &amp; Peer-to-Peer:</strong> Services do{' '}
          <strong>not</strong> log or read your chats. All messages are completely end-to-end
          encrypted on your device, and photos, audio, and video calls run peer-to-peer.
        </li>
        <li>
          <strong>Private Friends-Only Rooms:</strong> Chat rooms are never public. Users must be
          friends before messages can be read between each other.
        </li>
      </ul>

      <label className="legal-check-row" htmlFor={`${idPrefix}-age18`}>
        <input
          id={`${idPrefix}-age18`}
          type="checkbox"
          checked={age18Checked}
          onChange={(e) => setAge18Checked(e.target.checked)}
        />
        <span>I confirm that I am 18 years of age or older.</span>
      </label>

      <label className="legal-check-row" htmlFor={`${idPrefix}-terms`}>
        <input
          id={`${idPrefix}-terms`}
          type="checkbox"
          checked={consentChecked}
          onChange={(e) => setConsentChecked(e.target.checked)}
        />
        <span>
          I understand this app is for nostalgia purposes, does not log chats (end-to-end encrypted
          &amp; peer-to-peer), and I consent to use the application and its services.
        </span>
      </label>
    </div>
  );

  return (
    <div className="login-gate-shell">
      <main className="login-gate-card" aria-label="Sign in to YaPoo Messenger">
        <img src="/icon-512.png" alt="YaPoo! Messenger" className="login-gate-logo" />
        <h1 className="login-gate-title">
          YaPoo<span className="brand-bang">!</span> Messenger
        </h1>

        {/* Invited Friend Welcome Banner */}
        {invitePreview && invitePreview.valid && mode !== 'invite_required' && mode !== 'consent_required' && (
          <div className="invite-welcome-banner" role="status">
            <Sparkles size={16} color="var(--brand)" />
            <div style={{ textAlign: 'left' }}>
              <strong>{invitePreview.inviterName} invited you to join!</strong>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                Confirm the 18+ &amp; privacy notice below and sign in with Google to finish setting
                up your private chat.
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
        ) : mode === 'consent_required' ? (
          <>
            <p className="login-gate-subtitle" style={{ marginBottom: 12 }}>
              Before continuing, please confirm your age (18+) and consent to use YaPoo! Messenger.
            </p>
            {signedInEmail && (
              <div className="settings-row-sub" style={{ marginBottom: 10 }}>
                Signed in as <strong>{signedInEmail}</strong>
              </div>
            )}

            {renderLegalConsentBox('existing-consent')}

            <button
              type="button"
              className="welcome-cta"
              style={{ width: '100%', justifyContent: 'center', marginTop: 12 }}
              disabled={!consentComplete || savingConsent}
              onClick={handleAcceptConsentSubmit}
              id="accept-consent-btn"
            >
              <CheckCircle2 size={17} />
              <span>{savingConsent ? 'Saving Consent...' : 'Confirm 18+ & Enter YaPoo!'}</span>
            </button>

            <button
              type="button"
              className="ghost-btn"
              style={{ width: '100%', justifyContent: 'center', marginTop: 10 }}
              onClick={onSignOut}
              id="consent-gate-signout-btn"
            >
              <LogOut size={14} /> Sign Out
            </button>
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

            {renderLegalConsentBox('invite-consent')}

            <form onSubmit={handleManualSubmit} style={{ textAlign: 'left', marginTop: 12 }}>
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
                disabled={!manualCode.trim() || submittingCode || !consentComplete}
                id="submit-invite-code-btn"
              >
                <KeyRound size={16} />
                <span>{submittingCode ? 'Checking Invite...' : 'Confirm 18+ & Join with Invite'}</span>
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
              Simple, private nostalgia messaging for adult friends (18+). Sign in with Google if
              you already have an account, or use an invite link from a friend to join.
            </p>

            {renderLegalConsentBox('signin-consent')}

            <button
              type="button"
              className="welcome-cta"
              style={{ marginTop: 12 }}
              onClick={onSignIn}
              disabled={signingIn || !consentComplete}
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

            {!consentComplete && (
              <div className="settings-row-sub" style={{ marginTop: 6 }}>
                Check both boxes above to confirm 18+ and consent before signing in.
              </div>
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
                  <strong>Zero Chat Logs • End-to-End Encrypted</strong>
                  <span>Messages are encrypted on-device and media/video calls run peer-to-peer.</span>
                </div>
              </div>
              <div className="login-pillar">
                <Users size={16} color="var(--brand)" />
                <div>
                  <strong>Private Friends-Only Chatrooms</strong>
                  <span>No public rooms or directory. Users must be friends to read each other&apos;s messages.</span>
                </div>
              </div>
              <div className="login-pillar">
                <Mail size={16} color="var(--brand)" />
                <div>
                  <strong>Invite-Only by Email or Text</strong>
                  <span>Join only when an existing friend invites you, with optional on-device auto-moderation.</span>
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
