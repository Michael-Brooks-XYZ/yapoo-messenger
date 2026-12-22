import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  BellOff,
  BellRing,
  Lock,
  MessageSquarePlus,
  Pencil,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smile,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { CLASSIC_EMOTICONS, parseEmoticons } from '../emoticons';
import {
  STATUS_META,
  formatShortTime,
  isProfileOnline,
  resolveFriendDisplay,
  type BuddyEntry,
  type Conversation,
  type DecryptedChatMessage,
  type TypingUser,
  type UserProfile,
} from '../types';
import { Avatar } from './Avatar';

interface ChatStageProps {
  isMobileLayout: boolean;
  myProfile: UserProfile | null;
  profilesMap: Map<string, UserProfile>;
  buddies: BuddyEntry[];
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
  onSelectTab: (conversationId: string) => void;
  onCloseTab: (conversationId: string) => void;
  onMobileBack: () => void;
  onSendMessage: (text: string) => Promise<void>;
  onSendBuzz: () => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onDeleteRoom: (conversationId: string) => Promise<void>;
  onTypingActivity: () => void;
  onOpenFirstRoom: () => void;
  onOpenCreateRoom: () => void;
  onOpenSendFriendRequest: () => void;
  onSendFriendRequestByUid: (targetUid: string, targetName: string) => Promise<void>;
  onEditFriend: (entry: BuddyEntry, profile: UserProfile | null) => void;
  onToggleMuteUser: (targetUid: string, targetName: string) => void;
  onBlockUser: (targetUid: string, targetName: string) => void;
  onOpenSecuritySettings: () => void;
}

