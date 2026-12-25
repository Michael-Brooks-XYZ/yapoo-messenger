import { useState } from 'react';
import {
  Crown,
  LogOut,
  Save,
  Shield,
  ShieldCheck,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  canModerateRoom,
  isRoomAdmin,
  isRoomModerator,
  type AutoModAction,
  type AutoModConfig,
  type Conversation,
} from '../types';
import { normalizeAutoModConfig } from '../moderation/autoMod';
import type { FriendPickerItem } from './Modals';

interface RoomMemberView {
  uid: string;
  name: string;
  screenName: string;
  isMe: boolean;
  isFriend: boolean;
  isAdmin: boolean;
  isMod: boolean;
}

interface RoomSettingsModalProps {
  room: Conversation;
  myUid: string;
  members: RoomMemberView[];
  invitableFriends: FriendPickerItem[];
  onAddFriend: (roomId: string, friendUid: string) => Promise<void>;
  onRemoveMember: (roomId: string, targetUid: string) => Promise<void>;
  onLeaveRoom: (roomId: string) => Promise<void>;
  onToggleModerator: (roomId: string, targetUid: string, makeMod: boolean) => Promise<void>;
  onSaveDetailsAndAutoMod: (
    roomId: string,
    updates: { name?: string; topic?: string; autoMod?: AutoModConfig }
  ) => Promise<void>;
  onDeleteRoom: (roomId: string) => Promise<void>;
  onClose: () => void;
}

