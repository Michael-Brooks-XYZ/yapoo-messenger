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
  BellRing,
  ExternalLink,
  LogIn,
  LogOut,
  Monitor,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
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
import {
  PQ_ALGORITHM,
  decryptMessagePayload,
  encryptMessagePayload,
  generateConversationKeyBytes,
  generateDeviceIdentity,
  loadOrCreateDeviceIdentity,
  saveDeviceIdentity,
  unwrapConversationKey,
  validateImportedIdentity,
  wrapConversationKey,
  type StoredDeviceIdentity,
} from './crypto/pqe2ee';
import {
  loadSoundSettings,
  playActionSound,
  saveSoundSettings,
  type SoundSettings,
} from './sounds';
import {
  makeDmId,
  type BuddyEntry,
  type ChatMessage,
  type Conversation,
  type ConversationKeyBox,
  type ConversationKeyRequest,
  type DecryptedChatMessage,
  type MobileTab,
  type PresenceStatus,
  type TypingUser,
  type UserKeyBundle,
  type UserProfile,
  type ViewportPreference,
} from './types';
import { Avatar } from './components/Avatar';
import { BuddySidebar } from './components/BuddySidebar';
import { ChatStage } from './components/ChatStage';
import { MobileNav } from './components/MobileNav';
import { AddBuddyModal, CreateRoomModal, EditProfileModal } from './components/Modals';
import { SettingsModal, type SettingsTab } from './components/SettingsModal';

const ENCRYPTED_PLACEHOLDER = '🔒 Encrypted message';
const ANIMATIONS_STORAGE_KEY = 'yapoo_animations_enabled_v1';

const DEFAULT_ROOMS = [
  {
    id: 'room-lobby-general',
    name: 'Lobby — General',
    topic: 'Welcome to YaPoo Messenger! Post-quantum E2EE chat, emoticons, and BUZZ!!',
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
    topic: 'Docker setups, post-quantum security, and weekend builds',
    icon: '🐳',
  },
];

