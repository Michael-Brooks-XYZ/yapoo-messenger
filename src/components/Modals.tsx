import { useState } from 'react';
import {
  Check,
  Copy,
  Link2,
  Mail,
  MessageSquare,
  Send,
  Share2,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type { Invitation, InviteChannel, UserProfile } from '../types';

const ROOM_ICONS = ['💬', '🎮', '🎵', '☕', '🐳', '🌟', '📼', '📣', '⚡', '🎉'];
const BUDDY_GROUPS = ['Friends', 'Family', 'Work', 'Gaming'];

export interface FriendPickerItem {
  uid: string;
  name: string;
  screenName: string;
  photoURL: string;
}

interface CreateRoomModalProps {
  friends: FriendPickerItem[];
  onClose: () => void;
  onCreate: (
    name: string,
    topic: string,
    icon: string,
    selectedFriendUids: string[],
    enableAutoMod: boolean
  ) => Promise<void>;
}

export function CreateRoomModal({ friends, onClose, onCreate }: CreateRoomModalProps) {
  const [name, setName] = useState('');
  const [topic, setTopic] = useState('');
  const [icon, setIcon] = useState('💬');
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [enableAutoMod, setEnableAutoMod] = useState(true);
  const [busy, setBusy] = useState(false);

  const toggleFriend = (uid: string) => {
    setSelectedUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      await onCreate(name.trim(), topic.trim(), icon, selectedUids, enableAutoMod);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Create Private Chat Room">
      <div className="modal-card">
        <div className="modal-header">
          <h3 className="modal-title">Create Private Chatroom</h3>
          <button type="button" className="im-tab-close" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="settings-row-sub" style={{ marginBottom: 12, lineHeight: 1.45 }}>
          Chatrooms are <strong>private between friends</strong> (never public). You are the{' '}
          <strong>Admin</strong> — only you can delete this room or assign moderators.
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
              placeholder="e.g. Weekend Crew"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="room-topic-input">
              Room Topic (Optional)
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

          <div className="field-group">
            <span className="field-label">
              Invite Friends ({selectedUids.length} selected)
            </span>
            {friends.length === 0 ? (
              <div className="settings-row-sub">
                You don&apos;t have any accepted friends yet. You can create the room now and add
                friends once they accept your invite.
              </div>
            ) : (
              <div className="friend-picker-list">
                {friends.map((f) => {
                  const checked = selectedUids.includes(f.uid);
                  return (
                    <label key={f.uid} className={`friend-picker-row ${checked ? 'selected' : ''}`}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleFriend(f.uid)}
                      />
                      <span className="friend-picker-name">{f.name}</span>
                      {f.screenName && (
                        <span className="friend-picker-handle">{f.screenName}</span>
                      )}
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <label className="automod-check-row" style={{ marginBottom: 14 }}>
            <input
              type="checkbox"
              checked={enableAutoMod}
              onChange={(e) => setEnableAutoMod(e.target.checked)}
            />
            <span>
              Enable on-device <strong>Auto-Moderation</strong> (context &amp; content protection)
            </span>
          </label>

          <div className="modal-actions">
            <button type="button" className="ghost-btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="primary-btn" disabled={!name.trim() || busy}>
              {busy ? 'Creating...' : 'Create Private Room'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function buildInviteUrl(code: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/?invite=${encodeURIComponent(code)}`;
}

function buildSmsHref(phone: string, body: string): string {
  const cleanedPhone = phone.replace(/[^\d+]/g, '');
  const isIos =
    typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent || '');
  const sep = isIos ? '&' : '?';
  return `sms:${cleanedPhone}${sep}body=${encodeURIComponent(body)}`;
}

function buildMailtoHref(email: string, inviterName: string, body: string): string {
  const cleanEmail = email.trim();
  const subject = `${inviterName} invited you to chat privately on YaPoo! Messenger`;
  return `mailto:${encodeURIComponent(cleanEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

interface SendFriendRequestModalProps {
  myDisplayName: string;
  myHandle: string;
  myFingerprint: string | null;
  pendingInvites: Invitation[];
  onClose: () => void;
  onCreateInvite: (
    channel: InviteChannel,
    recipientHint: string,
    group: string,
    note: string
  ) => Promise<{ ok: boolean; code?: string; inviteUrl?: string; message: string }>;
  onRevokeInvite: (code: string) => Promise<void>;
  onSendRequest: (
    exactHandle: string,
    group: string,
    note: string
  ) => Promise<{ ok: boolean; message: string }>;
}

export function SendFriendRequestModal({
  myDisplayName,
  myHandle,
  myFingerprint,
  pendingInvites,
  onClose,
  onCreateInvite,
  onRevokeInvite,
  onSendRequest,
}: SendFriendRequestModalProps) {
  const [mode, setMode] = useState<'invite' | 'username'>('invite');
  const [channel, setChannel] = useState<InviteChannel>('email');
  const [recipientInput, setRecipientInput] = useState('');
  const [handleInput, setHandleInput] = useState('');
  const [group, setGroup] = useState('Friends');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [createdInvite, setCreatedInvite] = useState<{
    code: string;
    url: string;
    channel: InviteChannel;
    recipient: string;
    messageText: string;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId((curr) => (curr === key ? null : curr)), 1800);
    } catch {
      // ignore
    }
  };

  const handleCreateInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const result = await onCreateInvite(channel, recipientInput.trim(), group, note.trim());
      setFeedback({ ok: result.ok, message: result.message });
      if (result.ok && result.code && result.inviteUrl) {
        const customLine = note.trim() ? `\n\n"${note.trim()}"` : '';
        const messageText = `Hey! ${myDisplayName} invited you to chat privately on YaPoo! Messenger.${customLine}\n\nJoin with your personal invite link:\n${result.inviteUrl}`;
        const inviteObj = {
          code: result.code,
          url: result.inviteUrl,
          channel,
          recipient: recipientInput.trim(),
          messageText,
        };
        setCreatedInvite(inviteObj);
        setRecipientInput('');
        setNote('');

        // Launch Email / SMS app automatically for effortless 1-step sending
        if (channel === 'email') {
          window.location.href = buildMailtoHref(inviteObj.recipient, myDisplayName, messageText);
        } else if (channel === 'sms') {
          window.location.href = buildSmsHref(inviteObj.recipient, messageText);
        } else {
          await copyText(result.code, result.inviteUrl);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleUsernameSubmit = async (e: React.FormEvent) => {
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

  const handleNativeShare = async (url: string, text: string) => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Join me on YaPoo! Messenger',
          text,
          url,
        });
      } catch {
        // User cancelled share sheet
      }
    }
  };

  const activePending = pendingInvites.filter((i) => i.status === 'pending');

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Invite or Add a Friend"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="modal-card settings-modal-card">
        <div className="modal-header">
          <h3 className="modal-title">Invite or Add a Friend</h3>
          <button type="button" className="im-tab-close" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        {/* Simple 2-Tab Mode Switch */}
        <div className="settings-tabs" role="tablist" style={{ marginBottom: 14 }}>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'invite'}
            className={`settings-tab-btn ${mode === 'invite' ? 'active' : ''}`}
            onClick={() => {
              setMode('invite');
              setFeedback(null);
            }}
            id="invite-tab-email-sms"
          >
            <Mail size={14} /> Email or Text Invite
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'username'}
            className={`settings-tab-btn ${mode === 'username' ? 'active' : ''}`}
            onClick={() => {
              setMode('username');
              setFeedback(null);
            }}
            id="invite-tab-username"
          >
            <UserPlus size={14} /> Already on YaPoo?
          </button>
        </div>

        {mode === 'invite' ? (
          <div>
            <p className="settings-row-sub" style={{ margin: '0 0 12px', lineHeight: 1.5 }}>
              Friends must be invited to join YaPoo! Messenger. Send them an invite link by{' '}
              <strong>email</strong> or <strong>text message</strong>—when they sign in, you&apos;ll
              get a quick prompt to confirm your Safety Code and finish locking your private chat.
            </p>

            {/* Channel Picker */}
            <div className="invite-channel-row">
              <button
                type="button"
                className={`invite-channel-btn ${channel === 'email' ? 'active' : ''}`}
                onClick={() => setChannel('email')}
                id="invite-channel-email"
              >
                <Mail size={15} /> Email
              </button>
              <button
                type="button"
                className={`invite-channel-btn ${channel === 'sms' ? 'active' : ''}`}
                onClick={() => setChannel('sms')}
                id="invite-channel-sms"
              >
                <MessageSquare size={15} /> Text Message
              </button>
              <button
                type="button"
                className={`invite-channel-btn ${channel === 'link' ? 'active' : ''}`}
                onClick={() => setChannel('link')}
                id="invite-channel-link"
              >
                <Link2 size={15} /> Copy Link
              </button>
            </div>

            <form onSubmit={handleCreateInviteSubmit}>
              <div className="field-group">
                <label className="field-label" htmlFor="invite-recipient-input">
                  {channel === 'email'
                    ? "Friend's Email Address (Optional)"
                    : channel === 'sms'
                      ? "Friend's Phone Number (Optional)"
                      : "Friend's Name (Optional reminder for you)"}
                </label>
                <input
                  id="invite-recipient-input"
                  className="field-input"
                  type={channel === 'email' ? 'email' : channel === 'sms' ? 'tel' : 'text'}
                  maxLength={80}
                  placeholder={
                    channel === 'email'
                      ? 'friend@example.com'
                      : channel === 'sms'
                        ? '+1 555-123-4567'
                        : 'e.g. Alex'
                  }
                  value={recipientInput}
                  onChange={(e) => setRecipientInput(e.target.value)}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div className="field-group">
                  <label className="field-label" htmlFor="invite-group-select">
                    Friend Group
                  </label>
                  <select
                    id="invite-group-select"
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
                  <label className="field-label" htmlFor="invite-note-input">
                    Short Note (Optional)
                  </label>
                  <input
                    id="invite-note-input"
                    className="field-input"
                    maxLength={140}
                    placeholder="Hey! Join me on YaPoo!"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </div>
              </div>

              <button
                type="submit"
                className="primary-btn"
                style={{ width: '100%' }}
                disabled={busy}
                id="create-invite-btn"
              >
                {channel === 'email' ? (
                  <>
                    <Mail size={15} /> {busy ? 'Creating Invite...' : 'Create Invite & Open Email'}
                  </>
                ) : channel === 'sms' ? (
                  <>
                    <MessageSquare size={15} />{' '}
                    {busy ? 'Creating Invite...' : 'Create Invite & Open Text Message'}
                  </>
                ) : (
                  <>
                    <Copy size={15} /> {busy ? 'Creating Invite...' : 'Create & Copy Invite Link'}
                  </>
                )}
              </button>
            </form>

            {createdInvite && (
              <div className="pq-status-card" style={{ marginTop: 12 }}>
                <div className="settings-row-title" style={{ color: 'var(--secure)' }}>
                  Invite Link Ready!
                </div>
                <p className="settings-row-sub" style={{ margin: '4px 0 8px', lineHeight: 1.45 }}>
                  Send this link to your friend. As soon as they sign in, YaPoo! will alert you to
                  confirm your Safety Code.
                </p>
                <div className="fingerprint-row" style={{ marginBottom: 8 }}>
                  <code
                    className="fingerprint-code"
                    style={{ fontSize: '0.74rem', wordBreak: 'break-all' }}
                  >
                    {createdInvite.url}
                  </code>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  <a
                    href={buildMailtoHref(
                      createdInvite.recipient,
                      myDisplayName,
                      createdInvite.messageText
                    )}
                    className="ghost-btn"
                    style={{ textDecoration: 'none' }}
                  >
                    <Mail size={13} /> Send Email
                  </a>
                  <a
                    href={buildSmsHref(createdInvite.recipient, createdInvite.messageText)}
                    className="ghost-btn"
                    style={{ textDecoration: 'none' }}
                  >
                    <MessageSquare size={13} /> Send Text
                  </a>
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={() => void copyText(createdInvite.code, createdInvite.url)}
                  >
                    {copiedId === createdInvite.code ? <Check size={13} /> : <Copy size={13} />}
                    {copiedId === createdInvite.code ? 'Copied!' : 'Copy Link'}
                  </button>
                  {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={() =>
                        void handleNativeShare(createdInvite.url, createdInvite.messageText)
                      }
                    >
                      <Share2 size={13} /> Share
                    </button>
                  )}
                </div>
              </div>
            )}

            {feedback && !createdInvite && (
              <p
                role="status"
                style={{
                  margin: '8px 0 0',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  color: feedback.ok ? 'var(--online)' : 'var(--buzz)',
                }}
              >
                {feedback.message}
              </p>
            )}

            {/* Active Sent Invites */}
            {activePending.length > 0 && (
              <div style={{ marginTop: 14 }}>
                <div className="field-label">Waiting for Friends to Join ({activePending.length})</div>
                <div className="directory-list" style={{ maxHeight: 160 }}>
                  {activePending.map((inv) => {
                    const url = buildInviteUrl(inv.code);
                    return (
                      <div key={inv.id} className="directory-row">
                        <div style={{ minWidth: 0 }}>
                          <div className="settings-row-title" style={{ fontSize: '0.8rem' }}>
                            {inv.recipientHint || `Invite ${inv.code.slice(0, 6)}`}
                          </div>
                          <div className="settings-row-sub">
                            Sent via {inv.channel === 'sms' ? 'Text Message' : inv.channel === 'email' ? 'Email' : 'Link'} · Code <code>{inv.code}</code>
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
                          <button
                            type="button"
                            className="ghost-btn"
                            style={{ padding: '5px 8px', fontSize: '0.72rem' }}
                            onClick={() => void copyText(inv.code, url)}
                          >
                            {copiedId === inv.code ? <Check size={12} /> : <Copy size={12} />}
                            {copiedId === inv.code ? 'Copied' : 'Copy'}
                          </button>
                          <button
                            type="button"
                            className="ghost-btn"
                            style={{ padding: '5px 8px', fontSize: '0.72rem', color: 'var(--buzz)' }}
                            onClick={() => void onRevokeInvite(inv.code)}
                            title="Cancel this invite"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div>
            <div className="fingerprint-box" style={{ marginBottom: 14 }}>
              <div className="field-label">Private — No Public User Directory</div>
              <p className="settings-row-sub" style={{ margin: '4px 0 8px', lineHeight: 1.45 }}>
                If your friend is already on YaPoo! Messenger, enter their exact{' '}
                <strong>@username</strong> below. You&apos;ll confirm a short Safety Code when they
                accept.
              </p>
              <div className="fingerprint-row">
                <span style={{ fontSize: '0.8rem' }}>
                  Your Username:{' '}
                  <code className="fingerprint-code" style={{ fontSize: '0.84rem' }}>
                    @{myHandle}
                  </code>
                </span>
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => void copyText('mine', `@${myHandle}`)}
                >
                  {copiedId === 'mine' ? <Check size={13} /> : <Copy size={13} />}
                  {copiedId === 'mine' ? 'Copied' : 'Copy'}
                </button>
              </div>
              {myFingerprint && (
                <div
                  style={{
                    marginTop: 6,
                    fontSize: '0.73rem',
                    color: 'var(--secure)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <ShieldCheck size={12} />
                  <span>
                    Your Safety Code: <code>{myFingerprint}</code>
                  </span>
                </div>
              )}
            </div>

            <form onSubmit={handleUsernameSubmit}>
              <div className="field-group">
                <label className="field-label" htmlFor="friend-handle-input">
                  Friend&apos;s Exact Username (@handle)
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
                  Friend Group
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
                  Optional Note
                </label>
                <input
                  id="friend-note-input"
                  className="field-input"
                  maxLength={140}
                  placeholder="Hey, it's me! Let's connect."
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
                  <Send size={14} /> {busy ? 'Sending...' : 'Send Friend Request'}
                </button>
              </div>
            </form>
          </div>
        )}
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


