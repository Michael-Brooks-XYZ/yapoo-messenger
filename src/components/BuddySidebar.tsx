import { useState } from 'react';
import {
  BellRing,
  ChevronDown,
  ChevronRight,
  LogIn,
  LogOut,
  MessageSquarePlus,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UserPlus,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  STATUS_META,
  formatShortTime,
  isProfileOnline,
  type BuddyEntry,
  type Conversation,
  type MobileTab,
  type PresenceStatus,
  type UserProfile,
} from '../types';
import { Avatar } from './Avatar';
import type { SettingsTab } from './SettingsModal';

interface BuddySidebarProps {
  isAuthenticated: boolean;
  isMobileLayout: boolean;
  mobileTab: MobileTab;
  myProfile: UserProfile | null;
  statusPulse: boolean;
  profilesMap: Map<string, UserProfile>;
  buddies: BuddyEntry[];
  rooms: Conversation[];
  dms: Conversation[];
  activeConversationId: string | null;
  unreadCounts: Record<string, number>;
  soundEnabled: boolean;
  animationsEnabled: boolean;
  myKeyFingerprint: string | null;
  onToggleSound: () => void;
  onToggleAnimations: (enabled: boolean) => void;
  onTestBuzz: () => void;
  onOpenSettings: (tab: SettingsTab) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onUpdateStatus: (status: PresenceStatus) => void;
  onUpdateStatusMessage: (msg: string) => void;
  onOpenConversation: (conversationId: string) => void;
  onStartDm: (targetProfile: UserProfile) => void;
  onRemoveBuddy: (buddyId: string) => void;
  onOpenAddBuddy: () => void;
  onOpenCreateRoom: () => void;
  onOpenEditProfile: () => void;
}

const PREVIEW_ROOMS = [
  { id: 'preview-lobby', icon: '💬', name: 'Lobby — General', topic: 'Hang out, say hello, and try a classic BUZZ!!' },
  { id: 'preview-nostalgia', icon: '📼', name: '90s & 2000s Nostalgia', topic: 'Throwback tunes, retro games, and classic IM vibes' },
  { id: 'preview-tech', icon: '🐳', name: 'Tech & Self-Hosting Lounge', topic: 'Containers, side projects, and late-night builds' },
];

