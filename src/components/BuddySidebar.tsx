import { useState } from 'react';
import {
  Ban,
  Bell,
  BellOff,
  BellRing,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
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
  UserX,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  AWAY_MESSAGE_PRESETS,
  STATUS_META,
  formatShortTime,
  isAwayStatus,
  isProfileOnline,
  resolveFriendDisplay,
  type BuddyEntry,
  type Conversation,
  type FriendRequest,
  type MobileTab,
  type MuteScope,
  type PresenceStatus,
  type UserProfile,
} from '../types';
import { Avatar } from './Avatar';
import type { SettingsTab } from './SettingsModal';

interface BuddySidebarProps {
  isMobileLayout: boolean;
  mobileTab: MobileTab;
  myProfile: UserProfile | null;
  statusPulse: boolean;
  profilesMap: Map<string, UserProfile>;
  buddies: BuddyEntry[];
  incomingRequests: FriendRequest[];
  outgoingRequests: FriendRequest[];
  muteScopesMap: Map<string, MuteScope>;
  blockedUids: Set<string>;
  rooms: Conversation[];
  dms: Conversation[];
  activeConversationId: string | null;
  unreadCounts: Record<string, number>;
  soundEnabled: boolean;
  pushEnabled: boolean;
  animationsEnabled: boolean;
  showInstallApp: boolean;
  myKeyFingerprint: string | null;
  onToggleSound: () => void;
  onToggleAnimations: (enabled: boolean) => void;
  onTestBuzz: () => void;
  onOpenSettings: (tab: SettingsTab) => void;
  onOpenInstallApp: () => void;
  onSignOut: () => void;
  onUpdateStatus: (status: PresenceStatus) => void;
  onUpdateStatusMessage: (msg: string) => void;
  onOpenConversation: (conversationId: string) => void;
  onStartDm: (targetProfile: UserProfile) => void;
  onReviewFriendRequest: (req: FriendRequest) => void;
  onCancelOutgoingRequest: (req: FriendRequest) => void;
  onEditFriend: (entry: BuddyEntry, profile: UserProfile | null) => void;
  onSetMuteScope: (targetUid: string, targetName: string, scope: MuteScope | null) => void;
  onBlockUser: (targetUid: string, targetName: string) => void;
  onRemoveBuddy: (buddyId: string) => void;
  onOpenSendFriendRequest: () => void;
  onOpenStartDm: () => void;
  onOpenCreateRoom: () => void;
  onOpenEditProfile: () => void;
}

