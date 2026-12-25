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
  Bell,
  BellRing,
  Download,
  LogOut,
  Monitor,
  PhoneOff,
  RefreshCw,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  OperationType,
  auth,
  completeAndroidGoogleSignIn,
  db,
  handleFirestoreError,
  isEmbeddedPreview,
  runAndroidAuthSheetSignIn,
  signInWithGoogle,
  signOutUser,
} from './firebase';
import {
  fetchLatestGitHubRelease,
  getInstalledAndroidVersion,
  isAndroidNativeApp,
  isNewerVersion,
  triggerNativeApkUpdate,
  type GitHubReleaseInfo,
  type NativeUpdateProgress,
} from './nativeBridge';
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
  DEFAULT_SOUND_SETTINGS,
  deleteCustomMp3Sound,
  listCustomMp3Sounds,
  loadSoundSettings,
  playActionSound,
  saveCustomMp3File,
  saveSoundSettings,
  type CustomMp3Sound,
  type SoundAction,
  type SoundSettings,
} from './sounds';
import {
  dispatchRemotePush,
  loadNotificationSettings,
  registerServiceWorker,
  saveNotificationSettings,
  showSystemNotification,
  subscribeToWebPush,
  unsubscribeFromWebPush,
  vibrateForBuzz,
  vibrateForNotification,
  vibrateForWebcamRing,
  type NotificationSettings,
} from './notifications';
import {
  P2pMediaPeer,
  parseP2pMediaCard,
  type P2pConnectionStatus,
  type P2pMediaMetadataCard,
} from './p2pMedia';
import {
  listConversationLocalP2pMedia,
  queuePendingP2pTransfer,
  saveLocalP2pMedia,
} from './p2pMediaStore';
import {
  AWAY_REPLY_PREFIX,
  getMuteScope,
  isAwayStatus,
  isMutedForChat,
  isMutedForWebcam,
  makeDmId,
  resolveFriendDisplay,
  type ActiveWebcamCall,
  type BlockEntry,
  type BuddyEntry,
  type ChatMessage,
  type Conversation,
  type ConversationKeyBox,
  type ConversationKeyRequest,
  type DecryptedChatMessage,
  CONSENT_VERSION,
  DEFAULT_AUTO_MOD_CONFIG,
  isRoomAdmin,
  type AutoModConfig,
  type FriendRequest,
  type HandleLookup,
  type Invitation,
  type InviteChannel,
  type MediaPayload,
  type MobileTab,
  type MuteEntry,
  type MuteScope,
  type PresenceStatus,
  type TypingUser,
  type UserKeyBundle,
  type UserProfile,
  type ViewportPreference,
  type WebcamSession,
} from './types';
import {
  evaluateMessageModeration,
  loadPersonalAutoMod,
  mergeAutoModConfigs,
  normalizeAutoModConfig,
  savePersonalAutoMod,
} from './moderation/autoMod';
import { Avatar } from './components/Avatar';
import { AcceptFriendModal } from './components/AcceptFriendModal';
import { BuddySidebar } from './components/BuddySidebar';
import { ChatStage } from './components/ChatStage';
import { LoginGate, type InviteGateMode } from './components/LoginGate';
import { MobileNav } from './components/MobileNav';
import {
  CreateRoomModal,
  EditFriendModal,
  EditProfileModal,
  SendFriendRequestModal,
  StartDmModal,
} from './components/Modals';
import {
  PwaInstallPrompt,
  isPwaInstalled,
  shouldAutoShowPwaPrompt,
  type BeforeInstallPromptEvent,
} from './components/PwaInstallPrompt';
import { RetroWebcamModal } from './components/RetroWebcamModal';
import { RoomSettingsModal } from './components/RoomSettingsModal';
import { SettingsModal, type SettingsTab } from './components/SettingsModal';

const ENCRYPTED_PLACEHOLDER = '🔒 Encrypted message';
const P2P_PHOTO_PLACEHOLDER = '📷 P2P Encrypted Photo';
const P2P_AUDIO_PLACEHOLDER = '🎵 P2P Encrypted Audio';
const ANIMATIONS_STORAGE_KEY = 'yapoo_animations_enabled_v1';
const PENDING_INVITE_STORAGE_KEY = 'yapoo_pending_invite_v1';

function extractInviteCode(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    if (trimmed.includes('://') || trimmed.includes('invite=')) {
      const normalized = trimmed.startsWith('http') ? trimmed : `https://yapoo.local/?${trimmed.replace(/^\?/, '')}`;
      const url = new URL(normalized);
      const param = (url.searchParams.get('invite') || '').trim().toUpperCase();
      if (/^[A-Z0-9_-]{10,32}$/.test(param)) return param;
    }
  } catch {
    // Fall through to raw code check
  }
  const upper = trimmed.toUpperCase();
  return /^[A-Z0-9_-]{10,32}$/.test(upper) ? upper : null;
}

function generateInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

function readPendingInviteCode(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = extractInviteCode(params.get('invite') || '');
    if (fromUrl) {
      sessionStorage.setItem(PENDING_INVITE_STORAGE_KEY, fromUrl);
      return fromUrl;
    }
    const stored = sessionStorage.getItem(PENDING_INVITE_STORAGE_KEY);
    return stored ? extractInviteCode(stored) : null;
  } catch {
    return null;
  }
}

function savePendingInviteCode(code: string): void {
  try {
    sessionStorage.setItem(PENDING_INVITE_STORAGE_KEY, code);
  } catch {
    // ignore
  }
}

