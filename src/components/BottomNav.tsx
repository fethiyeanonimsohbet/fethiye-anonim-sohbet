import React from 'react';
import { MessageCircle, Compass, Users, User, Settings, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export type TabType =
  | 'chats'
  | 'discover'
  | 'following'
  | 'profile'
  | 'settings'
  | 'admin'
  | 'announcements';

interface BottomNavProps {
  currentTab: TabType;
  onTabChange: (tab: TabType) => void;
  unreadCount?: number;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  currentTab,
  onTabChange,
  unreadCount = 0,
}) => {
  const { isAdmin } = useAuth();

  const tabs: {
    id: TabType;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'chats', label: 'Sohbetler', icon: MessageCircle },
    { id: 'discover', label: 'Keşfet & Ara', icon: Compass },
    { id: 'following', label: 'Takip Edilenler', icon: Users },
    { id: 'profile', label: 'Profil', icon: User },
    { id: 'settings', label: 'Ayarlar', icon: Settings },
  ];

  if (isAdmin) {
    tabs.push({ id: 'admin', label: 'Yönetici', icon: ShieldAlert });
  }

  return (
    <div
      data-bottom-nav="true"
      className="px-2 pb-1.5 pt-1 flex-shrink-0 z-30 select-none bg-transparent"
    >
      <nav className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-white/80 dark:border-slate-800 rounded-[26px] px-1.5 py-1.5 shadow-[0_-4px_24px_rgba(8,51,68,0.12)] dark:shadow-none flex items-center justify-between gap-0.5">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = currentTab === tab.id;

          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`flex flex-col items-center justify-center flex-1 min-w-0 py-1.5 px-1 rounded-[20px] relative transition-all cursor-pointer ${
                isActive
                  ? 'bg-gradient-to-br from-teal-400 via-teal-600 to-sky-900 text-white shadow-md shadow-teal-700/25 font-bold'
                  : 'text-slate-800 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-slate-800/80 font-semibold'
              }`}
            >
              <div className="relative">
                <Icon
                  className={`w-[19px] h-[19px] transition-transform ${
                    isActive ? 'scale-105' : ''
                  }`}
                />
                {tab.id === 'chats' && unreadCount > 0 && (
                  <span
                    className={`absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 text-[9px] font-extrabold rounded-full flex items-center justify-center border ${
                      isActive
                        ? 'bg-white text-teal-700 border-teal-600'
                        : 'bg-emerald-600 text-white border-white dark:border-slate-900'
                    }`}
                  >
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </div>
              <span
                className={`mt-0.5 text-center leading-[1.12] tracking-tight max-w-full ${
                  isAdmin ? 'text-[9.5px] sm:text-[10.5px] whitespace-normal' : 'text-[10px] sm:text-[11px] truncate'
                }`}
              >
                {tab.label}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
