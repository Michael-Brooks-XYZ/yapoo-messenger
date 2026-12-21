import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  ExternalLink,
  LogIn,
  LogOut,
  Monitor,
  Smartphone,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  OperationType,
  auth,
  db,
  getStandaloneUrl,
  handleFirestoreError,
  isEmbeddedPreview,
  signInWithGoogle,
  signOutUser,
} from './firebase';
import { playBuzzSound, playMessageChime, playSignInChime } from './sounds';
import {
  makeDmId,
  type BuddyEntry,
  type ChatMessage,
  type Conversation,
  type MobileTab,
  type PresenceStatus,
  type TypingUser,
  type UserProfile,
  type ViewportPreference,
} from './types';
import { Avatar } from './components/Avatar';
import { BuddySidebar } from './components/BuddySidebar';
import { ChatStage } from './components/ChatStage';
import { MobileNav } from './components/MobileNav';
import { AddBuddyModal, CreateRoomModal, EditProfileModal } from './components/Modals';

const DEFAULT_ROOMS = [
  {
    id: 'room-lobby-general',
    name: 'Lobby — General',
    topic: 'Welcome to YaPoo Messenger! Say hello, test emoticons, or send a BUZZ!!',
    icon: '💬',
  },
  {
    id: 'room-90s-2000s',
    name: '90s & 2000s Nostalgia',
    topic: 'Throwback tunes, classic games, and dial-up era stories',
    icon: '📼',
  },
  {
    id: 'room-tech-lounge',
    name: 'Tech & Self-Hosting Lounge',
    topic: 'Docker setups, weekend builds, and cool gadgets',
    icon: '🐳',
  },
];

