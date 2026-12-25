import type { Timestamp } from 'firebase/firestore';

export type PresenceStatus =
  | 'available'
  | 'busy'
  | 'brb'
  | 'stepped_out'
  | 'invisible'
  | 'offline';

export const CONSENT_VERSION = '2026-01';

export interface UserProfile {
  uid: string;
  displayName: string;
  handle: string;
  photoURL: string;
  status: PresenceStatus;
  statusMessage: string;
  inviteCode?: string;
  age18Confirmed?: boolean;
  consentVersion?: string;
  consentAcceptedAt?: Timestamp | null;
  lastSeenAt: Timestamp | null;
  createdAt: Timestamp | null;
}

export type AutoModAction = 'warn' | 'hide' | 'block';

export interface AutoModConfig {
  enabled: boolean;
  action: AutoModAction;
  filterProfanity: boolean;
  filterScams: boolean;
  filterSpam: boolean;
  filterSensitiveInfo: boolean;
  contextEscalation: boolean;
  blockedTerms: string[];
}

export const DEFAULT_AUTO_MOD_CONFIG: AutoModConfig = {
  enabled: false,
  action: 'hide',
  filterProfanity: true,
  filterScams: true,
  filterSpam: true,
  filterSensitiveInfo: true,
  contextEscalation: true,
  blockedTerms: [],
};

export type InviteChannel = 'email' | 'sms' | 'link';

export interface Invitation {
  id: string;
  code: string;
  inviterUid: string;
  inviterName: string;
  inviterHandle: string;
  inviterPhotoURL: string;
  inviterCode: string;
  channel: InviteChannel;
  recipientHint: string;
  group: string;
  note: string;
  status: 'pending' | 'claimed';
  claimedByUid: string;
  createdAt: Timestamp | null;
  claimedAt: Timestamp | null;
}

export interface HandleLookup {
  handle: string;
  uid: string;
  updatedAt: Timestamp | null;
}

export interface UserKeyBundle {
  uid: string;
  pqPublicKey: string;
  ecdhPublicKey: string;
  keyFingerprint: string;
  keyVersion: number;
  algorithm: string;
  updatedAt: Timestamp | null;
}

export interface ConversationKeyBox {
  recipientUid: string;
  senderUid: string;
  keyVersion: number;
  algorithm: string;
  kemCiphertext: string;
  ephemeralEcdhPub: string;
  iv: string;
  wrappedKey: string;
  createdAt: Timestamp | null;
}

export interface ConversationKeyRequest {
  uid: string;
  keyVersion: number;
  requestedAt: Timestamp | null;
}

export interface BuddyEntry {
  id: string;
  ownerId: string;
  contactUid: string;
  group: string;
  nickname: string;
  verifiedE2ee: boolean;
  verifiedFingerprint: string;
  createdAt: Timestamp | null;
}

export interface FriendRequest {
  id: string;
  fromUid: string;
  fromDisplayName: string;
  fromHandle: string;
  fromPhotoURL: string;
  fromFingerprint: string;
  toUid: string;
  group: string;
  note: string;
  createdAt: Timestamp | null;
}

export type MuteScope = 'chat' | 'webcam' | 'all';

export interface MuteEntry {
  id: string;
  ownerId: string;
  targetUid: string;
  targetName: string;
  scope?: MuteScope;
  createdAt: Timestamp | null;
}

export interface ActiveWebcamCall {
  conversationId: string;
  partnerUid: string;
  partnerName: string;
  minimized: boolean;
}

export interface BlockEntry {
  id: string;
  ownerId: string;
  targetUid: string;
  targetName: string;
  createdAt: Timestamp | null;
}

export type ConversationType = 'room' | 'dm';

export interface Conversation {
  id: string;
  type: ConversationType;
  isPublic: boolean;
  name: string;
  topic: string;
  icon: string;
  ownerId: string;
  participantIds: string[];
  moderatorUids?: string[];
  autoMod?: AutoModConfig;
  lastMessageId: string;
  lastMessageText: string;
  lastMessageSender: string;
  lastMessageSenderId: string;
  lastMessageAt: Timestamp | null;
  createdAt: Timestamp | null;
}

export function isRoomAdmin(conv: Conversation | null | undefined, uid: string | null | undefined): boolean {
  return Boolean(conv && uid && conv.type === 'room' && conv.ownerId === uid);
}

export function isRoomModerator(
  conv: Conversation | null | undefined,
  uid: string | null | undefined
): boolean {
  return Boolean(
    conv &&
      uid &&
      conv.type === 'room' &&
      Array.isArray(conv.moderatorUids) &&
      conv.moderatorUids.includes(uid)
  );
}

export function canModerateRoom(
  conv: Conversation | null | undefined,
  uid: string | null | undefined
): boolean {
  return isRoomAdmin(conv, uid) || isRoomModerator(conv, uid);
}

export type MessageKind = 'text' | 'buzz' | 'p2p_media';

export interface MediaPayload {
  mediaType: 'image' | 'audio';
  mimeType: string;
  dataUrl: string;
  caption: string;
  width?: number;
  height?: number;
  originalBytes: number;
  optimizedBytes: number;
  fileName?: string;
}

