import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  Ban,
  BellOff,
  BellRing,
  Crown,
  Download,
  Eye,
  ImagePlus,
  Lock,
  MessageSquare,
  MessageSquarePlus,
  MoreVertical,
  Pencil,
  Radio,
  RefreshCw,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smile,
  Trash2,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { CLASSIC_EMOTICONS, parseEmoticons } from '../emoticons';
import { formatBytes, optimizeMediaFile, type ImageOptimizeQuality } from '../media';
import type { P2pConnectionStatus } from '../p2pMedia';
import {
  evaluateMessageModeration,
  mergeAutoModConfigs,
  type ModerationContextEntry,
} from '../moderation/autoMod';
import {
  STATUS_META,
  canModerateRoom,
  formatShortTime,
  isAwayStatus,
  isMutedForChat,
  isProfileOnline,
  isRoomAdmin,
  isRoomModerator,
  resolveFriendDisplay,
  type AutoModConfig,
  type BuddyEntry,
  type Conversation,
  type DecryptedChatMessage,
  type FriendRequest,
  type MediaPayload,
  type MuteScope,
  type TypingUser,
  type UserProfile,
} from '../types';
import { Avatar } from './Avatar';

interface ChatStageProps {
  isMobileLayout: boolean;
  myProfile: UserProfile | null;
  profilesMap: Map<string, UserProfile>;
  buddies: BuddyEntry[];
  incomingRequests: FriendRequest[];
  outgoingRequests: FriendRequest[];
  muteScopesMap: Map<string, MuteScope>;
  blockedUids: Set<string>;
  personalAutoMod: AutoModConfig;
  openTabs: Conversation[];
  activeConversation: Conversation | null;
  messages: DecryptedChatMessage[];
  typingUsers: TypingUser[];
  unreadCounts: Record<string, number>;
  buzzCooldownSeconds: number;
  hasEncryptionKey: boolean;
  isSyncingKey: boolean;
  p2pStatus: P2pConnectionStatus;
  partnerWebcamActive: boolean;
  isActiveCallHere?: boolean;
  onSelectTab: (conversationId: string) => void;
  onCloseTab: (conversationId: string) => void;
  onMobileBack: () => void;
  onSendMessage: (text: string) => Promise<void>;
  onSendP2pMedia: (media: MediaPayload) => Promise<void>;
  onRequestP2pMedia: (mediaId: string) => void;
  onConnectP2p: () => void;
  onSendBuzz: () => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onDeleteRoom: (conversationId: string) => Promise<void>;
  onOpenRoomSettings: () => void;
  onTypingActivity: () => void;
  onOpenFirstRoom: () => void;
  onOpenCreateRoom: () => void;
  onOpenSendFriendRequest: () => void;
  onOpenStartDm: () => void;
  onStartDmByUid: (targetUid: string, targetName: string) => Promise<void>;
  onSendFriendRequestByUid: (targetUid: string, targetName: string) => Promise<void>;
  onReviewFriendRequest: (req: FriendRequest) => void;
  onEditFriend: (entry: BuddyEntry, profile: UserProfile | null) => void;
  onSetMuteScope: (targetUid: string, targetName: string, scope: MuteScope | null) => void;
  onBlockUser: (targetUid: string, targetName: string) => void;
  onOpenSecuritySettings: () => void;
  onOpenWebcam: () => void;
}

