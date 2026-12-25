// Native Android WebView bridge, server connection config, and in-app GitHub release updater helpers

export type ServerMode = 'official' | 'developer' | 'custom';

export interface ServerConnectionConfig {
  mode: ServerMode;
  officialUrl: string;
  developerUrl: string;
  customUrl: string;
  activeUrl: string;
}

export interface GitHubReleaseInfo {
  available: boolean;
  tagName: string;
  version: string;
  publishedAt: string;
  releaseUrl: string;
  apkUrl: string;
  apkName: string;
  apkSize: number;
  notes: string;
}

export interface NativeUpdateProgress {
  state: 'idle' | 'downloading' | 'installing' | 'permission_needed' | 'error';
  percent: number;
  message: string;
}

export interface YaPooAndroidBridge {
  getAppVersionName?: () => string;
  getAppVersionCode?: () => number;
  getServerConfigJson?: () => string;
  setServerConfig?: (mode: string, customUrl: string, developerUrl: string) => boolean;
  resetToOfficialServer?: () => void;
  startGoogleSignIn?: (authPageUrl: string) => void;
  downloadAndInstallUpdate?: (apkUrl: string, versionName: string) => boolean;
  canRequestPackageInstalls?: () => boolean;
  openInstallPermissionSettings?: () => void;
  showNativeNotification?: (
    title: string,
    body: string,
    conversationId: string,
    isBuzz: boolean,
    isWebcam: boolean
  ) => void;
  vibratePattern?: (patternCsv: string) => void;
}

declare global {
  interface Window {
    YaPooAndroid?: YaPooAndroidBridge;
    __yapooCompleteAndroidSignIn?: (idToken: string, accessToken: string) => void;
    __yapooUpdateProgress?: (
      state: 'downloading' | 'installing' | 'permission_needed' | 'error',
      percent: number,
      message: string
    ) => void;
    __yapooHandleBack?: () => boolean;
    __yapooOpenChatFromNotification?: (conversationId: string, openWebcam: boolean) => void;
  }
}

export const OFFICIAL_SERVER_URL = 'https://yapoo-messenger-965236109221.us-east1.run.app';
export const GITHUB_RELEASES_URL = 'https://github.com/Michael-Brooks-XYZ/yapoo-messenger/releases';

const WEB_SERVER_CONFIG_KEY = 'yapoo_server_config_v1';

export function isAndroidNativeApp(): boolean {
  return typeof window !== 'undefined' && Boolean(window.YaPooAndroid);
}

export function getInstalledAndroidVersion(): { versionName: string; versionCode: number } | null {
  if (!isAndroidNativeApp()) return null;
  try {
    const versionName = window.YaPooAndroid?.getAppVersionName?.() || '1.0.0';
    const versionCode = Number(window.YaPooAndroid?.getAppVersionCode?.() || 1);
    return { versionName, versionCode };
  } catch {
    return null;
  }
}

export function getDefaultDeveloperUrl(): string {
  return isAndroidNativeApp() ? 'http://10.0.2.2:8080' : 'http://localhost:8080';
}

export function validateServerUrl(raw: string): { ok: boolean; normalized: string; error?: string } {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { ok: false, normalized: '', error: 'Please enter a server address.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      normalized: '',
      error: 'Enter a valid full address starting with https:// (or http:// for local testing).',
    };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, normalized: '', error: 'Server address must start with https:// or http://.' };
  }
  if (!parsed.hostname) {
    return { ok: false, normalized: '', error: 'Server address is missing a host name.' };
  }
  return { ok: true, normalized: `${parsed.protocol}//${parsed.host}` };
}

export function loadServerConfig(): ServerConnectionConfig {
  const fallback: ServerConnectionConfig = {
    mode: 'official',
    officialUrl: OFFICIAL_SERVER_URL,
    developerUrl: getDefaultDeveloperUrl(),
    customUrl: '',
    activeUrl: typeof window !== 'undefined' ? window.location.origin : OFFICIAL_SERVER_URL,
  };

  if (isAndroidNativeApp() && window.YaPooAndroid?.getServerConfigJson) {
    try {
      const parsed = JSON.parse(window.YaPooAndroid.getServerConfigJson()) as Partial<ServerConnectionConfig>;
      const mode: ServerMode =
        parsed.mode === 'developer' || parsed.mode === 'custom' ? parsed.mode : 'official';
      return {
        mode,
        officialUrl: parsed.officialUrl || OFFICIAL_SERVER_URL,
        developerUrl: parsed.developerUrl || getDefaultDeveloperUrl(),
        customUrl: parsed.customUrl || '',
        activeUrl: parsed.activeUrl || OFFICIAL_SERVER_URL,
      };
    } catch {
      return fallback;
    }
  }

  try {
    const raw = localStorage.getItem(WEB_SERVER_CONFIG_KEY);
    if (!raw) {
      const origin = typeof window !== 'undefined' ? window.location.origin : OFFICIAL_SERVER_URL;
      const inferredMode: ServerMode =
        origin === OFFICIAL_SERVER_URL
          ? 'official'
          : origin.includes('localhost') || origin.includes('127.0.0.1')
            ? 'developer'
            : 'custom';
      return {
        ...fallback,
        mode: inferredMode,
        customUrl: inferredMode === 'custom' ? origin : '',
        developerUrl: inferredMode === 'developer' ? origin : getDefaultDeveloperUrl(),
        activeUrl: origin,
      };
    }
    const parsed = JSON.parse(raw) as Partial<ServerConnectionConfig>;
    const mode: ServerMode =
      parsed.mode === 'developer' || parsed.mode === 'custom' ? parsed.mode : 'official';
    return {
      mode,
      officialUrl: OFFICIAL_SERVER_URL,
      developerUrl: parsed.developerUrl || getDefaultDeveloperUrl(),
      customUrl: parsed.customUrl || '',
      activeUrl: typeof window !== 'undefined' ? window.location.origin : OFFICIAL_SERVER_URL,
    };
  } catch {
    return fallback;
  }
}