export interface P2pMediaMeta {
  p2pMedia: true;
  mediaId: string;
  mediaType: 'image' | 'audio';
  mimeType: string;
  caption: string;
  width?: number;
  height?: number;
  originalBytes: number;
  optimizedBytes: number;
  fileName?: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderPhotoURL: string;
  text: string;
  kind: MessageKind;
  encrypted?: boolean;
  ciphertext?: string;
  iv?: string;
  encryptionAlg?: string;
  createdAt: Timestamp | null;
}

export interface DecryptedChatMessage extends ChatMessage {
  displayText: string;
  mediaPayload?: MediaPayload | null;
  p2pMediaMeta?: P2pMediaMeta | null;
  decryptionState: 'decrypted' | 'plaintext' | 'locked';
}

export interface TypingUser {
  uid: string;
  displayName: string;
  updatedAt: Timestamp | null;
}

export type RetroCamPreset = 'classic_2002' | 'super_2005' | 'clear_retro';

export interface WebcamSession {
  uid: string;
  displayName: string;
  preset: RetroCamPreset;
  hasAudio: boolean;
  active: boolean;
  updatedAt: Timestamp | null;
}

export interface RtcSignal {
  id: string;
  fromUid: string;
  toUid: string;
  kind: 'offer' | 'answer' | 'ice' | 'bye' | 'm_offer' | 'm_answer' | 'm_ice' | 'm_bye';
  payload: string;
  createdAt: Timestamp | null;
}

export type MobileTab = 'chats' | 'buddies' | 'rooms' | 'profile';
export type ViewportPreference = 'auto' | 'desktop' | 'mobile';

export const STATUS_META: Record<
  PresenceStatus,
  { label: string; shortLabel: string; color: string; isOnline: boolean }
> = {
  available: { label: 'Available', shortLabel: 'Online', color: '#16a34a', isOnline: true },
  busy: { label: 'Busy', shortLabel: 'Busy', color: '#dc2626', isOnline: true },
  brb: { label: 'Be Right Back', shortLabel: 'BRB', color: '#f59e0b', isOnline: true },
  stepped_out: { label: 'Stepped Out', shortLabel: 'Away', color: '#f59e0b', isOnline: true },
  invisible: { label: 'Invisible', shortLabel: 'Offline', color: '#9ca3af', isOnline: false },
  offline: { label: 'Offline', shortLabel: 'Offline', color: '#9ca3af', isOnline: false },
};

export function isProfileOnline(profile: UserProfile): boolean {
  if (profile.status === 'offline' || profile.status === 'invisible') {
    return false;
  }
  if (!profile.lastSeenAt) {
    return true;
  }
  const ageMs = Date.now() - profile.lastSeenAt.toMillis();
  return ageMs < 5 * 60 * 1000;
}

export function formatShortTime(ts: Timestamp | null): string {
  if (!ts) return 'now';
  const date = ts.toDate();
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function makeDmId(uidA: string, uidB: string): string {
  const [first, second] = [uidA, uidB].sort();
  return `dm_${first}_${second}`;
}

export interface FriendDisplayInfo {
  primaryName: string;
  screenName: string;
  realName: string;
  hasCustomName: boolean;
}

export function resolveFriendDisplay(
  buddy: BuddyEntry | null | undefined,
  profile: UserProfile | null | undefined,
  fallbackOwnCreatedName?: string
): FriendDisplayInfo {
  const custom = (buddy?.nickname || '').trim();
  const realName = (profile?.displayName || '').trim();
  const screenName = profile?.handle ? `@${profile.handle}` : '';
  const fallback = (fallbackOwnCreatedName || '').trim();
  const primaryName = custom || realName || screenName || fallback || 'Friend';
  return {
    primaryName,
    screenName,
    realName,
    hasCustomName: Boolean(custom),
  };
}

export function getMuteScope(entry?: MuteEntry | null): MuteScope | null {
  if (!entry) return null;
  if (entry.scope === 'chat' || entry.scope === 'webcam' || entry.scope === 'all') {
    return entry.scope;
  }
  return 'all';
}

export function isMutedForChat(scope: MuteScope | null | undefined): boolean {
  return scope === 'chat' || scope === 'all';
}

export function isMutedForWebcam(scope: MuteScope | null | undefined): boolean {
  return scope === 'webcam' || scope === 'all';
}

export function isAwayStatus(status?: PresenceStatus | null): boolean {
  return status === 'busy' || status === 'brb' || status === 'stepped_out';
}

export const AWAY_REPLY_PREFIX = '[Away]: ';

export const AWAY_MESSAGE_PRESETS: { label: string; text: string }[] = [
  { label: 'Busy', text: "Busy right now — I'll get back to you soon!" },
  { label: 'Be Right Back', text: 'Stepped away for a few minutes, be right back!' },
  { label: 'Driving / Out', text: 'Out and about right now — reply later!' },
  { label: 'Focus', text: 'Heads down focusing — leave a message!' },
];