export function RoomSettingsModal({
  room,
  myUid,
  members,
  invitableFriends,
  onAddFriend,
  onRemoveMember,
  onLeaveRoom,
  onToggleModerator,
  onSaveDetailsAndAutoMod,
  onDeleteRoom,
  onClose,
}: RoomSettingsModalProps) {
  const amAdmin = isRoomAdmin(room, myUid);
  const amMod = isRoomModerator(room, myUid);
  const canModerate = canModerateRoom(room, myUid);

  const [tab, setTab] = useState<'members' | 'automod'>('members');
  const [roomName, setRoomName] = useState(room.name);
  const [roomTopic, setRoomTopic] = useState(room.topic || '');
  const [autoMod, setAutoMod] = useState<AutoModConfig>(() =>
    normalizeAutoModConfig(room.autoMod)
  );
  const [termsInput, setTermsInput] = useState(() =>
    normalizeAutoModConfig(room.autoMod).blockedTerms.join(', ')
  );
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleSaveDetails = async () => {
    if (!canModerate || saving) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      const payload: { name?: string; topic?: string; autoMod?: AutoModConfig } = {
        topic: roomTopic.trim().slice(0, 160),
      };
      if (amAdmin && roomName.trim()) {
        payload.name = roomName.trim().slice(0, 80);
      }
      await onSaveDetailsAndAutoMod(room.id, payload);
      setStatusMsg({ type: 'ok', text: 'Room details saved.' });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save room details.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAutoMod = async () => {
    if (!canModerate || saving) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      const parsedTerms = termsInput
        .split(',')
        .map((w) => w.trim().toLowerCase())
        .filter((w) => w.length >= 2 && w.length <= 40)
        .slice(0, 30);
      const cleanConfig = normalizeAutoModConfig({
        ...autoMod,
        blockedTerms: Array.from(new Set(parsedTerms)),
      });
      await onSaveDetailsAndAutoMod(room.id, { autoMod: cleanConfig });
      setAutoMod(cleanConfig);
      setStatusMsg({ type: 'ok', text: 'Room Auto-Moderation rules saved!' });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save Auto-Moderation settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Room Settings & Moderation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card settings-modal-card">
        <div className="modal-header">
          <h3 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>{room.icon}</span>
            <span>{room.name}</span>
          </h3>
          <button type="button" className="im-tab-close" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="settings-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'members'}
            className={`settings-tab-btn ${tab === 'members' ? 'active' : ''}`}
            onClick={() => {
              setTab('members');
              setStatusMsg(null);
            }}
          >
            <Users size={14} /> Members &amp; Roles ({members.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'automod'}
            className={`settings-tab-btn ${tab === 'automod' ? 'active' : ''}`}
            onClick={() => {
              setTab('automod');
              setStatusMsg(null);
            }}
          >
            <ShieldCheck size={14} /> Auto-Moderation
          </button>
        </div>

        {statusMsg && (
          <div
            className={`settings-status-banner ${statusMsg.type === 'ok' ? 'ok' : 'err'}`}
            style={{ marginBottom: 10 }}
          >
            {statusMsg.text}
          </div>
        )}

        {tab === 'members' && (
          <div className="settings-panel">
            {canModerate && (
              <div className="fingerprint-box">
                <div className="settings-row-title" style={{ marginBottom: 6 }}>
                  Room Info ({amAdmin ? 'Admin' : 'Moderator'})
                </div>
                {amAdmin && (
                  <div className="field-group" style={{ marginBottom: 8 }}>
                    <label className="field-label" htmlFor="edit-room-name">
                      Room Name
                    </label>
                    <input
                      id="edit-room-name"
                      className="field-input"
                      maxLength={80}
                      value={roomName}
                      onChange={(e) => setRoomName(e.target.value)}
                    />
                  </div>
                )}
                <div className="field-group" style={{ marginBottom: 8 }}>
                  <label className="field-label" htmlFor="edit-room-topic">
                    Room Topic
                  </label>
                  <input
                    id="edit-room-topic"
                    className="field-input"
                    maxLength={160}
                    value={roomTopic}
                    onChange={(e) => setRoomTopic(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  className="ghost-btn"
                  disabled={saving}
                  onClick={handleSaveDetails}
                >
                  <Save size={13} /> {saving ? 'Saving...' : 'Save Info'}
                </button>
              </div>
            )}

            <div className="fingerprint-box">
              <div className="settings-row-title" style={{ marginBottom: 4 }}>
                Room Members
              </div>
              <div className="settings-row-sub" style={{ marginBottom: 10 }}>
                Private friends-only room. Only the <strong>Admin</strong> can assign moderators or
                delete the room. Users must be friends to read each other&apos;s messages.
              </div>
              <div className="directory-list">
                {members.map((m) => {
                  const canKick =
                    !m.isMe && !m.isAdmin && (amAdmin || (amMod && !m.isMod));
                  return (
                    <div key={m.uid} className="directory-row" style={{ flexWrap: 'wrap', gap: 6 }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span className="item-title">
                            {m.name} {m.isMe ? '(You)' : ''}
                          </span>
                          {m.isAdmin && (
                            <span className="role-pill role-admin">
                              <Crown size={11} /> Admin
                            </span>
                          )}
                          {m.isMod && (
                            <span className="role-pill role-mod">
                              <Shield size={11} /> Mod
                            </span>
                          )}
                          {!m.isMe && !m.isFriend && (
                            <span className="role-pill role-locked">Not friends yet</span>
                          )}
                        </div>
                        {m.screenName && (
                          <span className="settings-row-sub">{m.screenName}</span>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {amAdmin && !m.isMe && !m.isAdmin && (
                          <button
                            type="button"
                            className="ghost-btn"
                            disabled={busyUid === m.uid}
                            onClick={async () => {
                              setBusyUid(m.uid);
                              setStatusMsg(null);
                              try {
                                await onToggleModerator(room.id, m.uid, !m.isMod);
                                setStatusMsg({
                                  type: 'ok',
                                  text: !m.isMod
                                    ? `${m.name} is now a room Moderator.`
                                    : `Removed Moderator role from ${m.name}.`,
                                });
                              } catch (err) {
                                setStatusMsg({
                                  type: 'err',
                                  text:
                                    err instanceof Error
                                      ? err.message
                                      : 'Could not update moderator role.',
                                });
                              } finally {
                                setBusyUid(null);
                              }
                            }}
                          >
                            <Shield size={13} /> {m.isMod ? 'Remove Mod' : 'Make Mod'}
                          </button>
                        )}
                        {canKick && (
                          <button
                            type="button"
                            className="ghost-btn"
                            style={{ color: 'var(--buzz)' }}
                            disabled={busyUid === m.uid}
                            onClick={async () => {
                              setBusyUid(m.uid);
                              setStatusMsg(null);
                              try {
                                await onRemoveMember(room.id, m.uid);
                                setStatusMsg({
                                  type: 'ok',
                                  text: `Removed ${m.name} from the room.`,
                                });
                              } catch (err) {
                                setStatusMsg({
                                  type: 'err',
                                  text:
                                    err instanceof Error
                                      ? err.message
                                      : 'Could not remove member.',
                                });
                              } finally {
                                setBusyUid(null);
                              }
                            }}
                          >
                            <UserMinus size={13} /> Remove
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {canModerate && (
              <div className="fingerprint-box">
                <div className="settings-row-title" style={{ marginBottom: 4 }}>
                  Add Friends to Room
                </div>
                {invitableFriends.length === 0 ? (
                  <div className="settings-row-sub">
                    All of your accepted friends are already in this chatroom.
                  </div>
                ) : (
                  <div className="directory-list">
                    {invitableFriends.map((f) => (
                      <div key={f.uid} className="directory-row">
                        <div>
                          <div className="item-title">{f.name}</div>
                          {f.screenName && <div className="settings-row-sub">{f.screenName}</div>}
                        </div>
                        <button
                          type="button"
                          className="primary-btn"
                          style={{ padding: '5px 10px', fontSize: '0.76rem' }}
                          disabled={busyUid === f.uid}
                          onClick={async () => {
                            setBusyUid(f.uid);
                            setStatusMsg(null);
                            try {
                              await onAddFriend(room.id, f.uid);
                              setStatusMsg({
                                type: 'ok',
                                text: `Added ${f.name} to ${room.name}!`,
                              });
                            } catch (err) {
                              setStatusMsg({
                                type: 'err',
                                text:
                                  err instanceof Error
                                    ? err.message
                                    : 'Could not add friend to room.',
                              });
                            } finally {
                              setBusyUid(null);
                            }
                          }}
                        >
                          <UserPlus size={13} /> Add
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="fingerprint-box" style={{ borderColor: 'rgba(220, 38, 38, 0.25)' }}>
              {amAdmin ? (
                <>
                  <div className="settings-row-title" style={{ color: 'var(--buzz)' }}>
                    Admin Room Controls
                  </div>
                  <div className="settings-row-sub" style={{ marginBottom: 8 }}>
                    Only you (the Room Admin) can permanently delete this chatroom.
                  </div>
                  {!confirmDelete ? (
                    <button
                      type="button"
                      className="ghost-btn"
                      style={{ color: 'var(--buzz)', borderColor: 'rgba(220, 38, 38, 0.4)' }}
                      onClick={() => setConfirmDelete(true)}
                    >
                      <Trash2 size={14} /> Delete Chatroom
                    </button>
                  ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                      <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--buzz)' }}>
                        Delete &ldquo;{room.name}&rdquo; permanently?
                      </span>
                      <button
                        type="button"
                        className="primary-btn"
                        style={{ background: '#dc2626' }}
                        onClick={async () => {
                          await onDeleteRoom(room.id);
                          onClose();
                        }}
                      >
                        Yes, Delete Room
                      </button>
                      <button
                        type="button"
                        className="ghost-btn"
                        onClick={() => setConfirmDelete(false)}
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="settings-row-sub" style={{ marginBottom: 8 }}>
                    Only the Room Admin can delete this chatroom. You can leave at any time.
                  </div>
                  <button
                    type="button"
                    className="ghost-btn"
                    style={{ color: 'var(--buzz)' }}
                    onClick={async () => {
                      await onLeaveRoom(room.id);
                      onClose();
                    }}
                  >
                    <LogOut size={14} /> Leave Chatroom
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {tab === 'automod' && (
          <div className="settings-panel">
            <div className="fingerprint-box">
              <div className="settings-card-row" style={{ marginBottom: 6 }}>
                <div>
                  <div className="settings-row-title">Room Auto-Moderation (Context &amp; Content)</div>
                  <div className="settings-row-sub">
                    Runs 100% locally on each member&apos;s device after decryption — zero server
                    logging, preserving full end-to-end encryption.
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoMod.enabled}
                  disabled={!canModerate}
                  className={`toggle-pill ${autoMod.enabled ? 'on' : ''}`}
                  onClick={() => {
                    if (!canModerate) return;
                    setAutoMod((prev) => ({ ...prev, enabled: !prev.enabled }));
                  }}
                >
                  <span className="toggle-knob" />
                </button>
              </div>

              {!canModerate && (
                <div className="settings-row-sub" style={{ marginBottom: 8 }}>
                  Only the Room Admin or a Moderator can change room Auto-Moderation rules. You can
                  always configure your own Personal Auto-Moderation under Settings → Privacy.
                </div>
              )}

              {autoMod.enabled && (
                <div className="automod-controls-body">
                  <div className="field-label" style={{ marginBottom: 4 }}>
                    Action when triggered:
                  </div>
                  <div className="mute-scope-chips" style={{ marginBottom: 10 }}>
                    {(
                      [
                        { id: 'warn', label: 'Warn' },
                        { id: 'hide', label: 'Hide behind shield' },
                        { id: 'block', label: 'Block sending' },
                      ] as { id: AutoModAction; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={!canModerate}
                        className={`mute-chip ${autoMod.action === opt.id ? 'active' : ''}`}
                        onClick={() => setAutoMod((prev) => ({ ...prev, action: opt.id }))}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="automod-check-grid">
                    <label className="automod-check-row">
                      <input
                        type="checkbox"
                        disabled={!canModerate}
                        checked={autoMod.filterProfanity}
                        onChange={(e) =>
                          setAutoMod((prev) => ({ ...prev, filterProfanity: e.target.checked }))
                        }
                      />
                      <span>Content: Profanity &amp; abusive language</span>
                    </label>
                    <label className="automod-check-row">
                      <input
                        type="checkbox"
                        disabled={!canModerate}
                        checked={autoMod.filterScams}
                        onChange={(e) =>
                          setAutoMod((prev) => ({ ...prev, filterScams: e.target.checked }))
                        }
                      />
                      <span>Content: Scams &amp; phishing links</span>
                    </label>
                    <label className="automod-check-row">
                      <input
                        type="checkbox"
                        disabled={!canModerate}
                        checked={autoMod.filterSpam}
                        onChange={(e) =>
                          setAutoMod((prev) => ({ ...prev, filterSpam: e.target.checked }))
                        }
                      />
                      <span>Content: Spam, ALL-CAPS shouting &amp; link floods</span>
                    </label>
                    <label className="automod-check-row">
                      <input
                        type="checkbox"
                        disabled={!canModerate}
                        checked={autoMod.filterSensitiveInfo}
                        onChange={(e) =>
                          setAutoMod((prev) => ({
                            ...prev,
                            filterSensitiveInfo: e.target.checked,
                          }))
                        }
                      />
                      <span>Content: Sensitive personal / payment numbers</span>
                    </label>
                    <label className="automod-check-row">
                      <input
                        type="checkbox"
                        disabled={!canModerate}
                        checked={autoMod.contextEscalation}
                        onChange={(e) =>
                          setAutoMod((prev) => ({
                            ...prev,
                            contextEscalation: e.target.checked,
                          }))
                        }
                      />
                      <span>Context: Rapid flooding, repeat spam &amp; heated escalation</span>
                    </label>
                  </div>

                  <div style={{ marginTop: 8 }}>
                    <label className="field-label" htmlFor="room-automod-terms">
                      Custom blocked words or phrases (comma-separated)
                    </label>
                    <input
                      id="room-automod-terms"
                      className="field-input"
                      disabled={!canModerate}
                      placeholder="e.g. spoilers, crypto, giveaway"
                      value={termsInput}
                      onChange={(e) => setTermsInput(e.target.value)}
                    />
                  </div>
                </div>
              )}

              {canModerate && (
                <div className="modal-actions" style={{ marginTop: 12 }}>
                  <button
                    type="button"
                    className="primary-btn"
                    disabled={saving}
                    onClick={handleSaveAutoMod}
                  >
                    <Save size={14} /> {saving ? 'Saving...' : 'Save Auto-Moderation'}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
