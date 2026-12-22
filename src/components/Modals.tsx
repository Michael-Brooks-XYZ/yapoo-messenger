import { useState } from 'react';
import { Check, Copy, Send, ShieldCheck, X } from 'lucide-react';
import type { UserProfile } from '../types';

const ROOM_ICONS = ['💬', '🎮', '🎵', '☕', '🐳', '🌟', '📼', '📣', '⚡', '🎉'];
const BUDDY_GROUPS = ['Friends', 'Family', 'Work', 'Gaming'];

interface CreateRoomModalProps {
  onClose: () => void;
  onCreate: (name: string, topic: string, icon: string) => Promise<void>;
}

export function CreateRoomModal({ onClose, onCreate }: CreateRoomModalProps) {
  const [name, setName] = useState('');
  const [topic, setTopic] = useState('');
  const [icon, setIcon] = useState('💬');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      await onCreate(name.trim(), topic.trim(), icon);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Create Chat Room">
      <div className="modal-card">
        <div className="modal-header">
          <h3 className="modal-title">Create Chat Room</h3>
          <button type="button" className="im-tab-close" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="field-group">
            <label className="field-label" htmlFor="room-name-input">
              Room Name
            </label>
            <input
              id="room-name-input"
              className="field-input"
              maxLength={80}
              required
              placeholder="e.g. Late Night Arcade"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="room-topic-input">
              Room Topic
            </label>
            <input
              id="room-topic-input"
              className="field-input"
              maxLength={160}
              placeholder="What's this room about?"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
            />
          </div>
          <div className="field-group">
            <span className="field-label">Room Icon</span>
            <div className="icon-picker-row">
              {ROOM_ICONS.map((choice) => (
                <button
                  key={choice}
                  type="button"
                  className={`icon-choice ${icon === choice ? 'selected' : ''}`}
                  onClick={() => setIcon(choice)}
                >
                  {choice}
                </button>
              ))}
            </div>
          </div>
          <div className="modal-actions">
            <button type="button" className="ghost-btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="primary-btn" disabled={!name.trim() || busy}>
              {busy ? 'Creating...' : 'Create Room'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface SendFriendRequestModalProps {
  myHandle: string;
  myFingerprint: string | null;
  onClose: () => void;
  onSendRequest: (
    exactHandle: string,
    group: string,
    note: string
  ) => Promise<{ ok: boolean; message: string }>;
}

export function SendFriendRequestModal({
  myHandle,
  myFingerprint,
  onClose,
  onSendRequest,
}: SendFriendRequestModalProps) {
  const [handleInput, setHandleInput] = useState('');
  const [group, setGroup] = useState('Friends');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [copiedMine, setCopiedMine] = useState(false);

  const handleCopyMine = async () => {
    try {
      await navigator.clipboard.writeText(`@${myHandle}`);
      setCopiedMine(true);
      window.setTimeout(() => setCopiedMine(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = handleInput.trim().replace(/^@+/, '').toLowerCase();
    if (!clean || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const result = await onSendRequest(clean, group, note.trim());
      setFeedback(result);
      if (result.ok) {
        setHandleInput('');
        setNote('');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Send Friend Request">
      <div className="modal-card">
        <div className="modal-header">
          <h3 className="modal-title">Send a Friend Request</h3>
          <button type="button" className="im-tab-close" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="fingerprint-box" style={{ marginBottom: 14 }}>
          <div className="field-label">Private by Design — No Public User Directory</div>
          <p className="settings-row-sub" style={{ margin: '4px 0 8px', lineHeight: 1.45 }}>
            Users cannot browse or search a member directory. Enter your friend&apos;s exact YaPoo ID
            to send a request—you&apos;ll both verify E2EE codes when they accept.
          </p>
          <div className="fingerprint-row">
            <span style={{ fontSize: '0.8rem' }}>
              Your YaPoo ID: <code className="fingerprint-code" style={{ fontSize: '0.84rem' }}>@{myHandle}</code>
            </span>
            <button type="button" className="ghost-btn" onClick={handleCopyMine}>
              {copiedMine ? <Check size={13} /> : <Copy size={13} />}
              {copiedMine ? 'Copied' : 'Copy'}
            </button>
          </div>
          {myFingerprint && (
            <div style={{ marginTop: 6, fontSize: '0.73rem', color: 'var(--secure)', display: 'flex', alignItems: 'center', gap: 5 }}>
              <ShieldCheck size={12} />
              <span>Your E2EE code: <code>{myFingerprint}</code></span>
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit}>
          <div className="field-group">
            <label className="field-label" htmlFor="friend-handle-input">
              Friend&apos;s Exact YaPoo ID (@handle)
            </label>
            <input
              id="friend-handle-input"
              className="field-input"
              maxLength={33}
              required
              placeholder="e.g. alex_99"
              value={handleInput}
              onChange={(e) => setHandleInput(e.target.value)}
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="friend-group-select">
              Buddy Group (once accepted)
            </label>
            <select
              id="friend-group-select"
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
            <label className="field-label" htmlFor="friend-note-input">
              Optional Introduction Note
            </label>
            <input
              id="friend-note-input"
              className="field-input"
              maxLength={140}
              placeholder="Hey, it's me! Let's verify codes and chat."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          {feedback && (
            <p
              role="status"
              style={{
                margin: '4px 0 8px',
                fontSize: '0.8rem',
                fontWeight: 600,
                color: feedback.ok ? 'var(--online)' : 'var(--buzz)',
              }}
            >
              {feedback.message}
            </p>
          )}

          <div className="modal-actions">
            <button type="button" className="ghost-btn" onClick={onClose}>
              Close
            </button>
            <button
              type="submit"
              className="primary-btn"
              disabled={!handleInput.trim() || busy}
              id="submit-friend-request-btn"
            >
              <Send size={14} /> {busy ? 'Sending...' : 'Send Request'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface EditProfileModalProps {
  profile: UserProfile;
  onClose: () => void;
  onSave: (displayName: string, handle: string, statusMessage: string) => Promise<void>;
}

export function EditProfileModal({ profile, onClose, onSave }: EditProfileModalProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [handle, setHandle] = useState(profile.handle);
  const [statusMessage, setStatusMessage] = useState(profile.statusMessage);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = displayName.trim();
    const cleanHandle = handle.trim().toLowerCase();
    if (!cleanName) {
      setError('Display name is required.');
      return;
    }
    if (!/^[a-z0-9._-]{2,32}$/.test(cleanHandle)) {
      setError('YaPoo ID must be 2–32 lowercase letters, numbers, dots, underscores, or hyphens.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await onSave(cleanName.slice(0, 60), cleanHandle, statusMessage.trim().slice(0, 140));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Edit Profile">
      <div className="modal-card">
        <div className="modal-header">
          <h3 className="modal-title">Edit Your YaPoo Profile</h3>
          <button type="button" className="im-tab-close" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="field-group">
            <label className="field-label" htmlFor="edit-display-name">
              Display Name
            </label>
            <input
              id="edit-display-name"
              className="field-input"
              maxLength={60}
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="edit-handle">
              YaPoo ID (@handle) — share this privately so friends can add you
            </label>
            <input
              id="edit-handle"
              className="field-input"
              maxLength={32}
              required
              value={handle}
              onChange={(e) => setHandle(e.target.value.toLowerCase())}
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="edit-status-msg">
              Personal Status Message
            </label>
            <input
              id="edit-status-msg"
              className="field-input"
              maxLength={140}
              placeholder="What are you up to?"
              value={statusMessage}
              onChange={(e) => setStatusMessage(e.target.value)}
            />
          </div>
          {error && (
            <p role="alert" style={{ color: 'var(--buzz)', fontSize: '0.8rem', margin: '4px 0 0' }}>
              {error}
            </p>
          )}
          <div className="modal-actions">
            <button type="button" className="ghost-btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="primary-btn" disabled={busy}>
              {busy ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface EditFriendModalProps {
  friendName: string;
  friendScreenName: string;
  currentNickname: string;
  currentGroup: string;
  onClose: () => void;
  onSave: (nickname: string, group: string) => Promise<void>;
}

export function EditFriendModal({
  friendName,
  friendScreenName,
  currentNickname,
  currentGroup,
  onClose,
  onSave,
}: EditFriendModalProps) {
  const [nickname, setNickname] = useState(currentNickname);
  const [group, setGroup] = useState(currentGroup || 'Friends');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await onSave(nickname.trim().slice(0, 60), group);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Edit Friend Custom Name">
      <div className="modal-card">
        <div className="modal-header">
          <h3 className="modal-title">Customize Friend Name</h3>
          <button type="button" className="im-tab-close" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <p className="settings-row-sub" style={{ margin: '0 0 12px' }}>
          Set a custom nickname for <strong>{friendName}</strong>{' '}
          {friendScreenName ? <code>({friendScreenName})</code> : null}. Leave blank to show their
          default screen name.
        </p>
        <form onSubmit={handleSubmit}>
          <div className="field-group">
            <label className="field-label" htmlFor="edit-friend-nickname">
              Custom Name (Nickname)
            </label>
            <input
              id="edit-friend-nickname"
              className="field-input"
              maxLength={60}
              placeholder={friendName}
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="edit-friend-group">
              Buddy Group
            </label>
            <select
              id="edit-friend-group"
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
          <div className="modal-actions">
            <button type="button" className="ghost-btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="primary-btn" disabled={busy}>
              {busy ? 'Saving...' : 'Save Name'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface StartDmModalProps {
  myHandle: string;
  onClose: () => void;
  onStartDmByHandle: (exactHandle: string) => Promise<{ ok: boolean; message: string }>;
}

export function StartDmModal({
  myHandle,
  onClose,
  onStartDmByHandle,
}: StartDmModalProps) {
  const [handleInput, setHandleInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = handleInput.trim().replace(/^@+/, '').toLowerCase();
    if (!/^[a-z0-9._-]{2,32}$/.test(cleaned) || busy) {
      setError('Enter a valid YaPoo ID (2–32 letters, numbers, dots, _ or -).');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const res = await onStartDmByHandle(cleaned);
      if (res.ok) {
        onClose();
      } else {
        setError(res.message);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Start Direct Message"
    >
      <div className="modal-card">
        <div className="modal-header">
          <h3 className="modal-title">Start Direct Message</h3>
          <button type="button" className="im-tab-close" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <p className="settings-row-sub" style={{ margin: '0 0 12px', lineHeight: 1.5 }}>
          Message someone privately using their exact <strong>@handle</strong> — you can add them
          to your Friends List right inside the DM afterwards. Your own ID is{' '}
          <code>@{myHandle}</code>.
        </p>

        <form onSubmit={handleSubmit}>
          <div className="field-group">
            <label className="field-label" htmlFor="dm-target-handle">
              Recipient&apos;s Exact YaPoo ID (@handle)
            </label>
            <input
              id="dm-target-handle"
              className="field-input"
              maxLength={33}
              required
              autoFocus
              placeholder="e.g. alex_9f2a"
              value={handleInput}
              onChange={(e) => setHandleInput(e.target.value)}
            />
          </div>

          {error && (
            <p role="alert" style={{ color: 'var(--buzz)', fontSize: '0.8rem', margin: '4px 0 0' }}>
              {error}
            </p>
          )}

          <div className="modal-actions">
            <button type="button" className="ghost-btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="primary-btn" disabled={busy} id="submit-start-dm-btn">
              {busy ? 'Opening Chat...' : 'Open Direct Message'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}


