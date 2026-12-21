import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BellRing,
  LogIn,
  MessageSquarePlus,
  Send,
  Smile,
  Trash2,
  X,
} from 'lucide-react';
import { CLASSIC_EMOTICONS, parseEmoticons } from '../emoticons';
import {
  STATUS_META,
  formatShortTime,
  isProfileOnline,
  type ChatMessage,
  type Conversation,
  type TypingUser,
  type UserProfile,
} from '../types';
import { Avatar } from './Avatar';

interface ChatStageProps {
  isAuthenticated: boolean;
  isMobileLayout: boolean;
  myProfile: UserProfile | null;
  profilesMap: Map<string, UserProfile>;
  openTabs: Conversation[];
  activeConversation: Conversation | null;
  messages: ChatMessage[];
  typingUsers: TypingUser[];
  unreadCounts: Record<string, number>;
  isBuzzing: boolean;
  buzzCooldownSeconds: number;
  onSelectTab: (conversationId: string) => void;
  onCloseTab: (conversationId: string) => void;
  onMobileBack: () => void;
  onSendMessage: (text: string) => Promise<void>;
  onSendBuzz: () => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onDeleteRoom: (conversationId: string) => Promise<void>;
  onTypingActivity: () => void;
  onSignIn: () => void;
  onOpenFirstRoom: () => void;
  onOpenCreateRoom: () => void;
}

