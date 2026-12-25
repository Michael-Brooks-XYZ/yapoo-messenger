// On-Device Context & Content Auto-Moderation Engine
// Runs 100% locally after decryption (or before sending) — zero chat logging, preserves full E2EE & P2P privacy.

import {
  DEFAULT_AUTO_MOD_CONFIG,
  type AutoModAction,
  type AutoModConfig,
} from '../types';

export interface ModerationContextEntry {
  id: string;
  senderId: string;
  text: string;
  timestampMs: number;
}

export interface ModerationResult {
  flagged: boolean;
  action: AutoModAction | null;
  reasons: string[];
  categories: ('profanity' | 'scam' | 'spam' | 'sensitive' | 'context' | 'custom')[];
}

const PERSONAL_AUTOMOD_STORAGE_KEY = 'yapoo_personal_automod_v1';

// Built-in content patterns (evaluated locally on-device only)
const PROFANITY_PATTERNS: RegExp[] = [
  /\b(f+u+c+k+(?:ing|ed|er|s)?|sh+i+t+(?:ty|s)?|b+i+t+c+h+(?:es|ing)?|a+s+s+h+o+l+e+s?|c+u+n+t+s?|d+i+c+k+h+e+a+d+|m+o+t+h+e+r+f+u+c+k+e+r+)\b/i,
  /\b(kill\s+yourself|kys|go\s+die|you(?:'re|\s+are)\s+(?:trash|worthless|pathetic|stupid\s+idiot))\b/i,
];

const SCAM_PHISHING_PATTERNS: RegExp[] = [
  /\b(free\s+(?:nitro|robux|crypto|bitcoin|gift\s*card)|claim\s+your\s+prize|verify\s+your\s+(?:bank|password|seed\s*phrase)|send\s+me\s+your\s+(?:code|otp|password|ssn))\b/i,
  /\b(wire\s+transfer|western\s+union|double\s+your\s+(?:money|btc|eth)|guaranteed\s+profit|urgent\s+account\s+suspended)\b/i,
  /https?:\/\/[^\s]*(?:bit\.ly|tinyurl\.com|t\.co|rb\.gy|shorturl|login-verify|account-secure|airdrop-claim)[^\s]*/i,
];

const SENSITIVE_INFO_PATTERNS: RegExp[] = [
  /\b\d{3}-\d{2}-\d{4}\b/, // SSN-like format
  /\b(?:\d[ -]*?){15,16}\b/, // Credit/debit card length sequence
  /-----BEGIN\s+(?:RSA\s+|EC\s+|OPENSSH\s+)?PRIVATE\s+KEY-----/i,
];

const AGGRESSIVE_TONE_PATTERN =
  /\b(shut\s+up|idiot|moron|loser|dumbass|hate\s+you|stfu|gtfo|pathetic|trash)\b/i;

const URL_PATTERN = /https?:\/\/[^\s]+/gi;

export function normalizeAutoModConfig(raw?: Partial<AutoModConfig> | null): AutoModConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_AUTO_MOD_CONFIG, blockedTerms: [] };
  }
  const action: AutoModAction =
    raw.action === 'warn' || raw.action === 'hide' || raw.action === 'block'
      ? raw.action
      : 'hide';
  const blockedTerms = Array.isArray(raw.blockedTerms)
    ? Array.from(
        new Set(
          raw.blockedTerms
            .filter((t): t is string => typeof t === 'string')
            .map((t) => t.trim().toLowerCase())
            .filter((t) => t.length >= 2 && t.length <= 40)
        )
      ).slice(0, 30)
    : [];
  return {
    enabled: Boolean(raw.enabled),
    action,
    filterProfanity: raw.filterProfanity !== false,
    filterScams: raw.filterScams !== false,
    filterSpam: raw.filterSpam !== false,
    filterSensitiveInfo: raw.filterSensitiveInfo !== false,
    contextEscalation: raw.contextEscalation !== false,
    blockedTerms,
  };
}

export function loadPersonalAutoMod(): AutoModConfig {
  try {
    const raw = localStorage.getItem(PERSONAL_AUTOMOD_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AUTO_MOD_CONFIG, blockedTerms: [] };
    return normalizeAutoModConfig(JSON.parse(raw) as Partial<AutoModConfig>);
  } catch {
    return { ...DEFAULT_AUTO_MOD_CONFIG, blockedTerms: [] };
  }
}

export function savePersonalAutoMod(config: AutoModConfig): void {
  try {
    localStorage.setItem(PERSONAL_AUTOMOD_STORAGE_KEY, JSON.stringify(normalizeAutoModConfig(config)));
  } catch {
    // ignore storage errors
  }
}

/** Combine a room's Auto-Mod rules with the user's personal Auto-Mod rules (strongest active action wins). */
export function mergeAutoModConfigs(
  roomCfg?: AutoModConfig | null,
  personalCfg?: AutoModConfig | null
): AutoModConfig {
  const r = roomCfg?.enabled ? normalizeAutoModConfig(roomCfg) : null;
  const p = personalCfg?.enabled ? normalizeAutoModConfig(personalCfg) : null;
  if (!r && !p) {
    return { ...DEFAULT_AUTO_MOD_CONFIG, enabled: false, blockedTerms: [] };
  }
  if (r && !p) return r;
  if (p && !r) return p;

  const rank: Record<AutoModAction, number> = { warn: 1, hide: 2, block: 3 };
  const mergedAction: AutoModAction = rank[r!.action] >= rank[p!.action] ? r!.action : p!.action;
  return {
    enabled: true,
    action: mergedAction,
    filterProfanity: r!.filterProfanity || p!.filterProfanity,
    filterScams: r!.filterScams || p!.filterScams,
    filterSpam: r!.filterSpam || p!.filterSpam,
    filterSensitiveInfo: r!.filterSensitiveInfo || p!.filterSensitiveInfo,
    contextEscalation: r!.contextEscalation || p!.contextEscalation,
    blockedTerms: Array.from(new Set([...r!.blockedTerms, ...p!.blockedTerms])).slice(0, 60),
  };
}