export function BuddySidebar({
  isMobileLayout,
  mobileTab,
  myProfile,
  statusPulse,
  profilesMap,
  buddies,
  incomingRequests,
  outgoingRequests,
  muteScopesMap,
  blockedUids,
  rooms,
  dms,
  activeConversationId,
  unreadCounts,
  soundEnabled,
  pushEnabled,
  animationsEnabled,
  showInstallApp,
  myKeyFingerprint,
  onToggleSound,
  onToggleAnimations,
  onTestBuzz,
  onOpenSettings,
  onOpenInstallApp,
  onSignOut,
  onUpdateStatus,
  onUpdateStatusMessage,
  onOpenConversation,
  onStartDm,
  onReviewFriendRequest,
  onCancelOutgoingRequest,
  onEditFriend,
  onSetMuteScope,
  onBlockUser,
  onRemoveBuddy,
  onOpenSendFriendRequest,
  onOpenStartDm,
  onOpenCreateRoom,
  onOpenEditProfile,
}: BuddySidebarProps) {
  const [search, setSearch] = useState('');
  const [statusDraft, setStatusDraft] = useState<string | null>(null);
  const [copiedHandle, setCopiedHandle] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    requests: true,
    rooms: true,
    dms: true,
    online: true,
    offline: true,
  });

  const toggleGroup = (key: string) => {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleCopyMyHandle = async () => {
    if (!myProfile?.handle) return;
    try {
      await navigator.clipboard.writeText(`@${myProfile.handle}`);
      setCopiedHandle(true);
      window.setTimeout(() => setCopiedHandle(false), 1600);
    } catch {
      // ignore
    }
  };

  const q = search.trim().toLowerCase();
  const buddiesByContactUid = new Map(buddies.map((b) => [b.contactUid, b]));

  const filteredRooms = rooms.filter(
    (r) => !q || r.name.toLowerCase().includes(q) || r.topic.toLowerCase().includes(q)
  );

  const enrichedBuddies = buddies
    .filter((entry) => !blockedUids.has(entry.contactUid))
    .map((entry) => ({
      entry,
      profile: profilesMap.get(entry.contactUid) || null,
    }))
    .filter(({ entry, profile }) => {
      if (!q) return true;
      const info = resolveFriendDisplay(entry, profile);
      return (
        info.primaryName.toLowerCase().includes(q) ||
        info.realName.toLowerCase().includes(q) ||
        info.screenName.toLowerCase().includes(q) ||
        entry.group.toLowerCase().includes(q)
      );
    });

  const onlineBuddies = enrichedBuddies.filter(
    ({ profile }) => profile && isProfileOnline(profile)
  );
  const offlineBuddies = enrichedBuddies.filter(
    ({ profile }) => !profile || !isProfileOnline(profile)
  );

  const sortedDms = [...dms]
    .filter((dm) => {
      const otherUid = dm.participantIds.find((id) => id !== myProfile?.uid);
      if (otherUid && blockedUids.has(otherUid)) return false;
      if (!q) return true;
      const other = otherUid ? profilesMap.get(otherUid) : null;
      const buddy = otherUid ? buddiesByContactUid.get(otherUid) : null;
      const info = resolveFriendDisplay(
        buddy,
        other,
        dm.ownerId === myProfile?.uid ? dm.name : undefined
      );
      return (
        info.primaryName.toLowerCase().includes(q) ||
        info.realName.toLowerCase().includes(q) ||
        info.screenName.toLowerCase().includes(q)
      );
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
        {myProfile && (
          <div className="mobile-card">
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
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span className="profile-handle">@{myProfile.handle}</span>
                  <button
                    type="button"
                    className="group-add-btn"
                    onClick={handleCopyMyHandle}
                    title="Copy your YaPoo ID"
                  >
                    {copiedHandle ? <Check size={11} /> : <Copy size={11} />}
                  </button>
                </div>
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
                {isAwayStatus(myProfile.status)
                  ? 'Away Message (auto-replies to friends)'
                  : 'Status Message'}
              </label>
              <input
                id="mobile-status-msg"
                className="field-input"
                maxLength={140}
                placeholder={
                  isAwayStatus(myProfile.status)
                    ? "Busy right now — I'll reply soon!"
                    : 'Set a status message...'
                }
                value={statusDraft !== null ? statusDraft : myProfile.statusMessage}
                onChange={(e) => setStatusDraft(e.target.value)}
                onBlur={commitStatusMessage}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
              />
              {isAwayStatus(myProfile.status) && (
                <div className="away-preset-row">
                  {AWAY_MESSAGE_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      className="away-preset-chip"
                      onClick={() => {
                        setStatusDraft(null);
                        onUpdateStatusMessage(preset.text);
                      }}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        <div className="mobile-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {showInstallApp && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Install YaPoo! App</div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  Add to Home Screen for full-screen &amp; push alerts
                </div>
              </div>
              <button
                type="button"
                className="primary-btn"
                style={{ padding: '6px 12px', fontSize: '0.76rem' }}
                onClick={onOpenInstallApp}
                id="mobile-install-pwa-btn"
              >
                <Download size={13} /> Install
              </button>
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Push &amp; Lock-Screen Alerts</div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                {pushEnabled ? 'Push alerts & buzz vibration active' : 'Enable lock-screen alerts & vibration'}
              </div>
            </div>
            <button
              type="button"
              className="ghost-btn"
              onClick={() => onOpenSettings('notifications')}
              id="mobile-push-settings-btn"
            >
              <Bell size={14} /> {pushEnabled ? 'Manage' : 'Enable'}
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Sounds &amp; Custom MP3s</div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                Upload MP3s &amp; customize action sounds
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
                <SlidersHorizontal size={14} /> Edit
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
              onClick={() => onOpenSettings('privacy')}
            >
              <UserX size={14} /> Muted / Blocked
            </button>
          </div>

          <button
            type="button"
            className="ghost-btn"
            style={{ justifyContent: 'center' }}
            onClick={() => onOpenSettings('security')}
          >
            <ShieldCheck size={14} />{' '}
            {myKeyFingerprint ? `Safety Code: ${myKeyFingerprint}` : 'Safety Code & Security'}
          </button>

          <button
            type="button"
            className="ghost-btn"
            onClick={onSignOut}
            style={{ justifyContent: 'center', color: 'var(--buzz)', borderColor: '#fecaca' }}
          >
            <LogOut size={15} /> Sign Out
          </button>
        </div>
      </aside>
    );
  }

  const showRoomsSection = !isMobileLayout || mobileTab === 'rooms';
  const showDmsSection = !isMobileLayout || mobileTab === 'chats';
  const showBuddiesSection = !isMobileLayout || mobileTab === 'buddies';
  const totalRequests = incomingRequests.length + outgoingRequests.length;

  const renderBuddyRow = (
    entry: BuddyEntry,
    profile: UserProfile | null,
    isOnline: boolean
  ) => {
    const info = resolveFriendDisplay(entry, profile);
    const label = info.primaryName;
    const muteScope = muteScopesMap.get(entry.contactUid) || null;
    const isMuted = Boolean(muteScope);
    const fallbackProfile: UserProfile = profile || {
      uid: entry.contactUid,
      displayName: label,
      handle: 'friend',
      photoURL: '',
      status: 'offline',
      statusMessage: '',
      lastSeenAt: null,
      createdAt: null,
    };
    const subStatus =
      isOnline && profile
        ? profile.statusMessage || STATUS_META[profile.status].label
        : 'Offline';
    const subLine = info.screenName ? `${info.screenName} · ${subStatus}` : subStatus;

    return (
      <div
        key={entry.id}
        className="list-item"
        style={{ paddingRight: isMobileLayout ? 10 : 6, opacity: isOnline ? 1 : 0.8 }}
      >
        <button
          type="button"
          onClick={() => onStartDm(fallbackProfile)}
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
            name={label}
            photoURL={profile?.photoURL}
            status={isOnline && profile ? profile.status : 'offline'}
            showStatus
            size="sm"
          />
          <div className="item-body">
            <div className="item-top">
              <span
                className="item-title"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                <span>{label}</span>
                {entry.verifiedE2ee && (
                  <span title="Verified private friend">
                    <ShieldCheck size={12} color="var(--secure)" />
                  </span>
                )}
                {isMuted && (
                  <span
                    title={
                      muteScope === 'chat'
                        ? 'Chat alerts muted'
                        : muteScope === 'webcam'
                          ? 'Video calls muted'
                          : 'All alerts muted'
                    }
                  >
                    <BellOff size={11} color="var(--text-muted)" />
                  </span>
                )}
              </span>
              <span className="item-time">{entry.group}</span>
            </div>
            <div className="item-sub">{subLine}</div>
          </div>
        </button>

        {!isMobileLayout && (
          <div className="row-quick-actions">
            <button
              type="button"
              className="row-mini-btn"
              title="Edit nickname / group"
              onClick={() => onEditFriend(entry, profile)}
            >
              <Pencil size={12} />
            </button>
            <button
              type="button"
              className="row-mini-btn"
              title={isMuted ? 'Unmute alerts' : 'Mute all alerts'}
              onClick={() => onSetMuteScope(entry.contactUid, label, isMuted ? null : 'all')}
            >
              <BellOff size={12} color={isMuted ? 'var(--brand)' : undefined} />
            </button>
            <button
              type="button"
              className="row-mini-btn danger"
              title="Block person"
              onClick={() => onBlockUser(entry.contactUid, label)}
            >
              <Ban size={12} />
            </button>
            <button
              type="button"
              className="row-mini-btn danger"
              title="Remove friend"
              onClick={() => onRemoveBuddy(entry.id)}
            >
              <Trash2 size={12} />
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <aside className="sidebar" aria-label="Friends and Chat Rooms">
      {!isMobileLayout && myProfile && (
        <div className="profile-card">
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
              <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <span className="profile-handle">@{myProfile.handle}</span>
                <button
                  type="button"
                  className="group-add-btn"
                  onClick={handleCopyMyHandle}
                  title="Copy your private @handle to share with friends"
                  style={{ padding: '1px 4px' }}
                >
                  {copiedHandle ? <Check size={11} /> : <Copy size={11} />}
                </button>
              </div>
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
              aria-label={isAwayStatus(myProfile.status) ? 'Away message' : 'Personal status message'}
              className="status-msg-input"
              maxLength={140}
              placeholder={
                isAwayStatus(myProfile.status)
                  ? 'Away message (auto-replies)...'
                  : 'Set status message...'
              }
              value={statusDraft !== null ? statusDraft : myProfile.statusMessage}
              onChange={(e) => setStatusDraft(e.target.value)}
              onBlur={commitStatusMessage}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
            />
          </div>
          {isAwayStatus(myProfile.status) && (
            <div className="away-preset-row" style={{ marginTop: 7 }}>
              {AWAY_MESSAGE_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className="away-preset-chip"
                  onClick={() => {
                    setStatusDraft(null);
                    onUpdateStatusMessage(preset.text);
                  }}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="sidebar-search-row">
        <label className="search-box" aria-label="Filter your friends and rooms">
          <Search size={14} color="var(--text-muted)" />
          <input
            type="text"
            placeholder={
              isMobileLayout && mobileTab === 'rooms'
                ? 'Filter chat rooms...'
                : 'Filter your friends & chats...'
            }
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            id="sidebar-search-input"
          />
        </label>
        <button
          type="button"
          className="icon-action-btn"
          title="Invite or Add a Friend"
          onClick={onOpenSendFriendRequest}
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
        {/* Pending Friend Requests (Incoming & Outgoing) */}
        {showBuddiesSection && totalRequests > 0 && (
          <div className="group-block">
            <button
              type="button"
              className="group-header"
              onClick={() => toggleGroup('requests')}
            >
              <span className="group-header-left">
                {openGroups.requests ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <span>Friend Requests</span>
                <span
                  className="group-count"
                  style={
                    incomingRequests.length > 0
                      ? { background: 'var(--brand)', color: '#fff' }
                      : undefined
                  }
                >
                  {totalRequests}
                </span>
              </span>
            </button>
            {openGroups.requests && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '2px 4px' }}>
                {incomingRequests.map((req) => (
                  <div key={req.id} className="friend-req-card">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                      <Avatar name={req.fromDisplayName} photoURL={req.fromPhotoURL} size="sm" />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="item-title">{req.fromDisplayName}</div>
                        <div className="item-sub">
                          {req.note?.toLowerCase().includes('invite')
                            ? 'Joined from your invite — confirm to chat!'
                            : `@${req.fromHandle} wants to connect`}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="primary-btn"
                      style={{ width: '100%', padding: '7px 10px', fontSize: '0.78rem', marginTop: 7 }}
                      onClick={() => onReviewFriendRequest(req)}
                      id={`review-request-${req.fromUid}`}
                    >
                      <ShieldCheck size={14} /> Confirm &amp; Connect
                    </button>
                  </div>
                ))}

                {outgoingRequests.map((req) => (
                  <div key={req.id} className="friend-req-card outgoing">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <div style={{ minWidth: 0 }}>
                        <div className="item-title" style={{ fontSize: '0.78rem' }}>
                          Waiting for Confirmation
                        </div>
                        <div className="item-sub">Your friend will confirm your Safety Code to start chatting</div>
                      </div>
                      <button
                        type="button"
                        className="ghost-btn"
                        style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                        onClick={() => onCancelOutgoingRequest(req)}
                        title="Cancel request"
                      >
                        <X size={12} /> Cancel
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Direct Messages */}
        {showDmsSection && (
          <div className="group-block">
            <div className="group-header">
              <button
                type="button"
                className="group-header-left"
                style={{ border: 'none', background: 'transparent', padding: 0 }}
                onClick={() => toggleGroup('dms')}
              >
                {openGroups.dms ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <span>Direct Messages</span>
                <span className="group-count">{sortedDms.length}</span>
              </button>
              <button
                type="button"
                className="group-add-btn"
                onClick={onOpenStartDm}
                title="Start a new message"
                id="sidebar-new-dm-btn"
              >
                <Plus size={12} /> New
              </button>
            </div>
            {openGroups.dms && (
              <div>
                {sortedDms.length === 0 ? (
                  <div className="empty-group-hint">
                    No messages yet. Invite a friend by email or text, or tap <strong>+ New</strong>.
                  </div>
                ) : (
                  sortedDms.map((dm) => {
                    const otherUid = dm.participantIds.find((id) => id !== myProfile?.uid);
                    const other = otherUid ? profilesMap.get(otherUid) : null;
                    const buddy = otherUid ? buddiesByContactUid.get(otherUid) : null;
                    const info = resolveFriendDisplay(
                      buddy,
                      other,
                      dm.ownerId === myProfile?.uid ? dm.name : undefined
                    );
                    const displayName = info.primaryName;
                    const online = other ? isProfileOnline(other) : false;
                    const unread = unreadCounts[dm.id] || 0;
                    const isMuted = otherUid ? muteScopesMap.has(otherUid) : false;
                    const previewLine =
                      dm.lastMessageText || 'Private chat';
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
                            <span
                              className="item-title"
                              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                            >
                              <span>{displayName}</span>
                              {!buddy && (
                                <span
                                  className="dm-stranger-pill"
                                  title="Not on your Friends List yet — open chat to add"
                                >
                                  New
                                </span>
                              )}
                              {isMuted && <BellOff size={11} color="var(--text-muted)" />}
                            </span>
                            <span className="item-time">{formatShortTime(dm.lastMessageAt)}</span>
                          </div>
                          <div className="item-sub">{previewLine}</div>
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

        {/* Private Friend Chat Rooms (No Public Rooms) */}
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
                <span>Friend Rooms</span>
                <span className="group-count">{filteredRooms.length}</span>
              </button>
              <button type="button" className="group-add-btn" onClick={onOpenCreateRoom}>
                <Plus size={12} /> New
              </button>
            </div>
            {openGroups.rooms && (
              <div>
                {filteredRooms.length === 0 ? (
                  <div className="empty-group-hint">
                    Private rooms between friends only. Tap <strong>+ New</strong> to start one!
                  </div>
                ) : (
                  filteredRooms.map((room) => {
                    const unread = unreadCounts[room.id] || 0;
                    const isAdmin = myProfile?.uid && room.ownerId === myProfile.uid;
                    const isMod =
                      myProfile?.uid &&
                      Array.isArray(room.moderatorUids) &&
                      room.moderatorUids.includes(myProfile.uid);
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
                            <span className="item-title">
                              {room.name}
                              {isAdmin ? ' 👑' : isMod ? ' 🛡️' : ''}
                            </span>
                            {room.lastMessageAt && (
                              <span className="item-time">
                                {formatShortTime(room.lastMessageAt)}
                              </span>
                            )}
                          </div>
                          <div className="item-sub">
                            {room.lastMessageText
                              ? `${room.lastMessageSender}: ${room.lastMessageText}`
                              : room.topic || `${room.participantIds.length} friends · Private`}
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

        {/* Accepted Friends Only (No Public User Directory) */}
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
                  <span>Online Friends</span>
                  <span className="group-count">{onlineBuddies.length}</span>
                </button>
                <button type="button" className="group-add-btn" onClick={onOpenSendFriendRequest}>
                  <Plus size={12} /> Invite
                </button>
              </div>
              {openGroups.online && (
                <div>
                  {onlineBuddies.length === 0 ? (
                    <div className="empty-group-hint">
                      No friends online right now. Tap <strong>+ Invite</strong> to invite a friend
                      by email or text!
                    </div>
                  ) : (
                    onlineBuddies.map(({ entry, profile }) => renderBuddyRow(entry, profile, true))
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
                    Offline Friends
                    <span className="group-count">{offlineBuddies.length}</span>
                  </span>
                </button>
                {openGroups.offline && (
                  <div>
                    {offlineBuddies.map(({ entry, profile }) =>
                      renderBuddyRow(entry, profile, false)
                    )}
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