function deriveHandle(user: User): string {
  const base = (user.email?.split('@')[0] || user.displayName || 'yapoo_user')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '_')
    .replace(/^[_.-]+|[_.-]+$/g, '')
    .slice(0, 24);
  return base.length >= 2 ? base : `yapoo_${user.uid.slice(0, 6).toLowerCase()}`;
}

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authNotice, setAuthNotice] = useState<{
    message: string;
    showStandaloneLink?: boolean;
  } | null>(null);

  // Responsive layout & manual Desktop/Mobile switcher
  const [isNarrowViewport, setIsNarrowViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [viewportPref, setViewportPref] = useState<ViewportPreference>('auto');
  const [mobileTab, setMobileTab] = useState<MobileTab>('rooms');
  const [mobileShowingChat, setMobileShowingChat] = useState(false);

  // Messenger domain state
  const [profiles, setProfiles] = useState<UserProfile[]>([]);
  const [buddies, setBuddies] = useState<BuddyEntry[]>([]);
  const [rooms, setRooms] = useState<Conversation[]>([]);
  const [dms, setDms] = useState<Conversation[]>([]);
  const [openTabIds, setOpenTabIds] = useState<string[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [typingUsers, setTypingUsers] = useState<TypingUser[]>([]);
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});

  // UI controls & effects
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isBuzzing, setIsBuzzing] = useState(false);
  const [buzzCooldown, setBuzzCooldown] = useState(0);
  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [showAddBuddy, setShowAddBuddy] = useState(false);
  const [showEditProfile, setShowEditProfile] = useState(false);

  const lastMessageSeenRef = useRef<string | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const lastTypingWriteRef = useRef<number>(0);
  const seededRoomsRef = useRef(false);

  const isMobileLayout =
    viewportPref === 'mobile' || (viewportPref === 'auto' && isNarrowViewport);

  // Track viewport resize cleanly
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => setIsNarrowViewport(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  // Normalize 127.0.0.1 -> localhost on initial load for Firebase Auth compatibility
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.hostname === '127.0.0.1') {
      url.hostname = 'localhost';
      window.location.replace(url.toString());
    }
  }, []);

  // Buzz cooldown ticker
  useEffect(() => {
    if (buzzCooldown <= 0) return;
    const id = window.setInterval(() => {
      setBuzzCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [buzzCooldown]);

  const profilesMap = useMemo(() => {
    const map = new Map<string, UserProfile>();
    for (const p of profiles) {
      map.set(p.uid, p);
    }
    return map;
  }, [profiles]);

  const myProfile = user ? profilesMap.get(user.uid) || null : null;

  const allConversationsMap = useMemo(() => {
    const map = new Map<string, Conversation>();
    for (const r of rooms) map.set(r.id, r);
    for (const d of dms) map.set(d.id, d);
    return map;
  }, [rooms, dms]);

  const openTabs = useMemo(
    () =>
      openTabIds
        .map((id) => allConversationsMap.get(id))
        .filter((c): c is Conversation => Boolean(c)),
    [openTabIds, allConversationsMap]
  );

  const activeConversation = activeConversationId
    ? allConversationsMap.get(activeConversationId) || null
    : null;

  const triggerBuzzVisual = useCallback(() => {
    setIsBuzzing(true);
    playBuzzSound(soundEnabled);
    window.setTimeout(() => setIsBuzzing(false), 540);
  }, [soundEnabled]);

  // Ensure user's Firestore profile exists and mark them Available
  const ensureUserProfile = useCallback(async (signedInUser: User) => {
    const ref = doc(db, 'profiles', signedInUser.uid);
    try {
      const snap = await getDoc(ref);
      const safeName = Array.from((signedInUser.displayName || '').trim() || 'YaPoo Member')
        .slice(0, 60)
        .join('');
      const safePhoto = (signedInUser.photoURL || '').slice(0, 500);
      if (!snap.exists()) {
        await setDoc(ref, {
          uid: signedInUser.uid,
          displayName: safeName,
          handle: deriveHandle(signedInUser),
          photoURL: safePhoto,
          status: 'available',
          statusMessage: 'New on YaPoo Messenger!',
          lastSeenAt: serverTimestamp(),
          createdAt: serverTimestamp(),
        });
      } else {
        const existing = snap.data() as Partial<UserProfile>;
        await updateDoc(ref, {
          status: existing.status === 'offline' ? 'available' : existing.status || 'available',
          photoURL: safePhoto || existing.photoURL || '',
          lastSeenAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `profiles/${signedInUser.uid}`);
    }
  }, []);

  // Seed default starter public rooms once when an authenticated user sees an empty rooms list
  const seedDefaultRooms = useCallback(async (uid: string) => {
    if (seededRoomsRef.current) return;
    seededRoomsRef.current = true;
    for (const starter of DEFAULT_ROOMS) {
      const ref = doc(db, 'conversations', starter.id);
      try {
        const existing = await getDoc(ref);
        if (!existing.exists()) {
          await setDoc(ref, {
            type: 'room',
            isPublic: true,
            name: starter.name,
            topic: starter.topic,
            icon: starter.icon,
            ownerId: uid,
            participantIds: [uid],
            lastMessageId: '',
            lastMessageText: '',
            lastMessageSender: '',
            lastMessageSenderId: '',
            lastMessageAt: serverTimestamp(),
            createdAt: serverTimestamp(),
          });
        }
      } catch {
        // Ignore race condition if another user created the starter room simultaneously
      }
    }
  }, []);

  // Main Auth + Scoped Firestore Subscriptions
  useEffect(() => {
    let unsubProfiles: Unsubscribe | null = null;
    let unsubBuddies: Unsubscribe | null = null;
    let unsubRooms: Unsubscribe | null = null;
    let unsubDms: Unsubscribe | null = null;
    let heartbeatId: number | null = null;

    const cleanupDataListeners = () => {
      unsubProfiles?.();
      unsubBuddies?.();
      unsubRooms?.();
      unsubDms?.();
      unsubProfiles = null;
      unsubBuddies = null;
      unsubRooms = null;
      unsubDms = null;
      if (heartbeatId !== null) {
        window.clearInterval(heartbeatId);
        heartbeatId = null;
      }
    };

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      cleanupDataListeners();
      setUser(currentUser);
      setAuthReady(true);

      if (!currentUser) {
        setProfiles([]);
        setBuddies([]);
        setRooms([]);
        setDms([]);
        setOpenTabIds([]);
        setActiveConversationId(null);
        setMessages([]);
        setTypingUsers([]);
        setUnreadCounts({});
        seededRoomsRef.current = false;
        return;
      }

      setAuthNotice(null);
      ensureUserProfile(currentUser).catch(() => {});

      // Presence heartbeat every 60s
      heartbeatId = window.setInterval(() => {
        updateDoc(doc(db, 'profiles', currentUser.uid), {
          lastSeenAt: serverTimestamp(),
        }).catch(() => {});
      }, 60_000);

      // 1. Authenticated member directory & presence
      unsubProfiles = onSnapshot(
        collection(db, 'profiles'),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as UserProfile);
          setProfiles(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'profiles')
      );

      // 2. Caller's personal buddy list
      unsubBuddies = onSnapshot(
        query(collection(db, 'buddies'), where('ownerId', '==', currentUser.uid)),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<BuddyEntry, 'id'>),
          }));
          setBuddies(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'buddies')
      );

      // 3. Public chat rooms
      unsubRooms = onSnapshot(
        query(collection(db, 'conversations'), where('isPublic', '==', true)),
        (snap) => {
          const list = snap.docs
            .map((d) => ({
              id: d.id,
              ...(d.data() as Omit<Conversation, 'id'>),
            }))
            .sort((a, b) => a.name.localeCompare(b.name));
          setRooms(list);
          if (list.length === 0) {
            seedDefaultRooms(currentUser.uid).catch(() => {});
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'conversations')
      );

      // 4. Caller's private direct messages (single-field index, filtered client-side)
      unsubDms = onSnapshot(
        query(
          collection(db, 'conversations'),
          where('participantIds', 'array-contains', currentUser.uid)
        ),
        (snap) => {
          const list = snap.docs
            .map((d) => ({
              id: d.id,
              ...(d.data() as Omit<Conversation, 'id'>),
            }))
            .filter((c) => c.type === 'dm' && !c.isPublic);
          setDms(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'conversations')
      );
    });

    return () => {
      cleanupDataListeners();
      unsubAuth();
    };
  }, [ensureUserProfile, seedDefaultRooms]);

  // Active conversation messages + typing subscriptions
  useEffect(() => {
    if (!user || !activeConversationId) {
      setMessages([]);
      setTypingUsers([]);
      lastMessageSeenRef.current = null;
      return;
    }

    let initialLoad = true;
    const msgPath = `conversations/${activeConversationId}/messages`;
    const unsubMessages = onSnapshot(
      query(collection(db, msgPath), orderBy('createdAt', 'asc')),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ChatMessage, 'id'>),
        }));
        setMessages(list);

        const latest = list[list.length - 1];
        if (initialLoad) {
          initialLoad = false;
          lastMessageSeenRef.current = latest?.id || null;
        } else if (latest && latest.id !== lastMessageSeenRef.current) {
          lastMessageSeenRef.current = latest.id;
          if (latest.kind === 'buzz') {
            triggerBuzzVisual();
          } else if (latest.senderId !== user.uid) {
            playMessageChime(soundEnabled);
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, msgPath)
    );

    const typingPath = `conversations/${activeConversationId}/typing`;
    const unsubTyping = onSnapshot(
      collection(db, typingPath),
      (snap) => {
        const now = Date.now();
        const active = snap.docs
          .map((d) => d.data() as TypingUser)
          .filter((t) => {
            if (t.uid === user.uid) return false;
            if (!t.updatedAt) return true;
            return now - t.updatedAt.toMillis() < 8000;
          });
        setTypingUsers(active);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, typingPath)
    );

    return () => {
      unsubMessages();
      unsubTyping();
    };
  }, [user, activeConversationId, soundEnabled, triggerBuzzVisual]);

  const requireAuth = useCallback(async (): Promise<User | null> => {
    if (auth.currentUser) return auth.currentUser;
    const result = await signInWithGoogle();
    if (result.user) {
      playSignInChime(soundEnabled);
      setAuthNotice(null);
      return result.user;
    }
    if (result.errorMessage) {
      setAuthNotice({
        message: result.errorMessage,
        showStandaloneLink: result.needsStandaloneBrowser || isEmbeddedPreview(),
      });
    }
    return null;
  }, [soundEnabled]);

  const handleSignInClick = useCallback(async () => {
    await requireAuth();
  }, [requireAuth]);

  const handleSignOut = useCallback(async () => {
    if (auth.currentUser) {
      try {
        await updateDoc(doc(db, 'profiles', auth.currentUser.uid), {
          status: 'offline',
          lastSeenAt: serverTimestamp(),
        });
      } catch {
        // Best effort offline update before signing out
      }
    }
    await signOutUser();
  }, []);

  const openConversation = useCallback((conversationId: string) => {
    setActiveConversationId(conversationId);
    setOpenTabIds((prev) => (prev.includes(conversationId) ? prev : [...prev, conversationId]));
    setUnreadCounts((prev) => ({ ...prev, [conversationId]: 0 }));
    setMobileShowingChat(true);
  }, []);

  const closeTab = useCallback(
    (conversationId: string) => {
      setOpenTabIds((prev) => {
        const next = prev.filter((id) => id !== conversationId);
        if (activeConversationId === conversationId) {
          setActiveConversationId(next[next.length - 1] || null);
        }
        return next;
      });
    },
    [activeConversationId]
  );

  const handleStartDm = useCallback(
    async (target: UserProfile) => {
      const current = await requireAuth();
      if (!current || target.uid === current.uid) return;
      const dmId = makeDmId(current.uid, target.uid);
      const ref = doc(db, 'conversations', dmId);
      try {
        const existing = await getDoc(ref);
        if (existing.exists()) {
          if (existing.data()?.type !== 'dm') {
            return;
          }
        } else {
          await setDoc(ref, {
            type: 'dm',
            isPublic: false,
            name: Array.from(target.displayName).slice(0, 80).join(''),
            topic: 'Private Direct Message',
            icon: '',
            ownerId: current.uid,
            participantIds: [current.uid, target.uid].sort(),
            lastMessageId: '',
            lastMessageText: '',
            lastMessageSender: '',
            lastMessageSenderId: '',
            lastMessageAt: serverTimestamp(),
            createdAt: serverTimestamp(),
          });
        }
        openConversation(dmId);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `conversations/${dmId}`);
      }
    },
    [requireAuth, openConversation]
  );

  const handleCreateRoom = useCallback(
    async (name: string, topic: string, icon: string) => {
      const current = await requireAuth();
      if (!current) return;
      try {
        const created = await addDoc(collection(db, 'conversations'), {
          type: 'room',
          isPublic: true,
          name: Array.from(name).slice(0, 80).join(''),
          topic: Array.from(topic).slice(0, 160).join(''),
          icon: Array.from(icon).slice(0, 16).join(''),
          ownerId: current.uid,
          participantIds: [current.uid],
          lastMessageId: '',
          lastMessageText: '',
          lastMessageSender: '',
          lastMessageSenderId: '',
          lastMessageAt: serverTimestamp(),
          createdAt: serverTimestamp(),
        });
        openConversation(created.id);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'conversations');
      }
    },
    [requireAuth, openConversation]
  );

  const handleDeleteRoom = useCallback(
    async (conversationId: string) => {
      if (!auth.currentUser) return;
      try {
        await deleteDoc(doc(db, 'conversations', conversationId));
        closeTab(conversationId);
        setMobileShowingChat(false);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `conversations/${conversationId}`);
      }
    },
    [closeTab]
  );

  const handleAddBuddy = useCallback(
    async (target: UserProfile, group: string, nickname: string) => {
      const current = await requireAuth();
      if (!current || target.uid === current.uid) return;
      const buddyId = `${current.uid}_${target.uid}`;
      const buddyRef = doc(db, 'buddies', buddyId);
      const safeGroup = Array.from(group).slice(0, 40).join('') || 'Friends';
      const safeNickname = Array.from(nickname).slice(0, 60).join('');
      try {
        const existing = await getDoc(buddyRef);
        if (existing.exists()) {
          await updateDoc(buddyRef, {
            group: safeGroup,
            nickname: safeNickname,
          });
        } else {
          await setDoc(buddyRef, {
            ownerId: current.uid,
            contactUid: target.uid,
            group: safeGroup,
            nickname: safeNickname,
            createdAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `buddies/${buddyId}`);
      }
    },
    [requireAuth]
  );

  const handleRemoveBuddy = useCallback(async (buddyId: string) => {
    if (!auth.currentUser) return;
    try {
      await deleteDoc(doc(db, 'buddies', buddyId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `buddies/${buddyId}`);
    }
  }, []);

  const handleUpdateStatus = useCallback(async (status: PresenceStatus) => {
    const current = await requireAuth();
    if (!current) return;
    try {
      await updateDoc(doc(db, 'profiles', current.uid), {
        status,
        lastSeenAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `profiles/${current.uid}`);
    }
  }, [requireAuth]);

  const handleUpdateStatusMessage = useCallback(async (statusMessage: string) => {
    const current = await requireAuth();
    if (!current) return;
    try {
      await updateDoc(doc(db, 'profiles', current.uid), {
        statusMessage: statusMessage.slice(0, 140),
        lastSeenAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `profiles/${current.uid}`);
    }
  }, [requireAuth]);

  const handleSaveProfile = useCallback(
    async (displayName: string, handle: string, statusMessage: string) => {
      const current = await requireAuth();
      if (!current) return;
      try {
        await updateDoc(doc(db, 'profiles', current.uid), {
          displayName,
          handle,
          statusMessage,
          lastSeenAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `profiles/${current.uid}`);
      }
    },
    [requireAuth]
  );

  const clearTypingIndicator = useCallback(async (convId: string, uid: string) => {
    try {
      await deleteDoc(doc(db, 'conversations', convId, 'typing', uid));
    } catch {
      // Ignore if already cleared
    }
  }, []);

  const handleTypingActivity = useCallback(() => {
    if (!auth.currentUser || !activeConversationId) return;
    const uid = auth.currentUser.uid;
    const convId = activeConversationId;
    const senderName = (myProfile?.displayName || auth.currentUser.displayName || 'YaPoo Member').slice(0, 60);
    const now = Date.now();

    if (now - lastTypingWriteRef.current > 2500) {
      lastTypingWriteRef.current = now;
      setDoc(doc(db, 'conversations', convId, 'typing', uid), {
        uid,
        displayName: senderName,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }

    if (typingTimerRef.current !== null) {
      window.clearTimeout(typingTimerRef.current);
    }
    typingTimerRef.current = window.setTimeout(() => {
      clearTypingIndicator(convId, uid);
    }, 4500);
  }, [activeConversationId, myProfile?.displayName, clearTypingIndicator]);

  const handleSendMessage = useCallback(
    async (text: string) => {
      const current = await requireAuth();
      if (!current || !activeConversationId) return;
      const senderName = Array.from(
        (myProfile?.displayName || current.displayName || '').trim() || 'YaPoo Member'
      )
        .slice(0, 60)
        .join('');
      const senderPhoto = (myProfile?.photoURL || current.photoURL || '').slice(0, 500);
      const cleanText = Array.from(text.trim()).slice(0, 1500).join('');
      if (!cleanText) return;
      const previewText = Array.from(cleanText).slice(0, 200).join('');

      const msgPath = `conversations/${activeConversationId}/messages`;
      try {
        const batch = writeBatch(db);
        const msgRef = doc(collection(db, msgPath));
        batch.set(msgRef, {
          senderId: current.uid,
          senderName,
          senderPhotoURL: senderPhoto,
          text: cleanText,
          kind: 'text',
          createdAt: serverTimestamp(),
        });
        batch.update(doc(db, 'conversations', activeConversationId), {
          lastMessageId: msgRef.id,
          lastMessageText: previewText,
          lastMessageSender: senderName,
          lastMessageSenderId: current.uid,
          lastMessageAt: serverTimestamp(),
        });
        await batch.commit();
        clearTypingIndicator(activeConversationId, current.uid);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, msgPath);
      }
    },
    [requireAuth, activeConversationId, myProfile, clearTypingIndicator]
  );

  const handleSendBuzz = useCallback(async () => {
    if (buzzCooldown > 0) return;
    const current = await requireAuth();
    if (!current || !activeConversationId) return;
    const senderName = (myProfile?.displayName || current.displayName || 'YaPoo Member').slice(0, 60);
    const senderPhoto = (myProfile?.photoURL || current.photoURL || '').slice(0, 500);
    const msgPath = `conversations/${activeConversationId}/messages`;

    setBuzzCooldown(5);
    try {
      const batch = writeBatch(db);
      const msgRef = doc(collection(db, msgPath));
      batch.set(msgRef, {
        senderId: current.uid,
        senderName,
        senderPhotoURL: senderPhoto,
        text: 'BUZZ!!!',
        kind: 'buzz',
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'conversations', activeConversationId), {
        lastMessageId: msgRef.id,
        lastMessageText: 'BUZZ!!!',
        lastMessageSender: senderName,
        lastMessageSenderId: current.uid,
        lastMessageAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, msgPath);
    }
  }, [buzzCooldown, requireAuth, activeConversationId, myProfile]);

  const handleDeleteMessage = useCallback(
    async (messageId: string) => {
      if (!auth.currentUser || !activeConversationId) return;
      const msgDocPath = `conversations/${activeConversationId}/messages/${messageId}`;
      try {
        await deleteDoc(doc(db, 'conversations', activeConversationId, 'messages', messageId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, msgDocPath);
      }
    },
    [activeConversationId]
  );

  const totalUnread = Object.values(unreadCounts).reduce((sum, n) => sum + n, 0);
  const existingBuddyUids = useMemo(
    () => new Set(buddies.map((b) => b.contactUid)),
    [buddies]
  );

  const showSidebarPane = !isMobileLayout || !mobileShowingChat;
  const showChatPane = !isMobileLayout || mobileShowingChat;

  return (
    <div
      className={`app-shell ${viewportPref === 'mobile' ? 'preview-mobile' : ''} ${
        isMobileLayout ? 'is-mobile-layout' : ''
      }`}
    >
      <div className="app-frame">
        {/* Top Messenger Chrome */}
        <header className="topbar">
          <div className="brand-lockup">
            <img src="/icon-192.png" alt="YaPoo Messenger logo" className="brand-logo" />
            <div className="brand-text">
              <h1 className="brand-title">
                YaPoo<span className="brand-bang">!</span> Messenger
              </h1>
              <span className="brand-tagline">Desktop &amp; Mobile Instant Messaging</span>
            </div>
          </div>

          <div className="topbar-actions">
            {/* Desktop / Mobile View Switcher */}
            <div className="view-toggle" role="group" aria-label="Layout Mode">
              <button
                type="button"
                className={`view-toggle-btn ${!isMobileLayout ? 'active' : ''}`}
                onClick={() => {
                  setViewportPref('desktop');
                }}
                title="Desktop Workbench View"
                id="mode-desktop-btn"
              >
                <Monitor size={13} /> Desktop
              </button>
              <button
                type="button"
                className={`view-toggle-btn ${isMobileLayout ? 'active' : ''}`}
                onClick={() => {
                  setViewportPref('mobile');
                  setMobileShowingChat(Boolean(activeConversationId));
                }}
                title="Mobile App View"
                id="mode-mobile-btn"
              >
                <Smartphone size={13} /> Mobile
              </button>
            </div>

            <button
              type="button"
              className="topbar-icon-btn"
              onClick={() => setSoundEnabled((prev) => !prev)}
              title={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
              aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
              id="toggle-sound-btn"
            >
              {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
            </button>

            {authReady && user ? (
              <>
                <span className="topbar-user-pill view-toggle-desktop-hide">
                  <Avatar
                    name={myProfile?.displayName || user.displayName || 'Me'}
                    photoURL={myProfile?.photoURL || user.photoURL || ''}
                    size="xs"
                  />
                  <span>{myProfile?.displayName || user.displayName || 'Signed In'}</span>
                </span>
                <button
                  type="button"
                  className="topbar-icon-btn"
                  onClick={handleSignOut}
                  title="Sign Out"
                  aria-label="Sign Out"
                  id="topbar-signout-btn"
                >
                  <LogOut size={16} />
                </button>
              </>
            ) : (
              <button
                type="button"
                className="topbar-signin-btn"
                onClick={handleSignInClick}
                id="topbar-signin-btn"
              >
                <LogIn size={14} /> Sign in with Google
              </button>
            )}
          </div>
        </header>

        {/* Auth / Embedded Preview Fallback Notice */}
        {authNotice && (
          <div className="alert-banner" role="alert">
            <span>{authNotice.message}</span>
            <div className="alert-banner-actions">
              {authNotice.showStandaloneLink && (
                <a
                  href={getStandaloneUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="standalone-link"
                >
                  <ExternalLink size={13} /> Open in Browser to Sign In
                </a>
              )}
              <button
                type="button"
                className="alert-dismiss"
                aria-label="Dismiss notice"
                onClick={() => setAuthNotice(null)}
              >
                <X size={15} />
              </button>
            </div>
          </div>
        )}

        {/* Workspace */}
        <div className="workspace">
          {showSidebarPane && (
            <BuddySidebar
              isAuthenticated={Boolean(user)}
              isMobileLayout={isMobileLayout}
              mobileTab={mobileTab}
              myProfile={myProfile}
              profilesMap={profilesMap}
              buddies={buddies}
              rooms={rooms}
              dms={dms}
              activeConversationId={activeConversationId}
              unreadCounts={unreadCounts}
              soundEnabled={soundEnabled}
              onToggleSound={() => setSoundEnabled((prev) => !prev)}
              onSignIn={handleSignInClick}
              onSignOut={handleSignOut}
              onUpdateStatus={handleUpdateStatus}
              onUpdateStatusMessage={handleUpdateStatusMessage}
              onOpenConversation={openConversation}
              onStartDm={handleStartDm}
              onRemoveBuddy={handleRemoveBuddy}
              onOpenAddBuddy={async () => {
                const authed = await requireAuth();
                if (authed) setShowAddBuddy(true);
              }}
              onOpenCreateRoom={async () => {
                const authed = await requireAuth();
                if (authed) setShowCreateRoom(true);
              }}
              onOpenEditProfile={() => setShowEditProfile(true)}
            />
          )}

          {showChatPane && (
            <ChatStage
              isAuthenticated={Boolean(user)}
              isMobileLayout={isMobileLayout}
              myProfile={myProfile}
              profilesMap={profilesMap}
              openTabs={openTabs}
              activeConversation={activeConversation}
              messages={messages}
              typingUsers={typingUsers}
              unreadCounts={unreadCounts}
              isBuzzing={isBuzzing}
              buzzCooldownSeconds={buzzCooldown}
              onSelectTab={openConversation}
              onCloseTab={closeTab}
              onMobileBack={() => setMobileShowingChat(false)}
              onSendMessage={handleSendMessage}
              onSendBuzz={handleSendBuzz}
              onDeleteMessage={handleDeleteMessage}
              onDeleteRoom={handleDeleteRoom}
              onTypingActivity={handleTypingActivity}
              onSignIn={handleSignInClick}
              onOpenFirstRoom={() => {
                if (rooms[0]) openConversation(rooms[0].id);
              }}
              onOpenCreateRoom={async () => {
                const authed = await requireAuth();
                if (authed) setShowCreateRoom(true);
              }}
            />
          )}
        </div>

        {/* Mobile Bottom Tab Bar */}
        {isMobileLayout && !mobileShowingChat && (
          <MobileNav
            activeTab={mobileTab}
            totalUnread={totalUnread}
            onSelectTab={(tab) => {
              setMobileTab(tab);
              setMobileShowingChat(false);
            }}
          />
        )}
      </div>

      {/* Modals */}
      {showCreateRoom && (
        <CreateRoomModal
          onClose={() => setShowCreateRoom(false)}
          onCreate={handleCreateRoom}
        />
      )}

      {showAddBuddy && user && (
        <AddBuddyModal
          myUid={user.uid}
          existingBuddyUids={existingBuddyUids}
          allProfiles={profiles}
          onClose={() => setShowAddBuddy(false)}
          onAddBuddy={handleAddBuddy}
          onStartDm={handleStartDm}
        />
      )}

      {showEditProfile && myProfile && (
        <EditProfileModal
          profile={myProfile}
          onClose={() => setShowEditProfile(false)}
          onSave={handleSaveProfile}
        />
      )}
    </div>
  );
}
export default App;
