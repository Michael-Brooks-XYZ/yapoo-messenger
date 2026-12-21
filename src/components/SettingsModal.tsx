import { useRef, useState } from 'react';
import {
  BellRing,
  Check,
  Copy,
  Download,
  Lock,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  DEFAULT_SOUND_SETTINGS,
  SOUND_ACTIONS_CATALOG,
  playPresetSound,
  type SoundAction,
  type SoundSettings,
} from '../sounds';
import { PQ_ALGORITHM, type StoredDeviceIdentity } from '../crypto/pqe2ee';

export type SettingsTab = 'sounds' | 'motion' | 'security';

interface SettingsModalProps {
  initialTab?: SettingsTab;
  soundSettings: SoundSettings;
  animationsEnabled: boolean;
  deviceIdentity: StoredDeviceIdentity | null;
  partnerSecurity?: {
    displayName: string;
    fingerprint: string | null;
    algorithm: string;
  } | null;
  onUpdateSoundSettings: (next: SoundSettings) => void;
  onToggleAnimations: (enabled: boolean) => void;
  onTestBuzz: () => void;
  onExportKeyBackup: () => void;
  onImportKeyBackup: (jsonText: string) => Promise<void>;
  onRotateKeys: () => Promise<void>;
  onClose: () => void;
}

export function SettingsModal({
  initialTab = 'sounds',
  soundSettings,
  animationsEnabled,
  deviceIdentity,
  partnerSecurity,
  onUpdateSoundSettings,
  onToggleAnimations,
  onTestBuzz,
  onExportKeyBackup,
  onImportKeyBackup,
  onRotateKeys,
  onClose,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [copiedFp, setCopiedFp] = useState(false);
  const [securityMsg, setSecurityMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [rotating, setRotating] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
      if (fileInputRef.current) fileInputRef.current.value = '';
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
            <Volume2 size={14} /> Sounds &amp; Buzz
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'motion'}
            className={`settings-tab-btn ${tab === 'motion' ? 'active' : ''}`}
            onClick={() => setTab('motion')}
            id="settings-tab-motion"
          >
            <Sparkles size={14} /> Animations
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'security'}
            className={`settings-tab-btn ${tab === 'security' ? 'active' : ''}`}
            onClick={() => setTab('security')}
            id="settings-tab-security"
          >
            <ShieldCheck size={14} /> PQ Encryption
          </button>
        </div>

        {/* SOUNDS TAB */}
        {tab === 'sounds' && (
          <div className="settings-panel">
            <div className="settings-card-row">
              <div>
                <div className="settings-row-title">Master Sound Effects</div>
                <div className="settings-row-sub">Enable chimes, action pops, and BUZZ!! audio</div>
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
                        {item.presets.map((preset) => (
                          <option key={preset.id} value={preset.id}>
                            {preset.label}
                          </option>
                        ))}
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
                  <div className="field-label">Your Device Safety Fingerprint (v{deviceIdentity.keyVersion})</div>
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
                      {partnerSecurity.displayName}&apos;s Safety Fingerprint
                    </div>
                    <div className="fingerprint-row">
                      <code className="fingerprint-code">
                        {partnerSecurity.fingerprint || 'Waiting for buddy to sign in'}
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
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload size={14} /> Import Key Backup
                  </button>
                  <button
                    type="button"
                    className="ghost-btn"
                    disabled={rotating}
                    onClick={handleRotate}
                    title="Generate a fresh ML-KEM-768 + ECDH keypair"
                  >
                    <RotateCcw size={14} /> {rotating ? 'Rotating...' : 'Rotate Keys'}
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json,.json"
                    style={{ display: 'none' }}
                    onChange={handleFileImport}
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
            ) : (
              <div className="empty-group-hint">
                Sign in with Google to generate your device&apos;s ML-KEM-768 post-quantum keypair.
              </div>
            )}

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
