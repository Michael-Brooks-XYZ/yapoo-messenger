import type { Timestamp } from 'firebase/firestore';

export type PresenceStatus =
  | 'available'
  | 'busy'
  | 'brb'
  | 'stepped_out'
  | 'invisible'
  | 'offline';

export interface UserProfile {
  uid: string;
  displayName: string;
  handle: string;
  photoURL: string;
  status: PresenceStatus;
  statusMessage: string;
  lastSeenAt: Timestamp | null;
  createdAt: Timestamp | null;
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

export interface MuteEntry {
  id: string;
  ownerId: string;
  targetUid: string;
  targetName: string;
  createdAt: Timestamp | null;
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
  lastMessageId: string;
  lastMessageText: string;
  lastMessageSender: string;
  lastMessageSenderId: string;
  lastMessageAt: Timestamp | null;
  createdAt: Timestamp | null;
}

export type MessageKind = 'text' | 'buzz';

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
  decryptionState: 'decrypted' | 'plaintext' | 'locked';
}

export interface TypingUser {
  uid: string;
  displayName: string;
  updatedAt: Timestamp | null;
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

