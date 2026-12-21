import { useState } from 'react';
import { STATUS_META, type PresenceStatus } from '../types';

interface AvatarProps {
  name: string;
  photoURL?: string;
  status?: PresenceStatus;
  showStatus?: boolean;
  pulseStatus?: boolean;
  size?: 'md' | 'sm' | 'xs';
}

export function Avatar({
  name,
  photoURL,
  status,
  showStatus = false,
  pulseStatus = false,
  size = 'md',
}: AvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'Y';

  const sizeClass = size === 'md' ? 'avatar' : `avatar ${size}`;

  return (
    <span className="avatar-wrap">
      {photoURL && !imgFailed ? (
        <img
          src={photoURL}
          alt={name}
          className={sizeClass}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
        />
      ) : (
        <span className={sizeClass} aria-hidden="true">
          {initials}
        </span>
      )}
      {showStatus && status && (
        <span
          className={`status-dot ${pulseStatus ? 'pulsing' : ''}`}
          style={{ backgroundColor: STATUS_META[status].color }}
          title={STATUS_META[status].label}
        />
      )}
    </span>
  );
}