export function ChatStage({
  isMobileLayout,
  myProfile,
  profilesMap,
  buddies,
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
  onSelectTab,
  onCloseTab,
  onMobileBack,
  onSendMessage,
  onSendBuzz,
  onDeleteMessage,
  onDeleteRoom,
  onTypingActivity,
  onOpenFirstRoom,
  onOpenCreateRoom,
  onOpenSendFriendRequest,
  onSendFriendRequestByUid,
  onEditFriend,
  onToggleMuteUser,
  onBlockUser,
  onOpenSecuritySettings,
}: ChatStageProps) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [showEmoticons, setShowEmoticons] = useState(false);
  const [senderMenu, setSenderMenu] = useState<{
    msgId: string;
    uid: string;
    name: string;
  } | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const buddyUids = new Set(buddies.map((b) => b.contactUid));
  const visibleMessages = messages.filter((m) => !blockedUids.has(m.senderId));

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [visibleMessages.length, activeConversation?.id]);

  useEffect(() => {
    setShowEmoticons(false);
    setSenderMenu(null);
  }, [activeConversation?.id]);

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

  const handleSubmit = async () => {
    const trimmed = draft.trim();
    if (!trimmed || sending || !hasEncryptionKey) return;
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
          Your account is private and hidden from any public directory. Share your{' '}
          <code>@{myProfile?.handle || 'handle'}</code> with people you trust, verify E2EE codes
          when accepting friend requests, or join a chat room.
        </p>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
          <button
            type="button"
            className="welcome-cta"
            onClick={onOpenSendFriendRequest}
            id="welcome-add-friend-btn"
          >
            <UserPlus size={16} /> Send Friend Request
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
            <h3 className="feature-item-title">Post-Quantum E2EE</h3>
            <p className="feature-item-desc">
              Hybrid ML-KEM-768 + ECDH P-256 + AES-256-GCM encryption with friend-acceptance code verification.
            </p>
          </div>
          <div className="feature-item">
            <h3 className="feature-item-title">Private &amp; Controlled</h3>
            <p className="feature-item-desc">
              No public user directory. Send friend requests by exact @handle, mute notifications, or block users.
            </p>
          </div>
          <div className="feature-item">
            <h3 className="feature-item-title">Custom MP3s &amp; BUZZ!!</h3>
            <p className="feature-item-desc">
              Upload your own MP3 alerts, test sounds &amp; full-screen buzz shakes, or disable animations anytime.
            </p>
          </div>
        </div>
      </main>
    );
  }

  const meta = getConversationMeta(activeConversation);
  const canDeleteRoom =
    activeConversation.type === 'room' && activeConversation.ownerId === myProfile?.uid;
  const isDmPartnerMuted = Boolean(meta.partnerUid && mutedUids.has(meta.partnerUid));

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
                  <span aria-hidden="true">{tabMeta.icon}</span>
                ) : (
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      backgroundColor:
                        tabMeta.partner && isProfileOnline(tabMeta.partner)
                          ? STATUS_META[tabMeta.partner.status].color
                          : 'var(--offline)',
                      flexShrink: 0,
                    }}
                  />
                )}
                <span className="im-tab-title">{tabMeta.title}</span>
                {unread > 0 && <span className="unread-pill">{unread}</span>}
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

      {/* Conversation Header */}
      <header className="chat-header">
        <div className="chat-header-left">
          <button
            type="button"
            className="mobile-back-btn"
            onClick={onMobileBack}
            aria-label="Back to chats"
            id="mobile-chat-back-btn"
          >
            <ArrowLeft size={18} />
          </button>
          {meta.icon ? (
            <span className="room-badge" aria-hidden="true">
              {meta.icon}
            </span>
          ) : (
            <Avatar
              name={meta.title}
              photoURL={meta.partner?.photoURL}
              status={
                meta.partner && isProfileOnline(meta.partner)
                  ? meta.partner.status
                  : 'offline'
              }
              showStatus
              size="sm"
            />
          )}
          <div className="chat-header-info">
            <div className="chat-header-title-row">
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
            </div>
            <div className="chat-header-sub">{meta.subtitle}</div>
          </div>
        </div>

        <div className="chat-header-actions">
          {meta.partnerUid && (
            <>
              <button
                type="button"
                className="ghost-btn"
                onClick={() => onToggleMuteUser(meta.partnerUid!, meta.title)}
                title={isDmPartnerMuted ? 'Unmute notifications from this friend' : 'Mute notifications from this friend'}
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
            title="Send a classic BUZZ!! to shake screens"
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

      {/* Real-Time Message Stream */}
      <div className="messages-scroll" role="log" aria-live="polite">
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
            ML-KEM-768 room key. As soon as an existing room member is online (or if you restore
            your key backup in Settings), messages will unlock automatically.
          </div>
        )}

        {visibleMessages.length === 0 ? (
          <div
            style={{
              margin: 'auto',
              textAlign: 'center',
              maxWidth: 360,
              color: 'var(--text-muted)',
              fontSize: '0.86rem',
            }}
          >
            <p style={{ fontSize: '1.6rem', margin: '0 0 6px' }}>{meta.icon || '🔐'}</p>
            <strong style={{ color: 'var(--text-primary)' }}>
              Post-Quantum Encrypted Chat in {meta.title}
            </strong>
            <p style={{ margin: '6px 0 0' }}>
              Every message is encrypted on your device with ML-KEM-768 + AES-256-GCM. Try{' '}
              <code>:)</code>, <code>:D</code>, <code>&lt;3</code>, or hit <strong>BUZZ!!</strong>.
            </p>
          </div>
        ) : (
          visibleMessages.map((msg) => {
            const isMine = msg.senderId === myProfile?.uid;
            const senderBuddy = isMine ? null : buddies.find((b) => b.contactUid === msg.senderId) || null;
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
                <Avatar name={senderDisplay} photoURL={senderProfile?.photoURL || msg.senderPhotoURL} size="xs" />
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
                        title="Friend request, mute, or block user"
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
                      {!isSenderFriend && (
                        <button
                          type="button"
                          className="sender-popover-item"
                          onClick={async () => {
                            setSenderMenu(null);
                            await onSendFriendRequestByUid(msg.senderId, msg.senderName);
                          }}
                        >
                          <UserPlus size={12} /> Send Friend Request
                        </button>
                      )}
                      <button
                        type="button"
                        className="sender-popover-item"
                        onClick={() => {
                          setSenderMenu(null);
                          onToggleMuteUser(msg.senderId, msg.senderName);
                        }}
                      >
                        <BellOff size={12} /> {isSenderMuted ? 'Unmute User' : 'Mute User'}
                      </button>
                      <button
                        type="button"
                        className="sender-popover-item danger"
                        onClick={() => {
                          setSenderMenu(null);
                          onBlockUser(msg.senderId, msg.senderName);
                        }}
                      >
                        <Ban size={12} /> Block User
                      </button>
                    </div>
                  )}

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

      {/* Live Typing Indicator */}
      <div className="typing-bar" aria-live="polite">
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
          <textarea
            ref={inputRef}
            id="chat-composer-input"
            className="composer-input"
            rows={1}
            maxLength={1500}
            disabled={!hasEncryptionKey}
            placeholder={
              hasEncryptionKey
                ? `Encrypted message to ${meta.title}... (try :) or <3)`
                : 'Waiting for post-quantum key exchange...'
            }
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              if (e.target.value.trim()) {
                onTypingActivity();
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              }
            }}
          />
          <button
            type="button"
            className="send-btn"
            disabled={!draft.trim() || sending || !hasEncryptionKey}
            onClick={handleSubmit}
            id="chat-send-btn"
          >
            <Send size={15} />
            <span>Send</span>
          </button>
        </div>
      </div>
    </main>
  );
}