export function applyServerConfig(
  mode: ServerMode,
  customUrl: string,
  developerUrl: string
): { ok: boolean; error?: string } {
  let targetUrl = OFFICIAL_SERVER_URL;
  let cleanCustom = customUrl.trim().replace(/\/+$/, '');
  let cleanDev = developerUrl.trim().replace(/\/+$/, '') || getDefaultDeveloperUrl();

  if (mode === 'developer') {
    const v = validateServerUrl(cleanDev);
    if (!v.ok) return { ok: false, error: v.error };
    cleanDev = v.normalized;
    targetUrl = v.normalized;
  } else if (mode === 'custom') {
    const v = validateServerUrl(cleanCustom);
    if (!v.ok) return { ok: false, error: v.error };
    cleanCustom = v.normalized;
    targetUrl = v.normalized;
  }

  if (isAndroidNativeApp() && window.YaPooAndroid?.setServerConfig) {
    const applied = window.YaPooAndroid.setServerConfig(mode, cleanCustom, cleanDev);
    if (!applied) {
      return { ok: false, error: 'Could not save server configuration on this device.' };
    }
    return { ok: true };
  }

  try {
    localStorage.setItem(
      WEB_SERVER_CONFIG_KEY,
      JSON.stringify({
        mode,
        officialUrl: OFFICIAL_SERVER_URL,
        developerUrl: cleanDev,
        customUrl: cleanCustom,
      })
    );
  } catch {
    // ignore storage errors
  }

  if (typeof window !== 'undefined' && window.location.origin !== targetUrl) {
    window.location.href = targetUrl;
  }
  return { ok: true };
}

export function resetServerToOfficial(): void {
  if (isAndroidNativeApp() && window.YaPooAndroid?.resetToOfficialServer) {
    window.YaPooAndroid.resetToOfficialServer();
    return;
  }
  try {
    localStorage.removeItem(WEB_SERVER_CONFIG_KEY);
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined' && window.location.origin !== OFFICIAL_SERVER_URL) {
    window.location.href = OFFICIAL_SERVER_URL;
  }
}

/** Returns true if `latest` semver (e.g. "1.2.0" or "v1.2.0") is strictly newer than `current`. */
export function isNewerVersion(current: string, latest: string): boolean {
  const parse = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((part) => Number.parseInt(part, 10) || 0);
  const a = parse(current);
  const b = parse(latest);
  const len = Math.max(a.length, b.length, 3);
  for (let i = 0; i < len; i++) {
    const av = a[i] || 0;
    const bv = b[i] || 0;
    if (bv > av) return true;
    if (bv < av) return false;
  }
  return false;
}

export async function fetchLatestGitHubRelease(idToken: string): Promise<GitHubReleaseInfo | null> {
  try {
    const res = await fetch('/api/updates/latest', {
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'X-YaPoo-Client': 'app',
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<GitHubReleaseInfo>;
    if (!data.available || !data.version) return null;
    return {
      available: true,
      tagName: String(data.tagName || `v${data.version}`),
      version: String(data.version),
      publishedAt: String(data.publishedAt || ''),
      releaseUrl: String(data.releaseUrl || GITHUB_RELEASES_URL),
      apkUrl: String(data.apkUrl || ''),
      apkName: String(data.apkName || 'yapoo-messenger-android.apk'),
      apkSize: Number(data.apkSize || 0),
      notes: String(data.notes || ''),
    };
  } catch {
    return null;
  }
}

export function triggerNativeApkUpdate(apkUrl: string, versionName: string): boolean {
  if (!isAndroidNativeApp() || !window.YaPooAndroid?.downloadAndInstallUpdate) {
    return false;
  }
  try {
    return Boolean(window.YaPooAndroid.downloadAndInstallUpdate(apkUrl, versionName));
  } catch {
    return false;
  }
}
