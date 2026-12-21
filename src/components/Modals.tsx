import { useState } from 'react';
import { MessageCircle, UserPlus, X } from 'lucide-react';
import { STATUS_META, isProfileOnline, type UserProfile } from '../types';
import { Avatar } from './Avatar';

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
          <h3 className="modal-title">Create Public Chat Room</h3>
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

interface AddBuddyModalProps {
  myUid: string;
  existingBuddyUids: Set<string>;
  allProfiles: UserProfile[];
  onClose: () => void;
  onAddBuddy: (profile: UserProfile, group: string, nickname: string) => Promise<void>;
  onStartDm: (profile: UserProfile) => void;
}

export function AddBuddyModal({
  myUid,
  existingBuddyUids,
  allProfiles,
  onClose,
  onAddBuddy,
  onStartDm,
}: AddBuddyModalProps) {
  const [queryText, setQueryText] = useState('');
  const [group, setGroup] = useState('Friends');
  const [nickname, setNickname] = useState('');
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const q = queryText.trim().toLowerCase();
  const candidates = allProfiles
    .filter((p) => p.uid !== myUid)
    .filter(
      (p) =>
        !q ||
        p.displayName.toLowerCase().includes(q) ||
        p.handle.toLowerCase().includes(q)
    );

  const handleAdd = async (profile: UserProfile) => {
    setBusyUid(profile.uid);
    try {
      await onAddBuddy(profile, group, nickname.trim());
      setNickname('');
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Add Buddy">
      <div className="modal-card">
        <div className="modal-header">
          <h3 className="modal-title">Add a Buddy</h3>
          <button type="button" className="im-tab-close" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="buddy-search-input">
            Find by Name or YaPoo ID (@handle)
          </label>
          <input
            id="buddy-search-input"
            className="field-input"
            placeholder="Search YaPoo members..."
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div className="field-group">
            <label className="field-label" htmlFor="buddy-group-select">
              Buddy Group
            </label>
            <select
              id="buddy-group-select"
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
            <label className="field-label" htmlFor="buddy-nick-input">
              Optional Nickname
            </label>
            <input
              id="buddy-nick-input"
              className="field-input"
              maxLength={60}
              placeholder="Alias"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
            />
          </div>
        </div>

        <div className="directory-list">
          {candidates.length === 0 ? (
            <div className="empty-group-hint" style={{ textAlign: 'center', padding: '18px 8px' }}>
              No other YaPoo members found yet. Share the app URL with friends so they can sign in with Google and appear here!
            </div>
          ) : (
            candidates.map((member) => {
              const alreadyAdded = existingBuddyUids.has(member.uid);
              const online = isProfileOnline(member);
              return (
                <div key={member.uid} className="directory-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                    <Avatar
                      name={member.displayName}
                      photoURL={member.photoURL}
                      status={online ? member.status : 'offline'}
                      showStatus
                      size="sm"
                    />
                    <div style={{ minWidth: 0 }}>
                      <div className="item-title">{member.displayName}</div>
                      <div className="item-sub">
                        @{member.handle} · {online ? STATUS_META[member.status].shortLabel : 'Offline'}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={() => {
                        onStartDm(member);
                        onClose();
                      }}
                      title="Send Direct Message"
                    >
                      <MessageCircle size={14} />
                    </button>
                    <button
                      type="button"
                      className="primary-btn"
                      style={{ padding: '6px 10px', fontSize: '0.76rem' }}
                      disabled={alreadyAdded || busyUid === member.uid}
                      onClick={() => handleAdd(member)}
                    >
                      <UserPlus size={13} />
                      {alreadyAdded ? 'Added' : busyUid === member.uid ? '...' : 'Add'}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="modal-actions">
          <button type="button" className="ghost-btn" onClick={onClose}>
            Done
          </button>
        </div>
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
              YaPoo ID (@handle)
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
