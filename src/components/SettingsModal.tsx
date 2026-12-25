import { useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Bell,
  BellOff,
  BellRing,
  Check,
  Copy,
  Download,
  Lock,
  Music,
  Play,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  UserX,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import {
  DEFAULT_SOUND_SETTINGS,
  SOUND_ACTIONS_CATALOG,
  playPresetSound,
  type CustomMp3Sound,
  type SoundAction,
  type SoundSettings,
} from '../sounds';
import {
  getNotificationPermission,
  isVibrationSupported,
  type NotificationSettings,
} from '../notifications';
import { PQ_ALGORITHM, type StoredDeviceIdentity } from '../crypto/pqe2ee';
import {
  getMuteScope,
  type AutoModAction,
  type AutoModConfig,
  type BlockEntry,
  type MuteEntry,
  type MuteScope,
} from '../types';
import {
  applyServerConfig,
  getInstalledAndroidVersion,
  GITHUB_RELEASES_URL,
  isAndroidNativeApp,
  isNewerVersion,
  loadServerConfig,
  OFFICIAL_SERVER_URL,
  resetServerToOfficial,
  type GitHubReleaseInfo,
  type NativeUpdateProgress,
  type ServerMode,
} from '../nativeBridge';

export type SettingsTab = 'sounds' | 'notifications' | 'motion' | 'security' | 'privacy' | 'advanced';

interface SettingsModalProps {
  initialTab?: SettingsTab;
  soundSettings: SoundSettings;
  notificationSettings: NotificationSettings;
  customMp3s: CustomMp3Sound[];
  animationsEnabled: boolean;
  deviceIdentity: StoredDeviceIdentity | null;
  mutes: MuteEntry[];
  blocks: BlockEntry[];
  personalAutoMod: AutoModConfig;
  partnerSecurity?: {
    displayName: string;
    fingerprint: string | null;
    verified?: boolean;
    algorithm: string;
  } | null;
  latestRelease: GitHubReleaseInfo | null;
  webUpdateAvailable: boolean;
  nativeUpdateProgress: NativeUpdateProgress;
  onCheckAppUpdates: () => Promise<GitHubReleaseInfo | null>;
  onInstallAppUpdate: () => void;
  onApplyWebUpdate: () => void;
  onUpdatePersonalAutoMod: (next: AutoModConfig) => void;
  onUpdateSoundSettings: (next: SoundSettings) => void;
  onUpdateNotificationSettings: (next: NotificationSettings) => void;
  onEnablePushNotifications: () => Promise<{ ok: boolean; message: string }>;
  onDisablePushNotifications: () => Promise<void>;
  onTestPushNotification: () => Promise<void>;
  onUploadMp3: (file: File) => Promise<CustomMp3Sound>;
  onDeleteMp3: (id: string) => Promise<void>;
  onToggleAnimations: (enabled: boolean) => void;
  onTestBuzz: () => void;
  onExportKeyBackup: () => void;
  onImportKeyBackup: (jsonText: string) => Promise<void>;
  onRotateKeys: () => Promise<void>;
  onSetMuteScope: (targetUid: string, targetName: string, scope: MuteScope | null) => Promise<void>;
  onUnblockUser: (targetUid: string) => Promise<void>;
  onClose: () => void;
}

export function SettingsModal({
  initialTab = 'sounds',
  soundSettings,
  notificationSettings,
  customMp3s,
  animationsEnabled,
  deviceIdentity,
  mutes,
  blocks,
  personalAutoMod,
  partnerSecurity,
  latestRelease,
  webUpdateAvailable,
  nativeUpdateProgress,
  onCheckAppUpdates,
  onInstallAppUpdate,
  onApplyWebUpdate,
  onUpdatePersonalAutoMod,
  onUpdateSoundSettings,
  onUpdateNotificationSettings,
  onEnablePushNotifications,
  onDisablePushNotifications,
  onTestPushNotification,
  onUploadMp3,
  onDeleteMp3,
  onToggleAnimations,
  onTestBuzz,
  onExportKeyBackup,
  onImportKeyBackup,
  onRotateKeys,
  onSetMuteScope,
  onUnblockUser,
  onClose,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [customTermsInput, setCustomTermsInput] = useState(() =>
    (personalAutoMod.blockedTerms || []).join(', ')
  );
  const [copiedFp, setCopiedFp] = useState(false);
  const [securityMsg, setSecurityMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [mp3Msg, setMp3Msg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [pushMsg, setPushMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [uploadingMp3, setUploadingMp3] = useState(false);
  const [rotating, setRotating] = useState(false);
  const keyFileInputRef = useRef<HTMLInputElement | null>(null);
  const mp3FileInputRef = useRef<HTMLInputElement | null>(null);

  // Advanced tab state: Developer / Custom Server & GitHub App Updates
  const initialServerCfg = loadServerConfig();
  const [serverMode, setServerMode] = useState<ServerMode>(initialServerCfg.mode);
  const [devServerUrl, setDevServerUrl] = useState<string>(initialServerCfg.developerUrl);
  const [customServerUrl, setCustomServerUrl] = useState<string>(initialServerCfg.customUrl);
  const [ackCustomRisk, setAckCustomRisk] = useState(false);
  const [serverMsg, setServerMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [updateCheckMsg, setUpdateCheckMsg] = useState<string | null>(null);

  const inAndroidApp = isAndroidNativeApp();
  const installedAndroid = getInstalledAndroidVersion();
  const hasNewerAndroidApk = Boolean(
    inAndroidApp &&
      installedAndroid &&
      latestRelease?.version &&
      latestRelease.apkUrl &&
      isNewerVersion(installedAndroid.versionName, latestRelease.version)
  );

  const permState = getNotificationPermission();
  const vibrationSupported = isVibrationSupported();

  const handlePresetChange = (action: SoundAction, presetId: string) => {
    const next: SoundSettings = {
      ...soundSettings,
      presets: {
        ...soundSettings.presets,
        [action]: presetId,
      },
    };
    onUpdateSoundSettings(next);
    if (presetId !== 'none') {
      playPresetSound(action, presetId, next.volume);
    }
  };

  const handleMp3FileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingMp3(true);
    setMp3Msg(null);
    try {
      const saved = await onUploadMp3(file);
      setMp3Msg({
        type: 'ok',
        text: `Uploaded "${saved.name}.mp3"! You can now pick it in any action dropdown below.`,
      });
      playPresetSound('incomingMessage', saved.id, soundSettings.volume);
    } catch (err) {
      setMp3Msg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to upload MP3.',
      });
    } finally {
      setUploadingMp3(false);
      if (mp3FileInputRef.current) mp3FileInputRef.current.value = '';
    }
  };

  const handleTogglePush = async () => {
    setPushBusy(true);
    setPushMsg(null);
    try {
      if (notificationSettings.pushEnabled) {
        await onDisablePushNotifications();
        setPushMsg({ type: 'ok', text: 'Push & lock-screen notifications turned off.' });
      } else {
        const res = await onEnablePushNotifications();
        setPushMsg({ type: res.ok ? 'ok' : 'err', text: res.message });
      }
    } finally {
      setPushBusy(false);
    }
  };

  const handleCopyFingerprint = async () => {
    if (!deviceIdentity?.keyFingerprint) return;
    try {
      await navigator.clipboard.writeText(deviceIdentity.keyFingerprint);
      setCopiedFp(true);
      window.setTimeout(() => setCopiedFp(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleKeyFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await onImportKeyBackup(text);
      setSecurityMsg({ type: 'ok', text: 'Your private key backup was restored!' });
    } catch (err) {
      setSecurityMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to restore key backup.',
      });
    } finally {
      if (keyFileInputRef.current) keyFileInputRef.current.value = '';
    }
  };

  const handleRotate = async () => {
    setRotating(true);
    setSecurityMsg(null);
    try {
      await onRotateKeys();
      setSecurityMsg({
        type: 'ok',
        text: 'Created a fresh Safety Code and private key for this device.',
      });
    } catch (err) {
      setSecurityMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not create a new code.',
      });
    } finally {
      setRotating(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="YaPoo Messenger Settings"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card settings-modal-card">
        <div className="modal-header">
          <h3 className="modal-title">Settings</h3>
          <button type="button" className="im-tab-close" onClick={onClose} aria-label="Close settings">
            <X size={16} />
          </button>
        </div>

        {/* Settings Sub-Tabs */}
        <div className="settings-tabs" role="tablist" style={{ flexWrap: 'wrap' }}>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'sounds'}
            className={`settings-tab-btn ${tab === 'sounds' ? 'active' : ''}`}
            onClick={() => setTab('sounds')}
            id="settings-tab-sounds"
          >
            <Volume2 size={14} /> Sounds
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'notifications'}
            className={`settings-tab-btn ${tab === 'notifications' ? 'active' : ''}`}
            onClick={() => setTab('notifications')}
            id="settings-tab-notifications"
          >
            <Bell size={14} /> Alerts
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'motion'}
            className={`settings-tab-btn ${tab === 'motion' ? 'active' : ''}`}
            onClick={() => setTab('motion')}
            id="settings-tab-motion"
          >
            <Sparkles size={14} /> Motion
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'security'}
            className={`settings-tab-btn ${tab === 'security' ? 'active' : ''}`}
            onClick={() => setTab('security')}
            id="settings-tab-security"
          >
            <ShieldCheck size={14} /> Security
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'privacy'}
            className={`settings-tab-btn ${tab === 'privacy' ? 'active' : ''}`}
            onClick={() => setTab('privacy')}
            id="settings-tab-privacy"
          >
            <UserX size={14} /> Privacy
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'advanced'}
            className={`settings-tab-btn ${tab === 'advanced' ? 'active' : ''}`}
            onClick={() => setTab('advanced')}
            id="settings-tab-advanced"
          >
            <Wrench size={14} /> Advanced
          </button>
        </div>

        {/* SOUNDS TAB */}
        {tab === 'sounds' && (
          <div className="settings-panel">
            <div className="settings-card-row">
              <div>
                <div className="settings-row-title">Master Sound Effects</div>
                <div className="settings-row-sub">Enable chimes, custom MP3s, and BUZZ!! audio</div>
              </div>
              <button
                type="button"
                className={`toggle-pill ${soundSettings.enabled ? 'on' : ''}`}
                onClick={() =>
                  onUpdateSoundSettings({ ...soundSettings, enabled: !soundSettings.enabled })
                }
                role="switch"
                aria-checked={soundSettings.enabled}
                id="settings-master-sound-toggle"
              >
                {soundSettings.enabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
                <span>{soundSettings.enabled ? 'Enabled' : 'Muted'}</span>
              </button>
            </div>

            <div className="settings-volume-row">
              <label htmlFor="settings-volume-slider" className="field-label">
                Volume ({Math.round(soundSettings.volume * 100)}%)
              </label>
              <input
                id="settings-volume-slider"
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.round(soundSettings.volume * 100)}
                onChange={(e) =>
                  onUpdateSoundSettings({
                    ...soundSettings,
                    volume: Number(e.target.value) / 100,
                  })
                }
                className="volume-slider"
              />
            </div>

            {/* Dedicated Test BUZZ!! Card */}
            <div className="buzz-test-banner">
              <div>
                <div className="settings-row-title" style={{ color: 'var(--buzz)' }}>
                  Test BUZZ!! (Sound + Shake + Vibrate)
                </div>
                <div className="settings-row-sub">
                  Preview buzzer audio, screen shake, and device vibration
                </div>
              </div>
              <button
                type="button"
                className="buzz-btn"
                onClick={onTestBuzz}
                id="settings-test-buzz-btn"
              >
                <BellRing size={14} /> Test BUZZ!!
              </button>
            </div>

            {/* Custom MP3 Upload Library */}
            <div className="mp3-upload-card">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <div>
                  <div className="settings-row-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Music size={14} color="var(--brand)" /> Custom MP3 Notification Sounds
                  </div>
                  <div className="settings-row-sub">
                    Upload an MP3 (up to 5 MB) to use for any action below
                  </div>
                </div>
                <button
                  type="button"
                  className="primary-btn"
                  style={{ padding: '7px 12px', fontSize: '0.78rem' }}
                  disabled={uploadingMp3}
                  onClick={() => mp3FileInputRef.current?.click()}
                  id="upload-mp3-btn"
                >
                  <Upload size={13} /> {uploadingMp3 ? 'Uploading...' : 'Upload MP3'}
                </button>
                <input
                  ref={mp3FileInputRef}
                  type="file"
                  accept=".mp3,audio/mpeg"
                  style={{ display: 'none' }}
                  onChange={handleMp3FileChange}
                  id="upload-mp3-input"
                />
              </div>

              {mp3Msg && (
                <p
                  role="status"
                  style={{
                    margin: '8px 0 0',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    color: mp3Msg.type === 'ok' ? 'var(--online)' : 'var(--buzz)',
                  }}
                >
                  {mp3Msg.text}
                </p>
              )}

              {customMp3s.length > 0 && (
                <div className="mp3-list">
                  {customMp3s.map((clip) => (
                    <div key={clip.id} className="mp3-chip-row">
                      <div style={{ minWidth: 0 }}>
                        <div className="item-title" style={{ fontSize: '0.8rem' }}>
                          🎵 {clip.name}.mp3
                        </div>
                        <div className="item-sub">
                          {Math.max(1, Math.round(clip.sizeBytes / 1024))} KB
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                        <button
                          type="button"
                          className="ghost-btn test-sound-btn"
                          onClick={() =>
                            playPresetSound('incomingMessage', clip.id, soundSettings.volume)
                          }
                        >
                          <Play size={11} /> Play
                        </button>
                        <button
                          type="button"
                          className="ghost-btn test-sound-btn"
                          style={{ color: 'var(--buzz)' }}
                          onClick={() => onDeleteMp3(clip.id)}
                          title="Delete custom MP3"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Per-Action Sound Customization */}
            <div className="sound-actions-list">
              {SOUND_ACTIONS_CATALOG.map((item) => {
                const currentPreset = soundSettings.presets[item.action] || 'none';
                return (
                  <div key={item.action} className="sound-action-row">
                    <div className="sound-action-info">
                      <div className="settings-row-title">{item.label}</div>
                      <div className="settings-row-sub">{item.description}</div>
                    </div>
                    <div className="sound-action-controls">
                      <select
                        aria-label={`${item.label} sound`}
                        className="status-select"
                        value={currentPreset}
                        onChange={(e) => handlePresetChange(item.action, e.target.value)}
                        id={`sound-select-${item.action}`}
                      >
                        <optgroup label="Built-in Sounds">
                          {item.presets.map((preset) => (
                            <option key={preset.id} value={preset.id}>
                              {preset.label}
                            </option>
                          ))}
                        </optgroup>
                        {customMp3s.length > 0 && (
                          <optgroup label="Uploaded Custom MP3s">
                            {customMp3s.map((clip) => (
                              <option key={clip.id} value={clip.id}>
                                🎵 {clip.name}.mp3
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                      <button
                        type="button"
                        className="ghost-btn test-sound-btn"
                        disabled={currentPreset === 'none'}
                        onClick={() => {
                          if (item.action === 'buzz') {
                            onTestBuzz();
                          } else {
                            playPresetSound(item.action, currentPreset, soundSettings.volume);
                          }
                        }}
                        title={`Test ${item.label} sound`}
                        id={`sound-test-${item.action}`}
                      >
                        <Play size={12} /> Test
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="modal-actions" style={{ justifyContent: 'space-between' }}>
              <button
                type="button"
                className="ghost-btn"
                onClick={() => onUpdateSoundSettings(DEFAULT_SOUND_SETTINGS)}
              >
                <RotateCcw size={13} /> Reset Defaults
              </button>
              <button type="button" className="primary-btn" onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        )}

        {/* PUSH & LOCK-SCREEN NOTIFICATIONS TAB */}
        {tab === 'notifications' && (
          <div className="settings-panel">
            <div className="settings-card-row">
              <div>
                <div className="settings-row-title">Push &amp; Lock-Screen Notifications</div>
                <div className="settings-row-sub">
                  Receive OS banner &amp; lock-screen alerts for messages, BUZZ!!, and friend requests
                  (browser status: <strong>{permState}</strong>).
                </div>
              </div>
              <button
                type="button"
                className={`toggle-pill ${notificationSettings.pushEnabled && permState === 'granted' ? 'on' : ''}`}
                disabled={pushBusy || permState === 'unsupported'}
                onClick={handleTogglePush}
                role="switch"
                aria-checked={notificationSettings.pushEnabled && permState === 'granted'}
                id="settings-push-toggle"
              >
                <Bell size={14} />
                <span>
                  {pushBusy
                    ? '...'
                    : notificationSettings.pushEnabled && permState === 'granted'
                      ? 'Enabled'
                      : 'Enable'}
                </span>
              </button>
            </div>

            {pushMsg && (
              <p
                role="status"
                style={{
                  margin: 0,
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  color: pushMsg.type === 'ok' ? 'var(--online)' : 'var(--buzz)',
                }}
              >
                {pushMsg.text}
              </p>
            )}

            <div className="settings-card-row">
              <div>
                <div className="settings-row-title">Show Friend Name on Lock Screen</div>
                <div className="settings-row-sub">
                  Message text is always hidden on your lock screen. Turn off to hide names too.
                </div>
              </div>
              <button
                type="button"
                className={`toggle-pill ${notificationSettings.showSenderOnLockScreen ? 'on' : ''}`}
                onClick={() =>
                  onUpdateNotificationSettings({
                    ...notificationSettings,
                    showSenderOnLockScreen: !notificationSettings.showSenderOnLockScreen,
                  })
                }
                role="switch"
                aria-checked={notificationSettings.showSenderOnLockScreen}
                id="settings-lockscreen-sender-toggle"
              >
                <span>{notificationSettings.showSenderOnLockScreen ? 'Shown' : 'Hidden'}</span>
              </button>
            </div>

            <div className="settings-card-row">
              <div>
                <div className="settings-row-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Smartphone size={14} color="var(--brand)" /> Vibrate on BUZZ!!
                </div>
                <div className="settings-row-sub">
                  {vibrationSupported
                    ? 'Vibrates your phone when someone buzzes you.'
                    : 'This device does not support vibration; screen shake and sound still play.'}
                </div>
              </div>
              <button
                type="button"
                className={`toggle-pill ${notificationSettings.vibrateOnBuzz ? 'on' : ''}`}
                onClick={() =>
                  onUpdateNotificationSettings({
                    ...notificationSettings,
                    vibrateOnBuzz: !notificationSettings.vibrateOnBuzz,
                  })
                }
                role="switch"
                aria-checked={notificationSettings.vibrateOnBuzz}
                id="settings-vibrate-toggle"
              >
                <span>{notificationSettings.vibrateOnBuzz ? 'On' : 'Off'}</span>
              </button>
            </div>

            <div className="sound-actions-list">
              <div className="sound-action-row">
                <div className="sound-action-info">
                  <div className="settings-row-title">New Messages</div>
                  <div className="settings-row-sub">Alert when a new private message arrives</div>
                </div>
                <button
                  type="button"
                  className={`toggle-pill ${notificationSettings.notifyMessages ? 'on' : ''}`}
                  onClick={() =>
                    onUpdateNotificationSettings({
                      ...notificationSettings,
                      notifyMessages: !notificationSettings.notifyMessages,
                    })
                  }
                >
                  {notificationSettings.notifyMessages ? 'On' : 'Off'}
                </button>
              </div>
              <div className="sound-action-row">
                <div className="sound-action-info">
                  <div className="settings-row-title">BUZZ!! Alerts</div>
                  <div className="settings-row-sub">High-priority vibrating alert when buzzed</div>
                </div>
                <button
                  type="button"
                  className={`toggle-pill ${notificationSettings.notifyBuzz ? 'on' : ''}`}
                  onClick={() =>
                    onUpdateNotificationSettings({
                      ...notificationSettings,
                      notifyBuzz: !notificationSettings.notifyBuzz,
                    })
                  }
                >
                  {notificationSettings.notifyBuzz ? 'On' : 'Off'}
                </button>
              </div>
              <div className="sound-action-row">
                <div className="sound-action-info">
                  <div className="settings-row-title">Friend Requests</div>
                  <div className="settings-row-sub">Alert when a friend joins or sends a request</div>
                </div>
                <button
                  type="button"
                  className={`toggle-pill ${notificationSettings.notifyFriendRequests ? 'on' : ''}`}
                  onClick={() =>
                    onUpdateNotificationSettings({
                      ...notificationSettings,
                      notifyFriendRequests: !notificationSettings.notifyFriendRequests,
                    })
                  }
                >
                  {notificationSettings.notifyFriendRequests ? 'On' : 'Off'}
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                className="primary-btn"
                onClick={onTestPushNotification}
                id="settings-test-push-btn"
              >
                <Bell size={14} /> Test Alert
              </button>
              <button type="button" className="buzz-btn" onClick={onTestBuzz}>
                <BellRing size={14} /> Test BUZZ!!
              </button>
            </div>

            <p className="settings-row-sub" style={{ margin: 0, lineHeight: 1.45 }}>
              Tip for iPhone/iPad: tap <strong>Share → Add to Home Screen</strong> so iPhone can
              show lock-screen alerts.
            </p>

            <div className="modal-actions">
              <button type="button" className="primary-btn" onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        )}

        {/* MOTION / ANIMATIONS TAB */}
        {tab === 'motion' && (
          <div className="settings-panel">
            <div className="settings-card-row">
              <div>
                <div className="settings-row-title">Animations &amp; Screen Shake</div>
                <div className="settings-row-sub">
                  Turn on or off message pop-ins, bounces, and the BUZZ!! screen shake.
                </div>
              </div>
              <button
                type="button"
                className={`toggle-pill ${animationsEnabled ? 'on' : ''}`}
                onClick={() => onToggleAnimations(!animationsEnabled)}
                role="switch"
                aria-checked={animationsEnabled}
                id="settings-animations-toggle"
              >
                <Sparkles size={14} />
                <span>{animationsEnabled ? 'On' : 'Off'}</span>
              </button>
            </div>

            <div className="motion-preview-box">
              <div className="settings-row-title">Current Mode</div>
              <p className="settings-row-sub" style={{ margin: '4px 0 12px', lineHeight: 1.5 }}>
                {animationsEnabled
                  ? 'Animations are on: messages pop in smoothly and BUZZ!! shakes the screen.'
                  : 'Calm mode is on: screen shake and extra animations are turned off.'}
              </p>
              <button
                type="button"
                className="buzz-btn"
                onClick={onTestBuzz}
                id="motion-test-buzz-btn"
              >
                <BellRing size={14} /> Preview BUZZ!!
              </button>
            </div>

            <div className="modal-actions">
              <button type="button" className="primary-btn" onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        )}

        {/* PRIVATE CHAT SECURITY TAB */}
        {tab === 'security' && (
          <div className="settings-panel">
            <div className="pq-status-card">
              <div className="pq-badge-row">
                <span className="pq-pill">
                  <Lock size={12} /> Private Chat Protection Active
                </span>
              </div>
              <p className="settings-row-sub" style={{ margin: '8px 0 0', lineHeight: 1.5 }}>
                Your messages are locked on your device before they are sent, so only you and your
                friend can read them — not even the server can see what you write.
              </p>
              <details style={{ marginTop: 8, fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Technical details</summary>
                <div className="pq-alg-line" style={{ marginTop: 6 }}>
                  {PQ_ALGORITHM}
                </div>
              </details>
            </div>

            {deviceIdentity ? (
              <>
                <div className="fingerprint-box">
                  <div className="field-label">Your Safety Code</div>
                  <div className="fingerprint-row">
                    <code className="fingerprint-code">{deviceIdentity.keyFingerprint}</code>
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={handleCopyFingerprint}
                      title="Copy Safety Code"
                    >
                      {copiedFp ? <Check size={13} /> : <Copy size={13} />}
                      {copiedFp ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>

                {partnerSecurity && (
                  <div className="fingerprint-box">
                    <div className="field-label">
                      {partnerSecurity.displayName}&apos;s Safety Code{' '}
                      {partnerSecurity.verified ? '· Verified' : ''}
                    </div>
                    <div className="fingerprint-row">
                      <code className="fingerprint-code">
                        {partnerSecurity.fingerprint || 'Waiting for friend'}
                      </code>
                    </div>
                  </div>
                )}

                <div className="settings-row-sub" style={{ lineHeight: 1.45 }}>
                  Save a backup file if you switch phones or browsers and want to keep reading your
                  older private messages.
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button type="button" className="ghost-btn" onClick={onExportKeyBackup}>
                    <Download size={14} /> Backup Key
                  </button>
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={() => keyFileInputRef.current?.click()}
                  >
                    <Upload size={14} /> Restore Backup
                  </button>
                  <button
                    type="button"
                    className="ghost-btn"
                    disabled={rotating}
                    onClick={handleRotate}
                  >
                    <RotateCcw size={14} /> {rotating ? 'Updating...' : 'New Code'}
                  </button>
                  <input
                    ref={keyFileInputRef}
                    type="file"
                    accept="application/json,.json"
                    style={{ display: 'none' }}
                    onChange={handleKeyFileImport}
                  />
                </div>

                {securityMsg && (
                  <p
                    role="status"
                    style={{
                      margin: 0,
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      color: securityMsg.type === 'ok' ? 'var(--online)' : 'var(--buzz)',
                    }}
                  >
                    {securityMsg.text}
                  </p>
                )}
              </>
            ) : null}

            <div className="fingerprint-box" style={{ marginTop: 10 }}>
              <div className="settings-row-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <ShieldCheck size={14} color="var(--brand)" /> 18+ Legal, Nostalgia &amp; Zero-Logging Notice
              </div>
              <div className="settings-row-sub" style={{ lineHeight: 1.5, marginTop: 4 }}>
                YaPoo! Messenger is strictly for adults <strong>18 and over</strong> and built purely
                for nostalgia purposes. Our services <strong>do not log or read your chats</strong> —
                all messages are completely end-to-end encrypted on your device, and photos, audio,
                and video calls run peer-to-peer. Chat rooms are never public; users must be friends
                before messages can be read between each other.
              </div>
            </div>

            <div className="modal-actions">
              <button type="button" className="primary-btn" onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        )}

        {/* PRIVACY / AUTO-MOD, MUTED & BLOCKED TAB */}
        {tab === 'privacy' && (
          <div className="settings-panel">
            <div className="fingerprint-box">
              <div className="settings-card-row" style={{ marginBottom: 6 }}>
                <div>
                  <div className="settings-row-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <ShieldCheck size={14} color="var(--brand)" /> Personal Auto-Moderation
                  </div>
                  <div className="settings-row-sub">
                    100% on-device content &amp; context filter (never logs or sends messages to any server).
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={personalAutoMod.enabled}
                  className={`toggle-pill ${personalAutoMod.enabled ? 'on' : ''}`}
                  onClick={() =>
                    onUpdatePersonalAutoMod({
                      ...personalAutoMod,
                      enabled: !personalAutoMod.enabled,
                    })
                  }
                >
                  <span className="toggle-knob" />
                </button>
              </div>

              {personalAutoMod.enabled && (
                <div className="automod-controls-body">
                  <div className="field-label" style={{ marginBottom: 4 }}>
                    When a message matches:
                  </div>
                  <div className="mute-scope-chips" style={{ marginBottom: 10 }}>
                    {(
                      [
                        { id: 'warn', label: 'Warn' },
                        { id: 'hide', label: 'Hide behind shield' },
                        { id: 'block', label: 'Block sending' },
                      ] as { id: AutoModAction; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`mute-chip ${personalAutoMod.action === opt.id ? 'active' : ''}`}
                        onClick={() =>
                          onUpdatePersonalAutoMod({ ...personalAutoMod, action: opt.id })
                        }
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="automod-check-grid">
                    <label className="automod-check-row">
                      <input
                        type="checkbox"
                        checked={personalAutoMod.filterProfanity}
                        onChange={(e) =>
                          onUpdatePersonalAutoMod({
                            ...personalAutoMod,
                            filterProfanity: e.target.checked,
                          })
                        }
                      />
                      <span>Filter profanity &amp; abusive language</span>
                    </label>
                    <label className="automod-check-row">
                      <input
                        type="checkbox"
                        checked={personalAutoMod.filterScams}
                        onChange={(e) =>
                          onUpdatePersonalAutoMod({
                            ...personalAutoMod,
                            filterScams: e.target.checked,
                          })
                        }
                      />
                      <span>Filter scam &amp; phishing links</span>
                    </label>
                    <label className="automod-check-row">
                      <input
                        type="checkbox"
                        checked={personalAutoMod.filterSpam}
                        onChange={(e) =>
                          onUpdatePersonalAutoMod({
                            ...personalAutoMod,
                            filterSpam: e.target.checked,
                          })
                        }
                      />
                      <span>Filter spam, shouting &amp; link floods</span>
                    </label>
                    <label className="automod-check-row">
                      <input
                        type="checkbox"
                        checked={personalAutoMod.filterSensitiveInfo}
                        onChange={(e) =>
                          onUpdatePersonalAutoMod({
                            ...personalAutoMod,
                            filterSensitiveInfo: e.target.checked,
                          })
                        }
                      />
                      <span>Guard against accidental SSN / card numbers</span>
                    </label>
                    <label className="automod-check-row">
                      <input
                        type="checkbox"
                        checked={personalAutoMod.contextEscalation}
                        onChange={(e) =>
                          onUpdatePersonalAutoMod({
                            ...personalAutoMod,
                            contextEscalation: e.target.checked,
                          })
                        }
                      />
                      <span>Context check (rapid floods, repeats &amp; heated escalation)</span>
                    </label>
                  </div>

                  <div style={{ marginTop: 8 }}>
                    <label className="field-label" htmlFor="personal-automod-terms">
                      Custom blocked words (comma-separated)
                    </label>
                    <input
                      id="personal-automod-terms"
                      className="field-input"
                      placeholder="e.g. spoiler, promo, crypto"
                      value={customTermsInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCustomTermsInput(val);
                        const parsed = val
                          .split(',')
                          .map((w) => w.trim().toLowerCase())
                          .filter((w) => w.length >= 2 && w.length <= 40)
                          .slice(0, 30);
                        onUpdatePersonalAutoMod({
                          ...personalAutoMod,
                          blockedTerms: Array.from(new Set(parsed)),
                        });
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="fingerprint-box">
              <div className="settings-row-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <BellOff size={14} color="var(--brand)" /> Muted Friends ({mutes.length})
              </div>
              <div className="settings-row-sub" style={{ marginBottom: 8 }}>
                Mute a friend from Chat alerts, Video Calls, or All notifications.
              </div>
              {mutes.length === 0 ? (
                <div className="empty-group-hint" style={{ paddingLeft: 0 }}>
                  No muted friends.
                </div>
              ) : (
                <div className="directory-list">
                  {mutes.map((entry) => {
                    const currentScope = getMuteScope(entry);
                    return (
                      <div key={entry.id} className="directory-row" style={{ flexWrap: 'wrap' }}>
                        <span className="item-title">{entry.targetName}</span>
                        <div className="mute-scope-chips">
                          {(
                            [
                              { id: 'chat', label: 'Chat' },
                              { id: 'webcam', label: 'Video' },
                              { id: 'all', label: 'All' },
                              { id: null, label: 'Unmute' },
                            ] as { id: MuteScope | null; label: string }[]
                          ).map((opt) => (
                            <button
                              key={opt.label}
                              type="button"
                              className={`mute-chip ${currentScope === opt.id ? 'active' : ''}`}
                              onClick={() =>
                                void onSetMuteScope(entry.targetUid, entry.targetName, opt.id)
                              }
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="fingerprint-box">
              <div className="settings-row-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Ban size={14} color="var(--buzz)" /> Blocked Users ({blocks.length})
              </div>
              <div className="settings-row-sub" style={{ marginBottom: 8 }}>
                Blocked users cannot send you friend requests, view your profile/status, DM you, or
                push notifications to your devices.
              </div>
              {blocks.length === 0 ? (
                <div className="empty-group-hint" style={{ paddingLeft: 0 }}>
                  No blocked users.
                </div>
              ) : (
                <div className="directory-list">
                  {blocks.map((entry) => (
                    <div key={entry.id} className="directory-row">
                      <span className="item-title">{entry.targetName}</span>
                      <button
                        type="button"
                        className="ghost-btn"
                        onClick={() => onUnblockUser(entry.targetUid)}
                      >
                        Unblock
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="modal-actions">
              <button type="button" className="primary-btn" onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        )}

        {/* ADVANCED TAB: Developer / Custom Server & GitHub App Updates */}
        {tab === 'advanced' && (
          <div className="settings-panel">
            <div className="fingerprint-box">
              <div className="settings-row-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Server size={15} color="var(--brand-purple)" /> Server Connection
              </div>
              <div className="settings-row-sub" style={{ marginBottom: 10 }}>
                Choose which server YaPoo! Messenger connects to. Most people should stay on the
                Official Server.
              </div>

              <div className="server-mode-grid" role="radiogroup" aria-label="Server mode">
                {(
                  [
                    { id: 'official', title: 'Official Server', sub: 'Default & recommended' },
                    { id: 'developer', title: 'Developer Server', sub: 'Local / staging test build' },
                    { id: 'custom', title: 'Custom Server', sub: 'Your own Docker host' },
                  ] as { id: ServerMode; title: string; sub: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={serverMode === opt.id}
                    className={`server-mode-card ${serverMode === opt.id ? 'active' : ''}`}
                    onClick={() => {
                      setServerMode(opt.id);
                      setServerMsg(null);
                      setAckCustomRisk(false);
                    }}
                  >
                    <span className="server-mode-title">{opt.title}</span>
                    <span className="server-mode-sub">{opt.sub}</span>
                  </button>
                ))}
              </div>

              {serverMode === 'developer' && (
                <div style={{ marginTop: 10 }}>
                  <label className="field-label" htmlFor="dev-server-url-input">
                    Developer Server Address
                  </label>
                  <input
                    id="dev-server-url-input"
                    type="url"
                    className="modal-input"
                    placeholder="http://10.0.2.2:8080 or https://dev.example.com"
                    value={devServerUrl}
                    onChange={(e) => {
                      setDevServerUrl(e.target.value);
                      setServerMsg(null);
                    }}
                  />
                </div>
              )}

              {serverMode === 'custom' && (
                <div style={{ marginTop: 10 }}>
                  <label className="field-label" htmlFor="custom-server-url-input">
                    Custom Server Address
                  </label>
                  <input
                    id="custom-server-url-input"
                    type="url"
                    className="modal-input"
                    placeholder="https://chat.yourdomain.com"
                    value={customServerUrl}
                    onChange={(e) => {
                      setCustomServerUrl(e.target.value);
                      setServerMsg(null);
                    }}
                  />
                </div>
              )}

              {serverMode !== 'official' && (
                <div className="danger-warning-box" role="alert">
                  <div className="danger-warning-head">
                    <AlertTriangle size={16} />
                    <strong>Warning: Switching servers can stop the app from running</strong>
                  </div>
                  <p>
                    Connecting to a {serverMode === 'developer' ? 'Developer' : 'Custom'} server can
                    sign you out, disable Google Sign-In or notifications, or stop YaPoo! Messenger
                    from loading if that server is offline or misconfigured. Only use a server you
                    personally run or trust.
                  </p>
                  <label className="danger-ack-label">
                    <input
                      type="checkbox"
                      checked={ackCustomRisk}
                      onChange={(e) => setAckCustomRisk(e.target.checked)}
                    />
                    <span>I understand this may stop the app from running and want to switch.</span>
                  </label>
                </div>
              )}

              {serverMsg && (
                <div
                  className={`settings-status-banner ${serverMsg.type === 'ok' ? 'ok' : 'err'}`}
                  style={{ marginTop: 8 }}
                >
                  {serverMsg.text}
                </div>
              )}

              <div className="server-actions-row">
                <button
                  type="button"
                  className="primary-btn"
                  disabled={serverMode !== 'official' && !ackCustomRisk}
                  onClick={() => {
                    const res = applyServerConfig(serverMode, customServerUrl, devServerUrl);
                    if (!res.ok) {
                      setServerMsg({ type: 'err', text: res.error || 'Invalid server address.' });
                    } else {
                      setServerMsg({
                        type: 'ok',
                        text:
                          serverMode === 'official'
                            ? 'Connected to the Official Server.'
                            : 'Switching server now...',
                      });
                    }
                  }}
                >
                  {serverMode === 'official' ? 'Use Official Server' : 'Apply & Connect'}
                </button>
                {(initialServerCfg.mode !== 'official' ||
                  initialServerCfg.activeUrl !== OFFICIAL_SERVER_URL) && (
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={() => {
                      setServerMode('official');
                      resetServerToOfficial();
                    }}
                  >
                    <RotateCcw size={13} /> Reset to Official
                  </button>
                )}
              </div>
            </div>

            <div className="fingerprint-box">
              <div className="settings-row-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Download size={15} color="var(--brand-purple)" /> App Updates (GitHub)
              </div>
              <div className="settings-row-sub" style={{ marginBottom: 10 }}>
                {inAndroidApp && installedAndroid
                  ? `Installed Android App: v${installedAndroid.versionName} (build ${installedAndroid.versionCode})`
                  : 'Pull the latest YaPoo! Messenger release directly from GitHub.'}
              </div>

              <div className="update-meta-row">
                <span>
                  Latest GitHub Release:{' '}
                  <strong>{latestRelease?.tagName || 'Not checked yet'}</strong>
                </span>
                <button
                  type="button"
                  className="ghost-btn"
                  disabled={checkingUpdates}
                  onClick={async () => {
                    setCheckingUpdates(true);
                    setUpdateCheckMsg(null);
                    try {
                      const rel = await onCheckAppUpdates();
                      if (!rel) {
                        setUpdateCheckMsg('Could not reach GitHub right now. Try again in a moment.');
                      } else if (
                        inAndroidApp &&
                        installedAndroid &&
                        isNewerVersion(installedAndroid.versionName, rel.version)
                      ) {
                        setUpdateCheckMsg(`New Android build ${rel.tagName} is ready to install!`);
                      } else if (webUpdateAvailable) {
                        setUpdateCheckMsg('A new app update is ready to apply.');
                      } else {
                        setUpdateCheckMsg(`You are up to date (${rel.tagName}).`);
                      }
                    } finally {
                      setCheckingUpdates(false);
                    }
                  }}
                >
                  <RefreshCw size={13} className={checkingUpdates ? 'spin-icon' : ''} />{' '}
                  {checkingUpdates ? 'Checking...' : 'Check for Updates'}
                </button>
              </div>

              {updateCheckMsg && (
                <div className="settings-status-banner ok" style={{ marginTop: 8 }}>
                  {updateCheckMsg}
                </div>
              )}

              {nativeUpdateProgress.state !== 'idle' && (
                <div className="native-update-progress-box">
                  <div className="native-update-progress-text">{nativeUpdateProgress.message}</div>
                  {nativeUpdateProgress.state === 'downloading' && (
                    <div className="native-update-bar">
                      <div
                        className="native-update-bar-fill"
                        style={{ width: `${Math.max(4, nativeUpdateProgress.percent)}%` }}
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="server-actions-row" style={{ marginTop: 10 }}>
                {hasNewerAndroidApk && latestRelease && (
                  <button
                    type="button"
                    className="primary-btn"
                    disabled={nativeUpdateProgress.state === 'downloading'}
                    onClick={onInstallAppUpdate}
                  >
                    <Download size={14} /> Update App to {latestRelease.tagName}
                  </button>
                )}
                {!inAndroidApp && webUpdateAvailable && (
                  <button type="button" className="primary-btn" onClick={onApplyWebUpdate}>
                    <RefreshCw size={14} /> Apply Latest Web Update
                  </button>
                )}
                {!inAndroidApp && (
                  <a
                    href={latestRelease?.apkUrl || GITHUB_RELEASES_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="ghost-btn"
                    style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                  >
                    <Smartphone size={14} /> Download Android APK
                    {latestRelease?.tagName ? ` (${latestRelease.tagName})` : ''}
                  </a>
                )}
              </div>
            </div>

            <div className="modal-actions">
              <button type="button" className="primary-btn" onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