export function BuddySidebar({
  isAuthenticated,
  isMobileLayout,
  mobileTab,
  myProfile,
  statusPulse,
  profilesMap,
  buddies,
  rooms,
  dms,
  activeConversationId,
  unreadCounts,
  soundEnabled,
  animationsEnabled,
  myKeyFingerprint,
  onToggleSound,
  onToggleAnimations,
  onTestBuzz,
  onOpenSettings,
  onSignIn,
  onSignOut,
  onUpdateStatus,
  onUpdateStatusMessage,
  onOpenConversation,
  onStartDm,
  onRemoveBuddy,
  onOpenAddBuddy,
  onOpenCreateRoom,
  onOpenEditProfile,
}: BuddySidebarProps) {
  const [search, setSearch] = useState('');
  const [statusDraft, setStatusDraft] = useState<string | null>(null);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    rooms: true,
    dms: true,
    online: true,
    offline: true,
    directory: false,
  });

  const toggleGroup = (key: string) => {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const q = search.trim().toLowerCase();

  const filteredRooms = rooms.filter(
    (r) => !q || r.name.toLowerCase().includes(q) || r.topic.toLowerCase().includes(q)
  );

  const enrichedBuddies = buddies
    .map((entry) => ({
      entry,
      profile: profilesMap.get(entry.contactUid) || null,
    }))
    .filter(({ entry, profile }) => {
      if (!profile) return false;
      if (!q) return true;
      const name = (entry.nickname || profile.displayName).toLowerCase();
      return (
        name.includes(q) ||
        profile.handle.toLowerCase().includes(q) ||
        entry.group.toLowerCase().includes(q)
      );
    });

  const onlineBuddies = enrichedBuddies.filter(({ profile }) => profile && isProfileOnline(profile));
  const offlineBuddies = enrichedBuddies.filter(({ profile }) => profile && !isProfileOnline(profile));

  const buddyUids = new Set(buddies.map((b) => b.contactUid));
  const otherMembers = Array.from(profilesMap.values())
    .filter((p) => p.uid !== myProfile?.uid && !buddyUids.has(p.uid))
    .filter(
      (p) =>
        !q ||
        p.displayName.toLowerCase().includes(q) ||
        p.handle.toLowerCase().includes(q)
    )
    .sort((a, b) => Number(isProfileOnline(b)) - Number(isProfileOnline(a)));

  const sortedDms = [...dms]
    .filter((dm) => {
      if (!q) return true;
      const otherUid = dm.participantIds.find((id) => id !== myProfile?.uid);
      const other = otherUid ? profilesMap.get(otherUid) : null;
      const label = (other?.displayName || dm.name).toLowerCase();
      return label.includes(q) || dm.lastMessageText.toLowerCase().includes(q);
    })
    .sort((a, b) => (b.lastMessageAt?.toMillis() || 0) - (a.lastMessageAt?.toMillis() || 0));

  const commitStatusMessage = () => {
    if (statusDraft === null || !myProfile) return;
    const trimmed = statusDraft.trim().slice(0, 140);
    setStatusDraft(null);
    if (trimmed !== myProfile.statusMessage) {
      onUpdateStatusMessage(trimmed);
    }
  };

  // Mobile "Me" Tab View
  if (isMobileLayout && mobileTab === 'profile') {
    return (
      <aside className="mobile-profile-pane" aria-label="My Profile & Settings">
        <div className="mobile-card">
          {isAuthenticated && myProfile ? (
            <>
              <div className="profile-row">
                <Avatar
                  name={myProfile.displayName}
                  photoURL={myProfile.photoURL}
                  status={myProfile.status}
                  showStatus
                  pulseStatus={statusPulse}
                />
                <div className="profile-meta">
                  <div className="profile-name">{myProfile.displayName}</div>
                  <div className="profile-handle">@{myProfile.handle}</div>
                </div>
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={onOpenEditProfile}
                  id="mobile-edit-profile-btn"
                >
                  <Pencil size={14} /> Edit
                </button>
              </div>
              <div className="field-group" style={{ marginTop: 14 }}>
                <label className="field-label" htmlFor="mobile-status-select">
                  Presence Status
                </label>
                <select
                  id="mobile-status-select"
                  className="field-input"
                  value={myProfile.status}
                  onChange={(e) => onUpdateStatus(e.target.value as PresenceStatus)}
                >
                  {(Object.keys(STATUS_META) as PresenceStatus[]).map((key) => (
                    <option key={key} value={key}>
                      {STATUS_META[key].label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field-group" style={{ marginBottom: 0 }}>
                <label className="field-label" htmlFor="mobile-status-msg">
                  Personal Status Message
                </label>
                <input
                  id="mobile-status-msg"
                  className="field-input"
                  maxLength={140}
                  placeholder="Listening to 2000s hits..."
                  value={statusDraft !== null ? statusDraft : myProfile.statusMessage}
                  onChange={(e) => setStatusDraft(e.target.value)}
                  onBlur={commitStatusMessage}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.currentTarget.blur();
                    }
                  }}
                />
              </div>
            </>
          ) : (
            <div style={{ textAlign: 'center', padding: '12px 4px' }}>
              <img src="/icon-192.png" alt="YaPoo Messenger" className="welcome-logo" style={{ width: 60, height: 60 }} />
              <h2 style={{ margin: '0 0 6px', fontSize: '1.05rem' }}>Sign in to YaPoo Messenger</h2>
              <p style={{ margin: '0 0 14px', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                Use your Google account to create your YaPoo ID, save buddies, and chat with post-quantum E2EE.
              </p>
              <button type="button" className="primary-btn" onClick={onSignIn} id="mobile-signin-btn">
                <LogIn size={16} /> Sign in with Google
              </button>
            </div>
          )}
        </div>

        <div className="mobile-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Sound Effects</div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                Customize chimes &amp; test BUZZ!!
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="ghost-btn" onClick={onToggleSound}>
                {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
                {soundEnabled ? 'On' : 'Muted'}
              </button>
              <button
                type="button"
                className="ghost-btn"
                onClick={() => onOpenSettings('sounds')}
                id="mobile-customize-sounds-btn"
              >
                <SlidersHorizontal size={14} /> Customize
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>UI Animations &amp; Shake</div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                Message pops, bounces &amp; BUZZ!! shake
              </div>
            </div>
            <button
              type="button"
              className="ghost-btn"
              onClick={() => onToggleAnimations(!animationsEnabled)}
              id="mobile-animations-toggle-btn"
            >
              <Sparkles size={14} />
              {animationsEnabled ? 'On' : 'Disabled'}
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="buzz-btn"
              style={{ flex: 1, justifyContent: 'center' }}
              onClick={onTestBuzz}
            >
              <BellRing size={14} /> Test BUZZ!!
            </button>
            <button
              type="button"
              className="ghost-btn"
              style={{ flex: 1, justifyContent: 'center' }}
              onClick={() => onOpenSettings('security')}
            >
              <ShieldCheck size={14} /> {myKeyFingerprint ? `PQ: ${myKeyFingerprint.slice(0, 9)}` : 'PQ Security'}
            </button>
          </div>

          {isAuthenticated && (
            <button
              type="button"
              className="ghost-btn"
              onClick={onSignOut}
              style={{ justifyContent: 'center', color: 'var(--buzz)', borderColor: '#fecaca' }}
            >
              <LogOut size={15} /> Sign Out
            </button>
          )}
        </div>
      </aside>
    );
  }

  const showRoomsSection = !isMobileLayout || mobileTab === 'rooms';
  const showDmsSection = !isMobileLayout || mobileTab === 'chats';
  const showBuddiesSection = !isMobileLayout || mobileTab === 'buddies';

  return (
    <aside className="sidebar" aria-label="Buddy List and Chat Rooms">
      {!isMobileLayout && (
        <div className="profile-card">
          {isAuthenticated && myProfile ? (
            <>
              <div className="profile-row">
                <Avatar
                  name={myProfile.displayName}
                  photoURL={myProfile.photoURL}
                  status={myProfile.status}
                  showStatus
                  pulseStatus={statusPulse}
                />
                <div className="profile-meta">
                  <div className="profile-name-row">
                    <span className="profile-name">{myProfile.displayName}</span>
                    <button
                      type="button"
                      className="group-add-btn"
                      onClick={onOpenEditProfile}
                      title="Edit profile and YaPoo ID"
                      id="desktop-edit-profile-btn"
                    >
                      <Pencil size={12} />
                    </button>
                  </div>
                  <div className="profile-handle">@{myProfile.handle}</div>
                </div>
              </div>
              <div className="status-controls">
                <select
                  aria-label="Presence status"
                  className="status-select"
                  value={myProfile.status}
                  onChange={(e) => onUpdateStatus(e.target.value as PresenceStatus)}
                  id="desktop-status-select"
                >
                  {(Object.keys(STATUS_META) as PresenceStatus[]).map((key) => (
                    <option key={key} value={key}>
                      {STATUS_META[key].label}
                    </option>
                  ))}
                </select>
                <input
                  aria-label="Personal status message"
                  className="status-msg-input"
                  maxLength={140}
                  placeholder="Set status message..."
                  value={statusDraft !== null ? statusDraft : myProfile.statusMessage}
                  onChange={(e) => setStatusDraft(e.target.value)}
                  onBlur={commitStatusMessage}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.currentTarget.blur();
                    }
                  }}
                />
              </div>
            </>
          ) : (
            <div className="profile-row" style={{ justifyContent: 'space-between' }}>
              <div>
                <div className="profile-name">Welcome, Guest</div>
                <div className="item-sub">Sign in with Google to chat</div>
              </div>
              <button
                type="button"
                className="primary-btn"
                onClick={onSignIn}
                style={{ padding: '7px 12px', fontSize: '0.78rem' }}
                id="sidebar-signin-btn"
              >
                <LogIn size={14} /> Sign In
              </button>
            </div>
          )}
        </div>
      )}

      <div className="sidebar-search-row">
        <label className="search-box" aria-label="Filter buddies and rooms">
          <Search size={14} color="var(--text-muted)" />
          <input
            type="text"
            placeholder={
              isMobileLayout && mobileTab === 'rooms'
                ? 'Search chat rooms...'
                : 'Search buddies & chats...'
            }
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            id="sidebar-search-input"
          />
        </label>
        <button
          type="button"
          className="icon-action-btn"
          title="Add Buddy"
          onClick={onOpenAddBuddy}
          id="open-add-buddy-btn"
        >
          <UserPlus size={16} />
        </button>
        <button
          type="button"
          className="icon-action-btn"
          title="Create Chat Room"
          onClick={onOpenCreateRoom}
          id="open-create-room-btn"
        >
          <MessageSquarePlus size={16} />
        </button>
      </div>

      <div className="sidebar-scroll">
        {/* Direct Messages / Recent Chats */}
        {showDmsSection && (
          <div className="group-block">
            <button
              type="button"
              className="group-header"
              onClick={() => toggleGroup('dms')}
            >
              <span className="group-header-left">
                {openGroups.dms ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                Direct Messages
                <span className="group-count">{sortedDms.length}</span>
              </span>
            </button>
            {openGroups.dms && (
              <div>
                {!isAuthenticated ? (
                  <div className="empty-group-hint">
                    Sign in with Google to start post-quantum encrypted 1-on-1 conversations.
                  </div>
                ) : sortedDms.length === 0 ? (
                  <div className="empty-group-hint">
                    No direct messages yet. Pick a buddy or member to say hi!
                  </div>
                ) : (
                  sortedDms.map((dm) => {
                    const otherUid = dm.participantIds.find((id) => id !== myProfile?.uid);
                    const other = otherUid ? profilesMap.get(otherUid) : null;
                    const displayName = other?.displayName || dm.name || 'Direct Chat';
                    const online = other ? isProfileOnline(other) : false;
                    const unread = unreadCounts[dm.id] || 0;
                    return (
                      <button
                        key={dm.id}
                        type="button"
                        className={`list-item ${activeConversationId === dm.id ? 'active' : ''}`}
                        onClick={() => onOpenConversation(dm.id)}
                      >
                        <Avatar
                          name={displayName}
                          photoURL={other?.photoURL}
                          status={other ? (online ? other.status : 'offline') : 'offline'}
                          showStatus
                          size="sm"
                        />
                        <div className="item-body">
                          <div className="item-top">
                            <span className="item-title">{displayName}</span>
                            <span className="item-time">{formatShortTime(dm.lastMessageAt)}</span>
                          </div>
                          <div className="item-sub">
                            {dm.lastMessageText || 'Post-quantum encrypted chat'}
                          </div>
                        </div>
                        {unread > 0 && <span className="unread-pill">{unread}</span>}
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}

        {/* Public Chat Rooms */}
        {showRoomsSection && (
          <div className="group-block">
            <div className="group-header">
              <button
                type="button"
                className="group-header-left"
                style={{ border: 'none', background: 'transparent', padding: 0 }}
                onClick={() => toggleGroup('rooms')}
              >
                {openGroups.rooms ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <span>Chat Rooms</span>
                <span className="group-count">
                  {isAuthenticated ? filteredRooms.length : PREVIEW_ROOMS.length}
                </span>
              </button>
              <button type="button" className="group-add-btn" onClick={onOpenCreateRoom}>
                <Plus size={12} /> New
              </button>
            </div>
            {openGroups.rooms && (
              <div>
                {!isAuthenticated ? (
                  PREVIEW_ROOMS.map((room) => (
                    <button
                      key={room.id}
                      type="button"
                      className="list-item"
                      onClick={onSignIn}
                    >
                      <span className="room-badge" aria-hidden="true">
                        {room.icon}
                      </span>
                      <div className="item-body">
                        <div className="item-top">
                          <span className="item-title">{room.name}</span>
                        </div>
                        <div className="item-sub">{room.topic}</div>
                      </div>
                    </button>
                  ))
                ) : filteredRooms.length === 0 ? (
                  <div className="empty-group-hint">No matching rooms. Create one!</div>
                ) : (
                  filteredRooms.map((room) => {
                    const unread = unreadCounts[room.id] || 0;
                    return (
                      <button
                        key={room.id}
                        type="button"
                        className={`list-item ${activeConversationId === room.id ? 'active' : ''}`}
                        onClick={() => onOpenConversation(room.id)}
                      >
                        <span className="room-badge" aria-hidden="true">
                          {room.icon || '💬'}
                        </span>
                        <div className="item-body">
                          <div className="item-top">
                            <span className="item-title">{room.name}</span>
                            {room.lastMessageAt && (
                              <span className="item-time">
                                {formatShortTime(room.lastMessageAt)}
                              </span>
                            )}
                          </div>
                          <div className="item-sub">
                            {room.lastMessageText
                              ? `${room.lastMessageSender}: ${room.lastMessageText}`
                              : room.topic || 'Public encrypted room'}
                          </div>
                        </div>
                        {unread > 0 && <span className="unread-pill">{unread}</span>}
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}

        {/* Buddies Online & Offline */}
        {showBuddiesSection && (
          <>
            <div className="group-block">
              <div className="group-header">
                <button
                  type="button"
                  className="group-header-left"
                  style={{ border: 'none', background: 'transparent', padding: 0 }}
                  onClick={() => toggleGroup('online')}
                >
                  {openGroups.online ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  <span>Online Buddies</span>
                  <span className="group-count">{onlineBuddies.length}</span>
                </button>
                <button type="button" className="group-add-btn" onClick={onOpenAddBuddy}>
                  <Plus size={12} /> Add
                </button>
              </div>
              {openGroups.online && (
                <div>
                  {onlineBuddies.length === 0 ? (
                    <div className="empty-group-hint">
                      {isAuthenticated
                        ? 'No buddies online right now. Add members from the directory!'
                        : 'Sign in with Google to build your classic Buddy List.'}
                    </div>
                  ) : (
                    onlineBuddies.map(({ entry, profile }) => {
                      if (!profile) return null;
                      return (
                        <div key={entry.id} className="list-item" style={{ paddingRight: 6 }}>
                          <button
                            type="button"
                            onClick={() => onStartDm(profile)}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 10,
                              flex: 1,
                              minWidth: 0,
                              border: 'none',
                              background: 'transparent',
                              textAlign: 'left',
                              padding: 0,
                            }}
                          >
                            <Avatar
                              name={entry.nickname || profile.displayName}
                              photoURL={profile.photoURL}
                              status={profile.status}
                              showStatus
                              size="sm"
                            />
                            <div className="item-body">
                              <div className="item-top">
                                <span className="item-title">
                                  {entry.nickname || profile.displayName}
                                </span>
                                <span className="item-time">{entry.group}</span>
                              </div>
                              <div className="item-sub">
                                {profile.statusMessage || STATUS_META[profile.status].label}
                              </div>
                            </div>
                          </button>
                          <button
                            type="button"
                            className="msg-delete-btn"
                            style={{ opacity: 0.65 }}
                            title="Remove buddy"
                            onClick={() => onRemoveBuddy(entry.id)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {offlineBuddies.length > 0 && (
              <div className="group-block">
                <button
                  type="button"
                  className="group-header"
                  onClick={() => toggleGroup('offline')}
                >
                  <span className="group-header-left">
                    {openGroups.offline ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    Offline Buddies
                    <span className="group-count">{offlineBuddies.length}</span>
                  </span>
                </button>
                {openGroups.offline && (
                  <div>
                    {offlineBuddies.map(({ entry, profile }) => {
                      if (!profile) return null;
                      return (
                        <div key={entry.id} className="list-item" style={{ paddingRight: 6, opacity: 0.78 }}>
                          <button
                            type="button"
                            onClick={() => onStartDm(profile)}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 10,
                              flex: 1,
                              minWidth: 0,
                              border: 'none',
                              background: 'transparent',
                              textAlign: 'left',
                              padding: 0,
                            }}
                          >
                            <Avatar
                              name={entry.nickname || profile.displayName}
                              photoURL={profile.photoURL}
                              status="offline"
                              showStatus
                              size="sm"
                            />
                            <div className="item-body">
                              <div className="item-top">
                                <span className="item-title">
                                  {entry.nickname || profile.displayName}
                                </span>
                                <span className="item-time">{entry.group}</span>
                              </div>
                              <div className="item-sub">Offline</div>
                            </div>
                          </button>
                          <button
                            type="button"
                            className="msg-delete-btn"
                            style={{ opacity: 0.6 }}
                            title="Remove buddy"
                            onClick={() => onRemoveBuddy(entry.id)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* YaPoo Directory */}
            {isAuthenticated && otherMembers.length > 0 && (
              <div className="group-block">
                <button
                  type="button"
                  className="group-header"
                  onClick={() => toggleGroup('directory')}
                >
                  <span className="group-header-left">
                    {openGroups.directory ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    YaPoo Directory
                    <span className="group-count">{otherMembers.length}</span>
                  </span>
                </button>
                {openGroups.directory && (
                  <div>
                    {otherMembers.map((member) => {
                      const online = isProfileOnline(member);
                      return (
                        <button
                          key={member.uid}
                          type="button"
                          className="list-item"
                          onClick={() => onStartDm(member)}
                        >
                          <Avatar
                            name={member.displayName}
                            photoURL={member.photoURL}
                            status={online ? member.status : 'offline'}
                            showStatus
                            size="sm"
                          />
                          <div className="item-body">
                            <div className="item-top">
                              <span className="item-title">{member.displayName}</span>
                            </div>
                            <div className="item-sub">
                              @{member.handle} · {online ? STATUS_META[member.status].shortLabel : 'Offline'}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
