import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  Ban,
  BellOff,
  BellRing,
  Download,
  ImagePlus,
  Lock,
  MessageSquare,
  MessageSquarePlus,
  Pencil,
  Radio,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smile,
  Trash2,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import { CLASSIC_EMOTICONS, parseEmoticons } from '../emoticons';
import { formatBytes, optimizeMediaFile, type ImageOptimizeQuality } from '../media';
import type { P2pConnectionStatus } from '../p2pMedia';
import {
  STATUS_META,
  formatShortTime,
  isProfileOnline,
  resolveFriendDisplay,
  type BuddyEntry,
  type Conversation,
  type DecryptedChatMessage,
  type FriendRequest,
  type MediaPayload,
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
  mutedUids: Set<string>;
  blockedUids: Set<string>;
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
  onTypingActivity: () => void;
  onOpenFirstRoom: () => void;
  onOpenCreateRoom: () => void;
  onOpenSendFriendRequest: () => void;
  onOpenStartDm: () => void;
  onStartDmByUid: (targetUid: string, targetName: string) => Promise<void>;
  onSendFriendRequestByUid: (targetUid: string, targetName: string) => Promise<void>;
  onReviewFriendRequest: (req: FriendRequest) => void;
  onEditFriend: (entry: BuddyEntry, profile: UserProfile | null) => void;
  onToggleMuteUser: (targetUid: string, targetName: string) => void;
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
  mutedUids,
  blockedUids,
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
  onTypingActivity,
  onOpenFirstRoom,
  onOpenCreateRoom,
  onOpenSendFriendRequest,
  onOpenStartDm,
  onStartDmByUid,
  onSendFriendRequestByUid,
  onReviewFriendRequest,
  onEditFriend,
  onToggleMuteUser,
  onBlockUser,
  onOpenSecuritySettings,
  onOpenWebcam,
}: ChatStageProps) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [showEmoticons, setShowEmoticons] = useState(false);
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

  // P2P Optimized Photo/Media attachment state
  const [rawSelectedFile, setRawSelectedFile] = useState<File | null>(null);
  const [qualityMode, setQualityMode] = useState<ImageOptimizeQuality>('balanced');
  const [pendingMedia, setPendingMedia] = useState<MediaPayload | null>(null);
  const [optimizingMedia, setOptimizingMedia] = useState(false);
  const [mediaError, setMediaError] = useState('');
  const [lightboxMedia, setLightboxMedia] = useState<MediaPayload | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);

  const buddyUids = new Set(buddies.map((b) => b.contactUid));
  const visibleMessages = messages.filter((m) => !blockedUids.has(m.senderId));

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
        subtitle: conv.topic || 'Encrypted Chat Room',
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

    const identityParts: string[] = [];
    if (display.hasCustomName && display.realName && display.realName !== display.primaryName) {
      identityParts.push(display.realName);
    }
    if (display.screenName && display.screenName !== display.primaryName) {
      identityParts.push(display.screenName);
    }
    const statusText = partner
      ? partner.statusMessage || (online ? STATUS_META[partner.status].label : 'Offline')
      : 'Private direct message';
    const subtitle =
      identityParts.length > 0 ? `${identityParts.join(' · ')} — ${statusText}` : statusText;

    return {
      title: display.primaryName,
      subtitle,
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
      setMediaError(err instanceof Error ? err.message : 'Unable to optimize this media file.');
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
          Private, post-quantum encrypted messaging with 100% peer-to-peer photos and retro
          low-quality webcam chat. Share your <code>@{myProfile?.handle || 'handle'}</code> to
          start a DM or add friends.
        </p>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
          <button
            type="button"
            className="welcome-cta"
            onClick={onOpenStartDm}
            id="welcome-start-dm-btn"
          >
            <MessageSquare size={16} /> New Direct Message
          </button>
          <button
            type="button"
            className="ghost-btn"
            onClick={onOpenSendFriendRequest}
            style={{ padding: '11px 18px', borderRadius: '999px' }}
            id="welcome-add-friend-btn"
          >
            <UserPlus size={16} /> Add Friend
          </button>
          <button
            type="button"
            className="ghost-btn"
            onClick={onOpenFirstRoom}
            style={{ padding: '11px 18px', borderRadius: '999px' }}
            id="welcome-join-lobby-btn"
          >
            Open Lobby Room
          </button>
          <button
            type="button"
            className="ghost-btn"
            onClick={onOpenCreateRoom}
            style={{ padding: '11px 18px', borderRadius: '999px' }}
          >
            <MessageSquarePlus size={16} /> Create a Room
          </button>
        </div>

        <div className="feature-strip">
          <div className="feature-item">
            <h3 className="feature-item-title">100% Peer-to-Peer Media</h3>
            <p className="feature-item-desc">
              Photos are auto-optimized (EXIF-stripped WebP) and transferred directly device-to-device with PQ-E2EE—zero media on servers.
            </p>
          </div>
          <div className="feature-item">
            <h3 className="feature-item-title">YaPoo! RetroCam</h3>
            <p className="feature-item-desc">
              Direct peer-to-peer early-2000s low-res webcam chat with CRT scanlines, silent/mic modes, and instant chat snapshots.
            </p>
          </div>
          <div className="feature-item">
            <h3 className="feature-item-title">Post-Quantum Private</h3>
            <p className="feature-item-desc">
              ML-KEM-768 + ECDH P-256 + AES-256-GCM encryption, zero public directory, and one-click Add Friend from any DM.
            </p>
          </div>
        </div>
      </main>
    );
  }

  const meta = getConversationMeta(activeConversation);
  const isDm = activeConversation.type === 'dm';
  const canDeleteRoom =
    activeConversation.type === 'room' && activeConversation.ownerId === myProfile?.uid;
  const isDmPartnerMuted = Boolean(meta.partnerUid && mutedUids.has(meta.partnerUid));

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

      {/* Active Conversation Header */}
      <header className="chat-header">
        <div className="chat-header-left">
          {isMobileLayout && (
            <button
              type="button"
              className="mobile-back-btn"
              onClick={onMobileBack}
              aria-label="Back to list"
              id="mobile-back-btn"
            >
              <ArrowLeft size={18} />
            </button>
          )}
          {meta.icon ? (
            <span className="room-icon-badge" style={{ width: 38, height: 38, fontSize: '1.15rem' }}>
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
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <h2 className="chat-header-title">{meta.title}</h2>
              {meta.buddyEntry && (
                <button
                  type="button"
                  className="row-mini-btn"
                  onClick={() => onEditFriend(meta.buddyEntry!, meta.partner)}
                  title="Set custom nickname for this friend"
                  aria-label="Edit custom name"
                  id="dm-edit-nickname-btn"
                >
                  <Pencil size={13} />
                </button>
              )}
              <button
                type="button"
                className={`pq-header-badge ${hasEncryptionKey ? '' : 'syncing'}`}
                onClick={onOpenSecuritySettings}
                title={
                  hasEncryptionKey
                    ? 'End-to-end encrypted with ML-KEM-768 + ECDH P-256 + AES-256-GCM. Click to view codes.'
                    : 'Waiting for post-quantum key exchange'
                }
                id="chat-pq-badge"
              >
                {hasEncryptionKey ? <ShieldCheck size={12} /> : <ShieldAlert size={12} />}
                <span>
                  {hasEncryptionKey
                    ? meta.isVerifiedFriend
                      ? 'Verified E2EE'
                      : 'PQ-E2EE'
                    : isSyncingKey
                      ? 'Syncing Key...'
                      : 'Key Needed'}
                </span>
              </button>
              {isDm && (
                <button
                  type="button"
                  className={`p2p-status-pill ${p2pStatus}`}
                  onClick={onConnectP2p}
                  title={
                    p2pStatus === 'connected'
                      ? 'Direct Peer-to-Peer link active for photos & media (zero server storage)'
                      : 'Click to establish direct Peer-to-Peer link with your friend'
                  }
                  id="dm-p2p-status-btn"
                >
                  <Radio size={11} />
                  <span>
                    {p2pStatus === 'connected'
                      ? 'P2P Direct'
                      : p2pStatus === 'connecting'
                        ? 'P2P Linking...'
                        : 'P2P Ready'}
                  </span>
                </button>
              )}
            </div>
            <div className="chat-header-sub">{meta.subtitle}</div>
          </div>
        </div>

        <div className="chat-header-actions">
          {isDm && meta.partnerUid && (
            <>
              <button
                type="button"
                className={`ghost-btn ${partnerWebcamActive ? 'webcam-live-btn' : ''}`}
                onClick={onOpenWebcam}
                title={
                  partnerWebcamActive
                    ? `${meta.title} is broadcasting YaPoo! RetroCam — click to watch or join!`
                    : 'Start Retro Low-Quality YaPoo! RetroCam Video Chat (100% P2P)'
                }
                id="dm-webcam-btn"
              >
                <Video size={14} />
                {!isMobileLayout && <span>{partnerWebcamActive ? 'Cam LIVE!' : 'Webcam'}</span>}
              </button>
              <button
                type="button"
                className="ghost-btn"
                onClick={() => onToggleMuteUser(meta.partnerUid!, meta.title)}
                title={
                  isDmPartnerMuted
                    ? 'Unmute notifications from this user'
                    : 'Mute notifications from this user'
                }
                id="dm-mute-btn"
              >
                <BellOff size={14} color={isDmPartnerMuted ? 'var(--brand)' : undefined} />
                {!isMobileLayout && <span>{isDmPartnerMuted ? 'Unmute' : 'Mute'}</span>}
              </button>
              <button
                type="button"
                className="ghost-btn"
                style={{ color: 'var(--buzz)', borderColor: '#fecaca' }}
                onClick={() => onBlockUser(meta.partnerUid!, meta.title)}
                title="Block this user"
                id="dm-block-btn"
              >
                <Ban size={14} />
                {!isMobileLayout && <span>Block</span>}
              </button>
            </>
          )}
          <button
            type="button"
            className="buzz-btn"
            onClick={onSendBuzz}
            disabled={buzzCooldownSeconds > 0}
            title="Send a classic BUZZ!! to shake screens & vibrate"
            id="send-buzz-btn"
          >
            <BellRing size={14} />
            {buzzCooldownSeconds > 0 ? `BUZZ (${buzzCooldownSeconds}s)` : 'BUZZ!!'}
          </button>
          {canDeleteRoom && (
            <button
              type="button"
              className="ghost-btn"
              onClick={() => onDeleteRoom(activeConversation.id)}
              title="Delete chat room"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </header>

      {/* DM-First → Add to Friends List Banner */}
      {isNotFriendYet && meta.partnerUid && (
        <div className="dm-add-friend-banner" role="region" aria-label="Add friend option">
          <div className="dm-add-friend-text">
            <UserPlus size={15} color="var(--brand)" />
            <span>
              <strong>{meta.title}</strong> is not on your Friends List yet.
              {incomingReqFromPartner
                ? ' They sent you a friend request — confirm E2EE codes to accept!'
                : ' Add them to verify E2EE codes, set a custom nickname, and see them in your Buddy List.'}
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
                <ShieldCheck size={13} /> Accept &amp; Verify E2EE
              </button>
            ) : outgoingReqToPartner ? (
              <span className="dm-pending-friend-pill">Friend Request Sent</span>
            ) : (
              <button
                type="button"
                className="primary-btn"
                style={{ padding: '6px 12px', fontSize: '0.76rem' }}
                onClick={() => void onSendFriendRequestByUid(meta.partnerUid!, meta.title)}
                id="dm-add-friend-btn"
              >
                <UserPlus size={13} /> Add to Friends List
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
            <strong>Post-Quantum Key Exchange Pending:</strong> Your device requested the
            ML-KEM-768 room key. As soon as an existing member is online (or if you restore your
            key backup in Settings), messages will unlock automatically.
          </div>
        )}

        {visibleMessages.length === 0 ? (
          <div
            style={{
              margin: 'auto',
              textAlign: 'center',
              maxWidth: 380,
              color: 'var(--text-muted)',
              fontSize: '0.86rem',
            }}
          >
            <p style={{ fontSize: '1.6rem', margin: '0 0 6px' }}>{meta.icon || '🔐'}</p>
            <strong style={{ color: 'var(--text-primary)' }}>
              Post-Quantum Encrypted Chat in {meta.title}
            </strong>
            <p style={{ margin: '6px 0 0' }}>
              Messages are encrypted on-device with ML-KEM-768 + AES-256-GCM.
              {isDm
                ? ' Send P2P photos, launch YaPoo! RetroCam, or hit BUZZ!!'
                : ' Try :), :D, <3, or click any member to Direct Message or Add Friend.'}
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
            const isSenderMuted = mutedUids.has(msg.senderId);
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
                        title="End-to-end encrypted (ML-KEM-768 + ECDH P-256 + AES-256-GCM)"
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
                          <MessageSquare size={12} /> Direct Message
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
                          <UserPlus size={12} /> Add to Friends List
                        </button>
                      )}
                      <button
                        type="button"
                        className="sender-popover-item"
                        onClick={() => {
                          setSenderMenu(null);
                          onToggleMuteUser(msg.senderId, senderDisplay);
                        }}
                      >
                        <BellOff size={12} /> {isSenderMuted ? 'Unmute User' : 'Mute User'}
                      </button>
                      <button
                        type="button"
                        className="sender-popover-item danger"
                        onClick={() => {
                          setSenderMenu(null);
                          onBlockUser(msg.senderId, senderDisplay);
                        }}
                      >
                        <Ban size={12} /> Block User
                      </button>
                    </div>
                  )}

                  {/* Peer-to-Peer Encrypted Media Bubble */}
                  {msg.kind === 'p2p_media' && msg.p2pMediaMeta ? (
                    <div className="p2p-media-bubble">
                      {msg.mediaPayload ? (
                        msg.mediaPayload.mediaType === 'image' ? (
                          <button
                            type="button"
                            className="p2p-photo-thumb-btn"
                            onClick={() => setLightboxMedia(msg.mediaPayload!)}
                            title="Click to view full-size photo"
                          >
                            <img
                              src={msg.mediaPayload.dataUrl}
                              alt={msg.mediaPayload.caption || 'Encrypted P2P photo'}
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
                              <div className="p2p-media-stats">{msg.mediaPayload.fileName}</div>
                            )}
                          </div>
                        )
                      ) : (
                        <div className="p2p-media-pending-card">
                          <div style={{ fontSize: '0.8rem', fontWeight: 700 }}>
                            {msg.p2pMediaMeta.mediaType === 'image'
                              ? '📷 Peer-to-Peer Photo'
                              : '🎵 Peer-to-Peer Audio'}{' '}
                            ({formatBytes(msg.p2pMediaMeta.optimizedBytes)})
                          </div>
                          <div className="p2p-media-stats">
                            Stored device-to-device only (never on server).
                          </div>
                          {isDm && (
                            <button
                              type="button"
                              className="ghost-btn"
                              style={{ marginTop: 6, padding: '4px 9px', fontSize: '0.72rem' }}
                              onClick={() => onRequestP2pMedia(msg.p2pMediaMeta!.mediaId)}
                            >
                              <RefreshCw size={11} /> Fetch via P2P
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
                        P2P Direct · {formatBytes(msg.p2pMediaMeta.optimizedBytes)}
                        {msg.p2pMediaMeta.originalBytes > msg.p2pMediaMeta.optimizedBytes
                          ? ` (saved ${Math.round(
                              (1 -
                                msg.p2pMediaMeta.optimizedBytes /
                                  msg.p2pMediaMeta.originalBytes) *
                                100
                            )}%)`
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
                </div>
                {isMine && (
                  <button
                    type="button"
                    className="msg-delete-btn"
                    title="Delete message"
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
          <div className="emoticon-popover" role="dialog" aria-label="Classic Emoticons">
            <div className="emoticon-popover-header">
              <span>Classic Emoticons</span>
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

        {/* Optimized P2P Media Preview Strip */}
        {(optimizingMedia || pendingMedia || mediaError) && (
          <div className="p2p-attach-strip">
            {optimizingMedia ? (
              <div className="p2p-media-stats">Optimizing photo &amp; stripping EXIF metadata...</div>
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
                    Ready for 100% P2P E2EE Transfer
                  </div>
                  <div className="p2p-media-stats">
                    {formatBytes(pendingMedia.originalBytes)} →{' '}
                    <strong>{formatBytes(pendingMedia.optimizedBytes)}</strong>
                    {savingsPct > 0 ? ` (${savingsPct}% smaller · EXIF stripped)` : ''}
                    {p2pStatus === 'connected'
                      ? ' · Peer Connected'
                      : ' · Auto-delivers when friend opens chat'}
                  </div>
                  {pendingMedia.mediaType === 'image' && (
                    <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                      <button
                        type="button"
                        className={`p2p-quality-chip ${qualityMode === 'balanced' ? 'active' : ''}`}
                        onClick={() => void handleToggleQuality('balanced')}
                      >
                        Balanced (960px)
                      </button>
                      <button
                        type="button"
                        className={`p2p-quality-chip ${qualityMode === 'compact' ? 'active' : ''}`}
                        onClick={() => void handleToggleQuality('compact')}
                      >
                        Compact (640px)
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
            title="Insert classic emoticon"
            onClick={() => setShowEmoticons((prev) => !prev)}
            id="emoticon-picker-btn"
          >
            <Smile size={19} />
          </button>
          {isDm && (
            <button
              type="button"
              className="composer-tool-btn"
              title="Send optimized photo or audio clip (100% Peer-to-Peer E2EE)"
              disabled={!hasEncryptionKey}
              onClick={() => mediaInputRef.current?.click()}
              id="attach-p2p-media-btn"
            >
              <ImagePlus size={19} />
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
                ? 'Add an optional caption for your P2P photo...'
                : hasEncryptionKey
                  ? `Encrypted message to ${meta.title}... (try :) or <3)`
                  : 'Waiting for post-quantum key exchange...'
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
            id="chat-send-btn"
          >
            <Send size={15} />
            <span>{pendingMedia ? 'Send P2P' : 'Send'}</span>
          </button>
        </div>
      </div>

      {/* Full-Size Photo Lightbox */}
      {lightboxMedia && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Encrypted Photo Preview"
          onClick={() => setLightboxMedia(null)}
        >
          <div className="lightbox-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header" style={{ marginBottom: 10 }}>
              <span style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--brand-deep)' }}>
                {lightboxMedia.caption || lightboxMedia.fileName || 'P2P Encrypted Photo'}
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
              alt={lightboxMedia.caption || 'P2P Photo'}
              className="lightbox-img"
            />
            <div className="p2p-media-stats" style={{ marginTop: 8, textAlign: 'center' }}>
              {lightboxMedia.width && lightboxMedia.height
                ? `${lightboxMedia.width}×${lightboxMedia.height} · `
                : ''}
              {formatBytes(lightboxMedia.optimizedBytes)} · Stored on-device only (P2P E2EE)
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
