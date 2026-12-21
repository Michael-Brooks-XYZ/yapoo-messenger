import { Hash, MessageCircle, User, Users } from 'lucide-react';
import type { MobileTab } from '../types';

interface MobileNavProps {
  activeTab: MobileTab;
  totalUnread: number;
  onSelectTab: (tab: MobileTab) => void;
}

export function MobileNav({ activeTab, totalUnread, onSelectTab }: MobileNavProps) {
  return (
    <nav className="mobile-nav" aria-label="Mobile Navigation">
      <button
        type="button"
        className={`mobile-nav-btn ${activeTab === 'chats' ? 'active' : ''}`}
        onClick={() => onSelectTab('chats')}
        id="mobile-nav-chats"
      >
        <MessageCircle size={20} />
        <span>Chats{totalUnread > 0 ? ` (${totalUnread})` : ''}</span>
      </button>
      <button
        type="button"
        className={`mobile-nav-btn ${activeTab === 'buddies' ? 'active' : ''}`}
        onClick={() => onSelectTab('buddies')}
        id="mobile-nav-buddies"
      >
        <Users size={20} />
        <span>Buddies</span>
      </button>
      <button
        type="button"
        className={`mobile-nav-btn ${activeTab === 'rooms' ? 'active' : ''}`}
        onClick={() => onSelectTab('rooms')}
        id="mobile-nav-rooms"
      >
        <Hash size={20} />
        <span>Rooms</span>
      </button>
      <button
        type="button"
        className={`mobile-nav-btn ${activeTab === 'profile' ? 'active' : ''}`}
        onClick={() => onSelectTab('profile')}
        id="mobile-nav-profile"
      >
        <User size={20} />
        <span>Me</span>
      </button>
    </nav>
  );
}