function loadInitialAnimationsPref(): boolean {
  try {
    const stored = localStorage.getItem(ANIMATIONS_STORAGE_KEY);
    if (stored === 'true') return true;
    if (stored === 'false') return false;
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined' && window.matchMedia) {
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  return true;
}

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
  const [userKeysMap, setUserKeysMap] = useState<Map<string, UserKeyBundle>>(new Map());
  const [buddies, setBuddies] = useState<BuddyEntry[]>([]);
  const [rooms, setRooms] = useState<Conversation[]>([]);
  const [dms, setDms] = useState<Conversation[]>([]);
  const [openTabIds, setOpenTabIds] = useState<string[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [rawMessages, setRawMessages] = useState<ChatMessage[]>([]);
  const [decryptedMessages, setDecryptedMessages] = useState<DecryptedChatMessage[]>([]);
  const [typingUsers, setTypingUsers] = useState<TypingUser[]>([]);
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});

  // Post-Quantum E2EE state
  const [deviceIdentity, setDeviceIdentity] = useState<StoredDeviceIdentity | null>(null);
  const cekCacheRef = useRef<Map<string, Uint8Array>>(new Map());
  const [activeCekVersion, setActiveCekVersion] = useState(0);
  const [isSyncingKey, setIsSyncingKey] = useState(false);

  // Sound, Motion, Buzz & UI controls
  const [soundSettings, setSoundSettings] = useState<SoundSettings>(() => loadSoundSettings());
  const [animationsEnabled, setAnimationsEnabled] = useState<boolean>(() =>
    loadInitialAnimationsPref()
  );
  const [screenBuzzing, setScreenBuzzing] = useState(false);
  const [statusPulse, setStatusPulse] = useState(false);
  const [buzzCooldown, setBuzzCooldown] = useState(0);
  const [toast, setToast] = useState<{ text: string; variant?: 'default' | 'buzz' } | null>(null);

  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [showAddBuddy, setShowAddBuddy] = useState(false);
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [settingsModalTab, setSettingsModalTab] = useState<SettingsTab | null>(null);

  const lastMessageSeenRef = useRef<string | null>(null);
  const convBuzzSeenRef = useRef<Map<string, string>>(new Map());
  const convInitLoadedRef = useRef(false);
  const typingTimerRef = useRef<number | null>(null);
  const lastTypingWriteRef = useRef<number>(0);
  const seededRoomsRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);
  const soundSettingsRef = useRef(soundSettings);
  soundSettingsRef.current = soundSettings;

  const isMobileLayout =
    viewportPref === 'mobile' || (viewportPref === 'auto' && isNarrowViewport);

  const showToast = useCallback((text: string, variant: 'default' | 'buzz' = 'default') => {
    setToast({ text, variant });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 2800);
  }, []);

  const updateSoundSettings = useCallback((next: SoundSettings) => {
    setSoundSettings(next);
    saveSoundSettings(next);
  }, []);

  const toggleAnimations = useCallback(
    (enabled: boolean) => {
      setAnimationsEnabled(enabled);
      try {
        localStorage.setItem(ANIMATIONS_STORAGE_KEY, String(enabled));
      } catch {
        // ignore
      }
      showToast(enabled ? 'UI animations & screen shake enabled' : 'UI animations disabled');
    },
    [showToast]
  );

  // Full-screen buzz shake + sound + toast
  const triggerFullScreenBuzz = useCallback(
    (senderLabel?: string, forceSound = false) => {
      playActionSound('buzz', soundSettingsRef.current, forceSound);
      setScreenBuzzing(false);
      window.requestAnimationFrame(() => {
        setScreenBuzzing(true);
        window.setTimeout(() => setScreenBuzzing(false), 680);
      });
      showToast(
        senderLabel ? `BUZZ!!! from ${senderLabel}` : 'BUZZ!!! Test Alert',
        'buzz'
      );
    },
    [showToast]
  );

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

  // Publish public PQ + ECDH key bundle to /userKeys/{uid}, reconciling monotonic keyVersion across devices
  const publishUserKeyBundle = useCallback(
    async (identity: StoredDeviceIdentity): Promise<StoredDeviceIdentity> => {
      const ref = doc(db, 'userKeys', identity.uid);
      let synced = identity;
      try {
        const existingSnap = await getDoc(ref);
        if (existingSnap.exists()) {
          const remote = existingSnap.data() as Partial<UserKeyBundle>;
          const remoteVer = typeof remote.keyVersion === 'number' ? remote.keyVersion : 1;
          const sameKeys =
            remote.pqPublicKey === identity.pqPublicKeyB64 &&
            remote.ecdhPublicKey === identity.ecdhPublicKeyB64;
          const nextVer = sameKeys
            ? Math.max(identity.keyVersion, remoteVer)
            : Math.max(identity.keyVersion, remoteVer + 1);
          if (nextVer !== identity.keyVersion) {
            synced = { ...identity, keyVersion: nextVer };
            saveDeviceIdentity(synced);
          }
        }
        await setDoc(ref, {
          uid: synced.uid,
          pqPublicKey: synced.pqPublicKeyB64,
          ecdhPublicKey: synced.ecdhPublicKeyB64,
          keyFingerprint: synced.keyFingerprint,
          keyVersion: synced.keyVersion,
          algorithm: PQ_ALGORITHM,
          updatedAt: serverTimestamp(),
        });
        return synced;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `userKeys/${identity.uid}`);
      }
    },
    []
  );

  // Write wrapped CEK keyBox for a recipient
  const writeKeyBoxForRecipient = useCallback(
    async (
      conversationId: string,
      cekBytes: Uint8Array,
      senderUid: string,
      recipientUid: string,
      recipientBundle: { pqPublicKey: string; ecdhPublicKey: string; keyVersion: number }
    ) => {
      const envelope = await wrapConversationKey(
        cekBytes,
        recipientBundle.pqPublicKey,
        recipientBundle.ecdhPublicKey,
        conversationId,
        recipientUid
      );
      const boxRef = doc(db, 'conversations', conversationId, 'keyBoxes', recipientUid);
      await setDoc(boxRef, {
        recipientUid,
        senderUid,
        keyVersion: recipientBundle.keyVersion,
        algorithm: envelope.algorithm,
        kemCiphertext: envelope.kemCiphertext,
        ephemeralEcdhPub: envelope.ephemeralEcdhPub,
        iv: envelope.iv,
        wrappedKey: envelope.wrappedKey,
        createdAt: serverTimestamp(),
      });
    },
    []
  );

  // Ensure user's Firestore profile & PQ device identity exist
  const ensureUserProfileAndKeys = useCallback(
    async (signedInUser: User) => {
      const localIdentity = await loadOrCreateDeviceIdentity(signedInUser.uid);
      const identity = await publishUserKeyBundle(localIdentity);
      setDeviceIdentity(identity);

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
            statusMessage: 'Protected with Post-Quantum E2EE!',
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
      return identity;
    },
    [publishUserKeyBundle]
  );

  // Seed default starter public rooms once when an authenticated user sees an empty rooms list
  const seedDefaultRooms = useCallback(
    async (uid: string, identity: StoredDeviceIdentity | null) => {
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
            if (identity) {
              const cek = generateConversationKeyBytes();
              cekCacheRef.current.set(starter.id, cek);
              await writeKeyBoxForRecipient(starter.id, cek, uid, uid, {
                pqPublicKey: identity.pqPublicKeyB64,
                ecdhPublicKey: identity.ecdhPublicKeyB64,
                keyVersion: identity.keyVersion,
              });
            }
          }
        } catch {
          // Ignore race condition if another user created the starter room simultaneously
        }
      }
    },
    [writeKeyBoxForRecipient]
  );

  // Main Auth + Scoped Firestore Subscriptions
  useEffect(() => {
    let unsubProfiles: Unsubscribe | null = null;
    let unsubUserKeys: Unsubscribe | null = null;
    let unsubBuddies: Unsubscribe | null = null;
    let unsubRooms: Unsubscribe | null = null;
    let unsubDms: Unsubscribe | null = null;
    let heartbeatId: number | null = null;

    const cleanupDataListeners = () => {
      unsubProfiles?.();
      unsubUserKeys?.();
      unsubBuddies?.();
      unsubRooms?.();
      unsubDms?.();
      unsubProfiles = null;
      unsubUserKeys = null;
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
        setUserKeysMap(new Map());
        setBuddies([]);
        setRooms([]);
        setDms([]);
        setOpenTabIds([]);
        setActiveConversationId(null);
        setRawMessages([]);
        setDecryptedMessages([]);
        setTypingUsers([]);
        setUnreadCounts({});
        setDeviceIdentity(null);
        cekCacheRef.current.clear();
        seededRoomsRef.current = false;
        convInitLoadedRef.current = false;
        convBuzzSeenRef.current.clear();
        return;
      }

      setAuthNotice(null);
      let activeIdentity: StoredDeviceIdentity | null = null;
      ensureUserProfileAndKeys(currentUser)
        .then((id) => {
          activeIdentity = id;
        })
        .catch(() => {});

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

      // 2. Public PQ + ECDH Key Directory (public keys only)
      unsubUserKeys = onSnapshot(
        collection(db, 'userKeys'),
        (snap) => {
          const map = new Map<string, UserKeyBundle>();
          for (const d of snap.docs) {
            const bundle = d.data() as UserKeyBundle;
            map.set(bundle.uid, bundle);
          }
          setUserKeysMap(map);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'userKeys')
      );

      // 3. Caller's personal buddy list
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

      // 4. Public chat rooms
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
            seedDefaultRooms(currentUser.uid, activeIdentity).catch(() => {});
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'conversations')
      );

      // 5. Caller's private direct messages (single-field index, filtered client-side)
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

          // Shake screen even when a buddy buzzes you in a background DM!
          if (!convInitLoadedRef.current) {
            convInitLoadedRef.current = true;
            for (const c of list) {
              if (c.lastMessageId) convBuzzSeenRef.current.set(c.id, c.lastMessageId);
            }
          } else {
            for (const c of list) {
              const prevId = convBuzzSeenRef.current.get(c.id);
              if (c.lastMessageId && c.lastMessageId !== prevId) {
                convBuzzSeenRef.current.set(c.id, c.lastMessageId);
                if (
                  c.lastMessageText === 'BUZZ!!!' &&
                  c.lastMessageSenderId !== currentUser.uid &&
                  c.id !== activeConversationId
                ) {
                  triggerFullScreenBuzz(c.lastMessageSender || 'a buddy');
                }
              }
            }
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'conversations')
      );
    });

    return () => {
      cleanupDataListeners();
      unsubAuth();
    };
  }, [ensureUserProfileAndKeys, seedDefaultRooms, triggerFullScreenBuzz, activeConversationId]);

  // Active Conversation Key Exchange (PQ ML-KEM-768 + ECDH P-256)
  useEffect(() => {
    if (!user || !activeConversationId || !deviceIdentity) {
      setIsSyncingKey(false);
      return;
    }

    const convId = activeConversationId;
    const myBoxRef = doc(db, 'conversations', convId, 'keyBoxes', user.uid);
    let cancelled = false;

    setIsSyncingKey(!cekCacheRef.current.has(convId));

    const unsubKeyBox = onSnapshot(
      myBoxRef,
      async (snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          const box = snap.data() as ConversationKeyBox;
          try {
            const cek = await unwrapConversationKey(
              {
                kemCiphertext: box.kemCiphertext,
                ephemeralEcdhPub: box.ephemeralEcdhPub,
                iv: box.iv,
                wrappedKey: box.wrappedKey,
                algorithm: box.algorithm,
              },
              deviceIdentity,
              convId
            );
            if (!cancelled) {
              cekCacheRef.current.set(convId, cek);
              setIsSyncingKey(false);
              setActiveCekVersion((v) => v + 1);
              // Clean up any pending keyRequest once unlocked
              deleteDoc(doc(db, 'conversations', convId, 'keyRequests', user.uid)).catch(() => {});
            }
          } catch {
            // KeyBox was wrapped for an older keyVersion on another device -> request re-wrap
            if (!cancelled) {
              setIsSyncingKey(true);
              setDoc(doc(db, 'conversations', convId, 'keyRequests', user.uid), {
                uid: user.uid,
                keyVersion: deviceIdentity.keyVersion,
                requestedAt: serverTimestamp(),
              }).catch(() => {});
            }
          }
        } else {
          // No keyBox yet for this user in this conversation
          const conv = allConversationsMap.get(convId);
          if (conv && conv.ownerId === user.uid && !conv.lastMessageId) {
            // Conversation owner initializing a brand-new conversation's key
            try {
              const cek = generateConversationKeyBytes();
              cekCacheRef.current.set(convId, cek);
              await writeKeyBoxForRecipient(convId, cek, user.uid, user.uid, {
                pqPublicKey: deviceIdentity.pqPublicKeyB64,
                ecdhPublicKey: deviceIdentity.ecdhPublicKeyB64,
                keyVersion: deviceIdentity.keyVersion,
              });
              // If DM, wrap for partner too if their PQ key is published
              if (conv.type === 'dm') {
                const otherUid = conv.participantIds.find((id) => id !== user.uid);
                const otherBundle = otherUid ? userKeysMap.get(otherUid) : null;
                if (otherUid && otherBundle) {
                  await writeKeyBoxForRecipient(convId, cek, user.uid, otherUid, otherBundle);
                }
              }
              if (!cancelled) {
                setIsSyncingKey(false);
                setActiveCekVersion((v) => v + 1);
              }
            } catch {
              if (!cancelled) setIsSyncingKey(false);
            }
          } else {
            // Request the room/DM key from an existing key-holder
            setIsSyncingKey(true);
            setDoc(doc(db, 'conversations', convId, 'keyRequests', user.uid), {
              uid: user.uid,
              keyVersion: deviceIdentity.keyVersion,
              requestedAt: serverTimestamp(),
            }).catch(() => {});
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `conversations/${convId}/keyBoxes/${user.uid}`)
    );

    // Fulfill incoming keyRequests from other members when we hold the CEK
    const unsubKeyRequests = onSnapshot(
      collection(db, 'conversations', convId, 'keyRequests'),
      async (snap) => {
        if (cancelled) return;
        const myCek = cekCacheRef.current.get(convId);
        if (!myCek) return;
        for (const d of snap.docs) {
          const req = d.data() as ConversationKeyRequest;
          if (req.uid === user.uid) continue;
          const targetBundle = userKeysMap.get(req.uid);
          if (!targetBundle) continue;
          try {
            await writeKeyBoxForRecipient(convId, myCek, user.uid, req.uid, targetBundle);
            await deleteDoc(doc(db, 'conversations', convId, 'keyRequests', req.uid)).catch(() => {});
          } catch {
            // Another online member may have fulfilled it concurrently
          }
        }
      },
      () => {
        // Ignore transient permission errors during room deletion
      }
    );

    return () => {
      cancelled = true;
      unsubKeyBox();
      unsubKeyRequests();
    };
  }, [user, activeConversationId, deviceIdentity, allConversationsMap, userKeysMap, writeKeyBoxForRecipient]);

  // Active conversation messages + typing subscriptions
  useEffect(() => {
    if (!user || !activeConversationId) {
      setRawMessages([]);
      setDecryptedMessages([]);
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
        setRawMessages(list);

        const latest = list[list.length - 1];
        if (initialLoad) {
          initialLoad = false;
          lastMessageSeenRef.current = latest?.id || null;
        } else if (latest && latest.id !== lastMessageSeenRef.current) {
          lastMessageSeenRef.current = latest.id;
          if (latest.kind === 'buzz') {
            triggerFullScreenBuzz(latest.senderName);
          } else if (latest.senderId !== user.uid) {
            playActionSound('incomingMessage', soundSettingsRef.current);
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
  }, [user, activeConversationId, triggerFullScreenBuzz]);

  // Decrypt active conversation messages client-side with AES-256-GCM
  useEffect(() => {
    if (!activeConversationId) {
      setDecryptedMessages([]);
      return;
    }
    const convId = activeConversationId;
    const cek = cekCacheRef.current.get(convId) || null;
    let cancelled = false;

    Promise.all(
      rawMessages.map(async (msg): Promise<DecryptedChatMessage> => {
        if (msg.kind === 'buzz') {
          return { ...msg, displayText: 'BUZZ!!!', decryptionState: 'plaintext' };
        }
        if (msg.encrypted && msg.ciphertext && msg.iv) {
          if (!cek) {
            return {
              ...msg,
              displayText: '🔒 Encrypted with ML-KEM-768 (waiting for key sync)',
              decryptionState: 'locked',
            };
          }
          try {
            const plain = await decryptMessagePayload(
              cek,
              msg.ciphertext,
              msg.iv,
              convId,
              msg.senderId
            );
            return { ...msg, displayText: plain, decryptionState: 'decrypted' };
          } catch {
            return {
              ...msg,
              displayText: '🔒 Encrypted with a different device key — restore backup in Settings',
              decryptionState: 'locked',
            };
          }
        }
        return { ...msg, displayText: msg.text, decryptionState: 'plaintext' };
      })
    ).then((resolved) => {
      if (!cancelled) setDecryptedMessages(resolved);
    });

    return () => {
      cancelled = true;
    };
  }, [rawMessages, activeConversationId, activeCekVersion]);

  const requireAuth = useCallback(async (): Promise<User | null> => {
    if (auth.currentUser) return auth.currentUser;
    const result = await signInWithGoogle();
    if (result.user) {
      playActionSound('signIn', soundSettingsRef.current);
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
  }, []);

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
            topic: 'Private Post-Quantum Encrypted Chat',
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
          // Immediately generate & wrap a 256-bit DM key for both participants via ML-KEM-768 + ECDH
          if (deviceIdentity) {
            const cek = generateConversationKeyBytes();
            cekCacheRef.current.set(dmId, cek);
            await writeKeyBoxForRecipient(dmId, cek, current.uid, current.uid, {
              pqPublicKey: deviceIdentity.pqPublicKeyB64,
              ecdhPublicKey: deviceIdentity.ecdhPublicKeyB64,
              keyVersion: deviceIdentity.keyVersion,
            });
            const targetKeys = userKeysMap.get(target.uid);
            if (targetKeys) {
              await writeKeyBoxForRecipient(dmId, cek, current.uid, target.uid, targetKeys);
            }
          }
        }
        openConversation(dmId);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `conversations/${dmId}`);
      }
    },
    [requireAuth, openConversation, deviceIdentity, userKeysMap, writeKeyBoxForRecipient]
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
        if (deviceIdentity) {
          const cek = generateConversationKeyBytes();
          cekCacheRef.current.set(created.id, cek);
          await writeKeyBoxForRecipient(created.id, cek, current.uid, current.uid, {
            pqPublicKey: deviceIdentity.pqPublicKeyB64,
            ecdhPublicKey: deviceIdentity.ecdhPublicKeyB64,
            keyVersion: deviceIdentity.keyVersion,
          });
          // Pre-wrap for currently registered members so they can join seamlessly
          const entries = Array.from(userKeysMap.values()).filter((b) => b.uid !== current.uid).slice(0, 20);
          await Promise.all(
            entries.map((bundle) =>
              writeKeyBoxForRecipient(created.id, cek, current.uid, bundle.uid, bundle).catch(
                () => {}
              )
            )
          );
        }
        playActionSound('buddyAction', soundSettingsRef.current);
        showToast(`Created encrypted room "${name}"`);
        openConversation(created.id);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'conversations');
      }
    },
    [requireAuth, openConversation, deviceIdentity, userKeysMap, writeKeyBoxForRecipient, showToast]
  );

  const handleDeleteRoom = useCallback(
    async (conversationId: string) => {
      if (!auth.currentUser) return;
      try {
        await deleteDoc(doc(db, 'conversations', conversationId));
        closeTab(conversationId);
        setMobileShowingChat(false);
        showToast('Chat room deleted');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `conversations/${conversationId}`);
      }
    },
    [closeTab, showToast]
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
        playActionSound('buddyAction', soundSettingsRef.current);
        showToast(`Added ${target.displayName} to ${safeGroup}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `buddies/${buddyId}`);
      }
    },
    [requireAuth, showToast]
  );

  const handleRemoveBuddy = useCallback(
    async (buddyId: string) => {
      if (!auth.currentUser) return;
      try {
        await deleteDoc(doc(db, 'buddies', buddyId));
        showToast('Removed buddy from list');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `buddies/${buddyId}`);
      }
    },
    [showToast]
  );

  const handleUpdateStatus = useCallback(
    async (status: PresenceStatus) => {
      const current = await requireAuth();
      if (!current) return;
      try {
        await updateDoc(doc(db, 'profiles', current.uid), {
          status,
          lastSeenAt: serverTimestamp(),
        });
        setStatusPulse(false);
        window.requestAnimationFrame(() => {
          setStatusPulse(true);
          window.setTimeout(() => setStatusPulse(false), 600);
        });
        playActionSound('buddyAction', soundSettingsRef.current);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `profiles/${current.uid}`);
      }
    },
    [requireAuth]
  );

  const handleUpdateStatusMessage = useCallback(
    async (statusMessage: string) => {
      const current = await requireAuth();
      if (!current) return;
      try {
        await updateDoc(doc(db, 'profiles', current.uid), {
          statusMessage: statusMessage.slice(0, 140),
          lastSeenAt: serverTimestamp(),
        });
        showToast('Status message updated');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `profiles/${current.uid}`);
      }
    },
    [requireAuth, showToast]
  );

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
        playActionSound('buddyAction', soundSettingsRef.current);
        showToast('Profile saved');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `profiles/${current.uid}`);
      }
    },
    [requireAuth, showToast]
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
    const senderName = Array.from(
      (myProfile?.displayName || auth.currentUser.displayName || '').trim() || 'YaPoo Member'
    )
      .slice(0, 60)
      .join('');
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
      const cek = cekCacheRef.current.get(activeConversationId);
      if (!cek) {
        showToast('Waiting for post-quantum encryption key exchange...');
        return;
      }

      const senderName = Array.from(
        (myProfile?.displayName || current.displayName || '').trim() || 'YaPoo Member'
      )
        .slice(0, 60)
        .join('');
      const senderPhoto = (myProfile?.photoURL || current.photoURL || '').slice(0, 500);
      const cleanText = Array.from(text.trim()).slice(0, 1500).join('');
      if (!cleanText) return;

      const encryptedPayload = await encryptMessagePayload(
        cek,
        cleanText,
        activeConversationId,
        current.uid
      );

      const msgPath = `conversations/${activeConversationId}/messages`;
      try {
        const batch = writeBatch(db);
        const msgRef = doc(collection(db, msgPath));
        batch.set(msgRef, {
          senderId: current.uid,
          senderName,
          senderPhotoURL: senderPhoto,
          text: ENCRYPTED_PLACEHOLDER,
          kind: 'text',
          encrypted: true,
          ciphertext: encryptedPayload.ciphertext,
          iv: encryptedPayload.iv,
          encryptionAlg: encryptedPayload.encryptionAlg,
          createdAt: serverTimestamp(),
        });
        batch.update(doc(db, 'conversations', activeConversationId), {
          lastMessageId: msgRef.id,
          lastMessageText: ENCRYPTED_PLACEHOLDER,
          lastMessageSender: senderName,
          lastMessageSenderId: current.uid,
          lastMessageAt: serverTimestamp(),
        });
        await batch.commit();
        playActionSound('outgoingMessage', soundSettingsRef.current);
        clearTypingIndicator(activeConversationId, current.uid);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, msgPath);
      }
    },
    [requireAuth, activeConversationId, myProfile, clearTypingIndicator, showToast]
  );

  const handleSendBuzz = useCallback(async () => {
    if (buzzCooldown > 0) return;
    const current = await requireAuth();
    if (!current || !activeConversationId) return;
    const senderName = Array.from(
      (myProfile?.displayName || current.displayName || '').trim() || 'YaPoo Member'
    )
      .slice(0, 60)
      .join('');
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
        encrypted: false,
        ciphertext: '',
        iv: '',
        encryptionAlg: '',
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

  const handleExportKeyBackup = useCallback(() => {
    if (!deviceIdentity) return;
    const blob = new Blob([JSON.stringify(deviceIdentity, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `yapoo-pq-key-v${deviceIdentity.keyVersion}-${deviceIdentity.keyFingerprint}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Downloaded post-quantum key backup');
  }, [deviceIdentity, showToast]);

  const handleImportKeyBackup = useCallback(
    async (jsonText: string) => {
      if (!user) return;
      const restored = await validateImportedIdentity(user.uid, jsonText);
      cekCacheRef.current.clear();
      const synced = await publishUserKeyBundle(restored);
      setDeviceIdentity(synced);
      setActiveCekVersion((v) => v + 1);
      playActionSound('buddyAction', soundSettingsRef.current);
    },
    [user, publishUserKeyBundle]
  );

  const handleRotateKeys = useCallback(async () => {
    if (!user) return;
    const nextVersion = (deviceIdentity?.keyVersion || 1) + 1;
    const rotated = await generateDeviceIdentity(user.uid, nextVersion);
    const synced = await publishUserKeyBundle(rotated);
    setDeviceIdentity(synced);

    // Re-wrap all cached conversation keys to the newly rotated device keypair
    for (const [convId, cek] of cekCacheRef.current.entries()) {
      await writeKeyBoxForRecipient(convId, cek, user.uid, user.uid, {
        pqPublicKey: synced.pqPublicKeyB64,
        ecdhPublicKey: synced.ecdhPublicKeyB64,
        keyVersion: synced.keyVersion,
      }).catch(() => {});
    }
    setActiveCekVersion((v) => v + 1);
    playActionSound('buddyAction', soundSettingsRef.current);
  }, [user, deviceIdentity, publishUserKeyBundle, writeKeyBoxForRecipient]);

  const totalUnread = Object.values(unreadCounts).reduce((sum, n) => sum + n, 0);
  const existingBuddyUids = useMemo(
    () => new Set(buddies.map((b) => b.contactUid)),
    [buddies]
  );

  const activePartnerSecurity = useMemo(() => {
    if (!activeConversation || activeConversation.type !== 'dm' || !user) return null;
    const otherUid = activeConversation.participantIds.find((id) => id !== user.uid);
    if (!otherUid) return null;
    const partnerProfile = profilesMap.get(otherUid);
    const partnerKeys = userKeysMap.get(otherUid);
    return {
      displayName: partnerProfile?.displayName || activeConversation.name,
      fingerprint: partnerKeys?.keyFingerprint || null,
      algorithm: partnerKeys?.algorithm || PQ_ALGORITHM,
    };
  }, [activeConversation, user, profilesMap, userKeysMap]);

  const hasActiveCek = Boolean(
    activeConversationId && cekCacheRef.current.has(activeConversationId)
  );
  // Depend on activeCekVersion so React re-renders once CEK unwraps
  void activeCekVersion;

  const showSidebarPane = !isMobileLayout || !mobileShowingChat;
  const showChatPane = !isMobileLayout || mobileShowingChat;

  return (
    <div
      className={`app-shell ${viewportPref === 'mobile' ? 'preview-mobile' : ''} ${
        isMobileLayout ? 'is-mobile-layout' : ''
      } ${!animationsEnabled ? 'animations-disabled' : ''}`}
    >
      <div className={`app-frame ${screenBuzzing ? 'screen-buzzing' : ''}`}>
        {screenBuzzing && <div className="buzz-flash-overlay" aria-hidden="true" />}

        {/* Top Messenger Chrome */}
        <header className="topbar">
          <div className="brand-lockup">
            <img src="/icon-192.png" alt="YaPoo Messenger logo" className="brand-logo" />
            <div className="brand-text">
              <h1 className="brand-title">
                YaPoo<span className="brand-bang">!</span> Messenger
              </h1>
              <span className="brand-tagline">Post-Quantum Encrypted · Desktop &amp; Mobile</span>
            </div>
          </div>

          <div className="topbar-actions">
            {/* Desktop / Mobile View Switcher */}
            <div className="view-toggle" role="group" aria-label="Layout Mode">
              <button
                type="button"
                className={`view-toggle-btn ${!isMobileLayout ? 'active' : ''}`}
                onClick={() => setViewportPref('desktop')}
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
              onClick={() =>
                updateSoundSettings({ ...soundSettings, enabled: !soundSettings.enabled })
              }
              title={soundSettings.enabled ? 'Mute sound effects' : 'Enable sound effects'}
              aria-label={soundSettings.enabled ? 'Mute sound effects' : 'Enable sound effects'}
              id="toggle-sound-btn"
            >
              {soundSettings.enabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
            </button>

            <button
              type="button"
              className="topbar-icon-btn"
              onClick={() => setSettingsModalTab('sounds')}
              title="Sound, Animation & Post-Quantum Encryption Settings"
              aria-label="Open Settings"
              id="open-settings-btn"
            >
              <Settings size={16} />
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
              statusPulse={statusPulse}
              profilesMap={profilesMap}
              buddies={buddies}
              rooms={rooms}
              dms={dms}
              activeConversationId={activeConversationId}
              unreadCounts={unreadCounts}
              soundEnabled={soundSettings.enabled}
              animationsEnabled={animationsEnabled}
              myKeyFingerprint={deviceIdentity?.keyFingerprint || null}
              onToggleSound={() =>
                updateSoundSettings({ ...soundSettings, enabled: !soundSettings.enabled })
              }
              onToggleAnimations={toggleAnimations}
              onTestBuzz={() => triggerFullScreenBuzz(undefined, true)}
              onOpenSettings={(tab) => setSettingsModalTab(tab)}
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
              messages={decryptedMessages}
              typingUsers={typingUsers}
              unreadCounts={unreadCounts}
              buzzCooldownSeconds={buzzCooldown}
              hasEncryptionKey={hasActiveCek}
              isSyncingKey={isSyncingKey}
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
              onOpenSecuritySettings={() => setSettingsModalTab('security')}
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

      {/* Action / Buzz Toast */}
      {toast && (
        <div
          className={`action-toast ${toast.variant === 'buzz' ? 'buzz' : ''}`}
          role="status"
          aria-live="polite"
        >
          {toast.variant === 'buzz' ? (
            <BellRing size={15} />
          ) : toast.text.includes('encrypted') ? (
            <ShieldCheck size={15} />
          ) : (
            <Sparkles size={15} />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Modals */}
      {settingsModalTab && (
        <SettingsModal
          initialTab={settingsModalTab}
          soundSettings={soundSettings}
          animationsEnabled={animationsEnabled}
          deviceIdentity={deviceIdentity}
          partnerSecurity={activePartnerSecurity}
          onUpdateSoundSettings={updateSoundSettings}
          onToggleAnimations={toggleAnimations}
          onTestBuzz={() => triggerFullScreenBuzz(undefined, true)}
          onExportKeyBackup={handleExportKeyBackup}
          onImportKeyBackup={handleImportKeyBackup}
          onRotateKeys={handleRotateKeys}
          onClose={() => setSettingsModalTab(null)}
        />
      )}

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