export function ChatStage({
  isAuthenticated,
  isMobileLayout,
  myProfile,
  profilesMap,
  openTabs,
  activeConversation,
  messages,
  typingUsers,
  unreadCounts,
  isBuzzing,
  buzzCooldownSeconds,
  onSelectTab,
  onCloseTab,
  onMobileBack,
  onSendMessage,
  onSendBuzz,
  onDeleteMessage,
  onDeleteRoom,
  onTypingActivity,
  onSignIn,
  onOpenFirstRoom,
  onOpenCreateRoom,
}: ChatStageProps) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [showEmoticons, setShowEmoticons] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeConversation?.id]);

  useEffect(() => {
    setShowEmoticons(false);
  }, [activeConversation?.id]);

  const getConversationMeta = (conv: Conversation) => {
    if (conv.type === 'room') {
      return {
        title: conv.name,
        subtitle: conv.topic || 'Public Chat Room',
        icon: conv.icon || '💬',
        partner: null as UserProfile | null,
      };
    }
    const otherUid = conv.participantIds.find((id) => id !== myProfile?.uid);
    const partner = otherUid ? profilesMap.get(otherUid) || null : null;
    const online = partner ? isProfileOnline(partner) : false;
    return {
      title: partner?.displayName || conv.name || 'Direct Chat',
      subtitle: partner
        ? partner.statusMessage ||
          `@${partner.handle} · ${online ? STATUS_META[partner.status].label : 'Offline'}`
        : 'Private direct message',
      icon: null,
      partner,
    };
  };

  const handleSubmit = async () => {
    const trimmed = draft.trim();
    if (!trimmed || sending) return;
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

  // Welcome / Empty state
  if (!activeConversation) {
    return (
      <main className="welcome-stage" aria-label="Welcome to YaPoo Messenger">
        <img src="/icon-512.png" alt="YaPoo Messenger icon" className="welcome-logo" />
        <h2 className="welcome-heading">
          {isAuthenticated
            ? `Welcome back, ${myProfile?.displayName || 'friend'}!`
            : 'Classic Instant Messaging, Reborn.'}
        </h2>
        <p className="welcome-sub">
          {isAuthenticated
            ? 'Pick a public chat room or click any buddy on your list to open a tabbed IM window, drop classic emoticons, or send a BUZZ!!'
            : 'Bring back the joy of classic Buddy Lists, multi-tab desktop IMs, mobile-first chats, expressive emoticons, and the iconic BUZZ!! alert.'}
        </p>

        {!isAuthenticated ? (
          <button
            type="button"
            className="welcome-cta"
            onClick={onSignIn}
            id="welcome-signin-btn"
          >
            <LogIn size={18} /> Sign in with Google to Start Chatting
          </button>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
            <button
              type="button"
              className="welcome-cta"
              onClick={onOpenFirstRoom}
              id="welcome-join-lobby-btn"
            >
              Join Lobby Chat Room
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
        )}

        <div className="feature-strip">
          <div className="feature-item">
            <h3 className="feature-item-title">Live Buddy Lists</h3>
            <p className="feature-item-desc">
              Real-time presence orbs, custom status messages, and instant 1-on-1 direct messages.
            </p>
          </div>
          <div className="feature-item">
            <h3 className="feature-item-title">BUZZ!! &amp; Emoticons</h3>
            <p className="feature-item-desc">
              Shake your buddy&apos;s chat window with retro chimes and classic shortcuts like :) :D &lt;3.
            </p>
          </div>
          <div className="feature-item">
            <h3 className="feature-item-title">Desktop &amp; Mobile</h3>
            <p className="feature-item-desc">
              Multi-tab desktop IM workbench that adapts seamlessly into a thumb-friendly mobile messenger.
            </p>
          </div>
        </div>
      </main>
    );
  }

  const meta = getConversationMeta(activeConversation);
  const canDeleteRoom =
    isAuthenticated &&
    activeConversation.type === 'room' &&
    activeConversation.ownerId === myProfile?.uid;

  return (
    <main
      className={`chat-stage ${isBuzzing ? 'buzzing' : ''}`}
      aria-label={`Chat: ${meta.title}`}
    >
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
            <h2 className="chat-header-title">{meta.title}</h2>
            <div className="chat-header-sub">{meta.subtitle}</div>
          </div>
        </div>

        <div className="chat-header-actions">
          <button
            type="button"
            className="buzz-btn"
            onClick={onSendBuzz}
            disabled={buzzCooldownSeconds > 0}
            title="Send a classic BUZZ!! to get attention"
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
        {messages.length === 0 ? (
          <div
            style={{
              margin: 'auto',
              textAlign: 'center',
              maxWidth: 340,
              color: 'var(--text-muted)',
              fontSize: '0.86rem',
            }}
          >
            <p style={{ fontSize: '1.6rem', margin: '0 0 6px' }}>{meta.icon || '👋'}</p>
            <strong style={{ color: 'var(--text-primary)' }}>Say hello in {meta.title}!</strong>
            <p style={{ margin: '6px 0 0' }}>
              Try classic shortcuts like <code>:)</code>, <code>:D</code>, <code>&lt;3</code>, or hit{' '}
              <strong>BUZZ!!</strong> above.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            if (msg.kind === 'buzz') {
              return (
                <div key={msg.id} className="buzz-event">
                  <BellRing size={15} />
                  <span>{msg.senderName} sent a BUZZ!!!</span>
                  <span style={{ fontSize: '0.7rem', opacity: 0.75 }}>
                    {formatShortTime(msg.createdAt)}
                  </span>
                </div>
              );
            }

            const isMine = msg.senderId === myProfile?.uid;
            const segments = parseEmoticons(msg.text);

            return (
              <div key={msg.id} className={`message-row ${isMine ? 'mine' : ''}`}>
                <Avatar
                  name={msg.senderName}
                  photoURL={msg.senderPhotoURL}
                  size="xs"
                />
                <div className="message-bubble">
                  <div className="message-meta">
                    <span className="message-sender">{msg.senderName}</span>
                    <span className="message-time">{formatShortTime(msg.createdAt)}</span>
                  </div>
                  <div className="message-body">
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
        {typingUsers.length > 0 && (
          <>
            <span className="typing-dots" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            <span>
              {typingUsers.length === 1
                ? `${typingUsers[0].displayName} is typing...`
                : `${typingUsers.map((t) => t.displayName).slice(0, 2).join(', ')} are typing...`}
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
            placeholder={`Message ${meta.title}... (try :) or <3)`}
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
            disabled={!draft.trim() || sending}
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
