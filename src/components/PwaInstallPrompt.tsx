import { useState } from 'react';
import { Bell, Download, Monitor, Share, ShieldCheck, Smartphone, X } from 'lucide-react';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

const PWA_SNOOZE_KEY = 'yapoo_pwa_install_snooze_v1';
const PWA_DISMISS_FOREVER_KEY = 'yapoo_pwa_install_never_v1';

export function isPwaInstalled(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true;
  if (window.matchMedia && window.matchMedia('(display-mode: minimal-ui)').matches) return true;
  return false;
}

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

export function shouldAutoShowPwaPrompt(): boolean {
  if (isPwaInstalled()) return false;
  try {
    if (localStorage.getItem(PWA_DISMISS_FOREVER_KEY) === 'true') return false;
    const snoozeUntil = Number(localStorage.getItem(PWA_SNOOZE_KEY) || '0');
    if (snoozeUntil && Date.now() < snoozeUntil) return false;
  } catch {
    // ignore storage errors
  }
  return true;
}

export function snoozePwaPrompt(days = 7): void {
  try {
    localStorage.setItem(PWA_SNOOZE_KEY, String(Date.now() + days * 24 * 60 * 60 * 1000));
  } catch {
    // ignore
  }
}

export function dismissPwaPromptForever(): void {
  try {
    localStorage.setItem(PWA_DISMISS_FOREVER_KEY, 'true');
  } catch {
    // ignore
  }
}

interface PwaInstallPromptProps {
  deferredPrompt: BeforeInstallPromptEvent | null;
  onInstalled: () => void;
  onClose: () => void;
}

export function PwaInstallPrompt({
  deferredPrompt,
  onInstalled,
  onClose,
}: PwaInstallPromptProps) {
  const [installing, setInstalling] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const ios = isIosDevice();

  const handleInstallClick = async () => {
    if (!deferredPrompt || installing) return;
    setInstalling(true);
    setStatusMsg('');
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        onInstalled();
      } else {
        setStatusMsg('Install dismissed — you can install anytime from the top bar.');
      }
    } catch {
      setStatusMsg('Use your browser menu to install YaPoo! Messenger.');
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Install YaPoo Messenger App"
    >
      <div className="modal-card pwa-install-card">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <img
              src="/icon-192.png"
              alt="YaPoo! Messenger"
              style={{
                width: 40,
                height: 40,
                borderRadius: 11,
                border: '1px solid var(--border-strong)',
              }}
            />
            <div>
              <h3 className="modal-title">Install YaPoo! Messenger</h3>
              <div className="settings-row-sub">Desktop &amp; Mobile App Experience</div>
            </div>
          </div>
          <button
            type="button"
            className="im-tab-close"
            onClick={() => {
              snoozePwaPrompt(7);
              onClose();
            }}
            aria-label="Close install popup"
          >
            <X size={16} />
          </button>
        </div>

        <p style={{ margin: '0 0 12px', fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Install YaPoo! Messenger to your Home Screen or Desktop for an authentic standalone
          messenger window—no browser tabs required.
        </p>

        <div className="pwa-benefits-grid">
          <div className="pwa-benefit-item">
            <Bell size={15} color="var(--brand)" />
            <span>Lock-screen push alerts &amp; BUZZ!! vibration</span>
          </div>
          <div className="pwa-benefit-item">
            <Smartphone size={15} color="var(--brand)" />
            <span>Full-screen mobile &amp; desktop app window</span>
          </div>
          <div className="pwa-benefit-item">
            <ShieldCheck size={15} color="var(--secure)" />
            <span>Dedicated on-device post-quantum E2EE keys</span>
          </div>
        </div>

        {deferredPrompt ? (
          <div style={{ marginTop: 14 }}>
            <button
              type="button"
              className="primary-btn"
              style={{ width: '100%', padding: '11px 16px', fontSize: '0.88rem' }}
              onClick={handleInstallClick}
              disabled={installing}
              id="pwa-install-now-btn"
            >
              <Download size={16} />
              {installing ? 'Opening Install Prompt...' : 'Install YaPoo! App Now'}
            </button>
          </div>
        ) : ios ? (
          <div className="pwa-manual-box">
            <div className="settings-row-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Share size={14} color="var(--brand)" /> How to Install on iPhone / iPad
            </div>
            <ol className="pwa-steps-list">
              <li>
                Tap the <strong>Share</strong> button (<Share size={12} style={{ verticalAlign: '-2px' }} />) in Safari&apos;s toolbar.
              </li>
              <li>
                Scroll down and tap <strong>&ldquo;Add to Home Screen&rdquo;</strong>.
              </li>
              <li>
                Tap <strong>Add</strong> — then open YaPoo! from your Home Screen to enable lock-screen push notifications.
              </li>
            </ol>
          </div>
        ) : (
          <div className="pwa-manual-box">
            <div className="settings-row-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Monitor size={14} color="var(--brand)" /> Quick Browser Install
            </div>
            <p className="settings-row-sub" style={{ margin: '6px 0 0', lineHeight: 1.5 }}>
              Click the <strong>Install</strong> icon in your browser&apos;s address bar (Chrome /
              Edge / Brave) or open your browser menu and choose{' '}
              <strong>&ldquo;Install App&rdquo;</strong> /{' '}
              <strong>&ldquo;Add to Home Screen&rdquo;</strong>.
            </p>
          </div>
        )}

        {statusMsg && (
          <p style={{ margin: '10px 0 0', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            {statusMsg}
          </p>
        )}

        <div className="modal-actions" style={{ justifyContent: 'space-between', marginTop: 14 }}>
          <button
            type="button"
            className="ghost-btn"
            style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}
            onClick={() => {
              dismissPwaPromptForever();
              onClose();
            }}
            id="pwa-never-ask-btn"
          >
            Don&apos;t show again
          </button>
          <button
            type="button"
            className="ghost-btn"
            onClick={() => {
              snoozePwaPrompt(7);
              onClose();
            }}
            id="pwa-not-now-btn"
          >
            Not Now
          </button>
        </div>
      </div>
    </div>
  );
}
