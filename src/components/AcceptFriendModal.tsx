import { useEffect, useState } from 'react';
import { AlertTriangle, Ban, Check, ShieldCheck, X } from 'lucide-react';
import { computeMutualVerificationCode } from '../crypto/pqe2ee';
import type { FriendRequest } from '../types';
import { Avatar } from './Avatar';

const BUDDY_GROUPS = ['Friends', 'Family', 'Work', 'Gaming'];

interface AcceptFriendModalProps {
  request: FriendRequest;
  myFingerprint: string;
  liveSenderFingerprint: string | null;
  onAccept: (
    request: FriendRequest,
    verifiedFingerprint: string,
    group: string,
    nickname: string
  ) => Promise<void>;
  onDecline: (request: FriendRequest) => Promise<void>;
  onBlock: (targetUid: string, targetName: string) => Promise<void>;
  onClose: () => void;
}

export function AcceptFriendModal({
  request,
  myFingerprint,
  liveSenderFingerprint,
  onAccept,
  onDecline,
  onBlock,
  onClose,
}: AcceptFriendModalProps) {
  const [group, setGroup] = useState('Friends');
  const [nickname, setNickname] = useState('');
  const [confirmedCodes, setConfirmedCodes] = useState(false);
  const [mutualCode, setMutualCode] = useState<string>('...');
  const [busy, setBusy] = useState(false);

  const effectiveTheirFp = liveSenderFingerprint || request.fromFingerprint;
  const fingerprintChanged =
    Boolean(liveSenderFingerprint) &&
    liveSenderFingerprint !== request.fromFingerprint;

  useEffect(() => {
    let cancelled = false;
    computeMutualVerificationCode(myFingerprint, effectiveTheirFp).then((code) => {
      if (!cancelled) setMutualCode(code);
    });
    return () => {
      cancelled = true;
    };
  }, [myFingerprint, effectiveTheirFp]);

  const handleAccept = async () => {
    if (!confirmedCodes || busy) return;
    setBusy(true);
    try {
      await onAccept(request, effectiveTheirFp, group, nickname.trim());
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleDecline = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onDecline(request);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleBlock = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onBlock(request.fromUid, request.fromDisplayName);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Verify Encryption Codes and Accept Friend"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="modal-card settings-modal-card">
        <div className="modal-header">
          <h3 className="modal-title">Verify E2EE Codes &amp; Accept Friend</h3>
          <button type="button" className="im-tab-close" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="settings-card-row" style={{ marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
            <Avatar name={request.fromDisplayName} photoURL={request.fromPhotoURL} size="md" />
            <div style={{ minWidth: 0 }}>
              <div className="settings-row-title">{request.fromDisplayName}</div>
              <div className="profile-handle">@{request.fromHandle}</div>
              {request.note && (
                <div className="settings-row-sub" style={{ marginTop: 4, color: 'var(--text-primary)' }}>
                  &ldquo;{request.note}&rdquo;
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Post-Quantum E2EE Safety Code Verification */}
        <div className="pq-status-card" style={{ marginBottom: 14 }}>
          <div className="pq-badge-row">
            <span className="pq-pill">
              <ShieldCheck size={12} /> Confirm End-to-End Encryption Codes
            </span>
          </div>
          <p className="settings-row-sub" style={{ margin: '8px 0 10px', lineHeight: 1.45 }}>
            Compare these ML-KEM-768 + ECDH P-256 verification codes with{' '}
            <strong>{request.fromDisplayName}</strong> (in person, by voice, or another trusted
            channel) to confirm nobody is intercepting your keys.
          </p>

          <div className="verify-codes-grid">
            <div className="verify-code-tile">
              <span className="field-label">Your Encryption Code</span>
              <code className="fingerprint-code">{myFingerprint}</code>
            </div>
            <div className="verify-code-tile">
              <span className="field-label">{request.fromDisplayName}&apos;s Code</span>
              <code className="fingerprint-code">{effectiveTheirFp}</code>
            </div>
          </div>

          <div className="verify-mutual-box">
            <span className="field-label">Shared Mutual Verification Code (Compare One Code)</span>
            <code className="fingerprint-code" style={{ fontSize: '1.05rem', color: 'var(--secure)' }}>
              {mutualCode}
            </code>
          </div>

          {fingerprintChanged && (
            <div className="verify-warn-box" role="alert">
              <AlertTriangle size={15} />
              <span>
                Key updated since request was sent (request had <code>{request.fromFingerprint}</code>).
                Confirm the live code <code>{effectiveTheirFp}</code> above before accepting.
              </span>
            </div>
          )}

          <label className="verify-checkbox-row" htmlFor="confirm-e2ee-checkbox">
            <input
              id="confirm-e2ee-checkbox"
              type="checkbox"
              checked={confirmedCodes}
              onChange={(e) => setConfirmedCodes(e.target.checked)}
            />
            <span>
              I confirmed the post-quantum end-to-end encryption codes match with{' '}
              <strong>{request.fromDisplayName}</strong>.
            </span>
          </label>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div className="field-group">
            <label className="field-label" htmlFor="accept-friend-group">
              Buddy Group
            </label>
            <select
              id="accept-friend-group"
              className="field-input"
              value={group}
              onChange={(e) => setGroup(e.target.value)}
            >
              {BUDDY_GROUPS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="accept-friend-nick">
              Optional Nickname
            </label>
            <input
              id="accept-friend-nick"
              className="field-input"
              maxLength={60}
              placeholder="Alias"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
            />
          </div>
        </div>

        <div className="modal-actions" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="ghost-btn"
              disabled={busy}
              onClick={handleDecline}
              id="decline-friend-btn"
            >
              Decline
            </button>
            <button
              type="button"
              className="ghost-btn"
              style={{ color: 'var(--buzz)', borderColor: '#fecaca' }}
              disabled={busy}
              onClick={handleBlock}
              id="block-requester-btn"
            >
              <Ban size={13} /> Block
            </button>
          </div>
          <button
            type="button"
            className="primary-btn"
            disabled={!confirmedCodes || busy}
            onClick={handleAccept}
            id="confirm-accept-friend-btn"
          >
            <Check size={15} />
            {busy ? 'Accepting...' : 'Verify & Accept Friend'}
          </button>
        </div>
      </div>
    </div>
  );
}