function clearPendingInviteCode(): void {
  try {
    sessionStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
    const params = new URLSearchParams(window.location.search);
    if (params.has('invite')) {
      params.delete('invite');
      const cleanUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}`;
      window.history.replaceState({}, '', cleanUrl);
    }
  } catch {
    // ignore
  }
}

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
    .slice(0, 20);
  const suffix = user.uid.slice(0, 4).toLowerCase();
  return base.length >= 2 ? `${base}_${suffix}`.slice(0, 32) : `yapoo_${user.uid.slice(0, 6).toLowerCase()}`;
}

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<{
    message: string;
    showStandaloneLink?: boolean;
  } | null>(null);

  // Invite-only onboarding state
  const [memberStatus, setMemberStatus] = useState<InviteGateMode | 'member'>('signed_out');
  const [invitePreview, setInvitePreview] = useState<{
    code: string;
    inviterName: string;
    valid: boolean;
    status?: string;
  } | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [sentInvitations, setSentInvitations] = useState<Invitation[]>([]);

  // Responsive layout & manual Desktop/Mobile switcher
  const [isNarrowViewport, setIsNarrowViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [viewportPref, setViewportPref] = useState<ViewportPreference>('auto');
  const [mobileTab, setMobileTab] = useState<MobileTab>('buddies');
  const [mobileShowingChat, setMobileShowingChat] = useState(false);

  // Private per-user & friend-scoped state (ZERO global user directory!)
  const [myProfile, setMyProfile] = useState<UserProfile | null>(null);
  const [buddyProfilesMap, setBuddyProfilesMap] = useState<Map<string, UserProfile>>(new Map());
  const [buddies, setBuddies] = useState<BuddyEntry[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequest[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequest[]>([]);
  const [mutes, setMutes] = useState<MuteEntry[]>([]);
  const [blocks, setBlocks] = useState<BlockEntry[]>([]);
  const [rooms, setRooms] = useState<Conversation[]>([]);
  const [dms, setDms] = useState<Conversation[]>([]);
  const [openTabIds, setOpenTabIds] = useState<string[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [rawMessages, setRawMessages] = useState<ChatMessage[]>([]);
  const [decryptedMessages, setDecryptedMessages] = useState<DecryptedChatMessage[]>([]);
  const [typingUsers, setTypingUsers] = useState<TypingUser[]>([]);
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});

  // Private encryption key state
  const [deviceIdentity, setDeviceIdentity] = useState<StoredDeviceIdentity | null>(null);
  const [partnerKeyBundle, setPartnerKeyBundle] = useState<UserKeyBundle | null>(null);
  const cekCacheRef = useRef<Map<string, Uint8Array>>(new Map());
  const [activeCekVersion, setActiveCekVersion] = useState(0);
  const [isSyncingKey, setIsSyncingKey] = useState(false);

  // Friend request verification modal state
  const [reviewingRequest, setReviewingRequest] = useState<FriendRequest | null>(null);
  const [reviewingSenderLiveFp, setReviewingSenderLiveFp] = useState<string | null>(null);

  // Sound, Notifications, Custom MP3s, Motion, Buzz & UI controls
  const [soundSettings, setSoundSettings] = useState<SoundSettings>(() => loadSoundSettings());
  const [notificationSettings, setNotificationSettings] = useState<NotificationSettings>(() =>
    loadNotificationSettings()
  );
  const [customMp3s, setCustomMp3s] = useState<CustomMp3Sound[]>([]);
  const [animationsEnabled, setAnimationsEnabled] = useState<boolean>(() =>
    loadInitialAnimationsPref()
  );
  const [screenBuzzing, setScreenBuzzing] = useState(false);
  const [statusPulse, setStatusPulse] = useState(false);
  const [buzzCooldown, setBuzzCooldown] = useState(0);
  const [toast, setToast] = useState<{ text: string; variant?: 'default' | 'buzz' } | null>(null);

  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [showRoomSettings, setShowRoomSettings] = useState(false);
  const [personalAutoMod, setPersonalAutoMod] = useState<AutoModConfig>(() =>
    loadPersonalAutoMod()
  );
  const [showSendFriendRequest, setShowSendFriendRequest] = useState(false);
  const [showStartDm, setShowStartDm] = useState(false);
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [editingFriend, setEditingFriend] = useState<{
    entry: BuddyEntry;
    profile: UserProfile | null;
  } | null>(null);
  const [settingsModalTab, setSettingsModalTab] = useState<SettingsTab | null>(null);
  const [activeWebcamCall, setActiveWebcamCall] = useState<
    (ActiveWebcamCall & { autoStartCamera?: boolean }) | null
  >(null);
  const [dmWebcamSessionsMap, setDmWebcamSessionsMap] = useState<Map<string, WebcamSession[]>>(
    new Map()
  );
  const [incomingWebcamInvite, setIncomingWebcamInvite] = useState<{
    conversationId: string;
    fromUid: string;
    fromName: string;
  } | null>(null);
  const dismissedWebcamInvitesRef = useRef<Set<string>>(new Set());
  const knownLiveWebcamsRef = useRef<Set<string>>(new Set());
  const activeWebcamCallRef = useRef(activeWebcamCall);
  activeWebcamCallRef.current = activeWebcamCall;

  // Graceful Server & GitHub App Update state (NEVER interrupts an active video call or open chat!)
  const [availableUpdateVersion, setAvailableUpdateVersion] = useState<string | null>(null);
  const [updateDeferredLater, setUpdateDeferredLater] = useState(false);
  const [latestRelease, setLatestRelease] = useState<GitHubReleaseInfo | null>(null);
  const [nativeUpdateProgress, setNativeUpdateProgress] = useState<NativeUpdateProgress>({
    state: 'idle',
    percent: 0,
    message: '',
  });
  const [androidAuthSheetBusy, setAndroidAuthSheetBusy] = useState(false);
  const [androidAuthSheetError, setAndroidAuthSheetError] = useState<string | null>(null);
  const isAndroidAuthSheetMode = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('android_auth') === '1';
  }, []);
  const runningInAndroidApp = isAndroidNativeApp();
  const installedAndroidApp = getInstalledAndroidVersion();
  const androidApkUpdateAvailable = Boolean(
    runningInAndroidApp &&
      installedAndroidApp &&
      latestRelease?.version &&
      latestRelease.apkUrl &&
      isNewerVersion(installedAndroidApp.versionName, latestRelease.version)
  );

  // Away message auto-reply tracking (prevents duplicate auto-replies per conversation)
  const awayRepliedConvsRef = useRef<Set<string>>(new Set());
  const myProfileRef = useRef<UserProfile | null>(null);
  myProfileRef.current = myProfile;

  // Peer-to-Peer E2EE Media state (stored on-device in IndexedDB, transferred via WebRTC DataChannel)
  const [p2pStatus, setP2pStatus] = useState<P2pConnectionStatus>('idle');
  const [p2pMediaMap, setP2pMediaMap] = useState<Map<string, MediaPayload>>(new Map());
  const p2pPeerRef = useRef<P2pMediaPeer | null>(null);

  // PWA Install Pop-up state for non-installed browsers (always hidden inside native Android APK)
  const [deferredInstallPrompt, setDeferredInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [appInstalled, setAppInstalled] = useState<boolean>(
    () => isPwaInstalled() || isAndroidNativeApp()
  );
  const [showInstallPopup, setShowInstallPopup] = useState(false);
  const pwaAutoPromptedRef = useRef(false);

  const lastMessageSeenRef = useRef<string | null>(null);
  const convBuzzSeenRef = useRef<Map<string, string>>(new Map());
  const convInitLoadedRef = useRef(false);
  const incomingReqsInitRef = useRef(false);
  const incomingReqIdsRef = useRef<Set<string>>(new Set());
  const typingTimerRef = useRef<number | null>(null);
  const lastTypingWriteRef = useRef<number>(0);
  const toastTimerRef = useRef<number | null>(null);
  const deepLinkAppliedRef = useRef(false);

  const soundSettingsRef = useRef(soundSettings);
  soundSettingsRef.current = soundSettings;
  const notifSettingsRef = useRef(notificationSettings);
  notifSettingsRef.current = notificationSettings;
  const activeConvIdRef = useRef<string | null>(activeConversationId);
  activeConvIdRef.current = activeConversationId;
  const buddiesRef = useRef<BuddyEntry[]>(buddies);
  buddiesRef.current = buddies;

  const muteScopesMap = useMemo(() => {
    const map = new Map<string, MuteScope>();
    for (const m of mutes) {
      const scope = getMuteScope(m);
      if (scope) map.set(m.targetUid, scope);
    }
    return map;
  }, [mutes]);
  const blockedUids = useMemo(() => new Set(blocks.map((b) => b.targetUid)), [blocks]);
  const muteScopesMapRef = useRef(muteScopesMap);
  muteScopesMapRef.current = muteScopesMap;
  const blockedUidsRef = useRef(blockedUids);
  blockedUidsRef.current = blockedUids;

  const isMobileLayout =
    viewportPref === 'mobile' || (viewportPref === 'auto' && isNarrowViewport);

  // Apply a pending server update cleanly (activates waiting Service Worker + reloads once)
  const applyAppUpdate = useCallback(async (targetVersion?: string | null) => {
    const ver = targetVersion || availableUpdateVersion || 'latest';
    try {
      sessionStorage.setItem('yapoo_reloaded_for_version', ver);
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg?.waiting) {
          reg.waiting.postMessage({ type: 'YAPOO_APPLY_UPDATE' });
        }
      }
    } catch {
      // ignore
    }
    window.location.reload();
  }, [availableUpdateVersion]);

  // Authenticated GitHub release check (used for in-app Android APK updates & Settings -> Advanced)
  const handleCheckAppUpdates = useCallback(async (): Promise<GitHubReleaseInfo | null> => {
    const currentUser = auth.currentUser;
    if (!currentUser) return null;
    try {
      const idToken = await currentUser.getIdToken();
      const rel = await fetchLatestGitHubRelease(idToken);
      if (rel) {
        setLatestRelease(rel);
      }
      return rel;
    } catch {
      return null;
    }
  }, []);

  const handleInstallAndroidUpdate = useCallback(() => {
    if (!latestRelease?.apkUrl) return;
    setNativeUpdateProgress({
      state: 'downloading',
      percent: 2,
      message: `Starting download for ${latestRelease.tagName}...`,
    });
    const started = triggerNativeApkUpdate(latestRelease.apkUrl, latestRelease.version);
    if (!started) {
      setNativeUpdateProgress({
        state: 'error',
        percent: 0,
        message: 'Could not start in-app update download. Please try again.',
      });
    }
  }, [latestRelease]);

  // Native Android bridge callbacks (Google OAuth handoff & APK update progress)
  useEffect(() => {
    if (!isAndroidNativeApp()) return;

    window.__yapooCompleteAndroidSignIn = (idToken: string, accessToken: string) => {
      setSigningIn(true);
      completeAndroidGoogleSignIn(idToken, accessToken)
        .then(() => {
          playActionSound('signIn', soundSettingsRef.current);
          setAuthNotice(null);
        })
        .catch((err) => {
          setAuthNotice({
            message: err instanceof Error ? err.message : 'Google Sign-In failed. Please try again.',
            showStandaloneLink: false,
          });
        })
        .finally(() => {
          setSigningIn(false);
        });
    };

    window.__yapooUpdateProgress = (state, percent, message) => {
      setNativeUpdateProgress({ state, percent, message });
    };

    return () => {
      delete window.__yapooCompleteAndroidSignIn;
      delete window.__yapooUpdateProgress;
    };
  }, []);

  // Poll authenticated /api/version & /api/updates/latest without ever interrupting active video calls or chats
  useEffect(() => {
    if (!user) return;
    const currentVersion = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';

    const checkForUpdate = async () => {
      try {
        const idToken = await user.getIdToken();
        if (currentVersion !== 'dev') {
          const res = await fetch('/api/version', {
            cache: 'no-store',
            headers: {
              Authorization: `Bearer ${idToken}`,
              'X-YaPoo-Client': 'app',
            },
          });
          if (res.ok) {
            const data = (await res.json()) as { version?: string };
            const serverVer = (data.version || '').trim();
            if (serverVer && serverVer !== 'dev' && serverVer !== currentVersion) {
              const alreadyReloaded = sessionStorage.getItem('yapoo_reloaded_for_version');
              if (alreadyReloaded !== serverVer) {
                setAvailableUpdateVersion(serverVer);
              }
            }
          }
        }
        const rel = await fetchLatestGitHubRelease(idToken);
        if (rel) {
          setLatestRelease(rel);
        }
      } catch {
        // Offline or transient error — ignore cleanly
      }
    };

    void checkForUpdate();
    const intervalId = window.setInterval(() => {
      void checkForUpdate();
    }, 90_000);
    const onVisibility = () => {
      if (!document.hidden) void checkForUpdate();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [user]);

  // Automatically apply web update on next login OR whenever no active conversation & no active video call are open
  useEffect(() => {
    if (!availableUpdateVersion) return;
    if (activeWebcamCall) return; // NEVER kill an active video call!
    const hasOpenChat = Boolean(
      user && memberStatus === 'member' && activeConversationId && (!isMobileLayout || mobileShowingChat)
    );
    if (!hasOpenChat) {
      void applyAppUpdate(availableUpdateVersion);
    }
  }, [
    availableUpdateVersion,
    activeWebcamCall,
    user,
    memberStatus,
    activeConversationId,
    isMobileLayout,
    mobileShowingChat,
    applyAppUpdate,
  ]);

  // Capture browser's native PWA install prompt & detect installation
  useEffect(() => {
    if (isAndroidNativeApp()) return;
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setAppInstalled(true);
      setDeferredInstallPrompt(null);
      setShowInstallPopup(false);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  // Gently prompt non-installed web members to install PWA shortly after signing in
  useEffect(() => {
    if (isAndroidNativeApp()) return;
    if (!user || memberStatus !== 'member' || appInstalled || pwaAutoPromptedRef.current) return;
    if (!shouldAutoShowPwaPrompt()) return;
    pwaAutoPromptedRef.current = true;
    const timer = window.setTimeout(() => {
      if (!isPwaInstalled()) {
        setShowInstallPopup(true);
      }
    }, 2400);
    return () => window.clearTimeout(timer);
  }, [user, memberStatus, appInstalled]);

  const showToast = useCallback((text: string, variant: 'default' | 'buzz' = 'default') => {
    setToast({ text, variant });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3000);
  }, []);

  const updateSoundSettings = useCallback((next: SoundSettings) => {
    setSoundSettings(next);
    saveSoundSettings(next);
  }, []);

  const updateNotificationSettings = useCallback((next: NotificationSettings) => {
    setNotificationSettings(next);
    saveNotificationSettings(next);
  }, []);

  const handleEnablePushNotifications = useCallback(async (): Promise<{
    ok: boolean;
    message: string;
  }> => {
    if (!user) return { ok: false, message: 'Sign in first to enable notifications.' };
    try {
      const idToken = await user.getIdToken();
      const result = await subscribeToWebPush(idToken);
      if (result.subscribed) {
        const next = { ...notifSettingsRef.current, pushEnabled: true };
        setNotificationSettings(next);
        saveNotificationSettings(next);
        showToast('Push & lock-screen notifications enabled!');
        return {
          ok: true,
          message:
            result.reason ||
            'Push & lock-screen notifications are active on this device.',
        };
      }
      return {
        ok: false,
        message: result.reason || 'Could not enable push notifications on this device.',
      };
    } catch {
      return {
        ok: false,
        message: 'Unable to turn on notifications right now. Try again shortly.',
      };
    }
  }, [user, showToast]);

  const handleDisablePushNotifications = useCallback(async () => {
    const idToken = user ? await user.getIdToken().catch(() => null) : null;
    await unsubscribeFromWebPush(idToken);
    const next = { ...notifSettingsRef.current, pushEnabled: false };
    setNotificationSettings(next);
    saveNotificationSettings(next);
    showToast('Notifications turned off for this device');
  }, [user, showToast]);

  const handleTestPushNotification = useCallback(async () => {
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission !== 'granted') {
      const res = await handleEnablePushNotifications();
      if (!res.ok) {
        showToast(res.message);
        return;
      }
    }
    vibrateForNotification(notifSettingsRef.current.vibrateOnBuzz);
    const shown = await showSystemNotification({
      title: 'YaPoo! Messenger',
      body: notifSettingsRef.current.showSenderOnLockScreen
        ? 'Lock-screen & push notifications are working! (Sender names shown)'
        : 'New private notification (Lock-screen privacy mode active)',
      tag: 'yapoo-test-alert',
      vibrate: notifSettingsRef.current.vibrateOnBuzz,
    });
    showToast(
      shown
        ? 'Test notification sent — check your phone or computer banner!'
        : 'Allow browser notifications to see system alerts.'
    );
  }, [handleEnablePushNotifications, showToast]);

  const toggleAnimations = useCallback(
    (enabled: boolean) => {
      setAnimationsEnabled(enabled);
      try {
        localStorage.setItem(ANIMATIONS_STORAGE_KEY, String(enabled));
      } catch {
        // ignore
      }
      showToast(enabled ? 'Animations & screen shake turned on' : 'Animations turned off');
    },
    [showToast]
  );

  // Load user's saved custom MP3s from IndexedDB once verified as a member
  useEffect(() => {
    if (!user || memberStatus !== 'member') return;
    listCustomMp3Sounds().then(setCustomMp3s).catch(() => {});
  }, [user, memberStatus]);

  // Register Service Worker & refresh Web Push subscription when verified as a member
  useEffect(() => {
    if (!user || memberStatus !== 'member') return;
    registerServiceWorker()
      .then(() => {
        if (
          notifSettingsRef.current.pushEnabled &&
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted'
        ) {
          user
            .getIdToken()
            .then((token) => subscribeToWebPush(token))
            .catch(() => {});
        }
      })
      .catch(() => {});
  }, [user, memberStatus]);

  const handleUploadMp3 = useCallback(async (file: File): Promise<CustomMp3Sound> => {
    const saved = await saveCustomMp3File(file);
    setCustomMp3s((prev) => [saved, ...prev]);
    return saved;
  }, []);

  const handleDeleteMp3 = useCallback(
    async (id: string) => {
      await deleteCustomMp3Sound(id);
      setCustomMp3s((prev) => prev.filter((item) => item.id !== id));
      // Reset any action referencing the deleted MP3 back to built-in default
      const current = soundSettingsRef.current;
      let changed = false;
      const nextPresets = { ...current.presets };
      (Object.keys(nextPresets) as SoundAction[]).forEach((act) => {
        if (nextPresets[act] === id) {
          nextPresets[act] = DEFAULT_SOUND_SETTINGS.presets[act];
          changed = true;
        }
      });
      if (changed) {
        updateSoundSettings({ ...current, presets: nextPresets });
      }
      showToast('Deleted custom MP3 sound');
    },
    [updateSoundSettings, showToast]
  );

  // Full-screen buzz shake + sound + device vibration + toast
  const triggerFullScreenBuzz = useCallback(
    (senderLabel?: string, forceSound = false) => {
      playActionSound('buzz', soundSettingsRef.current, forceSound);
      vibrateForBuzz(notifSettingsRef.current.vibrateOnBuzz);
      setScreenBuzzing(false);
      window.requestAnimationFrame(() => {
        setScreenBuzzing(true);
        window.setTimeout(() => setScreenBuzzing(false), 680);
      });
      showToast(senderLabel ? `BUZZ!!! from ${senderLabel}` : 'BUZZ!!! Test Alert', 'buzz');
    },
    [showToast]
  );

  // Track viewport resize & mobile virtual keyboard visualViewport cleanly
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const updateNarrow = () => setIsNarrowViewport(mq.matches);
    updateNarrow();
    mq.addEventListener('change', updateNarrow);

    const root = document.documentElement;
    const syncVisualViewport = () => {
      const vv = window.visualViewport;
      if (vv) {
        root.style.setProperty('--app-vvh', `${Math.round(vv.height)}px`);
        root.style.setProperty('--app-vvt', `${Math.max(0, Math.round(vv.offsetTop))}px`);
        const keyboardOpen = window.innerHeight - vv.height > 110;
        root.classList.toggle('keyboard-open', keyboardOpen);
      } else {
        root.style.setProperty('--app-vvh', `${window.innerHeight}px`);
        root.style.setProperty('--app-vvt', '0px');
        root.classList.remove('keyboard-open');
      }
    };

    syncVisualViewport();
    window.addEventListener('resize', syncVisualViewport);
    window.visualViewport?.addEventListener('resize', syncVisualViewport);
    window.visualViewport?.addEventListener('scroll', syncVisualViewport);

    return () => {
      mq.removeEventListener('change', updateNarrow);
      window.removeEventListener('resize', syncVisualViewport);
      window.visualViewport?.removeEventListener('resize', syncVisualViewport);
      window.visualViewport?.removeEventListener('scroll', syncVisualViewport);
      root.classList.remove('keyboard-open');
    };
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

  // Combined profilesMap containing ONLY self + accepted buddies (zero public directory!)
  const profilesMap = useMemo(() => {
    const map = new Map<string, UserProfile>(buddyProfilesMap);
    if (myProfile) {
      map.set(myProfile.uid, myProfile);
    }
    return map;
  }, [buddyProfilesMap, myProfile]);

  const profilesMapRef = useRef<Map<string, UserProfile>>(profilesMap);
  profilesMapRef.current = profilesMap;

  const resolveSenderLabel = useCallback((senderUid: string, fallbackName?: string): string => {
    const buddy = buddiesRef.current.find((b) => b.contactUid === senderUid) || null;
    const profile = profilesMapRef.current.get(senderUid) || null;
    return resolveFriendDisplay(buddy, profile, fallbackName).primaryName;
  }, []);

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

  // Check if an exact @handle is unclaimed or already owned by uid
  const isHandleAvailableForUser = useCallback(async (uid: string, handle: string): Promise<boolean> => {
    try {
      const existing = await getDoc(doc(db, 'handleDirectory', handle));
      if (!existing.exists()) return true;
      const data = existing.data() as Partial<HandleLookup>;
      return data.uid === uid;
    } catch {
      return false;
    }
  }, []);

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

  // Pre-login invite detection (zero unauthenticated API calls; verified right after Google Sign-In)
  useEffect(() => {
    const code = readPendingInviteCode();
    if (!code) return;
    setInvitePreview({
      code,
      inviterName: 'a friend',
      valid: true,
      status: 'pending',
    });
  }, []);

  // Claim a pending invitation: creates profile (if new) + atomically sends private chat confirmation back to inviter
  const claimInviteAndJoin = useCallback(
    async (
      signedInUser: User,
      rawCode: string,
      existingProfile?: UserProfile | null
    ): Promise<{ ok: boolean; error?: string; inviterName?: string }> => {
      const code = extractInviteCode(rawCode);
      if (!code) {
        return { ok: false, error: 'Please paste a valid invite link or 12-letter invite code.' };
      }

      const invRef = doc(db, 'invitations', code);
      let inviteSnap;
      try {
        inviteSnap = await getDoc(invRef);
      } catch {
        return { ok: false, error: 'Could not check that invite right now. Please try again.' };
      }
      if (!inviteSnap.exists()) {
        return { ok: false, error: 'Invite code not found. Double-check the link from your friend.' };
      }
      const invite = inviteSnap.data() as Omit<Invitation, 'id'>;
      if (invite.status !== 'pending') {
        return { ok: false, error: 'This invite link has already been used. Ask your friend for a new one.' };
      }
      if (invite.inviterUid === signedInUser.uid) {
        return { ok: false, error: 'You cannot use your own invite link.' };
      }

      // Prepare device keys locally; existing members sync userKeys standalone while brand-new users write userKeys atomically in the claim batch
      const localIdentity = await loadOrCreateDeviceIdentity(signedInUser.uid);
      let identity = localIdentity;
      if (existingProfile) {
        identity = await publishUserKeyBundle(localIdentity);
        setDeviceIdentity(identity);
      } else {
        // Reconcile keyVersion if an orphaned userKeys doc already exists for this uid
        try {
          const existingKeySnap = await getDoc(doc(db, 'userKeys', signedInUser.uid));
          if (existingKeySnap.exists()) {
            const remote = existingKeySnap.data() as Partial<UserKeyBundle>;
            const remoteVer = typeof remote.keyVersion === 'number' ? remote.keyVersion : 1;
            const sameKeys =
              remote.pqPublicKey === localIdentity.pqPublicKeyB64 &&
              remote.ecdhPublicKey === localIdentity.ecdhPublicKeyB64;
            const nextVer = sameKeys
              ? Math.max(localIdentity.keyVersion, remoteVer)
              : Math.max(localIdentity.keyVersion, remoteVer + 1);
            if (nextVer !== localIdentity.keyVersion) {
              identity = { ...localIdentity, keyVersion: nextVer };
              saveDeviceIdentity(identity);
            }
          }
        } catch {
          // Proceed with local identity version
        }
      }

      const safeName = Array.from(
        (existingProfile?.displayName || signedInUser.displayName || '').trim() || 'YaPoo Member'
      )
        .slice(0, 60)
        .join('');
      const safePhoto = (existingProfile?.photoURL || signedInUser.photoURL || '').slice(0, 500);

      const candidateHandles = existingProfile
        ? [existingProfile.handle]
        : [
            deriveHandle(signedInUser),
            `yapoo_${signedInUser.uid.slice(0, 8).toLowerCase()}`,
            `yapoo_${signedInUser.uid.slice(0, 12).toLowerCase()}`,
          ];

      // Check if existing user is already a mutual friend or already sent a request to inviter
      let alreadyBuddies = false;
      let requestAlreadyExists = false;
      if (existingProfile && invite.inviterUid !== 'system-bootstrap') {
        try {
          const [bSnap, rSnap] = await Promise.all([
            getDoc(doc(db, 'buddies', `${signedInUser.uid}_${invite.inviterUid}`)),
            getDoc(doc(db, 'friendRequests', `${signedInUser.uid}_${invite.inviterUid}`)),
          ]);
          alreadyBuddies = bSnap.exists();
          requestAlreadyExists = rSnap.exists();
        } catch {
          alreadyBuddies = false;
          requestAlreadyExists = false;
        }
      }

      const shouldSendConfirmation =
        invite.inviterUid !== 'system-bootstrap' && !alreadyBuddies && !requestAlreadyExists;

      let committed = false;
      for (const chosenHandle of candidateHandles) {
        try {
          const batch = writeBatch(db);
          if (!existingProfile) {
            batch.set(doc(db, 'profiles', signedInUser.uid), {
              uid: signedInUser.uid,
              displayName: safeName,
              handle: chosenHandle,
              photoURL: safePhoto,
              status: 'available',
              statusMessage: 'Private & encrypted!',
              inviteCode: code,
              age18Confirmed: true,
              consentVersion: CONSENT_VERSION,
              consentAcceptedAt: serverTimestamp(),
              lastSeenAt: serverTimestamp(),
              createdAt: serverTimestamp(),
            });
            batch.set(doc(db, 'handleDirectory', chosenHandle), {
              handle: chosenHandle,
              uid: signedInUser.uid,
              updatedAt: serverTimestamp(),
            });
            batch.set(doc(db, 'userKeys', signedInUser.uid), {
              uid: identity.uid,
              pqPublicKey: identity.pqPublicKeyB64,
              ecdhPublicKey: identity.ecdhPublicKeyB64,
              keyFingerprint: identity.keyFingerprint,
              keyVersion: identity.keyVersion,
              algorithm: PQ_ALGORITHM,
              updatedAt: serverTimestamp(),
            });
          }

          batch.update(invRef, {
            status: 'claimed',
            claimedByUid: signedInUser.uid,
            claimedAt: serverTimestamp(),
          });

          if (shouldSendConfirmation) {
            batch.set(doc(db, 'friendRequests', `${signedInUser.uid}_${invite.inviterUid}`), {
              fromUid: signedInUser.uid,
              fromDisplayName: safeName,
              fromHandle: chosenHandle,
              fromPhotoURL: safePhoto,
              fromFingerprint: identity.keyFingerprint,
              toUid: invite.inviterUid,
              group: invite.group || 'Friends',
              note: 'Joined from your invite! Confirm our Safety Code to start our private chat.',
              createdAt: serverTimestamp(),
            });
          }

          await batch.commit();
          committed = true;
          break;
        } catch {
          if (existingProfile) break;
          // Retry with next unique fallback handle in case of handle collision
        }
      }

      if (!committed) {
        return {
          ok: false,
          error:
            'Could not complete your invite (it may have expired or been cancelled). Ask your friend for a fresh link.',
        };
      }

      setDeviceIdentity(identity);
      clearPendingInviteCode();
      setInvitePreview(null);
      setInviteError(null);

      if (shouldSendConfirmation) {
        signedInUser
          .getIdToken()
          .then((token) =>
            dispatchRemotePush(token, {
              recipientUids: [invite.inviterUid],
              title: 'YaPoo! Messenger',
              body: `${safeName} joined from your invite! Tap to confirm your Safety Code and start chatting.`,
              tag: `invite-joined-${code}`,
            })
          )
          .catch(() => {});
      }

      return { ok: true, inviterName: invite.inviterName };
    },
    [publishUserKeyBundle]
  );

  // Manual invite code entry from the "Invite Required" screen
  const handleSubmitManualInviteCode = useCallback(
    async (rawInput: string) => {
      if (!user) return;
      const code = extractInviteCode(rawInput);
      if (!code) {
        setInviteError('Please paste a valid invite link or 12-letter code from your friend.');
        return;
      }
      savePendingInviteCode(code);
      setInviteError(null);
      setMemberStatus('joining');
      const result = await claimInviteAndJoin(user, code, null);
      if (result.ok) {
        setMemberStatus('member');
        showToast(
          result.inviterName && result.inviterName !== 'YaPoo! Setup'
            ? `Welcome! We sent your private chat check to ${result.inviterName} to finish setup.`
            : 'Welcome to YaPoo! Messenger!'
        );
      } else {
        clearPendingInviteCode();
        setInviteError(result.error || 'Invalid invite code.');
        setMemberStatus('invite_required');
      }
    },
    [user, claimInviteAndJoin, showToast]
  );

  const updatePersonalAutoMod = useCallback((next: AutoModConfig) => {
    const normalized = normalizeAutoModConfig(next);
    setPersonalAutoMod(normalized);
    savePersonalAutoMod(normalized);
  }, []);

  const handleAcceptConsent = useCallback(async () => {
    if (!user) return;
    try {
      await updateDoc(doc(db, 'profiles', user.uid), {
        age18Confirmed: true,
        consentVersion: CONSENT_VERSION,
        consentAcceptedAt: serverTimestamp(),
        lastSeenAt: serverTimestamp(),
      });
      setMemberStatus('member');
      showToast('Thank you for confirming. Welcome to YaPoo! Messenger!');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `profiles/${user.uid}`);
    }
  }, [user, showToast]);

  // 1. Auth & Invite-Only Gate Check
  useEffect(() => {
    let active = true;
    const unsubAuth = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);

      if (!currentUser) {
        setMemberStatus('signed_out');
        setInviteError(null);
        setMyProfile(null);
        setBuddyProfilesMap(new Map());
        setBuddies([]);
        setIncomingRequests([]);
        setOutgoingRequests([]);
        setSentInvitations([]);
        setMutes([]);
        setBlocks([]);
        setRooms([]);
        setDms([]);
        setOpenTabIds([]);
        setActiveConversationId(null);
        setRawMessages([]);
        setDecryptedMessages([]);
        setTypingUsers([]);
        setUnreadCounts({});
        setDeviceIdentity(null);
        setPartnerKeyBundle(null);
        setReviewingRequest(null);
        setEditingFriend(null);
        setSettingsModalTab(null);
        setShowRoomSettings(false);
        setActiveWebcamCall(null);
        setDmWebcamSessionsMap(new Map());
        setIncomingWebcamInvite(null);
        awayRepliedConvsRef.current.clear();
        knownLiveWebcamsRef.current.clear();
        dismissedWebcamInvitesRef.current.clear();
        cekCacheRef.current.clear();
        convInitLoadedRef.current = false;
        convBuzzSeenRef.current.clear();
        incomingReqsInitRef.current = false;
        incomingReqIdsRef.current.clear();
        deepLinkAppliedRef.current = false;
        return;
      }

      setAuthNotice(null);
      setInviteError(null);
      setMemberStatus('checking');

      try {
        const profileRef = doc(db, 'profiles', currentUser.uid);
        const profileSnap = await getDoc(profileRef);
        if (!active) return;

        if (profileSnap.exists()) {
          // Existing member: sync keys, mark online, and process any pending invite link
          const existing = profileSnap.data() as UserProfile;
          const localIdentity = await loadOrCreateDeviceIdentity(currentUser.uid);
          const identity = await publishUserKeyBundle(localIdentity);
          if (!active) return;
          setDeviceIdentity(identity);

          const safePhoto = (currentUser.photoURL || '').slice(0, 500);
          await updateDoc(profileRef, {
            status: existing.status === 'offline' ? 'available' : existing.status || 'available',
            photoURL: safePhoto || existing.photoURL || '',
            lastSeenAt: serverTimestamp(),
          }).catch(() => {});

          if (existing.handle) {
            setDoc(doc(db, 'handleDirectory', existing.handle), {
              handle: existing.handle,
              uid: currentUser.uid,
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }

          const pendingCode = readPendingInviteCode();
          if (pendingCode) {
            const res = await claimInviteAndJoin(currentUser, pendingCode, existing);
            if (!active) return;
            if (res.ok && res.inviterName) {
              showToast(`Connected with ${res.inviterName}'s invite! Waiting for them to confirm.`);
            } else {
              clearPendingInviteCode();
            }
          }

          if (!existing.age18Confirmed || !existing.consentVersion) {
            setMemberStatus('consent_required');
          } else {
            setMemberStatus('member');
          }
        } else {
          // Brand-new user: MUST have an invitation from an existing member to join!
          let pendingCode = readPendingInviteCode();

          // Self-hosted Docker fresh-DB safety net: only succeeds if database has literally 0 users
          if (!pendingCode) {
            try {
              const idToken = await currentUser.getIdToken();
              const bootRes = await fetch('/api/invite/bootstrap', {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${idToken}`,
                  'X-YaPoo-Client': 'app',
                },
              });
              if (bootRes.ok) {
                const bootData = (await bootRes.json()) as { code?: string };
                if (bootData.code) pendingCode = bootData.code;
              }
            } catch {
              // Normal path when database already has members
            }
          }

          if (!active) return;
          if (!pendingCode) {
            setMemberStatus('invite_required');
            return;
          }

          setMemberStatus('joining');
          const res = await claimInviteAndJoin(currentUser, pendingCode, null);
          if (!active) return;
          if (res.ok) {
            setMemberStatus('member');
            showToast(
              res.inviterName && res.inviterName !== 'YaPoo! Setup'
                ? `Welcome to YaPoo! We sent your private chat request to ${res.inviterName} to finish setup.`
                : 'Welcome to YaPoo! Messenger!'
            );
          } else {
            clearPendingInviteCode();
            setInviteError(res.error || 'Invite link could not be verified.');
            setMemberStatus('invite_required');
          }
        }
      } catch {
        if (active) {
          setMemberStatus('invite_required');
          setInviteError('Could not verify your account status. Please try again or paste an invite code.');
        }
      }
    });

    return () => {
      active = false;
      unsubAuth();
    };
  }, [publishUserKeyBundle, claimInviteAndJoin, showToast]);

  // 2. Scoped Member-Only Firestore Subscriptions (ONLY active once verified as invited member!)
  useEffect(() => {
    if (!user || memberStatus !== 'member') return;

    const currentUser = user;
    const heartbeatId = window.setInterval(() => {
      updateDoc(doc(db, 'profiles', currentUser.uid), {
        lastSeenAt: serverTimestamp(),
      }).catch(() => {});
    }, 60_000);

    // 1. Own profile only (single doc — no directory listing)
    const unsubMyProfile = onSnapshot(
      doc(db, 'profiles', currentUser.uid),
      (snap) => {
        if (snap.exists()) {
          setMyProfile(snap.data() as UserProfile);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `profiles/${currentUser.uid}`)
    );

    // 2. Caller's accepted buddies only
    const unsubBuddies = onSnapshot(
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

    // 3. Incoming friend & invite-confirmation requests
    const unsubIncomingReqs = onSnapshot(
      query(collection(db, 'friendRequests'), where('toUid', '==', currentUser.uid)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<FriendRequest, 'id'>),
        }));
        setIncomingRequests(list);

        if (!incomingReqsInitRef.current) {
          incomingReqsInitRef.current = true;
          incomingReqIdsRef.current = new Set(list.map((r) => r.id));
        } else {
          const seen = incomingReqIdsRef.current;
          for (const req of list) {
            if (!seen.has(req.id)) {
              seen.add(req.id);
              if (
                !blockedUidsRef.current.has(req.fromUid) &&
                !isMutedForChat(muteScopesMapRef.current.get(req.fromUid))
              ) {
                playActionSound('buddyAction', soundSettingsRef.current);
                const ns = notifSettingsRef.current;
                if (ns.pushEnabled && ns.notifyFriendRequests) {
                  vibrateForNotification(ns.vibrateOnBuzz);
                  void showSystemNotification({
                    title: 'YaPoo! Friend Request',
                    body: ns.showSenderOnLockScreen
                      ? `${req.fromDisplayName} wants to connect — tap to confirm your Safety Code`
                      : 'You have a new friend request',
                    tag: `req-${req.id}`,
                    vibrate: ns.vibrateOnBuzz,
                  });
                }
              }
            }
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'friendRequests')
    );

    // 4. Outgoing friend requests
    const unsubOutgoingReqs = onSnapshot(
      query(collection(db, 'friendRequests'), where('fromUid', '==', currentUser.uid)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<FriendRequest, 'id'>),
        }));
        setOutgoingRequests(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'friendRequests')
    );

    // 5. Caller's sent Email/Text invitations
    const unsubInvites = onSnapshot(
      query(collection(db, 'invitations'), where('inviterUid', '==', currentUser.uid)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Invitation, 'id'>),
          }))
          .sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
        setSentInvitations(list);
      },
      () => {
        // Ignore transient permission errors
      }
    );

    // 6. Caller's muted users
    const unsubMutes = onSnapshot(
      query(collection(db, 'mutes'), where('ownerId', '==', currentUser.uid)),
      (snap) => {
        setMutes(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<MuteEntry, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'mutes')
    );

    // 7. Caller's blocked users
    const unsubBlocks = onSnapshot(
      query(collection(db, 'blocks'), where('ownerId', '==', currentUser.uid)),
      (snap) => {
        setBlocks(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<BlockEntry, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'blocks')
    );

    // 8. Caller's strictly private conversations (friends-only chatrooms + 1:1 DMs; zero public rooms!)
    const unsubConversations = onSnapshot(
      query(
        collection(db, 'conversations'),
        where('isPublic', '==', false),
        where('participantIds', 'array-contains', currentUser.uid)
      ),
      (snap) => {
        const allPrivate = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Conversation, 'id'>),
          }))
          .filter((c) => !c.isPublic);

        const roomList = allPrivate
          .filter((c) => c.type === 'room')
          .sort((a, b) => a.name.localeCompare(b.name));
        setRooms(roomList);

        const dmList = allPrivate.filter((c) => c.type === 'dm');
        setDms(dmList);

        if (!convInitLoadedRef.current) {
          convInitLoadedRef.current = true;
          for (const c of allPrivate) {
            if (c.lastMessageId) convBuzzSeenRef.current.set(c.id, c.lastMessageId);
          }
        } else {
          for (const c of allPrivate) {
            const prevId = convBuzzSeenRef.current.get(c.id);
            if (c.lastMessageId && c.lastMessageId !== prevId) {
              convBuzzSeenRef.current.set(c.id, c.lastMessageId);
              const senderId = c.lastMessageSenderId;
              if (
                senderId &&
                senderId !== currentUser.uid &&
                !isMutedForChat(muteScopesMapRef.current.get(senderId)) &&
                !blockedUidsRef.current.has(senderId) &&
                c.id !== activeConvIdRef.current
              ) {
                const senderLabel = resolveSenderLabel(senderId, c.lastMessageSender || 'a friend');
                setUnreadCounts((prev) => ({ ...prev, [c.id]: (prev[c.id] || 0) + 1 }));
                const ns = notifSettingsRef.current;
                if (c.lastMessageText === 'BUZZ!!!') {
                  triggerFullScreenBuzz(senderLabel);
                  if (ns.pushEnabled && ns.notifyBuzz) {
                    void showSystemNotification({
                      title: 'YaPoo! Messenger — BUZZ!!!',
                      body: ns.showSenderOnLockScreen
                        ? `BUZZ!!! from ${senderLabel}`
                        : 'Incoming BUZZ!!!',
                      tag: c.lastMessageId,
                      conversationId: c.id,
                      isBuzz: true,
                      vibrate: ns.vibrateOnBuzz,
                    });
                  }
                } else {
                  playActionSound('incomingMessage', soundSettingsRef.current);
                  if (ns.pushEnabled && ns.notifyMessages) {
                    vibrateForNotification(ns.vibrateOnBuzz);
                    void showSystemNotification({
                      title: 'YaPoo! Messenger',
                      body: ns.showSenderOnLockScreen
                        ? c.type === 'room'
                          ? `${senderLabel} in ${c.name}`
                          : `New private message from ${senderLabel}`
                        : 'New private message',
                      tag: c.lastMessageId,
                      conversationId: c.id,
                      vibrate: ns.vibrateOnBuzz,
                    });
                  }
                }
              }
            }
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'conversations')
    );

    return () => {
      window.clearInterval(heartbeatId);
      unsubMyProfile();
      unsubBuddies();
      unsubIncomingReqs();
      unsubOutgoingReqs();
      unsubInvites();
      unsubMutes();
      unsubBlocks();
      unsubConversations();
    };
  }, [user, memberStatus, deviceIdentity, triggerFullScreenBuzz, resolveSenderLabel]);

  // Subscribe ONLY to accepted buddies & active DM counterparts' profiles (zero directory!)
  useEffect(() => {
    if (!user || memberStatus !== 'member') {
      setBuddyProfilesMap(new Map());
      return;
    }
    const uidSet = new Set<string>();
    for (const b of buddies) {
      if (!blockedUids.has(b.contactUid)) uidSet.add(b.contactUid);
    }
    for (const dm of dms) {
      for (const pid of dm.participantIds) {
        if (pid !== user.uid && !blockedUids.has(pid)) uidSet.add(pid);
      }
    }
    if (uidSet.size === 0) {
      setBuddyProfilesMap(new Map());
      return;
    }
    const unsubs: Unsubscribe[] = [];
    for (const contactUid of uidSet) {
      const unsub = onSnapshot(
        doc(db, 'profiles', contactUid),
        (snap) => {
          setBuddyProfilesMap((prev) => {
            const next = new Map(prev);
            if (snap.exists()) {
              next.set(contactUid, snap.data() as UserProfile);
            } else {
              next.delete(contactUid);
            }
            return next;
          });
        },
        () => {
          // Ignore if contact blocked caller
        }
      );
      unsubs.push(unsub);
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [user, memberStatus, buddies, dms, blockedUids]);

  // Fetch partner's live public key bundle when viewing a DM (for Security modal verification)
  useEffect(() => {
    if (!user || !activeConversation || activeConversation.type !== 'dm') {
      setPartnerKeyBundle(null);
      return;
    }
    const otherUid = activeConversation.participantIds.find((id) => id !== user.uid);
    if (!otherUid) {
      setPartnerKeyBundle(null);
      return;
    }
    let cancelled = false;
    getDoc(doc(db, 'userKeys', otherUid))
      .then((snap) => {
        if (!cancelled) {
          setPartnerKeyBundle(snap.exists() ? (snap.data() as UserKeyBundle) : null);
        }
      })
      .catch(() => {
        if (!cancelled) setPartnerKeyBundle(null);
      });
    return () => {
      cancelled = true;
    };
  }, [user, activeConversation]);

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
              deleteDoc(doc(db, 'conversations', convId, 'keyRequests', user.uid)).catch(() => {});
            }
          } catch {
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
          const conv = allConversationsMap.get(convId);
          if (conv && conv.ownerId === user.uid && !conv.lastMessageId) {
            try {
              const cek = generateConversationKeyBytes();
              cekCacheRef.current.set(convId, cek);
              await writeKeyBoxForRecipient(convId, cek, user.uid, user.uid, {
                pqPublicKey: deviceIdentity.pqPublicKeyB64,
                ecdhPublicKey: deviceIdentity.ecdhPublicKeyB64,
                keyVersion: deviceIdentity.keyVersion,
              });
              if (conv.type === 'dm') {
                const otherUid = conv.participantIds.find((id) => id !== user.uid);
                if (otherUid) {
                  const keySnap = await getDoc(doc(db, 'userKeys', otherUid));
                  if (keySnap.exists()) {
                    await writeKeyBoxForRecipient(
                      convId,
                      cek,
                      user.uid,
                      otherUid,
                      keySnap.data() as UserKeyBundle
                    );
                  }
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
            setIsSyncingKey(true);
            setDoc(doc(db, 'conversations', convId, 'keyRequests', user.uid), {
              uid: user.uid,
              keyVersion: deviceIdentity.keyVersion,
              requestedAt: serverTimestamp(),
            }).catch(() => {});
          }
        }
      },
      (err) =>
        handleFirestoreError(err, OperationType.GET, `conversations/${convId}/keyBoxes/${user.uid}`)
    );

    // Fulfill incoming keyRequests by targeted single-doc lookup of requester's /userKeys/{uid}
    const unsubKeyRequests = onSnapshot(
      collection(db, 'conversations', convId, 'keyRequests'),
      async (snap) => {
        if (cancelled) return;
        const myCek = cekCacheRef.current.get(convId);
        if (!myCek) return;
        const convObj = allConversationsMap.get(convId);
        for (const d of snap.docs) {
          const req = d.data() as ConversationKeyRequest;
          if (req.uid === user.uid || blockedUidsRef.current.has(req.uid)) continue;
          if (
            convObj?.type === 'room' &&
            !buddiesRef.current.some((b) => b.contactUid === req.uid)
          ) {
            continue;
          }
          try {
            const keySnap = await getDoc(doc(db, 'userKeys', req.uid));
            if (!keySnap.exists()) continue;
            const targetBundle = keySnap.data() as UserKeyBundle;
            await writeKeyBoxForRecipient(convId, myCek, user.uid, req.uid, targetBundle);
            await deleteDoc(doc(db, 'conversations', convId, 'keyRequests', req.uid)).catch(
              () => {}
            );
          } catch {
            // Another online member may have fulfilled concurrently
          }
        }
      },
      () => {
        // Ignore transient permission errors
      }
    );

    return () => {
      cancelled = true;
      unsubKeyBox();
      unsubKeyRequests();
    };
  }, [user, activeConversationId, deviceIdentity, allConversationsMap, writeKeyBoxForRecipient]);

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
          const isMutedOrBlocked =
            isMutedForChat(muteScopesMapRef.current.get(latest.senderId)) ||
            blockedUidsRef.current.has(latest.senderId);
          const senderLabel = resolveSenderLabel(latest.senderId, latest.senderName);
          const ns = notifSettingsRef.current;
          if (latest.kind === 'buzz') {
            if (!isMutedOrBlocked) {
              triggerFullScreenBuzz(senderLabel);
              if (
                document.hidden &&
                latest.senderId !== user.uid &&
                ns.pushEnabled &&
                ns.notifyBuzz
              ) {
                void showSystemNotification({
                  title: 'YaPoo! Messenger — BUZZ!!!',
                  body: ns.showSenderOnLockScreen
                    ? `BUZZ!!! from ${senderLabel}`
                    : 'Incoming BUZZ!!!',
                  tag: latest.id,
                  conversationId: activeConversationId,
                  isBuzz: true,
                  vibrate: ns.vibrateOnBuzz,
                });
              }
            }
          } else if (latest.senderId !== user.uid && !isMutedOrBlocked) {
            playActionSound('incomingMessage', soundSettingsRef.current);
            if (document.hidden && ns.pushEnabled && ns.notifyMessages) {
              vibrateForNotification(ns.vibrateOnBuzz);
              void showSystemNotification({
                title: 'YaPoo! Messenger',
                body: ns.showSenderOnLockScreen
                  ? `New private message from ${senderLabel}`
                  : 'New private message',
                tag: latest.id,
                conversationId: activeConversationId,
                vibrate: ns.vibrateOnBuzz,
              });
            }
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
            if (t.uid === user.uid || blockedUidsRef.current.has(t.uid)) return false;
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
  }, [user, activeConversationId, triggerFullScreenBuzz, resolveSenderLabel]);

  // Global DM Webcam Presence & Incoming Video Call Ring Listener (works across ALL chats!)
  useEffect(() => {
    if (!user || memberStatus !== 'member' || dms.length === 0) {
      setDmWebcamSessionsMap(new Map());
      setIncomingWebcamInvite(null);
      return;
    }

    const unsubs: Unsubscribe[] = [];
    for (const dm of dms) {
      const dmId = dm.id;
      const unsub = onSnapshot(
        collection(db, 'conversations', dmId, 'webcamSessions'),
        (snap) => {
          const list = snap.docs
            .map((d) => d.data() as WebcamSession)
            .filter((s) => s.active && !blockedUidsRef.current.has(s.uid));

          setDmWebcamSessionsMap((prev) => {
            const next = new Map(prev);
            next.set(dmId, list);
            return next;
          });

          const remoteLive = list.find((s) => s.uid !== user.uid) || null;
          const liveKey = `${dmId}:${remoteLive?.uid || ''}`;

          if (remoteLive) {
            const wasAlreadyKnown = knownLiveWebcamsRef.current.has(liveKey);
            knownLiveWebcamsRef.current.add(liveKey);

            const isWebcamMuted = isMutedForWebcam(muteScopesMapRef.current.get(remoteLive.uid));
            const alreadyInThisCall = activeWebcamCallRef.current?.conversationId === dmId;
            const dismissed = dismissedWebcamInvitesRef.current.has(liveKey);

            if (!wasAlreadyKnown && !isWebcamMuted && !alreadyInThisCall && !dismissed) {
              const callerName = resolveSenderLabel(remoteLive.uid, remoteLive.displayName);
              setIncomingWebcamInvite({
                conversationId: dmId,
                fromUid: remoteLive.uid,
                fromName: callerName,
              });
              playActionSound('buddyAction', soundSettingsRef.current);
              vibrateForWebcamRing(notifSettingsRef.current.vibrateOnBuzz);
              if (document.hidden && notifSettingsRef.current.pushEnabled) {
                void showSystemNotification({
                  title: 'YaPoo! Video Call',
                  body: notifSettingsRef.current.showSenderOnLockScreen
                    ? `${callerName} wants to video chat!`
                    : 'Incoming video call',
                  tag: `webcam-${dmId}`,
                  conversationId: dmId,
                  isWebcam: true,
                  vibrate: notifSettingsRef.current.vibrateOnBuzz,
                });
              }
            }
          } else {
            // Clear known / dismissed markers and hide ring banner when friend stops broadcasting
            for (const key of Array.from(knownLiveWebcamsRef.current)) {
              if (key.startsWith(`${dmId}:`)) knownLiveWebcamsRef.current.delete(key);
            }
            for (const key of Array.from(dismissedWebcamInvitesRef.current)) {
              if (key.startsWith(`${dmId}:`)) dismissedWebcamInvitesRef.current.delete(key);
            }
            setIncomingWebcamInvite((curr) => (curr && curr.conversationId === dmId ? null : curr));
          }
        },
        () => {
          // Non-fatal
        }
      );
      unsubs.push(unsub);
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [user, memberStatus, dms, resolveSenderLabel]);

  // Peer-to-Peer WebRTC Media DataChannel + On-Device IndexedDB Cache (never closes activeWebcamCall!)
  const activeConvType = activeConversation?.type || null;
  const activeDmPartnerUid = useMemo(() => {
    if (!user || !activeConversation || activeConversation.type !== 'dm') return null;
    return activeConversation.participantIds.find((id) => id !== user.uid) || null;
  }, [user, activeConversation]);

  useEffect(() => {
    if (!user || !activeConversationId) {
      setP2pMediaMap(new Map());
      setP2pStatus('idle');
      p2pPeerRef.current?.destroy();
      p2pPeerRef.current = null;
      return;
    }

    let cancelled = false;
    const convId = activeConversationId;

    // Load cached P2P photos/audio strictly from local IndexedDB
    listConversationLocalP2pMedia(convId)
      .then((cached) => {
        if (!cancelled) setP2pMediaMap(cached);
      })
      .catch(() => {});

    // Establish 100% Peer-to-Peer WebRTC DataChannel for DM photo/audio transfers
    let peer: P2pMediaPeer | null = null;
    if (activeConvType === 'dm' && activeDmPartnerUid) {
      peer = new P2pMediaPeer({
        conversationId: convId,
        myUid: user.uid,
        partnerUid: activeDmPartnerUid,
        getCek: () => cekCacheRef.current.get(convId) || null,
        onStatusChange: (st) => {
          if (!cancelled) setP2pStatus(st);
        },
        onMediaReceived: (mediaId, payload) => {
          if (!cancelled) {
            setP2pMediaMap((prev) => {
              const next = new Map(prev);
              next.set(mediaId, payload);
              return next;
            });
          }
        },
      });
      p2pPeerRef.current = peer;
      peer.start();
    } else {
      setP2pStatus('idle');
      p2pPeerRef.current = null;
    }

    return () => {
      cancelled = true;
      peer?.destroy();
      if (p2pPeerRef.current === peer) {
        p2pPeerRef.current = null;
      }
    };
  }, [user, activeConversationId, activeConvType, activeDmPartnerUid]);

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
              displayText: '🔒 Setting up private chat — unlocking shortly...',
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
            if (msg.kind === 'p2p_media') {
              const card = parseP2pMediaCard(plain);
              if (card) {
                const localPayload = p2pMediaMap.get(card.mediaId) || null;
                if (!localPayload && p2pPeerRef.current?.isConnected()) {
                  p2pPeerRef.current.requestMediaFromPeer(card.mediaId);
                }
                return {
                  ...msg,
                  displayText: card.caption || msg.text,
                  p2pMediaMeta: card,
                  mediaPayload: localPayload,
                  decryptionState: 'decrypted',
                };
              }
            }
            return { ...msg, displayText: plain, decryptionState: 'decrypted' };
          } catch {
            return {
              ...msg,
              displayText: '🔒 Locked on this device — restore your key backup in Settings',
              decryptionState: 'locked',
            };
          }
        }
        return { ...msg, displayText: msg.text, decryptionState: 'plaintext' };
      })
    ).then((resolved) => {
      if (cancelled) return;
      setDecryptedMessages(resolved);

      // Automatic Away Message Auto-Reply in DMs when status is Busy / Be Right Back / Stepped Out
      const prof = myProfileRef.current;
      const latest = resolved[resolved.length - 1];
      if (
        user &&
        prof &&
        cek &&
        activeConvType === 'dm' &&
        isAwayStatus(prof.status) &&
        latest &&
        latest.senderId !== user.uid &&
        latest.kind === 'text' &&
        latest.decryptionState === 'decrypted' &&
        !latest.displayText.startsWith(AWAY_REPLY_PREFIX) &&
        !blockedUidsRef.current.has(latest.senderId) &&
        !awayRepliedConvsRef.current.has(convId)
      ) {
        const msgAgeMs = latest.createdAt ? Date.now() - latest.createdAt.toMillis() : 0;
        if (msgAgeMs < 60_000) {
          awayRepliedConvsRef.current.add(convId);
          const awayText =
            (prof.statusMessage || '').trim() ||
            (prof.status === 'busy'
              ? "Busy right now — I'll get back to you soon!"
              : prof.status === 'brb'
                ? 'Be right back!'
                : 'Stepped away — leave a message!');
          const autoReplyBody = `${AWAY_REPLY_PREFIX}${awayText}`.slice(0, 220);
          void (async () => {
            try {
              const encrypted = await encryptMessagePayload(cek, autoReplyBody, convId, user.uid);
              const batch = writeBatch(db);
              const msgRef = doc(collection(db, `conversations/${convId}/messages`));
              batch.set(msgRef, {
                senderId: user.uid,
                senderName: Array.from(prof.displayName || 'YaPoo Member').slice(0, 60).join(''),
                senderPhotoURL: (prof.photoURL || '').slice(0, 500),
                text: ENCRYPTED_PLACEHOLDER,
                kind: 'text',
                encrypted: true,
                ciphertext: encrypted.ciphertext,
                iv: encrypted.iv,
                encryptionAlg: encrypted.encryptionAlg,
                createdAt: serverTimestamp(),
              });
              batch.update(doc(db, 'conversations', convId), {
                lastMessageId: msgRef.id,
                lastMessageText: ENCRYPTED_PLACEHOLDER,
                lastMessageSender: Array.from(prof.displayName || 'YaPoo Member').slice(0, 60).join(''),
                lastMessageSenderId: user.uid,
                lastMessageAt: serverTimestamp(),
              });
              await batch.commit();
            } catch {
              // Non-fatal auto-reply failure
            }
          })();
        }
      }
    });

    return () => {
      cancelled = true;
    };
  }, [rawMessages, activeConversationId, activeConvType, activeCekVersion, p2pMediaMap, p2pStatus, user]);

  const handleSignInClick = useCallback(async () => {
    if (signingIn) return;
    setSigningIn(true);
    try {
      const result = await signInWithGoogle();
      if (result.user) {
        playActionSound('signIn', soundSettingsRef.current);
        setAuthNotice(null);
      } else if (result.errorMessage) {
        setAuthNotice({
          message: result.errorMessage,
          showStandaloneLink: result.needsStandaloneBrowser || isEmbeddedPreview(),
        });
      }
    } finally {
      setSigningIn(false);
    }
  }, [signingIn]);

  const handleSignOut = useCallback(async () => {
    if (auth.currentUser && memberStatus === 'member') {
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
  }, [memberStatus]);

  const openConversation = useCallback((conversationId: string) => {
    setActiveConversationId(conversationId);
    setOpenTabIds((prev) => (prev.includes(conversationId) ? prev : [...prev, conversationId]));
    setUnreadCounts((prev) => ({ ...prev, [conversationId]: 0 }));
    setMobileShowingChat(true);
  }, []);

  const openWebcamForConversation = useCallback(
    (conversationId: string, autoStartCamera = false) => {
      if (!user) return;
      const conv = allConversationsMap.get(conversationId);
      if (!conv || conv.type !== 'dm') return;
      const partnerUid = conv.participantIds.find((id) => id !== user.uid);
      if (!partnerUid) return;
      const partnerName = resolveSenderLabel(
        partnerUid,
        conv.ownerId === user.uid ? conv.name : 'Friend'
      );
      setIncomingWebcamInvite((curr) =>
        curr && curr.conversationId === conversationId ? null : curr
      );
      setActiveWebcamCall((prev) => {
        if (prev && prev.conversationId === conversationId) {
          return { ...prev, minimized: false };
        }
        return {
          conversationId,
          partnerUid,
          partnerName,
          minimized: false,
          autoStartCamera,
        };
      });
    },
    [user, allConversationsMap, resolveSenderLabel]
  );

  const handleNotifyPartnerWebcam = useCallback(
    (conversationId: string, partnerUid: string, partnerName: string) => {
      if (!user) return;
      const senderName = myProfile?.displayName || user.displayName || 'Your friend';
      showToast(`Ringing ${partnerName} for a video call...`);
      user
        .getIdToken()
        .then((token) =>
          dispatchRemotePush(token, {
            recipientUids: [partnerUid],
            title: 'YaPoo! Video Call',
            body: `${senderName} wants to video chat! Tap to join.`,
            tag: `webcam-${conversationId}`,
            conversationId,
            isWebcam: true,
            category: 'webcam',
          })
        )
        .catch(() => {});
    },
    [user, myProfile?.displayName, showToast]
  );

  // Open conversation or video call when user taps a push or lock-screen notification
  useEffect(() => {
    if (!user || memberStatus !== 'member' || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'YAPOO_OPEN_CONVERSATION' && typeof event.data.conversationId === 'string') {
        openConversation(event.data.conversationId);
      } else if (event.data?.type === 'YAPOO_OPEN_WEBCAM' && typeof event.data.conversationId === 'string') {
        openConversation(event.data.conversationId);
        openWebcamForConversation(event.data.conversationId, true);
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onSwMessage);
  }, [user, memberStatus, openConversation, openWebcamForConversation]);

  // Honor /?chat=<conversationId>[&webcam=1] deep link after opening from a cold lock-screen notification
  useEffect(() => {
    if (!user || memberStatus !== 'member' || deepLinkAppliedRef.current || allConversationsMap.size === 0) return;
    const params = new URLSearchParams(window.location.search);
    const chatId = params.get('chat');
    const wantsWebcam = params.get('webcam') === '1';
    if (chatId && allConversationsMap.has(chatId)) {
      deepLinkAppliedRef.current = true;
      openConversation(chatId);
      if (wantsWebcam) {
        openWebcamForConversation(chatId, true);
      }
      params.delete('chat');
      params.delete('webcam');
      const cleanUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}`;
      window.history.replaceState({}, '', cleanUrl);
    }
  }, [user, memberStatus, allConversationsMap, openConversation, openWebcamForConversation]);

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

  // Create a single-use Email / Text / Link Invite for a new friend
  const handleCreateInvite = useCallback(
    async (
      channel: InviteChannel,
      recipientHint: string,
      group: string,
      note: string
    ): Promise<{ ok: boolean; code?: string; inviteUrl?: string; message: string }> => {
      if (!user || !myProfile || !deviceIdentity) {
        return { ok: false, message: 'Sign in first to create an invite.' };
      }
      const code = generateInviteCode();
      // Never store raw email addresses or phone numbers in Firestore; mask PII while keeping a friendly hint
      const rawTrim = recipientHint.trim();
      let maskedHint = '';
      if (rawTrim.includes('@')) {
        const [local, domain] = rawTrim.split('@');
        const safeLocal = local ? `${local[0]}***` : '***';
        maskedHint = domain ? `${safeLocal}@${domain}` : safeLocal;
      } else if (/\d{4,}/.test(rawTrim)) {
        const digits = rawTrim.replace(/\D/g, '');
        maskedHint = digits.length >= 4 ? `***-${digits.slice(-4)}` : '***';
      } else {
        maskedHint = rawTrim;
      }
      const safeHint = Array.from(maskedHint).slice(0, 80).join('');
      const safeGroup = Array.from(group.trim()).slice(0, 40).join('') || 'Friends';
      const safeNote = Array.from(note.trim()).slice(0, 140).join('');
      try {
        await setDoc(doc(db, 'invitations', code), {
          code,
          inviterUid: user.uid,
          inviterName: myProfile.displayName,
          inviterHandle: myProfile.handle,
          inviterPhotoURL: myProfile.photoURL,
          inviterCode: deviceIdentity.keyFingerprint,
          channel,
          recipientHint: safeHint,
          group: safeGroup,
          note: safeNote,
          status: 'pending',
          claimedByUid: '',
          createdAt: serverTimestamp(),
          claimedAt: null,
        });
        const inviteUrl = `${window.location.origin}/?invite=${encodeURIComponent(code)}`;
        playActionSound('buddyAction', soundSettingsRef.current);
        return {
          ok: true,
          code,
          inviteUrl,
          message:
            channel === 'email'
              ? 'Invite ready! Opening your email app...'
              : channel === 'sms'
                ? 'Invite ready! Opening your Messages app...'
                : 'Invite link created and copied!',
        };
      } catch {
        return {
          ok: false,
          message: 'Could not create invite right now. Please try again.',
        };
      }
    },
    [user, myProfile, deviceIdentity]
  );

  // Cancel / delete a pending invitation
  const handleRevokeInvite = useCallback(
    async (code: string) => {
      try {
        await deleteDoc(doc(db, 'invitations', code));
        showToast('Invite cancelled');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `invitations/${code}`);
      }
    },
    [showToast]
  );

  // Send Friend Request by exact @handle (no directory!)
  const handleSendFriendRequestByHandle = useCallback(
    async (
      exactHandle: string,
      group: string,
      note: string
    ): Promise<{ ok: boolean; message: string }> => {
      if (!user || !myProfile || !deviceIdentity) {
        return { ok: false, message: 'Sign in first.' };
      }
      const cleanHandle = exactHandle.trim().replace(/^@+/, '').toLowerCase();
      if (!/^[a-z0-9._-]{2,32}$/.test(cleanHandle)) {
        return { ok: false, message: 'Enter a valid username (@handle).' };
      }
      if (cleanHandle === myProfile.handle) {
        return { ok: false, message: 'That is your own username!' };
      }

      const lookupSnap = await getDoc(doc(db, 'handleDirectory', cleanHandle));
      if (!lookupSnap.exists()) {
        return {
          ok: false,
          message: `No user found with @${cleanHandle}. Double-check spelling or send them an Email/Text invite instead.`,
        };
      }
      const targetUid = (lookupSnap.data() as HandleLookup).uid;
      if (targetUid === user.uid) {
        return { ok: false, message: 'You cannot send a friend request to yourself.' };
      }
      if (blockedUids.has(targetUid)) {
        return { ok: false, message: 'You blocked this person. Unblock them in Privacy settings first.' };
      }
      if (buddies.some((b) => b.contactUid === targetUid)) {
        return { ok: false, message: `@${cleanHandle} is already on your friends list!` };
      }

      const reqId = `${user.uid}_${targetUid}`;
      try {
        await setDoc(doc(db, 'friendRequests', reqId), {
          fromUid: user.uid,
          fromDisplayName: myProfile.displayName,
          fromHandle: myProfile.handle,
          fromPhotoURL: myProfile.photoURL,
          fromFingerprint: deviceIdentity.keyFingerprint,
          toUid: targetUid,
          group: Array.from(group).slice(0, 40).join('') || 'Friends',
          note: Array.from(note).slice(0, 140).join(''),
          createdAt: serverTimestamp(),
        });
        user
          .getIdToken()
          .then((token) =>
            dispatchRemotePush(token, {
              recipientUids: [targetUid],
              title: 'YaPoo! Friend Request',
              body: `${myProfile.displayName} wants to connect on YaPoo!`,
              tag: `req-${reqId}`,
            })
          )
          .catch(() => {});
        playActionSound('buddyAction', soundSettingsRef.current);
        showToast(`Friend request sent to @${cleanHandle}`);
        return {
          ok: true,
          message: `Friend request sent to @${cleanHandle}! They'll confirm your Safety Code to start chatting.`,
        };
      } catch {
        return {
          ok: false,
          message: 'Unable to send friend request (they may already have a pending request).',
        };
      }
    },
    [user, myProfile, deviceIdentity, blockedUids, buddies, showToast]
  );

  // Send Friend Request directly to a sender seen in a chat room
  const handleSendFriendRequestByUid = useCallback(
    async (targetUid: string, targetName: string) => {
      if (!user || !myProfile || !deviceIdentity || targetUid === user.uid) return;
      if (blockedUids.has(targetUid)) {
        showToast('Unblock this person in Privacy settings first');
        return;
      }
      if (buddies.some((b) => b.contactUid === targetUid)) {
        showToast(`${targetName} is already your friend`);
        return;
      }
      const reqId = `${user.uid}_${targetUid}`;
      try {
        await setDoc(doc(db, 'friendRequests', reqId), {
          fromUid: user.uid,
          fromDisplayName: myProfile.displayName,
          fromHandle: myProfile.handle,
          fromPhotoURL: myProfile.photoURL,
          fromFingerprint: deviceIdentity.keyFingerprint,
          toUid: targetUid,
          group: 'Friends',
          note: 'Met in chat room — confirm our Safety Code to connect!',
          createdAt: serverTimestamp(),
        });
        user
          .getIdToken()
          .then((token) =>
            dispatchRemotePush(token, {
              recipientUids: [targetUid],
              title: 'YaPoo! Friend Request',
              body: `${myProfile.displayName} wants to connect on YaPoo!`,
              tag: `req-${reqId}`,
            })
          )
          .catch(() => {});
        playActionSound('buddyAction', soundSettingsRef.current);
        showToast(`Friend request sent to ${targetName}`);
      } catch {
        showToast('Unable to send friend request');
      }
    },
    [user, myProfile, deviceIdentity, blockedUids, buddies, showToast]
  );

  // Open AcceptFriendModal and fetch sender's live /userKeys/{fromUid} for Safety Code confirmation
  const handleOpenReviewFriendRequest = useCallback(async (req: FriendRequest) => {
    setReviewingRequest(req);
    setReviewingSenderLiveFp(null);
    try {
      const snap = await getDoc(doc(db, 'userKeys', req.fromUid));
      if (snap.exists()) {
        setReviewingSenderLiveFp((snap.data() as UserKeyBundle).keyFingerprint);
      }
    } catch {
      // Fallback to request.fromFingerprint
    }
  }, []);

  const handleDeclineOrCancelRequest = useCallback(
    async (req: FriendRequest) => {
      try {
        await deleteDoc(doc(db, 'friendRequests', req.id));
        showToast('Friend request removed');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `friendRequests/${req.id}`);
      }
    },
    [showToast]
  );

  // Granular Mute: Mute friend from Chat, Video Calls, All, or Unmute (null)
  const handleSetMuteScope = useCallback(
    async (targetUid: string, targetName: string, scope: MuteScope | null) => {
      if (!user || targetUid === user.uid) return;
      const muteId = `${user.uid}_${targetUid}`;
      const muteRef = doc(db, 'mutes', muteId);
      const safeName = Array.from(targetName).slice(0, 60).join('') || 'Friend';
      try {
        if (scope === null) {
          await deleteDoc(muteRef);
          showToast(`Unmuted ${safeName}`);
          return;
        }
        if (muteScopesMap.has(targetUid)) {
          await updateDoc(muteRef, {
            scope,
            targetName: safeName,
          });
        } else {
          await setDoc(muteRef, {
            ownerId: user.uid,
            targetUid,
            targetName: safeName,
            scope,
            createdAt: serverTimestamp(),
          });
        }
        if (scope === 'webcam' || scope === 'all') {
          setIncomingWebcamInvite((curr) => (curr && curr.fromUid === targetUid ? null : curr));
        }
        showToast(
          scope === 'chat'
            ? `Muted chat alerts from ${safeName}`
            : scope === 'webcam'
              ? `Muted video calls from ${safeName}`
              : `Muted all alerts from ${safeName}`
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `mutes/${muteId}`);
      }
    },
    [user, muteScopesMap, showToast]
  );

  // Block / Unblock user
  const handleBlockUser = useCallback(
    async (targetUid: string, targetName: string) => {
      if (!user || targetUid === user.uid) return;
      if (blockedUids.has(targetUid)) {
        showToast(`${targetName} is already blocked`);
        return;
      }
      const blockId = `${user.uid}_${targetUid}`;
      try {
        await setDoc(doc(db, 'blocks', blockId), {
          ownerId: user.uid,
          targetUid,
          targetName: Array.from(targetName).slice(0, 60).join('') || 'User',
          createdAt: serverTimestamp(),
        });
        // Dissolve mutual friendship and remove any pending requests with blocked user
        deleteDoc(doc(db, 'buddies', `${user.uid}_${targetUid}`)).catch(() => {});
        deleteDoc(doc(db, 'buddies', `${targetUid}_${user.uid}`)).catch(() => {});
        deleteDoc(doc(db, 'friendRequests', `${targetUid}_${user.uid}`)).catch(() => {});
        deleteDoc(doc(db, 'friendRequests', `${user.uid}_${targetUid}`)).catch(() => {});

        const dmId = makeDmId(user.uid, targetUid);
        closeTab(dmId);
        if (activeConversationId === dmId) {
          setMobileShowingChat(false);
        }
        showToast(`Blocked ${targetName}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `blocks/${blockId}`);
      }
    },
    [user, blockedUids, closeTab, activeConversationId, showToast]
  );

  const handleUnblockUser = useCallback(
    async (targetUid: string) => {
      if (!user) return;
      const blockId = `${user.uid}_${targetUid}`;
      try {
        await deleteDoc(doc(db, 'blocks', blockId));
        showToast('Unblocked');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `blocks/${blockId}`);
      }
    },
    [user, showToast]
  );

  const handleStartDm = useCallback(
    async (target: UserProfile) => {
      if (!user || target.uid === user.uid) return;
      if (blockedUids.has(target.uid)) {
        showToast('Unblock this person before messaging');
        return;
      }
      const dmId = makeDmId(user.uid, target.uid);
      const ref = doc(db, 'conversations', dmId);
      try {
        const existing = await getDoc(ref);
        if (existing.exists()) {
          if (existing.data()?.type !== 'dm') return;
        } else {
          await setDoc(ref, {
            type: 'dm',
            isPublic: false,
            name: Array.from(target.displayName).slice(0, 80).join(''),
            topic: 'Private Encrypted Chat',
            icon: '',
            ownerId: user.uid,
            participantIds: [user.uid, target.uid].sort(),
            lastMessageId: '',
            lastMessageText: '',
            lastMessageSender: '',
            lastMessageSenderId: '',
            lastMessageAt: serverTimestamp(),
            createdAt: serverTimestamp(),
          });
          if (deviceIdentity) {
            const cek = generateConversationKeyBytes();
            cekCacheRef.current.set(dmId, cek);
            await writeKeyBoxForRecipient(dmId, cek, user.uid, user.uid, {
              pqPublicKey: deviceIdentity.pqPublicKeyB64,
              ecdhPublicKey: deviceIdentity.ecdhPublicKeyB64,
              keyVersion: deviceIdentity.keyVersion,
            });
            const targetKeySnap = await getDoc(doc(db, 'userKeys', target.uid));
            if (targetKeySnap.exists()) {
              await writeKeyBoxForRecipient(
                dmId,
                cek,
                user.uid,
                target.uid,
                targetKeySnap.data() as UserKeyBundle
              );
            }
          }
        }
        openConversation(dmId);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `conversations/${dmId}`);
      }
    },
    [user, blockedUids, openConversation, deviceIdentity, writeKeyBoxForRecipient, showToast]
  );

  // Start a Direct Message directly by UID (e.g. from a chat room sender or right after accepting an invite)
  const handleStartDmByUid = useCallback(
    async (targetUid: string, targetName: string) => {
      if (!user || targetUid === user.uid) return;
      const existingProfile = profilesMap.get(targetUid);
      const stubProfile: UserProfile = existingProfile || {
        uid: targetUid,
        displayName: targetName || 'Direct Chat',
        handle: '',
        photoURL: '',
        status: 'offline',
        statusMessage: '',
        lastSeenAt: null,
        createdAt: null,
      };
      await handleStartDm(stubProfile);
    },
    [user, profilesMap, handleStartDm]
  );

  // Confirm Safety Code, accept mutual friendship, AND immediately finalize/open private encrypted chat
  const handleAcceptFriendRequest = useCallback(
    async (
      req: FriendRequest,
      verifiedFingerprint: string,
      group: string,
      nickname: string
    ) => {
      if (!user || !deviceIdentity) return;
      const safeGroup = Array.from(group).slice(0, 40).join('') || 'Friends';
      const safeNick = Array.from(nickname).slice(0, 60).join('');
      const myBuddyRef = doc(db, 'buddies', `${user.uid}_${req.fromUid}`);
      const theirBuddyRef = doc(db, 'buddies', `${req.fromUid}_${user.uid}`);
      const reqRef = doc(db, 'friendRequests', req.id);

      try {
        const batch = writeBatch(db);
        batch.set(myBuddyRef, {
          ownerId: user.uid,
          contactUid: req.fromUid,
          group: safeGroup,
          nickname: safeNick,
          verifiedE2ee: true,
          verifiedFingerprint,
          createdAt: serverTimestamp(),
        });
        batch.set(theirBuddyRef, {
          ownerId: req.fromUid,
          contactUid: user.uid,
          group: req.group || 'Friends',
          nickname: '',
          verifiedE2ee: true,
          verifiedFingerprint: deviceIdentity.keyFingerprint,
          createdAt: serverTimestamp(),
        });
        batch.delete(reqRef);
        await batch.commit();

        playActionSound('buddyAction', soundSettingsRef.current);
        showToast(`Private chat ready with ${safeNick || req.fromDisplayName}!`);

        // Immediately create & open the encrypted DM so both sides have their private keys ready
        await handleStartDmByUid(req.fromUid, safeNick || req.fromDisplayName);

        user
          .getIdToken()
          .then((token) =>
            dispatchRemotePush(token, {
              recipientUids: [req.fromUid],
              title: 'YaPoo! Messenger',
              body: `${myProfile?.displayName || 'Your friend'} confirmed your Safety Code — your private chat is ready!`,
              tag: `accepted-${req.id}`,
              conversationId: makeDmId(user.uid, req.fromUid),
            })
          )
          .catch(() => {});
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `friendRequests/${req.id}`);
      }
    },
    [user, deviceIdentity, myProfile?.displayName, handleStartDmByUid, showToast]
  );

  // Start a Direct Message directly by exact @handle (zero public directory)
  const handleStartDmByHandle = useCallback(
    async (exactHandle: string): Promise<{ ok: boolean; message: string }> => {
      if (!user || !myProfile) return { ok: false, message: 'Sign in first.' };
      const cleanHandle = exactHandle.trim().replace(/^@+/, '').toLowerCase();
      if (!/^[a-z0-9._-]{2,32}$/.test(cleanHandle)) {
        return { ok: false, message: 'Enter a valid YaPoo ID (@handle).' };
      }
      if (cleanHandle === myProfile.handle) {
        return { ok: false, message: 'That is your own YaPoo ID!' };
      }
      const lookupSnap = await getDoc(doc(db, 'handleDirectory', cleanHandle));
      if (!lookupSnap.exists()) {
        return {
          ok: false,
          message: `No user found with exact ID @${cleanHandle}. Check spelling and try again.`,
        };
      }
      const targetUid = (lookupSnap.data() as HandleLookup).uid;
      if (targetUid === user.uid) {
        return { ok: false, message: 'You cannot message yourself.' };
      }
      if (blockedUids.has(targetUid)) {
        return { ok: false, message: 'You blocked this user. Unblock them in Privacy settings first.' };
      }
      try {
        await handleStartDmByUid(targetUid, `@${cleanHandle}`);
        return { ok: true, message: `Opened encrypted direct message with @${cleanHandle}` };
      } catch {
        return {
          ok: false,
          message: 'Unable to open direct message (this user may have blocked messages).',
        };
      }
    },
    [user, myProfile, blockedUids, handleStartDmByUid]
  );

  const handleCreateRoom = useCallback(
    async (
      name: string,
      topic: string,
      icon: string,
      selectedFriendUids: string[],
      enableAutoMod: boolean
    ) => {
      if (!user) return;
      try {
        const autoModConfig: AutoModConfig = {
          ...DEFAULT_AUTO_MOD_CONFIG,
          enabled: enableAutoMod,
        };
        const created = await addDoc(collection(db, 'conversations'), {
          type: 'room',
          isPublic: false,
          name: Array.from(name).slice(0, 80).join(''),
          topic: Array.from(topic).slice(0, 160).join(''),
          icon: Array.from(icon).slice(0, 16).join(''),
          ownerId: user.uid,
          participantIds: [user.uid],
          moderatorUids: [],
          autoMod: autoModConfig,
          lastMessageId: '',
          lastMessageText: '',
          lastMessageSender: '',
          lastMessageSenderId: '',
          lastMessageAt: serverTimestamp(),
          createdAt: serverTimestamp(),
        });

        let roomCek: Uint8Array | null = null;
        if (deviceIdentity) {
          roomCek = generateConversationKeyBytes();
          cekCacheRef.current.set(created.id, roomCek);
          await writeKeyBoxForRecipient(created.id, roomCek, user.uid, user.uid, {
            pqPublicKey: deviceIdentity.pqPublicKeyB64,
            ecdhPublicKey: deviceIdentity.ecdhPublicKeyB64,
            keyVersion: deviceIdentity.keyVersion,
          });
        }

        // Add each selected mutual friend (one-by-one so Firestore rules verify mutual friendship) and wrap E2EE room key
        const currentParticipants = [user.uid];
        let addedCount = 0;
        for (const friendUid of selectedFriendUids) {
          if (!friendUid || friendUid === user.uid || currentParticipants.includes(friendUid)) continue;
          if (!buddies.some((b) => b.contactUid === friendUid)) continue;
          try {
            const nextParticipants = [...currentParticipants, friendUid];
            await updateDoc(doc(db, 'conversations', created.id), {
              participantIds: nextParticipants,
            });
            currentParticipants.push(friendUid);
            addedCount += 1;
            if (roomCek) {
              const keySnap = await getDoc(doc(db, 'userKeys', friendUid));
              if (keySnap.exists()) {
                await writeKeyBoxForRecipient(
                  created.id,
                  roomCek,
                  user.uid,
                  friendUid,
                  keySnap.data() as UserKeyBundle
                );
              }
            }
          } catch {
            // Skip any friend that cannot be added (e.g., removed/blocked)
          }
        }

        playActionSound('buddyAction', soundSettingsRef.current);
        showToast(
          addedCount > 0
            ? `Created private room "${name}" with ${addedCount} friend${addedCount === 1 ? '' : 's'}!`
            : `Created private room "${name}" — you are the Admin.`
        );
        openConversation(created.id);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'conversations');
      }
    },
    [user, buddies, openConversation, deviceIdentity, writeKeyBoxForRecipient, showToast]
  );

  const handleAddFriendToRoom = useCallback(
    async (roomId: string, friendUid: string) => {
      if (!user) return;
      const room = allConversationsMap.get(roomId);
      if (!room || room.type !== 'room') return;
      if (room.participantIds.includes(friendUid)) return;
      if (!buddies.some((b) => b.contactUid === friendUid)) {
        throw new Error('You can only add friends from your Friends List to a chatroom.');
      }
      const nextParticipants = [...room.participantIds, friendUid];
      await updateDoc(doc(db, 'conversations', roomId), {
        participantIds: nextParticipants,
      });
      const roomCek = cekCacheRef.current.get(roomId);
      if (roomCek) {
        try {
          const keySnap = await getDoc(doc(db, 'userKeys', friendUid));
          if (keySnap.exists()) {
            await writeKeyBoxForRecipient(
              roomId,
              roomCek,
              user.uid,
              friendUid,
              keySnap.data() as UserKeyBundle
            );
          }
        } catch {
          // Friend can also request key upon opening room
        }
      }
      playActionSound('buddyAction', soundSettingsRef.current);
    },
    [user, allConversationsMap, buddies, writeKeyBoxForRecipient]
  );

  const handleRemoveRoomMember = useCallback(
    async (roomId: string, targetUid: string) => {
      if (!user) return;
      const room = allConversationsMap.get(roomId);
      if (!room || room.type !== 'room') return;
      if (targetUid === room.ownerId) {
        throw new Error('The Room Admin cannot be removed.');
      }
      const nextParticipants = room.participantIds.filter((id) => id !== targetUid);
      const currentMods = Array.isArray(room.moderatorUids) ? room.moderatorUids : [];
      const nextMods = currentMods.filter((id) => id !== targetUid);
      const payload: Record<string, unknown> = { participantIds: nextParticipants };
      if (nextMods.length !== currentMods.length) {
        payload.moderatorUids = nextMods;
      }
      await updateDoc(doc(db, 'conversations', roomId), payload);
      playActionSound('buddyAction', soundSettingsRef.current);
    },
    [user, allConversationsMap]
  );

  const handleLeaveRoom = useCallback(
    async (roomId: string) => {
      if (!user) return;
      const room = allConversationsMap.get(roomId);
      if (!room || room.type !== 'room') return;
      if (room.ownerId === user.uid) {
        showToast('As Room Admin, delete the room instead of leaving.');
        return;
      }
      const nextParticipants = room.participantIds.filter((id) => id !== user.uid);
      const currentMods = Array.isArray(room.moderatorUids) ? room.moderatorUids : [];
      const nextMods = currentMods.filter((id) => id !== user.uid);
      const payload: Record<string, unknown> = { participantIds: nextParticipants };
      if (nextMods.length !== currentMods.length) {
        payload.moderatorUids = nextMods;
      }
      await updateDoc(doc(db, 'conversations', roomId), payload);
      closeTab(roomId);
      setMobileShowingChat(false);
      showToast(`Left "${room.name}"`);
    },
    [user, allConversationsMap, closeTab, showToast]
  );

  const handleToggleRoomModerator = useCallback(
    async (roomId: string, targetUid: string, makeMod: boolean) => {
      if (!user) return;
      const room = allConversationsMap.get(roomId);
      if (!room || room.type !== 'room' || !isRoomAdmin(room, user.uid)) {
        throw new Error('Only the Room Admin can assign or remove moderators.');
      }
      if (targetUid === room.ownerId || !room.participantIds.includes(targetUid)) return;
      const currentMods = Array.isArray(room.moderatorUids) ? room.moderatorUids : [];
      const nextMods = makeMod
        ? Array.from(new Set([...currentMods, targetUid])).slice(0, 10)
        : currentMods.filter((id) => id !== targetUid);
      await updateDoc(doc(db, 'conversations', roomId), { moderatorUids: nextMods });
      playActionSound('buddyAction', soundSettingsRef.current);
    },
    [user, allConversationsMap]
  );

  const handleSaveRoomDetailsAndAutoMod = useCallback(
    async (
      roomId: string,
      updates: { name?: string; topic?: string; autoMod?: AutoModConfig }
    ) => {
      if (!user) return;
      const room = allConversationsMap.get(roomId);
      if (!room || room.type !== 'room') return;
      const payload: Record<string, unknown> = {};
      if (typeof updates.name === 'string' && isRoomAdmin(room, user.uid)) {
        payload.name = Array.from(updates.name.trim()).slice(0, 80).join('');
      }
      if (typeof updates.topic === 'string') {
        payload.topic = Array.from(updates.topic.trim()).slice(0, 160).join('');
      }
      if (updates.autoMod) {
        payload.autoMod = normalizeAutoModConfig(updates.autoMod);
      }
      if (Object.keys(payload).length === 0) return;
      await updateDoc(doc(db, 'conversations', roomId), payload);
      playActionSound('buddyAction', soundSettingsRef.current);
    },
    [user, allConversationsMap]
  );

  const handleDeleteRoom = useCallback(
    async (conversationId: string) => {
      if (!user) return;
      const room = allConversationsMap.get(conversationId);
      if (room && !isRoomAdmin(room, user.uid)) {
        showToast('Only the Room Admin can delete this chatroom.');
        return;
      }
      try {
        await deleteDoc(doc(db, 'conversations', conversationId));
        closeTab(conversationId);
        setShowRoomSettings(false);
        setMobileShowingChat(false);
        showToast('Chatroom deleted');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `conversations/${conversationId}`);
      }
    },
    [user, allConversationsMap, closeTab, showToast]
  );

  const handleRemoveBuddy = useCallback(
    async (buddyId: string) => {
      if (!user) return;
      const entry = buddies.find((b) => b.id === buddyId);
      try {
        await deleteDoc(doc(db, 'buddies', buddyId));
        if (entry) {
          deleteDoc(doc(db, 'buddies', `${entry.contactUid}_${user.uid}`)).catch(() => {});
        }
        showToast('Removed friend from list');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `buddies/${buddyId}`);
      }
    },
    [user, buddies, showToast]
  );

  const handleUpdateStatus = useCallback(
    async (status: PresenceStatus) => {
      if (!user) return;
      awayRepliedConvsRef.current.clear();
      try {
        const currentMsg = (myProfile?.statusMessage || '').trim();
        const needsDefaultAway =
          isAwayStatus(status) && (!currentMsg || currentMsg === 'Private & encrypted!');
        const defaultAway =
          status === 'busy'
            ? "Busy right now — I'll get back to you soon!"
            : status === 'brb'
              ? 'Be right back!'
              : 'Stepped away — leave a message!';

        const updatePayload: Record<string, unknown> = {
          status,
          lastSeenAt: serverTimestamp(),
        };
        if (needsDefaultAway) {
          updatePayload.statusMessage = defaultAway;
        }
        await updateDoc(doc(db, 'profiles', user.uid), updatePayload);
        setStatusPulse(false);
        window.requestAnimationFrame(() => {
          setStatusPulse(true);
          window.setTimeout(() => setStatusPulse(false), 600);
        });
        playActionSound('buddyAction', soundSettingsRef.current);
        if (isAwayStatus(status)) {
          showToast('Away message active — friends who message you will get an auto-reply');
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `profiles/${user.uid}`);
      }
    },
    [user, myProfile?.statusMessage, showToast]
  );

  const handleUpdateStatusMessage = useCallback(
    async (statusMessage: string) => {
      if (!user) return;
      awayRepliedConvsRef.current.clear();
      try {
        await updateDoc(doc(db, 'profiles', user.uid), {
          statusMessage: statusMessage.slice(0, 140),
          lastSeenAt: serverTimestamp(),
        });
        showToast(
          isAwayStatus(myProfile?.status) ? 'Away message updated' : 'Status message updated'
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `profiles/${user.uid}`);
      }
    },
    [user, myProfile?.status, showToast]
  );

  const handleSaveProfile = useCallback(
    async (displayName: string, newHandle: string, statusMessage: string) => {
      if (!user || !myProfile) return;
      const oldHandle = myProfile.handle;
      if (newHandle !== oldHandle) {
        const available = await isHandleAvailableForUser(user.uid, newHandle);
        if (!available) {
          throw new Error(`The YaPoo ID @${newHandle} is already taken. Try another one.`);
        }
      }
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'profiles', user.uid), {
          displayName,
          handle: newHandle,
          statusMessage,
          lastSeenAt: serverTimestamp(),
        });
        if (newHandle !== oldHandle) {
          batch.set(doc(db, 'handleDirectory', newHandle), {
            handle: newHandle,
            uid: user.uid,
            updatedAt: serverTimestamp(),
          });
          batch.delete(doc(db, 'handleDirectory', oldHandle));
        }
        await batch.commit();
        playActionSound('buddyAction', soundSettingsRef.current);
        showToast('Profile saved');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `profiles/${user.uid}`);
      }
    },
    [user, myProfile, isHandleAvailableForUser, showToast]
  );

  const handleSaveFriendDetails = useCallback(
    async (nickname: string, group: string) => {
      if (!user || !editingFriend) return;
      const safeNick = Array.from(nickname.trim()).slice(0, 60).join('');
      const safeGroup = Array.from(group.trim()).slice(0, 40).join('') || 'Friends';
      try {
        await updateDoc(doc(db, 'buddies', editingFriend.entry.id), {
          nickname: safeNick,
          group: safeGroup,
        });
        playActionSound('buddyAction', soundSettingsRef.current);
        showToast(safeNick ? `Saved custom name "${safeNick}"` : 'Cleared custom friend nickname');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `buddies/${editingFriend.entry.id}`);
      }
    },
    [user, editingFriend, showToast]
  );

  const clearTypingIndicator = useCallback(async (convId: string, uid: string) => {
    try {
      await deleteDoc(doc(db, 'conversations', convId, 'typing', uid));
    } catch {
      // Ignore if already cleared
    }
  }, []);

  const handleTypingActivity = useCallback(() => {
    if (!user || !activeConversationId) return;
    const uid = user.uid;
    const convId = activeConversationId;
    const senderName = Array.from(
      (myProfile?.displayName || user.displayName || '').trim() || 'YaPoo Member'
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
  }, [user, activeConversationId, myProfile?.displayName, clearTypingIndicator]);

  const handleSendMessage = useCallback(
    async (text: string) => {
      if (!user || !activeConversationId) return;
      const cek = cekCacheRef.current.get(activeConversationId);
      if (!cek) {
        showToast('Setting up your private chat — try again in a moment.');
        return;
      }

      const senderName = Array.from(
        (myProfile?.displayName || user.displayName || '').trim() || 'YaPoo Member'
      )
        .slice(0, 60)
        .join('');
      const senderPhoto = (myProfile?.photoURL || user.photoURL || '').slice(0, 500);
      const cleanText = Array.from(text.trim()).slice(0, 1500).join('');
      if (!cleanText) return;

      // On-device context & content Auto-Moderation check before encryption (zero server logging)
      const activeConvObj = allConversationsMap.get(activeConversationId);
      const effectiveMod = mergeAutoModConfigs(
        activeConvObj?.type === 'room' ? activeConvObj.autoMod : null,
        personalAutoMod
      );
      if (effectiveMod.enabled && effectiveMod.action === 'block') {
        const recentCtx = decryptedMessages
          .filter((m) => m.kind === 'text' && m.decryptionState === 'decrypted')
          .slice(-12)
          .map((m) => ({
            id: m.id,
            senderId: m.senderId,
            text: m.displayText,
            timestampMs: m.createdAt ? m.createdAt.toMillis() : Date.now(),
          }));
        const modCheck = evaluateMessageModeration(
          cleanText,
          user.uid,
          Date.now(),
          recentCtx,
          effectiveMod
        );
        if (modCheck.flagged) {
          showToast(`Blocked by Auto-Moderation: ${modCheck.reasons.join(' • ')}`);
          return;
        }
      }

      const encryptedPayload = await encryptMessagePayload(
        cek,
        cleanText,
        activeConversationId,
        user.uid
      );

      const msgPath = `conversations/${activeConversationId}/messages`;
      try {
        const batch = writeBatch(db);
        const msgRef = doc(collection(db, msgPath));
        batch.set(msgRef, {
          senderId: user.uid,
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
          lastMessageSenderId: user.uid,
          lastMessageAt: serverTimestamp(),
        });
        await batch.commit();
        playActionSound('outgoingMessage', soundSettingsRef.current);
        clearTypingIndicator(activeConversationId, user.uid);

        const conv = allConversationsMap.get(activeConversationId);
        if (conv && conv.type === 'dm') {
          const otherUid = conv.participantIds.find((id) => id !== user.uid);
          if (otherUid) {
            user
              .getIdToken()
              .then((token) =>
                dispatchRemotePush(token, {
                  recipientUids: [otherUid],
                  title: 'YaPoo! Messenger',
                  body: `New private message from ${senderName}`,
                  tag: msgRef.id,
                  conversationId: activeConversationId,
                  isBuzz: false,
                })
              )
              .catch(() => {});
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, msgPath);
      }
    },
    [
      user,
      activeConversationId,
      myProfile,
      allConversationsMap,
      personalAutoMod,
      decryptedMessages,
      clearTypingIndicator,
      showToast,
    ]
  );

  const handleSendP2pMedia = useCallback(
    async (media: MediaPayload) => {
      if (!user || !activeConversationId) return;
      const conv = allConversationsMap.get(activeConversationId);
      if (!conv || conv.type !== 'dm') {
        showToast('Photos & audio clips can be sent inside Direct Messages.');
        return;
      }
      const cek = cekCacheRef.current.get(activeConversationId);
      if (!cek) {
        showToast('Setting up your private chat — try again in a moment.');
        return;
      }

      const otherUid = conv.participantIds.find((id) => id !== user.uid);
      if (!otherUid) return;

      const mediaId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `p2p-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

      // 1. Save media strictly on-device in local IndexedDB (ZERO media bytes on server!)
      await saveLocalP2pMedia(mediaId, activeConversationId, media);
      setP2pMediaMap((prev) => {
        const next = new Map(prev);
        next.set(mediaId, media);
        return next;
      });

      const senderName = Array.from(
        (myProfile?.displayName || user.displayName || '').trim() || 'YaPoo Member'
      )
        .slice(0, 60)
        .join('');
      const senderPhoto = (myProfile?.photoURL || user.photoURL || '').slice(0, 500);
      const placeholder =
        media.mediaType === 'image' ? P2P_PHOTO_PLACEHOLDER : P2P_AUDIO_PLACEHOLDER;

      // 2. Write ONLY tiny encrypted metadata card (no image/audio bytes!) to conversation stream
      const metadataCard: P2pMediaMetadataCard = {
        p2pMedia: true,
        mediaId,
        mediaType: media.mediaType,
        mimeType: media.mimeType,
        caption: media.caption,
        width: media.width,
        height: media.height,
        originalBytes: media.originalBytes,
        optimizedBytes: media.optimizedBytes,
        fileName: media.fileName,
      };
      const encryptedCard = await encryptMessagePayload(
        cek,
        JSON.stringify(metadataCard),
        activeConversationId,
        user.uid
      );

      const msgPath = `conversations/${activeConversationId}/messages`;
      try {
        const batch = writeBatch(db);
        const msgRef = doc(collection(db, msgPath));
        batch.set(msgRef, {
          senderId: user.uid,
          senderName,
          senderPhotoURL: senderPhoto,
          text: placeholder,
          kind: 'p2p_media',
          encrypted: true,
          ciphertext: encryptedCard.ciphertext,
          iv: encryptedCard.iv,
          encryptionAlg: encryptedCard.encryptionAlg,
          createdAt: serverTimestamp(),
        });
        batch.update(doc(db, 'conversations', activeConversationId), {
          lastMessageId: msgRef.id,
          lastMessageText: placeholder,
          lastMessageSender: senderName,
          lastMessageSenderId: user.uid,
          lastMessageAt: serverTimestamp(),
        });
        await batch.commit();
        playActionSound('outgoingMessage', soundSettingsRef.current);

        // 3. Transfer actual optimized media 100% Peer-to-Peer via WebRTC DataChannel
        await queuePendingP2pTransfer({
          mediaId,
          conversationId: activeConversationId,
          recipientUid: otherUid,
          createdAt: Date.now(),
        });
        const sentDirect = p2pPeerRef.current
          ? await p2pPeerRef.current.sendMediaToPeer(mediaId, media)
          : false;
        showToast(
          sentDirect
            ? 'Sent directly to your friend!'
            : 'Saved — will deliver automatically when your friend opens chat'
        );

        user
          .getIdToken()
          .then((token) =>
            dispatchRemotePush(token, {
              recipientUids: [otherUid],
              title: 'YaPoo! Messenger',
              body: `${senderName} sent a private ${media.mediaType === 'image' ? 'photo' : 'audio clip'}`,
              tag: msgRef.id,
              conversationId: activeConversationId,
              isBuzz: false,
            })
          )
          .catch(() => {});
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, msgPath);
      }
    },
    [user, activeConversationId, myProfile, allConversationsMap, showToast]
  );

  const handleRequestP2pMedia = useCallback(
    (mediaId: string) => {
      if (p2pPeerRef.current) {
        p2pPeerRef.current.requestMediaFromPeer(mediaId);
        showToast('Loading photo directly from your friend...');
      }
    },
    [showToast]
  );

  const handleConnectP2p = useCallback(() => {
    if (p2pPeerRef.current) {
      void p2pPeerRef.current.connect();
      showToast('Connecting directly to your friend...');
    }
  }, [showToast]);

  const handleSendBuzz = useCallback(async () => {
    if (buzzCooldown > 0 || !user || !activeConversationId) return;
    const senderName = Array.from(
      (myProfile?.displayName || user.displayName || '').trim() || 'YaPoo Member'
    )
      .slice(0, 60)
      .join('');
    const senderPhoto = (myProfile?.photoURL || user.photoURL || '').slice(0, 500);
    const msgPath = `conversations/${activeConversationId}/messages`;

    setBuzzCooldown(5);
    vibrateForBuzz(notifSettingsRef.current.vibrateOnBuzz);
    try {
      const batch = writeBatch(db);
      const msgRef = doc(collection(db, msgPath));
      batch.set(msgRef, {
        senderId: user.uid,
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
        lastMessageSenderId: user.uid,
        lastMessageAt: serverTimestamp(),
      });
      await batch.commit();

      const conv = allConversationsMap.get(activeConversationId);
      if (conv && conv.type === 'dm') {
        const otherUid = conv.participantIds.find((id) => id !== user.uid);
        if (otherUid) {
          user
            .getIdToken()
            .then((token) =>
              dispatchRemotePush(token, {
                recipientUids: [otherUid],
                title: 'YaPoo! Messenger — BUZZ!!!',
                body: `BUZZ!!! from ${senderName}`,
                tag: msgRef.id,
                conversationId: activeConversationId,
                isBuzz: true,
              })
            )
            .catch(() => {});
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, msgPath);
    }
  }, [buzzCooldown, user, activeConversationId, myProfile, allConversationsMap]);

  const handleDeleteMessage = useCallback(
    async (messageId: string) => {
      if (!user || !activeConversationId) return;
      const msgDocPath = `conversations/${activeConversationId}/messages/${messageId}`;
      try {
        await deleteDoc(doc(db, 'conversations', activeConversationId, 'messages', messageId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, msgDocPath);
      }
    },
    [user, activeConversationId]
  );

  const handleExportKeyBackup = useCallback(() => {
    if (!deviceIdentity) return;
    const blob = new Blob([JSON.stringify(deviceIdentity, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `yapoo-key-backup-v${deviceIdentity.keyVersion}-${deviceIdentity.keyFingerprint}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Downloaded key backup');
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

  // Wire native Android hardware back button & lock-screen notification tap deep links
  useEffect(() => {
    if (!isAndroidNativeApp()) return;
    window.__yapooHandleBack = () => {
      if (settingsModalTab) {
        setSettingsModalTab(null);
        return true;
      }
      if (reviewingRequest) {
        setReviewingRequest(null);
        setReviewingSenderLiveFp(null);
        return true;
      }
      if (showRoomSettings) {
        setShowRoomSettings(false);
        return true;
      }
      if (showCreateRoom) {
        setShowCreateRoom(false);
        return true;
      }
      if (showSendFriendRequest) {
        setShowSendFriendRequest(false);
        return true;
      }
      if (showStartDm) {
        setShowStartDm(false);
        return true;
      }
      if (showEditProfile) {
        setShowEditProfile(false);
        return true;
      }
      if (editingFriend) {
        setEditingFriend(null);
        return true;
      }
      if (activeWebcamCall && !activeWebcamCall.minimized) {
        setActiveWebcamCall((prev) => (prev ? { ...prev, minimized: true } : null));
        return true;
      }
      if (isMobileLayout && mobileShowingChat) {
        setMobileShowingChat(false);
        return true;
      }
      return false;
    };

    window.__yapooOpenChatFromNotification = (convId: string, openWebcam: boolean) => {
      if (!convId) return;
      openConversation(convId);
      if (openWebcam) {
        openWebcamForConversation(convId, true);
      }
    };

    return () => {
      delete window.__yapooHandleBack;
      delete window.__yapooOpenChatFromNotification;
    };
  }, [
    settingsModalTab,
    reviewingRequest,
    showRoomSettings,
    showCreateRoom,
    showSendFriendRequest,
    showStartDm,
    showEditProfile,
    editingFriend,
    activeWebcamCall,
    isMobileLayout,
    mobileShowingChat,
    openConversation,
    openWebcamForConversation,
  ]);

  // Brief system Google Sign-In bridge sheet launched by our native Android app (?android_auth=1)
  if (isAndroidAuthSheetMode) {
    return (
      <div className="login-gate-shell">
        <div className="login-gate-card" style={{ maxWidth: 380, textAlign: 'center' }}>
          <img
            src="/icon-192.png"
            alt="YaPoo! Messenger"
            style={{ width: 64, height: 64, borderRadius: 16, margin: '0 auto 12px' }}
          />
          <h2 className="brand-title" style={{ marginBottom: 6 }}>
            YaPoo<span className="brand-bang">!</span> Sign-In
          </h2>
          <p className="settings-row-sub" style={{ marginBottom: 16 }}>
            Tap below to sign in with your Google account and return right back to the YaPoo!
            Messenger app.
          </p>
          {androidAuthSheetError && (
            <div className="settings-status-banner err" style={{ marginBottom: 12 }}>
              {androidAuthSheetError}
            </div>
          )}
          <button
            type="button"
            className="primary-btn"
            style={{ width: '100%', padding: '12px 16px' }}
            disabled={androidAuthSheetBusy}
            onClick={async () => {
              setAndroidAuthSheetBusy(true);
              setAndroidAuthSheetError(null);
              const res = await runAndroidAuthSheetSignIn();
              if (!res.redirected) {
                setAndroidAuthSheetError(res.error || 'Sign-in could not complete. Try again.');
                setAndroidAuthSheetBusy(false);
              }
            }}
          >
            {androidAuthSheetBusy ? 'Opening Google Sign-In...' : 'Continue with Google'}
          </button>
        </div>
      </div>
    );
  }

  // STRICT AUTH & INVITE-ONLY GATE: Block ALL access until signed in AND verified as an invited member!
  if (!authReady || !user || memberStatus !== 'member') {
    const gateMode: InviteGateMode = !authReady
      ? 'checking'
      : !user
        ? 'signed_out'
        : memberStatus === 'member'
          ? 'checking'
          : memberStatus;
    return (
      <LoginGate
        loading={!authReady}
        signingIn={signingIn}
        mode={gateMode}
        signedInEmail={user?.email || null}
        invitePreview={invitePreview}
        inviteError={inviteError}
        authNotice={authNotice}
        onSignIn={handleSignInClick}
        onSubmitInviteCode={handleSubmitManualInviteCode}
        onAcceptConsent={handleAcceptConsent}
        onSignOut={handleSignOut}
      />
    );
  }

  const totalUnread =
    Object.values(unreadCounts).reduce((sum, n) => sum + n, 0) + incomingRequests.length;

  const activePartnerSecurity = (() => {
    if (!activeConversation || activeConversation.type !== 'dm') return null;
    const otherUid = activeConversation.participantIds.find((id) => id !== user.uid);
    if (!otherUid) return null;
    const partnerProfile = profilesMap.get(otherUid);
    const buddyEntry = buddies.find((b) => b.contactUid === otherUid);
    const display = resolveFriendDisplay(
      buddyEntry,
      partnerProfile,
      activeConversation.ownerId === user.uid ? activeConversation.name : undefined
    );
    return {
      displayName: display.primaryName,
      fingerprint: partnerKeyBundle?.keyFingerprint || buddyEntry?.verifiedFingerprint || null,
      verified: Boolean(buddyEntry?.verifiedE2ee),
      algorithm: partnerKeyBundle?.algorithm || PQ_ALGORITHM,
    };
  })();

  const hasActiveCek = Boolean(
    activeConversationId && cekCacheRef.current.has(activeConversationId)
  );
  void activeCekVersion;

  const showSidebarPane = !isMobileLayout || !mobileShowingChat;
  const showChatPane = !isMobileLayout || mobileShowingChat;
  const hideTopbarInMobileChat = isMobileLayout && mobileShowingChat;

  return (
    <div
      className={`app-shell ${viewportPref === 'mobile' ? 'preview-mobile' : ''} ${
        isMobileLayout ? 'is-mobile-layout' : ''
      } ${!animationsEnabled ? 'animations-disabled' : ''}`}
    >
      <div className={`app-frame ${screenBuzzing ? 'screen-buzzing' : ''}`}>
        {screenBuzzing && <div className="buzz-flash-overlay" aria-hidden="true" />}

        {/* Top Messenger Chrome (hidden inside mobile chat view to maximize message space & avoid double headers) */}
        {!hideTopbarInMobileChat && (
          <header className="topbar">
            <div className="brand-lockup">
              <img src="/icon-192.png" alt="YaPoo Messenger logo" className="brand-logo" />
              <div className="brand-text">
                <h1 className="brand-title">
                  YaPoo<span className="brand-bang">!</span> Messenger
                </h1>
                <span className="brand-tagline">Private &amp; Encrypted</span>
              </div>
            </div>

            <div className="topbar-actions">
              <div className="view-toggle" role="group" aria-label="Layout Mode">
                <button
                  type="button"
                  className={`view-toggle-btn ${!isMobileLayout ? 'active' : ''}`}
                  onClick={() => setViewportPref('desktop')}
                  title="Desktop View"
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
                  title="Mobile View"
                  id="mode-mobile-btn"
                >
                  <Smartphone size={13} /> Mobile
                </button>
              </div>

              {!appInstalled && (
                <button
                  type="button"
                  className="topbar-icon-btn"
                  onClick={() => setShowInstallPopup(true)}
                  title="Install YaPoo! Messenger App"
                  aria-label="Install YaPoo Messenger App"
                  id="topbar-install-pwa-btn"
                >
                  <Download size={16} />
                </button>
              )}

              {!isMobileLayout && (
                <button
                  type="button"
                  className="topbar-icon-btn"
                  onClick={() => setSettingsModalTab('notifications')}
                  title={
                    notificationSettings.pushEnabled
                      ? 'Notifications On — Click to manage'
                      : 'Turn on Notifications'
                  }
                  aria-label="Notification Settings"
                  id="open-notifications-btn"
                >
                  <Bell size={16} color={notificationSettings.pushEnabled ? '#fde047' : undefined} />
                </button>
              )}

              <button
                type="button"
                className="topbar-icon-btn"
                onClick={() =>
                  updateSoundSettings({ ...soundSettings, enabled: !soundSettings.enabled })
                }
                title={soundSettings.enabled ? 'Mute sounds' : 'Turn on sounds'}
                aria-label={soundSettings.enabled ? 'Mute sounds' : 'Turn on sounds'}
                id="toggle-sound-btn"
              >
                {soundSettings.enabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
              </button>

              <button
                type="button"
                className="topbar-icon-btn"
                onClick={() => setSettingsModalTab('sounds')}
                title="Settings"
                aria-label="Open Settings"
                id="open-settings-btn"
              >
                <Settings size={16} />
              </button>

              <span className="topbar-user-pill view-toggle-desktop-hide">
                <Avatar
                  name={myProfile?.displayName || user.displayName || 'Me'}
                  photoURL={myProfile?.photoURL || user.photoURL || ''}
                  size="xs"
                />
                <span>{myProfile?.displayName || user.displayName || 'Signed In'}</span>
              </span>

              {!isMobileLayout && (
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
              )}
            </div>
          </header>
        )}

        {/* Graceful Server & GitHub App Update Banner (never kills active video calls or open chats!) */}
        {(androidApkUpdateAvailable || availableUpdateVersion || nativeUpdateProgress.state !== 'idle') &&
          !updateDeferredLater && (
            <div className="app-update-banner" role="status" aria-live="polite">
              <div className="app-update-text">
                {androidApkUpdateAvailable ? <Download size={15} /> : <RefreshCw size={15} />}
                <span>
                  {nativeUpdateProgress.state !== 'idle'
                    ? nativeUpdateProgress.message
                    : androidApkUpdateAvailable && latestRelease
                      ? activeWebcamCall
                        ? `New app update ${latestRelease.tagName} ready on GitHub — your video call stays live until you update.`
                        : `New YaPoo! Messenger app update (${latestRelease.tagName}) is ready from GitHub.`
                      : activeWebcamCall
                        ? 'New YaPoo! update ready — your video call stays live until you update.'
                        : 'A new YaPoo! Messenger update is ready.'}
                </span>
              </div>
              <div className="app-update-actions">
                {androidApkUpdateAvailable && latestRelease ? (
                  <button
                    type="button"
                    className="primary-btn"
                    style={{ padding: '5px 11px', fontSize: '0.75rem' }}
                    disabled={nativeUpdateProgress.state === 'downloading'}
                    onClick={handleInstallAndroidUpdate}
                    id="app-update-now-btn"
                  >
                    {nativeUpdateProgress.state === 'downloading'
                      ? `${nativeUpdateProgress.percent}%`
                      : `Update App (${latestRelease.tagName})`}
                  </button>
                ) : (
                  availableUpdateVersion && (
                    <button
                      type="button"
                      className="primary-btn"
                      style={{ padding: '5px 11px', fontSize: '0.75rem' }}
                      onClick={() => void applyAppUpdate(availableUpdateVersion)}
                      id="app-update-now-btn"
                    >
                      Update Now
                    </button>
                  )
                )}
                <button
                  type="button"
                  className="ghost-btn"
                  style={{ padding: '5px 10px', fontSize: '0.75rem' }}
                  onClick={() => setUpdateDeferredLater(true)}
                  id="app-update-later-btn"
                >
                  Later
                </button>
              </div>
            </div>
          )}

        {/* Incoming Video Call Ringing Banner */}
        {incomingWebcamInvite && (
          <div className="incoming-call-banner" role="alert" aria-live="assertive">
            <div className="incoming-call-info">
              <span className="incoming-call-dot" aria-hidden="true" />
              <Video size={16} />
              <span>
                <strong>{incomingWebcamInvite.fromName}</strong> wants to video chat!
              </span>
            </div>
            <div className="incoming-call-actions">
              <button
                type="button"
                className="incoming-call-accept-btn"
                onClick={() => {
                  const invite = incomingWebcamInvite;
                  setIncomingWebcamInvite(null);
                  openConversation(invite.conversationId);
                  openWebcamForConversation(invite.conversationId, true);
                }}
                id="incoming-call-join-btn"
              >
                <Video size={14} /> Join Video
              </button>
              <button
                type="button"
                className="incoming-call-decline-btn"
                onClick={() => {
                  dismissedWebcamInvitesRef.current.add(
                    `${incomingWebcamInvite.conversationId}:${incomingWebcamInvite.fromUid}`
                  );
                  setIncomingWebcamInvite(null);
                }}
                id="incoming-call-decline-btn"
              >
                <PhoneOff size={14} /> Decline
              </button>
            </div>
          </div>
        )}

        {/* Workspace */}
        <div className="workspace">
          {showSidebarPane && (
            <BuddySidebar
              isMobileLayout={isMobileLayout}
              mobileTab={mobileTab}
              myProfile={myProfile}
              statusPulse={statusPulse}
              profilesMap={profilesMap}
              buddies={buddies}
              incomingRequests={incomingRequests}
              outgoingRequests={outgoingRequests}
              muteScopesMap={muteScopesMap}
              blockedUids={blockedUids}
              rooms={rooms}
              dms={dms}
              activeConversationId={activeConversationId}
              unreadCounts={unreadCounts}
              soundEnabled={soundSettings.enabled}
              pushEnabled={notificationSettings.pushEnabled}
              animationsEnabled={animationsEnabled}
              showInstallApp={!appInstalled}
              myKeyFingerprint={deviceIdentity?.keyFingerprint || null}
              onToggleSound={() =>
                updateSoundSettings({ ...soundSettings, enabled: !soundSettings.enabled })
              }
              onToggleAnimations={toggleAnimations}
              onTestBuzz={() => triggerFullScreenBuzz(undefined, true)}
              onOpenSettings={(tab) => setSettingsModalTab(tab)}
              onOpenInstallApp={() => setShowInstallPopup(true)}
              onSignOut={handleSignOut}
              onUpdateStatus={handleUpdateStatus}
              onUpdateStatusMessage={handleUpdateStatusMessage}
              onOpenConversation={openConversation}
              onStartDm={handleStartDm}
              onReviewFriendRequest={handleOpenReviewFriendRequest}
              onCancelOutgoingRequest={handleDeclineOrCancelRequest}
              onEditFriend={(entry, profile) => setEditingFriend({ entry, profile })}
              onSetMuteScope={handleSetMuteScope}
              onBlockUser={handleBlockUser}
              onRemoveBuddy={handleRemoveBuddy}
              onOpenSendFriendRequest={() => setShowSendFriendRequest(true)}
              onOpenStartDm={() => setShowStartDm(true)}
              onOpenCreateRoom={() => setShowCreateRoom(true)}
              onOpenEditProfile={() => setShowEditProfile(true)}
            />
          )}

          {showChatPane && (
            <ChatStage
              isMobileLayout={isMobileLayout}
              myProfile={myProfile}
              profilesMap={profilesMap}
              buddies={buddies}
              incomingRequests={incomingRequests}
              outgoingRequests={outgoingRequests}
              muteScopesMap={muteScopesMap}
              blockedUids={blockedUids}
              personalAutoMod={personalAutoMod}
              openTabs={openTabs}
              activeConversation={activeConversation}
              messages={decryptedMessages}
              typingUsers={typingUsers}
              unreadCounts={unreadCounts}
              buzzCooldownSeconds={buzzCooldown}
              hasEncryptionKey={hasActiveCek}
              isSyncingKey={isSyncingKey}
              p2pStatus={p2pStatus}
              partnerWebcamActive={Boolean(
                activeConversationId &&
                  activeDmPartnerUid &&
                  (dmWebcamSessionsMap.get(activeConversationId) || []).some(
                    (s) => s.uid === activeDmPartnerUid && s.active
                  )
              )}
              isActiveCallHere={Boolean(
                activeConversationId && activeWebcamCall?.conversationId === activeConversationId
              )}
              onSelectTab={openConversation}
              onCloseTab={closeTab}
              onMobileBack={() => setMobileShowingChat(false)}
              onSendMessage={handleSendMessage}
              onSendP2pMedia={handleSendP2pMedia}
              onRequestP2pMedia={handleRequestP2pMedia}
              onConnectP2p={handleConnectP2p}
              onSendBuzz={handleSendBuzz}
              onDeleteMessage={handleDeleteMessage}
              onDeleteRoom={handleDeleteRoom}
              onOpenRoomSettings={() => setShowRoomSettings(true)}
              onTypingActivity={handleTypingActivity}
              onOpenFirstRoom={() => {
                if (rooms[0]) openConversation(rooms[0].id);
                else setShowCreateRoom(true);
              }}
              onOpenCreateRoom={() => setShowCreateRoom(true)}
              onOpenSendFriendRequest={() => setShowSendFriendRequest(true)}
              onOpenStartDm={() => setShowStartDm(true)}
              onStartDmByUid={handleStartDmByUid}
              onSendFriendRequestByUid={handleSendFriendRequestByUid}
              onReviewFriendRequest={handleOpenReviewFriendRequest}
              onEditFriend={(entry, profile) => setEditingFriend({ entry, profile })}
              onSetMuteScope={handleSetMuteScope}
              onBlockUser={handleBlockUser}
              onOpenSecuritySettings={() => setSettingsModalTab('security')}
              onOpenWebcam={() => {
                if (activeConversationId) {
                  openWebcamForConversation(activeConversationId, false);
                }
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

      {/* Action / Buzz Toast */}
      {toast && (
        <div
          className={`action-toast ${toast.variant === 'buzz' ? 'buzz' : ''}`}
          role="status"
          aria-live="polite"
        >
          {toast.variant === 'buzz' ? (
            <BellRing size={15} />
          ) : toast.text.toLowerCase().includes('private') ||
            toast.text.toLowerCase().includes('safety') ? (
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
          notificationSettings={notificationSettings}
          customMp3s={customMp3s}
          animationsEnabled={animationsEnabled}
          deviceIdentity={deviceIdentity}
          mutes={mutes}
          blocks={blocks}
          personalAutoMod={personalAutoMod}
          partnerSecurity={activePartnerSecurity}
          latestRelease={latestRelease}
          webUpdateAvailable={Boolean(availableUpdateVersion)}
          nativeUpdateProgress={nativeUpdateProgress}
          onCheckAppUpdates={handleCheckAppUpdates}
          onInstallAppUpdate={handleInstallAndroidUpdate}
          onApplyWebUpdate={() => void applyAppUpdate(availableUpdateVersion)}
          onUpdatePersonalAutoMod={updatePersonalAutoMod}
          onUpdateSoundSettings={updateSoundSettings}
          onUpdateNotificationSettings={updateNotificationSettings}
          onEnablePushNotifications={handleEnablePushNotifications}
          onDisablePushNotifications={handleDisablePushNotifications}
          onTestPushNotification={handleTestPushNotification}
          onUploadMp3={handleUploadMp3}
          onDeleteMp3={handleDeleteMp3}
          onToggleAnimations={toggleAnimations}
          onTestBuzz={() => triggerFullScreenBuzz(undefined, true)}
          onExportKeyBackup={handleExportKeyBackup}
          onImportKeyBackup={handleImportKeyBackup}
          onRotateKeys={handleRotateKeys}
          onSetMuteScope={handleSetMuteScope}
          onUnblockUser={handleUnblockUser}
          onClose={() => setSettingsModalTab(null)}
        />
      )}

      {reviewingRequest && deviceIdentity && (
        <AcceptFriendModal
          request={reviewingRequest}
          myFingerprint={deviceIdentity.keyFingerprint}
          liveSenderFingerprint={reviewingSenderLiveFp}
          isFromMyInvite={sentInvitations.some(
            (inv) => inv.status === 'claimed' && inv.claimedByUid === reviewingRequest.fromUid
          )}
          onAccept={handleAcceptFriendRequest}
          onDecline={handleDeclineOrCancelRequest}
          onBlock={handleBlockUser}
          onClose={() => {
            setReviewingRequest(null);
            setReviewingSenderLiveFp(null);
          }}
        />
      )}

      {showCreateRoom && (
        <CreateRoomModal
          friends={buddies
            .filter((b) => !blockedUids.has(b.contactUid))
            .map((b) => {
              const p = profilesMap.get(b.contactUid);
              const disp = resolveFriendDisplay(b, p);
              return {
                uid: b.contactUid,
                name: disp.primaryName,
                screenName: disp.screenName,
                photoURL: p?.photoURL || '',
              };
            })}
          onClose={() => setShowCreateRoom(false)}
          onCreate={handleCreateRoom}
        />
      )}

      {showRoomSettings && activeConversation && activeConversation.type === 'room' && (
        <RoomSettingsModal
          room={activeConversation}
          myUid={user.uid}
          members={activeConversation.participantIds.map((pid) => {
            const isMe = pid === user.uid;
            const buddyEntry = buddies.find((b) => b.contactUid === pid);
            const prof = isMe ? myProfile : profilesMap.get(pid);
            const disp = isMe
              ? {
                  primaryName: myProfile?.displayName || user.displayName || 'You',
                  screenName: myProfile?.handle ? `@${myProfile.handle}` : '',
                }
              : resolveFriendDisplay(buddyEntry, prof, 'Room Member');
            return {
              uid: pid,
              name: disp.primaryName,
              screenName: disp.screenName,
              isMe,
              isFriend: isMe || Boolean(buddyEntry),
              isAdmin: activeConversation.ownerId === pid,
              isMod:
                Array.isArray(activeConversation.moderatorUids) &&
                activeConversation.moderatorUids.includes(pid),
            };
          })}
          invitableFriends={buddies
            .filter(
              (b) =>
                !blockedUids.has(b.contactUid) &&
                !activeConversation.participantIds.includes(b.contactUid)
            )
            .map((b) => {
              const p = profilesMap.get(b.contactUid);
              const disp = resolveFriendDisplay(b, p);
              return {
                uid: b.contactUid,
                name: disp.primaryName,
                screenName: disp.screenName,
                photoURL: p?.photoURL || '',
              };
            })}
          onAddFriend={handleAddFriendToRoom}
          onRemoveMember={handleRemoveRoomMember}
          onLeaveRoom={handleLeaveRoom}
          onToggleModerator={handleToggleRoomModerator}
          onSaveDetailsAndAutoMod={handleSaveRoomDetailsAndAutoMod}
          onDeleteRoom={handleDeleteRoom}
          onClose={() => setShowRoomSettings(false)}
        />
      )}

      {showSendFriendRequest && myProfile && (
        <SendFriendRequestModal
          myDisplayName={myProfile.displayName}
          myHandle={myProfile.handle}
          myFingerprint={deviceIdentity?.keyFingerprint || null}
          pendingInvites={sentInvitations}
          onClose={() => setShowSendFriendRequest(false)}
          onCreateInvite={handleCreateInvite}
          onRevokeInvite={handleRevokeInvite}
          onSendRequest={handleSendFriendRequestByHandle}
        />
      )}

      {showStartDm && myProfile && (
        <StartDmModal
          myHandle={myProfile.handle}
          onClose={() => setShowStartDm(false)}
          onStartDmByHandle={handleStartDmByHandle}
        />
      )}

      {showEditProfile && myProfile && (
        <EditProfileModal
          profile={myProfile}
          onClose={() => setShowEditProfile(false)}
          onSave={handleSaveProfile}
        />
      )}

      {editingFriend && (
        <EditFriendModal
          friendName={
            editingFriend.profile?.displayName ||
            (editingFriend.profile?.handle ? `@${editingFriend.profile.handle}` : 'Friend')
          }
          friendScreenName={editingFriend.profile?.handle ? `@${editingFriend.profile.handle}` : ''}
          currentNickname={editingFriend.entry.nickname || ''}
          currentGroup={editingFriend.entry.group || 'Friends'}
          onClose={() => setEditingFriend(null)}
          onSave={handleSaveFriendDetails}
        />
      )}

      {/* Persistent Video Call (stays live while switching chats or minimizing!) */}
      {activeWebcamCall && (
        <RetroWebcamModal
          key={activeWebcamCall.conversationId}
          conversationId={activeWebcamCall.conversationId}
          myUid={user.uid}
          myDisplayName={myProfile?.displayName || user.displayName || 'YaPoo Member'}
          partnerUid={activeWebcamCall.partnerUid}
          partnerName={activeWebcamCall.partnerName}
          partnerSession={
            (dmWebcamSessionsMap.get(activeWebcamCall.conversationId) || []).find(
              (s) => s.uid === activeWebcamCall.partnerUid && s.active
            ) || null
          }
          canSendSnapshot={Boolean(
            activeConversationId === activeWebcamCall.conversationId && hasActiveCek
          )}
          minimized={activeWebcamCall.minimized}
          autoStartCamera={Boolean(activeWebcamCall.autoStartCamera)}
          onToggleMinimize={() =>
            setActiveWebcamCall((prev) =>
              prev ? { ...prev, minimized: !prev.minimized } : null
            )
          }
          onSwitchToCallChat={() => {
            openConversation(activeWebcamCall.conversationId);
            setActiveWebcamCall((prev) => (prev ? { ...prev, minimized: true } : null));
          }}
          onNotifyPartnerCall={() =>
            handleNotifyPartnerWebcam(
              activeWebcamCall.conversationId,
              activeWebcamCall.partnerUid,
              activeWebcamCall.partnerName
            )
          }
          onSendSnapshot={handleSendP2pMedia}
          onClose={() => setActiveWebcamCall(null)}
        />
      )}

      {showInstallPopup && !appInstalled && (
        <PwaInstallPrompt
          deferredPrompt={deferredInstallPrompt}
          onInstalled={() => {
            setAppInstalled(true);
            setShowInstallPopup(false);
            showToast('YaPoo! Messenger installed!');
          }}
          onClose={() => setShowInstallPopup(false)}
        />
      )}
    </div>
  );
}
export default App;