export function ChatStage({
  isMobileLayout,
  myProfile,
  profilesMap,
  buddies,
  incomingRequests,
  outgoingRequests,
  muteScopesMap,
  blockedUids,
  personalAutoMod,
  openTabs,
  activeConversation,
  messages,
  typingUsers,
  unreadCounts,
  buzzCooldownSeconds,
  hasEncryptionKey,
  isSyncingKey,
  p2pStatus,
  partnerWebcamActive,
  isActiveCallHere = false,
  onSelectTab,
  onCloseTab,
  onMobileBack,
  onSendMessage,
  onSendP2pMedia,
  onRequestP2pMedia,
  onConnectP2p,
  onSendBuzz,
  onDeleteMessage,
  onDeleteRoom,
  onOpenRoomSettings,
  onTypingActivity,
  onOpenFirstRoom,
  onOpenCreateRoom,
  onOpenSendFriendRequest,
  onOpenStartDm,
  onStartDmByUid,
  onSendFriendRequestByUid,
  onReviewFriendRequest,
  onEditFriend,
  onSetMuteScope,
  onBlockUser,
  onOpenSecuritySettings,
  onOpenWebcam,
}: ChatStageProps) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [showEmoticons, setShowEmoticons] = useState(false);
  const [showHeaderMenu, setShowHeaderMenu] = useState(false);
  const [senderMenu, setSenderMenu] = useState<{
    msgId: string;
    uid: string;
    name: string;
  } | null>(null);

  // Smart auto-scroll & scrolled-up new messages indicator
  const [pendingNewCount, setPendingNewCount] = useState(0);
  const messagesScrollRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const lastTrackedConvIdRef = useRef<string | null>(null);
  const lastTrackedMsgIdRef = useRef<string | null>(null);

  // Direct Photo/Media attachment state
  const [rawSelectedFile, setRawSelectedFile] = useState<File | null>(null);
  const [qualityMode, setQualityMode] = useState<ImageOptimizeQuality>('balanced');
  const [pendingMedia, setPendingMedia] = useState<MediaPayload | null>(null);
  const [optimizingMedia, setOptimizingMedia] = useState(false);
  const [mediaError, setMediaError] = useState('');
  const [lightboxMedia, setLightboxMedia] = useState<MediaPayload | null>(null);
  const [revealedModMsgIds, setRevealedModMsgIds] = useState<Set<string>>(() => new Set());

  const effectiveAutoMod = useMemo(
    () =>
      mergeAutoModConfigs(
        activeConversation?.type === 'room' ? activeConversation.autoMod : null,
        personalAutoMod
      ),
    [activeConversation?.type, activeConversation?.autoMod, personalAutoMod]
  );

  const modContextEntries = useMemo<ModerationContextEntry[]>(() => {
    return messages
      .filter((m) => m.kind === 'text' && m.decryptionState === 'decrypted')
      .map((m) => ({
        id: m.id,
        senderId: m.senderId,
        text: m.displayText,
        timestampMs: m.createdAt ? m.createdAt.toMillis() : Date.now(),
      }));
  }, [messages]);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const headerMenuRef = useRef<HTMLDivElement | null>(null);

  const buddyUids = new Set(buddies.map((b) => b.contactUid));
  const visibleMessages = messages.filter((m) => !blockedUids.has(m.senderId));

  // Close header More menu when clicking outside
  useEffect(() => {
    if (!showHeaderMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (headerMenuRef.current && !headerMenuRef.current.contains(e.target as Node)) {
        setShowHeaderMenu(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [showHeaderMenu]);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const el = messagesScrollRef.current;
    if (el) {
      el.scrollTo({ top: el.scrollHeight, behavior });
    } else {
      messagesEndRef.current?.scrollIntoView({ behavior });
    }
    isNearBottomRef.current = true;
    setPendingNewCount(0);
  }, []);

  const handleMessagesScroll = useCallback(() => {
    const el = messagesScrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom <= 80;
    isNearBottomRef.current = nearBottom;
    if (nearBottom) {
      setPendingNewCount(0);
    }
  }, []);

  // Reset UI & scroll tracking whenever switching conversations
  useEffect(() => {
    setShowEmoticons(false);
    setShowHeaderMenu(false);
    setSenderMenu(null);
    setRawSelectedFile(null);
    setPendingMedia(null);
    setMediaError('');
    setPendingNewCount(0);
    isNearBottomRef.current = true;
    lastTrackedConvIdRef.current = activeConversation?.id || null;
    lastTrackedMsgIdRef.current = null;
  }, [activeConversation?.id]);

  // Smart auto-scroll on new messages vs notify when user manually scrolled up
  useEffect(() => {
    const convId = activeConversation?.id || null;
    if (!convId) return;

    if (lastTrackedConvIdRef.current !== convId) {
      lastTrackedConvIdRef.current = convId;
      lastTrackedMsgIdRef.current = null;
      isNearBottomRef.current = true;
      setPendingNewCount(0);
    }

    if (visibleMessages.length === 0) {
      lastTrackedMsgIdRef.current = null;
      return;
    }

    const latestMsg = visibleMessages[visibleMessages.length - 1];
    const prevId = lastTrackedMsgIdRef.current;

    // Initial load of messages for this conversation -> jump cleanly to bottom
    if (!prevId) {
      lastTrackedMsgIdRef.current = latestMsg.id;
      window.requestAnimationFrame(() => scrollToBottom('auto'));
      return;
    }

    if (latestMsg.id === prevId) {
      return;
    }

    const prevIdx = visibleMessages.findIndex((m) => m.id === prevId);
    lastTrackedMsgIdRef.current = latestMsg.id;

    if (prevIdx === -1) {
      if (isNearBottomRef.current) {
        window.requestAnimationFrame(() => scrollToBottom('auto'));
      }
      return;
    }

    const newlyArrived = visibleMessages.slice(prevIdx + 1);
    const includesMyMessage = newlyArrived.some((m) => m.senderId === myProfile?.uid);

    if (isNearBottomRef.current || includesMyMessage) {
      window.requestAnimationFrame(() => scrollToBottom('smooth'));
    } else {
      const incomingCount = newlyArrived.filter((m) => m.senderId !== myProfile?.uid).length;
      if (incomingCount > 0) {
        setPendingNewCount((prev) => prev + incomingCount);
      }
    }
  }, [visibleMessages, activeConversation?.id, myProfile?.uid, scrollToBottom]);

  // Keep latest messages visible above the mobile virtual keyboard when keyboard opens/resizes
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv || !activeConversation?.id) return;
    let timerId: number | null = null;
    const onViewportResize = () => {
      if (!isNearBottomRef.current) return;
      window.requestAnimationFrame(() => scrollToBottom('auto'));
      if (timerId !== null) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        if (isNearBottomRef.current) scrollToBottom('auto');
      }, 150);
    };
    vv.addEventListener('resize', onViewportResize);
    return () => {
      vv.removeEventListener('resize', onViewportResize);
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [activeConversation?.id, scrollToBottom]);

  const getConversationMeta = (conv: Conversation) => {
    if (conv.type === 'room') {
      return {
        title: conv.name,
        subtitle: conv.topic || 'Private Chat Room',
        icon: conv.icon || '💬',
        partner: null as UserProfile | null,
        partnerUid: null as string | null,
        buddyEntry: null as BuddyEntry | null,
        isVerifiedFriend: false,
      };
    }
    const otherUid = conv.participantIds.find((id) => id !== myProfile?.uid) || null;
    const partner = otherUid ? profilesMap.get(otherUid) || null : null;
    const buddyEntry = otherUid ? buddies.find((b) => b.contactUid === otherUid) || null : null;
    const online = partner ? isProfileOnline(partner) : false;
    const fallbackName = conv.ownerId === myProfile?.uid ? conv.name : undefined;
    const display = resolveFriendDisplay(buddyEntry, partner, fallbackName);

    const statusText = partner
      ? online
        ? partner.statusMessage || STATUS_META[partner.status].label
        : 'Offline'
      : 'Private chat';

    return {
      title: display.primaryName,
      subtitle: statusText,
      icon: null,
      partner,
      partnerUid: otherUid,
      buddyEntry,
      isVerifiedFriend: Boolean(buddyEntry?.verifiedE2ee),
    };
  };

  const prepareMediaFile = async (file: File, mode: ImageOptimizeQuality) => {
    setMediaError('');
    setOptimizingMedia(true);
    setRawSelectedFile(file);
    try {
      const optimized = await optimizeMediaFile(file, mode, draft);
      setPendingMedia(optimized);
    } catch (err) {
      setPendingMedia(null);
      setRawSelectedFile(null);
      setMediaError(err instanceof Error ? err.message : 'Unable to prepare this file.');
    } finally {
      setOptimizingMedia(false);
    }
  };

  const handleToggleQuality = async (nextMode: ImageOptimizeQuality) => {
    setQualityMode(nextMode);
    if (rawSelectedFile && rawSelectedFile.type.startsWith('image/')) {
      await prepareMediaFile(rawSelectedFile, nextMode);
    }
  };

  const handleSubmit = async () => {
    if (sending || !hasEncryptionKey) return;
    if (pendingMedia) {
      setSending(true);
      try {
        await onSendP2pMedia({
          ...pendingMedia,
          caption: Array.from(draft.trim()).slice(0, 240).join(''),
        });
        setPendingMedia(null);
        setRawSelectedFile(null);
        setDraft('');
        setShowEmoticons(false);
      } finally {
        setSending(false);
        inputRef.current?.focus();
      }
      return;
    }

    const trimmed = draft.trim();
    if (!trimmed) return;
    setSending(true);
    try {
      await onSendMessage(trimmed);
      setDraft('');
      setShowEmoticons(false);
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  const insertEmoticon = (code: string) => {
    setDraft((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${code} `);
    inputRef.current?.focus();
  };

  // Welcome / Empty state (signed-in only)
  if (!activeConversation) {
    return (
      <main className="welcome-stage" aria-label="Welcome to YaPoo Messenger">
        <img src="/icon-512.png" alt="YaPoo Messenger icon" className="welcome-logo" />
        <h2 className="welcome-heading">
          Welcome back, {myProfile?.displayName || 'friend'}!
        </h2>
        <p className="welcome-sub">
          Simple, private messaging with friends — plus direct photos, retro video calls, and
          classic BUZZ!! alerts.
        </p>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
          <button
            type="button"
            className="welcome-cta"
            onClick={onOpenSendFriendRequest}
            id="welcome-add-friend-btn"
          >
            <UserPlus size={16} /> Invite a Friend
          </button>
          <button
            type="button"
            className="ghost-btn"
            onClick={onOpenStartDm}
            style={{ padding: '11px 18px', borderRadius: '999px' }}
            id="welcome-start-dm-btn"
          >
            <MessageSquare size={16} /> New Message
          </button>
          <button
            type="button"
            className="ghost-btn"
            onClick={onOpenFirstRoom}
            style={{ padding: '11px 18px', borderRadius: '999px' }}
            id="welcome-join-lobby-btn"
          >
            Open Lobby
          </button>
          <button
            type="button"
            className="ghost-btn"
            onClick={onOpenCreateRoom}
            style={{ padding: '11px 18px', borderRadius: '999px' }}
          >
            <MessageSquarePlus size={16} /> New Room
          </button>
        </div>

        <div className="feature-strip">
          <div className="feature-item">
            <h3 className="feature-item-title">Private &amp; Invite-Only</h3>
            <p className="feature-item-desc">
              Only people you invite can join. Every message is locked so only you and your friend can read it.
            </p>
          </div>
          <div className="feature-item">
            <h3 className="feature-item-title">Retro Video Calls</h3>
            <p className="feature-item-desc">
              Fun throwback low-res webcam video calls sent directly between phones &amp; computers.
            </p>
          </div>
          <div className="feature-item">
            <h3 className="feature-item-title">Direct Photos</h3>
            <p className="feature-item-desc">
              Photos are automatically shrunk for speed and sent straight device-to-device without touching any server.
            </p>
          </div>
        </div>
      </main>
    );
  }

  const meta = getConversationMeta(activeConversation);
  const isDm = activeConversation.type === 'dm';
  const canDeleteRoom = isRoomAdmin(activeConversation, myProfile?.uid);
  const amRoomMod = isRoomModerator(activeConversation, myProfile?.uid);
  const canModRoom = canModerateRoom(activeConversation, myProfile?.uid);
  const dmMuteScope = meta.partnerUid ? muteScopesMap.get(meta.partnerUid) || null : null;
  const partnerIsAway = Boolean(
    isDm && meta.partner && isProfileOnline(meta.partner) && isAwayStatus(meta.partner.status)
  );
  const partnerAwayText = partnerIsAway
    ? (meta.partner?.statusMessage || '').trim() ||
      `${STATUS_META[meta.partner!.status].label} right now`
    : '';

  const incomingReqFromPartner = meta.partnerUid
    ? incomingRequests.find((r) => r.fromUid === meta.partnerUid) || null
    : null;
  const outgoingReqToPartner = meta.partnerUid
    ? outgoingRequests.find((r) => r.toUid === meta.partnerUid) || null
    : null;
  const isNotFriendYet = Boolean(isDm && meta.partnerUid && !meta.buddyEntry);

  const savingsPct =
    pendingMedia && pendingMedia.originalBytes > 0
      ? Math.max(
          0,
          Math.round((1 - pendingMedia.optimizedBytes / pendingMedia.originalBytes) * 100)
        )
      : 0;

  return (
    <main className="chat-stage" aria-label={`Chat: ${meta.title}`}>
      {/* Desktop Multi-Tab IM Bar */}
      {!isMobileLayout && openTabs.length > 0 && (
        <div className="im-tabs-bar" role="tablist" aria-label="Open conversations">
          {openTabs.map((tab) => {
            const tabMeta = getConversationMeta(tab);
            const isActive = tab.id === activeConversation.id;
            const unread = unreadCounts[tab.id] || 0;
            return (
              <div
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                className={`im-tab ${isActive ? 'active' : ''}`}
                onClick={() => onSelectTab(tab.id)}
              >
                {tabMeta.icon ? (
                  <span>{tabMeta.icon}</span>
                ) : (
                  <Avatar
                    name={tabMeta.title}
                    photoURL={tabMeta.partner?.photoURL}
                    status={
                      tabMeta.partner && isProfileOnline(tabMeta.partner)
                        ? tabMeta.partner.status
                        : 'offline'
                    }
                    showStatus
                    size="xs"
                  />
                )}
                <span className="im-tab-label">{tabMeta.title}</span>
                {unread > 0 && !isActive && <span className="unread-pill">{unread}</span>}
                <button
                  type="button"
                  className="im-tab-close"
                  aria-label={`Close ${tabMeta.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.id);
                  }}
                >
                  <X size={12} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Clean, Single-Row Conversation Header */}
      <header className="chat-header">
        <div className="chat-header-left">
          {isMobileLayout && (
            <button
              type="button"
              className="mobile-back-btn"
              onClick={onMobileBack}
              aria-label="Back to chats"
              id="mobile-back-btn"
            >
              <ArrowLeft size={18} />
            </button>
          )}
          {meta.icon ? (
            <span className="room-icon-badge" style={{ width: 36, height: 36, fontSize: '1.1rem' }}>
              {meta.icon}
            </span>
          ) : (
            <Avatar
              name={meta.title}
              photoURL={meta.partner?.photoURL}
              status={
                meta.partner && isProfileOnline(meta.partner) ? meta.partner.status : 'offline'
              }
              showStatus
              size="sm"
            />
          )}
          <div className="chat-header-info">
            <div className="chat-header-title-row">
              <h2 className="chat-header-title">{meta.title}</h2>
              {!isDm && canDeleteRoom && (
                <span className="role-pill role-admin" title="You are the Room Admin">
                  <Crown size={10} /> Admin
                </span>
              )}
              {!isDm && amRoomMod && (
                <span className="role-pill role-mod" title="You are a Room Moderator">
                  <Shield size={10} /> Mod
                </span>
              )}
              <button
                type="button"
                className={`chat-lock-dot ${hasEncryptionKey ? 'secure' : 'syncing'}`}
                onClick={onOpenSecuritySettings}
                title={
                  hasEncryptionKey
                    ? meta.isVerifiedFriend
                      ? 'Private & verified — tap to view Safety Code'
                      : 'Private chat — tap to view Safety Code'
                    : isSyncingKey
                      ? 'Setting up private chat...'
                      : 'Tap to view Safety Code'
                }
                aria-label="Private chat security info"
                id="chat-pq-badge"
              >
                {hasEncryptionKey ? <ShieldCheck size={13} /> : <ShieldAlert size={13} />}
              </button>
            </div>
            <div className="chat-header-sub">
              {isActiveCallHere
                ? '📹 In video call'
                : partnerWebcamActive
                  ? '📹 Video call live'
                  : !isDm
                    ? `${activeConversation.participantIds.length} friends · Private${
                        effectiveAutoMod.enabled ? ' · Auto-Mod On' : ''
                      }`
                    : meta.subtitle}
            </div>
          </div>
        </div>

        <div className="chat-header-actions">
          {!isDm && (
            <button
              type="button"
              className="header-icon-btn"
              onClick={onOpenRoomSettings}
              title="Room Members, Roles & Auto-Moderation"
              aria-label="Room Settings & Moderation"
              id="room-manage-btn"
            >
              <Users size={16} />
              {!isMobileLayout && <span>{canModRoom ? 'Manage' : 'Members'}</span>}
            </button>
          )}

          {isDm && meta.partnerUid && (
            <button
              type="button"
              className={`header-icon-btn ${
                partnerWebcamActive || isActiveCallHere ? 'webcam-live-btn' : ''
              }`}
              onClick={onOpenWebcam}
              title={
                isActiveCallHere
                  ? 'Show active video call'
                  : partnerWebcamActive
                    ? `${meta.title}'s camera is live — tap to join!`
                    : 'Start Retro Video Call'
              }
              aria-label="Video Call"
              id="dm-webcam-btn"
            >
              <Video size={17} />
              {!isMobileLayout && (
                <span>
                  {isActiveCallHere ? 'In Call' : partnerWebcamActive ? 'Live' : 'Video'}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            className="buzz-btn"
            onClick={onSendBuzz}
            disabled={buzzCooldownSeconds > 0}
            title="Send a BUZZ!! to shake screens & vibrate"
            id="send-buzz-btn"
          >
            <BellRing size={14} />
            <span>
              {buzzCooldownSeconds > 0
                ? `${buzzCooldownSeconds}s`
                : isMobileLayout
                  ? 'BUZZ'
                  : 'BUZZ!!'}
            </span>
          </button>

          {/* Clean More Options Menu (keeps mobile header uncluttered!) */}
          <div className="header-menu-wrap" ref={headerMenuRef}>
            <button
              type="button"
              className="header-icon-btn"
              onClick={() => setShowHeaderMenu((prev) => !prev)}
              aria-label="Chat options"
              aria-expanded={showHeaderMenu}
              id="chat-more-menu-btn"
            >
              <MoreVertical size={17} />
            </button>

            {showHeaderMenu && (
              <div className="chat-header-menu" role="menu">
                {meta.buddyEntry && (
                  <button
                    type="button"
                    className="chat-menu-item"
                    role="menuitem"
                    onClick={() => {
                      setShowHeaderMenu(false);
                      onEditFriend(meta.buddyEntry!, meta.partner);
                    }}
                    id="dm-edit-nickname-btn"
                  >
                    <Pencil size={15} />
                    <span>Edit Nickname</span>
                  </button>
                )}

                <button
                  type="button"
                  className="chat-menu-item"
                  role="menuitem"
                  onClick={() => {
                    setShowHeaderMenu(false);
                    onOpenSecuritySettings();
                  }}
                >
                  <ShieldCheck size={15} color="var(--secure)" />
                  <span>{meta.isVerifiedFriend ? 'Safety Code (Verified)' : 'Safety Code & Privacy'}</span>
                </button>

                {isDm && (
                  <button
                    type="button"
                    className="chat-menu-item"
                    role="menuitem"
                    onClick={() => {
                      setShowHeaderMenu(false);
                      onConnectP2p();
                    }}
                    id="dm-p2p-status-btn"
                  >
                    <Radio
                      size={15}
                      color={p2pStatus === 'connected' ? 'var(--secure)' : 'var(--text-muted)'}
                    />
                    <span>
                      Direct Link:{' '}
                      {p2pStatus === 'connected'
                        ? 'Connected'
                        : p2pStatus === 'connecting'
                          ? 'Connecting...'
                          : 'Tap to connect'}
                    </span>
                  </button>
                )}

                {isDm && meta.partnerUid && (
                  <>
                    <div className="chat-menu-divider" />
                    <div className="chat-menu-mute-box">
                      <div className="chat-menu-mute-label">
                        <BellOff size={13} /> Mute {meta.title}
                      </div>
                      <div className="mute-scope-chips" role="group" aria-label="Mute options">
                        {(
                          [
                            { id: null, label: 'Off' },
                            { id: 'chat', label: 'Chat' },
                            { id: 'webcam', label: 'Video' },
                            { id: 'all', label: 'All' },
                          ] as { id: MuteScope | null; label: string }[]
                        ).map((opt) => (
                          <button
                            key={opt.label}
                            type="button"
                            className={`mute-chip ${dmMuteScope === opt.id ? 'active' : ''}`}
                            onClick={() => {
                              onSetMuteScope(meta.partnerUid!, meta.title, opt.id);
                            }}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="chat-menu-item danger"
                      role="menuitem"
                      onClick={() => {
                        setShowHeaderMenu(false);
                        onBlockUser(meta.partnerUid!, meta.title);
                      }}
                      id="dm-block-btn"
                    >
                      <Ban size={15} />
                      <span>Block {meta.title}</span>
                    </button>
                  </>
                )}

                {canDeleteRoom && (
                  <>
                    <div className="chat-menu-divider" />
                    <button
                      type="button"
                      className="chat-menu-item danger"
                      role="menuitem"
                      onClick={() => {
                        setShowHeaderMenu(false);
                        void onDeleteRoom(activeConversation.id);
                      }}
                    >
                      <Trash2 size={15} />
                      <span>Delete Room</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Away / Busy Message Banner */}
      {partnerIsAway && meta.partner && (
        <div className="away-banner" role="status">
          <span className="away-banner-pill">
            {STATUS_META[meta.partner.status].label}
          </span>
          <span className="away-banner-text">
            <strong>{meta.title}&apos;s away message:</strong> &ldquo;{partnerAwayText}&rdquo;
          </span>
        </div>
      )}

      {/* DM-First → Add to Friends List Banner */}
      {isNotFriendYet && meta.partnerUid && (
        <div className="dm-add-friend-banner" role="region" aria-label="Add friend option">
          <div className="dm-add-friend-text">
            <UserPlus size={15} color="var(--brand)" />
            <span>
              <strong>{meta.title}</strong> is not on your Friends List yet.
              {incomingReqFromPartner
                ? ' Confirm your Safety Code to add them!'
                : ' Add them to verify your Safety Code and set a nickname.'}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
            {incomingReqFromPartner ? (
              <button
                type="button"
                className="primary-btn"
                style={{ padding: '6px 12px', fontSize: '0.76rem' }}
                onClick={() => onReviewFriendRequest(incomingReqFromPartner)}
                id="dm-accept-friend-btn"
              >
                <ShieldCheck size={13} /> Confirm &amp; Add
              </button>
            ) : outgoingReqToPartner ? (
              <span className="dm-pending-friend-pill">Request Sent</span>
            ) : (
              <button
                type="button"
                className="primary-btn"
                style={{ padding: '6px 12px', fontSize: '0.76rem' }}
                onClick={() => void onSendFriendRequestByUid(meta.partnerUid!, meta.title)}
                id="dm-add-friend-btn"
              >
                <UserPlus size={13} /> Add Friend
              </button>
            )}
          </div>
        </div>
      )}

      {/* Real-Time Message Stream */}
      <div
        ref={messagesScrollRef}
        onScroll={handleMessagesScroll}
        className="messages-scroll"
        role="log"
        aria-live="polite"
      >
        {!hasEncryptionKey && (
          <div
            style={{
              padding: '10px 14px',
              borderRadius: 12,
              background: '#fffbeb',
              border: '1px solid #fde68a',
              color: '#92400e',
              fontSize: '0.8rem',
              lineHeight: 1.45,
            }}
          >
            <strong>Setting up private chat:</strong> Messages will unlock automatically as soon as
            your friend is online (or restore your key backup in Settings).
          </div>
        )}

        {visibleMessages.length === 0 ? (
          <div
            style={{
              margin: 'auto',
              textAlign: 'center',
              maxWidth: 340,
              color: 'var(--text-muted)',
              fontSize: '0.86rem',
            }}
          >
            <p style={{ fontSize: '1.6rem', margin: '0 0 6px' }}>{meta.icon || '🔒'}</p>
            <strong style={{ color: 'var(--text-primary)' }}>
              Private Chat with {meta.title}
            </strong>
            <p style={{ margin: '6px 0 0' }}>
              {isDm
                ? 'Your messages are private. Say hi, send a photo, start a video call, or hit BUZZ!'
                : 'Say hi, try :) or <3, or tap any name to start a direct message.'}
            </p>
          </div>
        ) : (
          visibleMessages.map((msg) => {
            const isMine = msg.senderId === myProfile?.uid;
            const senderBuddy = isMine
              ? null
              : buddies.find((b) => b.contactUid === msg.senderId) || null;
            const senderProfile = profilesMap.get(msg.senderId) || null;
            const senderDisplay = isMine
              ? myProfile?.displayName || msg.senderName
              : resolveFriendDisplay(senderBuddy, senderProfile, msg.senderName).primaryName;

            if (msg.kind === 'buzz') {
              return (
                <div key={msg.id} className="buzz-event">
                  <BellRing size={15} />
                  <span>{senderDisplay} sent a BUZZ!!!</span>
                  <span style={{ fontSize: '0.7rem', opacity: 0.75 }}>
                    {formatShortTime(msg.createdAt)}
                  </span>
                </div>
              );
            }

            const segments = parseEmoticons(msg.displayText);
            const menuOpen = senderMenu?.msgId === msg.id;
            const senderMuteScope = muteScopesMap.get(msg.senderId) || null;
            const isSenderMuted = isMutedForChat(senderMuteScope);
            const isSenderFriend = buddyUids.has(msg.senderId);

            return (
              <div key={msg.id} className={`message-row ${isMine ? 'mine' : ''}`}>
                <Avatar
                  name={senderDisplay}
                  photoURL={senderProfile?.photoURL || msg.senderPhotoURL}
                  size="xs"
                />
                <div className="message-bubble">
                  <div className="message-meta">
                    {!isMine ? (
                      <button
                        type="button"
                        className="sender-action-trigger"
                        onClick={() =>
                          setSenderMenu(
                            menuOpen
                              ? null
                              : { msgId: msg.id, uid: msg.senderId, name: senderDisplay }
                          )
                        }
                        title="Direct message, add friend, mute, or block user"
                      >
                        {senderDisplay}
                      </button>
                    ) : (
                      <span className="message-sender">{senderDisplay}</span>
                    )}
                    {msg.decryptionState === 'decrypted' && (
                      <span
                        className="msg-lock-icon"
                        title="Private & encrypted"
                      >
                        <Lock size={10} />
                      </span>
                    )}
                    <span className="message-time">{formatShortTime(msg.createdAt)}</span>
                  </div>

                  {menuOpen && (
                    <div className="sender-popover" role="menu">
                      {!isDm && (
                        <button
                          type="button"
                          className="sender-popover-item"
                          onClick={async () => {
                            setSenderMenu(null);
                            await onStartDmByUid(msg.senderId, senderDisplay);
                          }}
                        >
                          <MessageSquare size={12} /> Message
                        </button>
                      )}
                      {!isSenderFriend && (
                        <button
                          type="button"
                          className="sender-popover-item"
                          onClick={async () => {
                            setSenderMenu(null);
                            await onSendFriendRequestByUid(msg.senderId, senderDisplay);
                          }}
                        >
                          <UserPlus size={12} /> Add Friend
                        </button>
                      )}
                      <button
                        type="button"
                        className="sender-popover-item"
                        onClick={() => {
                          setSenderMenu(null);
                          onSetMuteScope(msg.senderId, senderDisplay, isSenderMuted ? null : 'all');
                        }}
                      >
                        <BellOff size={12} /> {isSenderMuted ? 'Unmute' : 'Mute'}
                      </button>
                      <button
                        type="button"
                        className="sender-popover-item danger"
                        onClick={() => {
                          setSenderMenu(null);
                          onBlockUser(msg.senderId, senderDisplay);
                        }}
                      >
                        <Ban size={12} /> Block
                      </button>
                    </div>
                  )}

                  {/* Friends-Only Message Readability Gate + On-Device Context & Content Auto-Moderation */}
                  {(() => {
                    // Users must be friends before messages can be read between each other
                    if (!isMine && !isSenderFriend) {
                      const incomingFromSender = incomingRequests.find(
                        (r) => r.fromUid === msg.senderId
                      );
                      const outgoingToSender = outgoingRequests.find(
                        (r) => r.toUid === msg.senderId
                      );
                      return (
                        <div className="friends-locked-msg-card">
                          <div className="friends-locked-msg-head">
                            <Lock size={13} />
                            <span>
                              Friends-only message — You and <strong>{senderDisplay}</strong> must
                              be friends before messages can be read between each other.
                            </span>
                          </div>
                          {incomingFromSender ? (
                            <button
                              type="button"
                              className="ghost-btn"
                              style={{ padding: '4px 10px', fontSize: '0.73rem', marginTop: 6 }}
                              onClick={() => onReviewFriendRequest(incomingFromSender)}
                            >
                              <ShieldCheck size={12} /> Confirm Friend Request
                            </button>
                          ) : outgoingToSender ? (
                            <span className="dm-pending-friend-pill" style={{ marginTop: 6, display: 'inline-block' }}>
                              Friend Request Sent
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="ghost-btn"
                              style={{ padding: '4px 10px', fontSize: '0.73rem', marginTop: 6 }}
                              onClick={() => void onSendFriendRequestByUid(msg.senderId, senderDisplay)}
                            >
                              <UserPlus size={12} /> Add Friend to Read
                            </button>
                          )}
                        </div>
                      );
                    }

                    const modResult =
                      msg.kind === 'text' && msg.decryptionState === 'decrypted'
                        ? evaluateMessageModeration(
                            msg.displayText,
                            msg.senderId,
                            msg.createdAt ? msg.createdAt.toMillis() : Date.now(),
                            modContextEntries,
                            effectiveAutoMod,
                            msg.id
                          )
                        : { flagged: false, action: null, reasons: [], categories: [] };

                    const isHiddenByAutoMod =
                      modResult.flagged &&
                      (modResult.action === 'hide' || modResult.action === 'block') &&
                      !revealedModMsgIds.has(msg.id);

                    if (isHiddenByAutoMod) {
                      return (
                        <div className="automod-shield-card" role="status">
                          <div className="automod-shield-head">
                            <ShieldAlert size={14} />
                            <span>Hidden by Auto-Moderation</span>
                          </div>
                          <div className="automod-shield-reason">
                            {modResult.reasons.join(' • ')}
                          </div>
                          <div className="automod-shield-actions">
                            <button
                              type="button"
                              className="ghost-btn"
                              style={{ padding: '4px 9px', fontSize: '0.73rem' }}
                              onClick={() =>
                                setRevealedModMsgIds((prev) => {
                                  const next = new Set(prev);
                                  next.add(msg.id);
                                  return next;
                                })
                              }
                            >
                              <Eye size={12} /> Show anyway
                            </button>
                            {(isMine || (!isDm && canModRoom)) && (
                              <button
                                type="button"
                                className="ghost-btn"
                                style={{ padding: '4px 9px', fontSize: '0.73rem', color: 'var(--buzz)' }}
                                onClick={() => onDeleteMessage(msg.id)}
                              >
                                <Trash2 size={12} /> Remove
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    }

                    return (
                      <>
                        {msg.kind === 'p2p_media' && msg.p2pMediaMeta ? (
                          <div className="p2p-media-bubble">
                            {msg.mediaPayload ? (
                              msg.mediaPayload.mediaType === 'image' ? (
                                <button
                                  type="button"
                                  className="p2p-photo-thumb-btn"
                                  onClick={() => setLightboxMedia(msg.mediaPayload!)}
                                  title="Tap to view full photo"
                                >
                                  <img
                                    src={msg.mediaPayload.dataUrl}
                                    alt={msg.mediaPayload.caption || 'Private photo'}
                                    className="p2p-photo-thumb"
                                    onLoad={() => {
                                      if (isNearBottomRef.current) scrollToBottom('auto');
                                    }}
                                  />
                                </button>
                              ) : (
                                <div className="p2p-audio-box">
                                  <audio
                                    controls
                                    src={msg.mediaPayload.dataUrl}
                                    style={{ width: '100%', height: 34 }}
                                  />
                                  {msg.mediaPayload.fileName && (
                                    <div className="p2p-media-stats">
                                      {msg.mediaPayload.fileName}
                                    </div>
                                  )}
                                </div>
                              )
                            ) : (
                              <div className="p2p-media-pending-card">
                                <div style={{ fontSize: '0.8rem', fontWeight: 700 }}>
                                  {msg.p2pMediaMeta.mediaType === 'image'
                                    ? '📷 Direct Photo'
                                    : '🎵 Direct Audio'}{' '}
                                  ({formatBytes(msg.p2pMediaMeta.optimizedBytes)})
                                </div>
                                <div className="p2p-media-stats">
                                  Sent directly between devices (never saved on a server).
                                </div>
                                {isDm && (
                                  <button
                                    type="button"
                                    className="ghost-btn"
                                    style={{ marginTop: 6, padding: '5px 10px', fontSize: '0.74rem' }}
                                    onClick={() => onRequestP2pMedia(msg.p2pMediaMeta!.mediaId)}
                                  >
                                    <RefreshCw size={12} /> Load{' '}
                                    {msg.p2pMediaMeta.mediaType === 'image' ? 'Photo' : 'Audio'}
                                  </button>
                                )}
                              </div>
                            )}

                            {msg.p2pMediaMeta.caption && (
                              <div className="message-body" style={{ marginTop: 6 }}>
                                {parseEmoticons(msg.p2pMediaMeta.caption).map((seg, idx) =>
                                  seg.type === 'emoticon' ? (
                                    <span key={idx} className="emoticon-token" title={seg.label}>
                                      {seg.value}
                                    </span>
                                  ) : (
                                    <span key={idx}>{seg.value}</span>
                                  )
                                )}
                              </div>
                            )}

                            <div className="p2p-media-stats">
                              Direct · {formatBytes(msg.p2pMediaMeta.optimizedBytes)}
                              {msg.p2pMediaMeta.originalBytes > msg.p2pMediaMeta.optimizedBytes
                                ? ` (${Math.round(
                                    (1 -
                                      msg.p2pMediaMeta.optimizedBytes /
                                        msg.p2pMediaMeta.originalBytes) *
                                      100
                                  )}% smaller)`
                                : ''}
                            </div>
                          </div>
                        ) : (
                          <div
                            className={`message-body ${
                              msg.decryptionState === 'locked' ? 'locked-body' : ''
                            }`}
                          >
                            {segments.map((seg, idx) =>
                              seg.type === 'emoticon' ? (
                                <span key={idx} className="emoticon-token" title={seg.label}>
                                  {seg.value}
                                </span>
                              ) : (
                                <span key={idx}>{seg.value}</span>
                              )
                            )}
                          </div>
                        )}
                        {modResult.flagged && (
                          <div className="automod-warn-pill">
                            <ShieldAlert size={11} />
                            <span>Auto-Mod note: {modResult.reasons.join(' • ')}</span>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
                {(isMine || (!isDm && canModRoom)) && (
                  <button
                    type="button"
                    className="msg-delete-btn"
                    title={isMine ? 'Delete message' : 'Remove message (Moderator)'}
                    onClick={() => onDeleteMessage(msg.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Live Typing Indicator & Scrolled-Up New Messages Notification */}
      <div className="typing-bar" aria-live="polite">
        <div className="typing-bar-left">
          {typingUsers.filter((t) => !blockedUids.has(t.uid)).length > 0 && (
            <>
              <span className="typing-dots" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
              <span>
                {typingUsers.filter((t) => !blockedUids.has(t.uid)).length === 1
                  ? `${typingUsers.filter((t) => !blockedUids.has(t.uid))[0].displayName} is typing...`
                  : `${typingUsers
                      .filter((t) => !blockedUids.has(t.uid))
                      .map((t) => t.displayName)
                      .slice(0, 2)
                      .join(', ')} are typing...`}
              </span>
            </>
          )}
        </div>
        {pendingNewCount > 0 && (
          <button
            type="button"
            className="new-messages-pill"
            onClick={() => scrollToBottom('smooth')}
            id="new-messages-jump-btn"
          >
            <ArrowDown size={13} />
            <span>
              {pendingNewCount} new {pendingNewCount === 1 ? 'message' : 'messages'}
            </span>
          </button>
        )}
      </div>

      {/* Composer */}
      <div className="composer-area">
        {showEmoticons && (
          <div className="emoticon-popover" role="dialog" aria-label="Emoticons">
            <div className="emoticon-popover-header">
              <span>Emoticons</span>
              <button
                type="button"
                className="im-tab-close"
                onClick={() => setShowEmoticons(false)}
                aria-label="Close emoticon picker"
              >
                <X size={14} />
              </button>
            </div>
            <div className="emoticon-grid">
              {CLASSIC_EMOTICONS.map((item) => (
                <button
                  key={item.code}
                  type="button"
                  className="emoticon-pick-btn"
                  title={`${item.label} ${item.code}`}
                  onClick={() => insertEmoticon(item.code)}
                >
                  <span className="emoticon-pick-emoji">{item.emoji}</span>
                  <span className="emoticon-pick-code">{item.code}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Direct Photo/Audio Preview Strip */}
        {(optimizingMedia || pendingMedia || mediaError) && (
          <div className="p2p-attach-strip">
            {optimizingMedia ? (
              <div className="p2p-media-stats">Preparing photo for fast private send...</div>
            ) : mediaError ? (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  width: '100%',
                }}
              >
                <span style={{ color: 'var(--buzz)', fontSize: '0.78rem' }}>{mediaError}</span>
                <button
                  type="button"
                  className="im-tab-close"
                  onClick={() => setMediaError('')}
                  aria-label="Dismiss error"
                >
                  <X size={14} />
                </button>
              </div>
            ) : pendingMedia ? (
              <>
                {pendingMedia.mediaType === 'image' ? (
                  <img
                    src={pendingMedia.dataUrl}
                    alt="Attachment preview"
                    className="p2p-attach-thumb"
                  />
                ) : (
                  <span className="room-icon-badge" style={{ width: 42, height: 42 }}>
                    🎵
                  </span>
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    {pendingMedia.mediaType === 'image' ? 'Photo ready to send' : 'Audio clip ready'}
                  </div>
                  <div className="p2p-media-stats">
                    {formatBytes(pendingMedia.optimizedBytes)}
                    {savingsPct > 0 ? ` (${savingsPct}% smaller)` : ''}
                    {p2pStatus === 'connected' ? ' · Direct link ready' : ' · Delivers when friend opens chat'}
                  </div>
                  {pendingMedia.mediaType === 'image' && (
                    <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                      <button
                        type="button"
                        className={`p2p-quality-chip ${qualityMode === 'balanced' ? 'active' : ''}`}
                        onClick={() => void handleToggleQuality('balanced')}
                      >
                        Standard
                      </button>
                      <button
                        type="button"
                        className={`p2p-quality-chip ${qualityMode === 'compact' ? 'active' : ''}`}
                        onClick={() => void handleToggleQuality('compact')}
                      >
                        Smaller
                      </button>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  className="im-tab-close"
                  onClick={() => {
                    setPendingMedia(null);
                    setRawSelectedFile(null);
                  }}
                  aria-label="Remove attachment"
                >
                  <X size={15} />
                </button>
              </>
            ) : null}
          </div>
        )}

        <input
          ref={mediaInputRef}
          type="file"
          accept="image/*,audio/*"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void prepareMediaFile(file, qualityMode);
          }}
        />

        <div className="composer-box">
          <button
            type="button"
            className="composer-tool-btn"
            title="Emoticons"
            onClick={() => setShowEmoticons((prev) => !prev)}
            id="emoticon-picker-btn"
          >
            <Smile size={20} />
          </button>
          {isDm && (
            <button
              type="button"
              className="composer-tool-btn"
              title="Send photo or audio clip"
              disabled={!hasEncryptionKey}
              onClick={() => mediaInputRef.current?.click()}
              id="attach-p2p-media-btn"
            >
              <ImagePlus size={20} />
            </button>
          )}
          <textarea
            ref={inputRef}
            id="chat-composer-input"
            className="composer-input"
            rows={1}
            maxLength={1500}
            disabled={!hasEncryptionKey}
            placeholder={
              pendingMedia
                ? 'Add a caption...'
                : hasEncryptionKey
                  ? `Message ${meta.title}...`
                  : 'Setting up private chat...'
            }
            value={draft}
            onFocus={() => {
              if (isNearBottomRef.current) {
                window.requestAnimationFrame(() => scrollToBottom('auto'));
                window.setTimeout(() => {
                  if (isNearBottomRef.current) scrollToBottom('auto');
                }, 220);
              }
            }}
            onChange={(e) => {
              setDraft(e.target.value);
              if (e.target.value.trim()) {
                onTypingActivity();
              }
            }}
            onPaste={(e) => {
              if (!isDm || !hasEncryptionKey) return;
              const items = e.clipboardData?.items;
              if (!items) return;
              for (const item of items) {
                if (item.type.startsWith('image/')) {
                  const file = item.getAsFile();
                  if (file) {
                    e.preventDefault();
                    void prepareMediaFile(file, qualityMode);
                    break;
                  }
                }
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSubmit();
              }
            }}
          />
          <button
            type="button"
            className="send-btn"
            disabled={(!draft.trim() && !pendingMedia) || sending || !hasEncryptionKey}
            onClick={() => void handleSubmit()}
            aria-label="Send message"
            id="chat-send-btn"
          >
            <Send size={16} />
            {!isMobileLayout && <span>Send</span>}
          </button>
        </div>
      </div>

      {/* Full-Size Photo Lightbox */}
      {lightboxMedia && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Photo Preview"
          onClick={() => setLightboxMedia(null)}
        >
          <div className="lightbox-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header" style={{ marginBottom: 10 }}>
              <span style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--brand-deep)' }}>
                {lightboxMedia.caption || lightboxMedia.fileName || 'Photo'}
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                <a
                  href={lightboxMedia.dataUrl}
                  download={lightboxMedia.fileName || 'yapoo-photo.webp'}
                  className="ghost-btn"
                  style={{ padding: '5px 10px', fontSize: '0.75rem', textDecoration: 'none' }}
                >
                  <Download size={13} /> Save
                </a>
                <button
                  type="button"
                  className="im-tab-close"
                  onClick={() => setLightboxMedia(null)}
                  aria-label="Close photo preview"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            <img
              src={lightboxMedia.dataUrl}
              alt={lightboxMedia.caption || 'Photo'}
              className="lightbox-img"
            />
            <div className="p2p-media-stats" style={{ marginTop: 8, textAlign: 'center' }}>
              {formatBytes(lightboxMedia.optimizedBytes)} · Private direct photo
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