function isShoutingAllCaps(text: string): boolean {
  const letters = text.replace(/[^a-zA-Z]/g, '');
  if (letters.length < 14) return false;
  const upper = letters.replace(/[^A-Z]/g, '').length;
  return upper / letters.length >= 0.85;
}

function hasRepeatedCharFlood(text: string): boolean {
  return /(.)\1{9,}/.test(text);
}

function normalizeForRepeatCheck(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

export function evaluateMessageModeration(
  text: string,
  senderId: string,
  timestampMs: number,
  recentContext: ModerationContextEntry[],
  config: AutoModConfig,
  currentMessageId?: string
): ModerationResult {
  if (!config.enabled) {
    return { flagged: false, action: null, reasons: [], categories: [] };
  }

  const trimmed = text.trim();
  if (!trimmed) {
    return { flagged: false, action: null, reasons: [], categories: [] };
  }

  const reasons: string[] = [];
  const categories = new Set<ModerationResult['categories'][number]>();
  const lower = trimmed.toLowerCase();

  // 1. Content: Profanity & Harassment
  if (config.filterProfanity) {
    if (PROFANITY_PATTERNS.some((rx) => rx.test(trimmed))) {
      reasons.push('Abusive language or profanity');
      categories.add('profanity');
    }
  }

  // 2. Content: Scams & Phishing Links
  if (config.filterScams) {
    if (SCAM_PHISHING_PATTERNS.some((rx) => rx.test(trimmed))) {
      reasons.push('Possible scam or phishing link');
      categories.add('scam');
    }
  }

  // 3. Content: Spam / Shouting / Link Flood
  if (config.filterSpam) {
    const urls = trimmed.match(URL_PATTERN) || [];
    if (urls.length >= 3) {
      reasons.push('Too many links in one message');
      categories.add('spam');
    } else if (isShoutingAllCaps(trimmed)) {
      reasons.push('Excessive ALL-CAPS shouting');
      categories.add('spam');
    } else if (hasRepeatedCharFlood(trimmed)) {
      reasons.push('Repeated character spam');
      categories.add('spam');
    }
  }

  // 4. Content: Accidental Sensitive Personal Info
  if (config.filterSensitiveInfo) {
    if (SENSITIVE_INFO_PATTERNS.some((rx) => rx.test(trimmed))) {
      reasons.push('Possible sensitive personal or payment info');
      categories.add('sensitive');
    }
  }

  // 5. Content: Custom Blocked Words/Phrases
  if (config.blockedTerms.length > 0) {
    const matchedTerm = config.blockedTerms.find((term) => term.length >= 2 && lower.includes(term));
    if (matchedTerm) {
      reasons.push(`Blocked room/filter word ("${matchedTerm}")`);
      categories.add('custom');
    }
  }

  // 6. Context-Aware Analysis (recent conversation history & pace)
  if (config.contextEscalation && recentContext.length > 0) {
    const priorBySameSender = recentContext.filter(
      (entry) =>
        entry.senderId === senderId &&
        entry.id !== currentMessageId &&
        entry.timestampMs <= timestampMs &&
        timestampMs - entry.timestampMs <= 120_000
    );

    // Rapid message flooding: >= 4 messages from same sender within 10 seconds
    const rapidBurst = priorBySameSender.filter((e) => timestampMs - e.timestampMs <= 10_000);
    if (rapidBurst.length >= 4) {
      reasons.push('Rapid message flooding');
      categories.add('context');
    }

    // Repeated identical message spam in recent context
    const normCurrent = normalizeForRepeatCheck(trimmed);
    if (normCurrent.length >= 4) {
      const duplicates = priorBySameSender.filter(
        (e) => normalizeForRepeatCheck(e.text) === normCurrent
      );
      if (duplicates.length >= 2) {
        reasons.push('Repeated duplicate messages');
        categories.add('context');
      }
    }

    // Escalating hostility across recent conversation context
    const isCurrentHeated = AGGRESSIVE_TONE_PATTERN.test(trimmed) || isShoutingAllCaps(trimmed);
    if (isCurrentHeated) {
      const priorHeated = priorBySameSender
        .slice(-4)
        .filter((e) => AGGRESSIVE_TONE_PATTERN.test(e.text) || isShoutingAllCaps(e.text));
      if (priorHeated.length >= 1) {
        reasons.push('Escalating heated tone in conversation');
        categories.add('context');
      }
    }

    // Context urgency + link drop (even if link isn't on a known shortener)
    const hasUrl = URL_PATTERN.test(trimmed);
    URL_PATTERN.lastIndex = 0;
    if (hasUrl && /\b(urgent|hurry|click\s+now|act\s+fast|limited\s+time|dm\s+me\s+password)\b/i.test(trimmed)) {
      reasons.push('Suspicious urgent link in context');
      categories.add('context');
    }
  }

  if (reasons.length === 0) {
    return { flagged: false, action: null, reasons: [], categories: [] };
  }

  return {
    flagged: true,
    action: config.action,
    reasons,
    categories: Array.from(categories),
  };
}
