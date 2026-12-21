import { useRef, useState } from 'react';
import {
  Ban,
  BellOff,
  BellRing,
  Check,
  Copy,
  Download,
  Lock,
  Music,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserX,
  Volume2,
  VolumeX,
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
import { PQ_ALGORITHM, type StoredDeviceIdentity } from '../crypto/pqe2ee';
import type { BlockEntry, MuteEntry } from '../types';

export type SettingsTab = 'sounds' | 'motion' | 'security' | 'privacy';

interface SettingsModalProps {
  initialTab?: SettingsTab;
  soundSettings: SoundSettings;
  customMp3s: CustomMp3Sound[];
  animationsEnabled: boolean;
  deviceIdentity: StoredDeviceIdentity | null;
  mutes: MuteEntry[];
  blocks: BlockEntry[];
  partnerSecurity?: {
    displayName: string;
    fingerprint: string | null;
    verified?: boolean;
    algorithm: string;
  } | null;
  onUpdateSoundSettings: (next: SoundSettings) => void;
  onUploadMp3: (file: File) => Promise<CustomMp3Sound>;
  onDeleteMp3: (id: string) => Promise<void>;
  onToggleAnimations: (enabled: boolean) => void;
  onTestBuzz: () => void;
  onExportKeyBackup: () => void;
  onImportKeyBackup: (jsonText: string) => Promise<void>;
  onRotateKeys: () => Promise<void>;
  onUnmuteUser: (targetUid: string) => Promise<void>;
  onUnblockUser: (targetUid: string) => Promise<void>;
  onClose: () => void;
}

export function SettingsModal({
  initialTab = 'sounds',
  soundSettings,
  customMp3s,
  animationsEnabled,
  deviceIdentity,
  mutes,
  blocks,
  partnerSecurity,
  onUpdateSoundSettings,
  onUploadMp3,
  onDeleteMp3,
  onToggleAnimations,
  onTestBuzz,
  onExportKeyBackup,
  onImportKeyBackup,
  onRotateKeys,
  onUnmuteUser,
  onUnblockUser,
  onClose,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [copiedFp, setCopiedFp] = useState(false);
  const [securityMsg, setSecurityMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [mp3Msg, setMp3Msg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [uploadingMp3, setUploadingMp3] = useState(false);
  const [rotating, setRotating] = useState(false);
  const keyFileInputRef = useRef<HTMLInputElement | null>(null);
  const mp3FileInputRef = useRef<HTMLInputElement | null>(null);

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
      setSecurityMsg({ type: 'ok', text: 'Post-quantum device keypair restored and synced!' });
    } catch (err) {
      setSecurityMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to import key backup.',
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
        text: 'Generated a fresh ML-KEM-768 + ECDH P-256 identity keypair for this device.',
      });
    } catch (err) {
      setSecurityMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Key rotation failed.',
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
          <h3 className="modal-title">Messenger Settings</h3>
          <button type="button" className="im-tab-close" onClick={onClose} aria-label="Close settings">
            <X size={16} />
          </button>
        </div>

        {/* Settings Sub-Tabs */}
        <div className="settings-tabs" role="tablist">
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
            <ShieldCheck size={14} /> PQ E2EE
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
                  Test BUZZ!! Sound &amp; Screen Shake
                </div>
                <div className="settings-row-sub">
                  Preview your selected buzzer audio with full-screen shake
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

        {/* MOTION / ANIMATIONS TAB */}
        {tab === 'motion' && (
          <div className="settings-panel">
            <div className="settings-card-row">
              <div>
                <div className="settings-row-title">Enable UI Animations &amp; Screen Shake</div>
                <div className="settings-row-sub">
                  Controls message pop-ins, emoticon bounces, status orb ripples, modal springs, and BUZZ!! screen shake.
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
                <span>{animationsEnabled ? 'On' : 'Disabled'}</span>
              </button>
            </div>

            <div className="motion-preview-box">
              <div className="settings-row-title">Animation Status</div>
              <p className="settings-row-sub" style={{ margin: '4px 0 12px', lineHeight: 1.5 }}>
                {animationsEnabled
                  ? 'Action animations are active: new messages pop in, emoticons bounce, status orbs pulse, and incoming BUZZ!! alerts shake the whole screen.'
                  : 'Reduced motion mode is active: all screen shakes, pop-ins, and transitions are disabled for a calm static interface.'}
              </p>
              <button
                type="button"
                className="buzz-btn"
                onClick={onTestBuzz}
                id="motion-test-buzz-btn"
              >
                <BellRing size={14} /> Preview BUZZ!! Alert
              </button>
            </div>

            <div className="modal-actions">
              <button type="button" className="primary-btn" onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        )}

        {/* POST-QUANTUM E2EE SECURITY TAB */}
        {tab === 'security' && (
          <div className="settings-panel">
            <div className="pq-status-card">
              <div className="pq-badge-row">
                <span className="pq-pill">
                  <Lock size={12} /> Hybrid Post-Quantum E2EE Active
                </span>
              </div>
              <p className="settings-row-sub" style={{ margin: '8px 0 0', lineHeight: 1.5 }}>
                Messages are encrypted on your device before transmission using{' '}
                <strong>ML-KEM-768</strong> (NIST FIPS 203 post-quantum key encapsulation) combined
                with <strong>ECDH P-256</strong> and <strong>AES-256-GCM</strong>. Your private keys
                never leave this device.
              </p>
              <div className="pq-alg-line">{PQ_ALGORITHM}</div>
            </div>

            {deviceIdentity ? (
              <>
                <div className="fingerprint-box">
                  <div className="field-label">
                    Your Device Safety Fingerprint (v{deviceIdentity.keyVersion})
                  </div>
                  <div className="fingerprint-row">
                    <code className="fingerprint-code">{deviceIdentity.keyFingerprint}</code>
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={handleCopyFingerprint}
                      title="Copy safety fingerprint"
                    >
                      {copiedFp ? <Check size={13} /> : <Copy size={13} />}
                      {copiedFp ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>

                {partnerSecurity && (
                  <div className="fingerprint-box">
                    <div className="field-label">
                      {partnerSecurity.displayName}&apos;s Safety Fingerprint{' '}
                      {partnerSecurity.verified ? '· Verified at Friend Acceptance' : ''}
                    </div>
                    <div className="fingerprint-row">
                      <code className="fingerprint-code">
                        {partnerSecurity.fingerprint || 'Waiting for friend key'}
                      </code>
                    </div>
                  </div>
                )}

                <div className="settings-row-sub" style={{ lineHeight: 1.45 }}>
                  Back up your local device keypair if you want to decrypt past messages on another
                  browser, phone, or self-hosted Docker instance.
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button type="button" className="ghost-btn" onClick={onExportKeyBackup}>
                    <Download size={14} /> Export Key Backup
                  </button>
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={() => keyFileInputRef.current?.click()}
                  >
                    <Upload size={14} /> Import Key Backup
                  </button>
                  <button
                    type="button"
                    className="ghost-btn"
                    disabled={rotating}
                    onClick={handleRotate}
                  >
                    <RotateCcw size={14} /> {rotating ? 'Rotating...' : 'Rotate Keys'}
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

            <div className="modal-actions">
              <button type="button" className="primary-btn" onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        )}

        {/* PRIVACY / MUTED & BLOCKED TAB */}
        {tab === 'privacy' && (
          <div className="settings-panel">
            <div className="fingerprint-box">
              <div className="settings-row-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <BellOff size={14} color="var(--brand)" /> Muted Users ({mutes.length})
              </div>
              <div className="settings-row-sub" style={{ marginBottom: 8 }}>
                Muted users will not trigger message chimes, custom MP3s, or BUZZ!! screen shakes.
              </div>
              {mutes.length === 0 ? (
                <div className="empty-group-hint" style={{ paddingLeft: 0 }}>
                  No muted users.
                </div>
              ) : (
                <div className="directory-list">
                  {mutes.map((entry) => (
                    <div key={entry.id} className="directory-row">
                      <span className="item-title">{entry.targetName}</span>
                      <button
                        type="button"
                        className="ghost-btn"
                        onClick={() => onUnmuteUser(entry.targetUid)}
                      >
                        Unmute
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="fingerprint-box">
              <div className="settings-row-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Ban size={14} color="var(--buzz)" /> Blocked Users ({blocks.length})
              </div>
              <div className="settings-row-sub" style={{ marginBottom: 8 }}>
                Blocked users cannot send you friend requests, view your profile/status, DM you, or
                appear in your rooms.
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
      </div>
    </div>
  );
}
