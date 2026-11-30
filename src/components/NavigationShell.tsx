import React, { useState } from 'react';
import {
  AudioLines,
  AudioWaveform,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  FolderKanban,
  HelpCircle,
  Library,
  Mic2,
  Search,
  Settings,
  Sliders,
  SlidersHorizontal,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { NavTab } from '../types/studio';
import { TellTalkLogo } from './TellTalkLogo';
import { usePWAInstall } from '../lib/usePWAInstall';

interface NavigationShellProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenSearch: () => void;
  isOnline: boolean;
  justReconnected?: boolean;
  lowDataMode: boolean;
  children: React.ReactNode;
}

const DESKTOP_NAV_ITEMS: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'studio', label: 'Studio', icon: Sliders },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'scripts', label: 'Scripts', icon: FileText },
  { id: 'voice-lab', label: 'Voice Lab', icon: AudioWaveform },
  { id: 'voices', label: 'Voices', icon: Mic2 },
  { id: 'audio-lab', label: 'Audio Lab', icon: SlidersHorizontal },
  { id: 'library', label: 'Library & Exports', icon: Library },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'help', label: 'Help & Guide', icon: HelpCircle },
];

const MOBILE_NAV_ITEMS: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'studio', label: 'Studio', icon: Sliders },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'scripts', label: 'Scripts', icon: FileText },
  { id: 'voice-lab', label: 'Voice Lab', icon: AudioWaveform },
  { id: 'audio-lab', label: 'Audio Lab', icon: SlidersHorizontal },
  { id: 'library', label: 'Library', icon: Library },
];

function formatTabTitle(tab: NavTab): string {
  switch (tab) {
    case 'voice-lab':
      return 'Voice Lab';
    case 'audio-lab':
      return 'Audio Lab';
    case 'library':
      return 'Library & Exports';
    case 'help':
      return 'Help & About';
    default:
      return tab.charAt(0).toUpperCase() + tab.slice(1);
  }
}

export const NavigationShell: React.FC<NavigationShellProps> = ({
  activeTab,
  onSelectTab,
  onOpenSearch,
  isOnline,
  justReconnected = false,
  lowDataMode,
  children,
}) => {
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [showIOSInstallModal, setShowIOSInstallModal] = useState(false);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  return (
    <div className="min-h-screen bg-[#09090F] text-[#F5F3FF] flex flex-col lg:flex-row">
      {/* Desktop Collapsible Left Navigation Rail */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:justify-between lg:sticky lg:top-0 lg:h-screen lg:shrink-0 border-r border-white/[0.08] bg-[#11111B] transition-[width] duration-200 ${
          railCollapsed ? 'lg:w-[76px]' : 'lg:w-[236px]'
        }`}
      >
        <div>
          {/* Brand Header */}
          <div className="flex h-16 items-center justify-between px-4 border-b border-white/[0.06]">
            <button
              type="button"
              onClick={() => onSelectTab('studio')}
              className="flex items-center gap-3 min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A78BFA] rounded-lg"
            >
              <TellTalkLogo size={32} className="shrink-0" />
              {!railCollapsed && (
                <div className="min-w-0">
                  <span className="block font-display text-base font-bold tracking-tight text-[#F5F3FF] whitespace-nowrap">
                    TELL TALK
                  </span>
                  <span className="block text-[11px] text-[#9292A6] whitespace-nowrap">
                    Danimate Group
                  </span>
                </div>
              )}
            </button>
          </div>

          {/* Rail Nav Links */}
          <nav className="mt-4 px-3 space-y-1" aria-label="Studio navigation">
            {DESKTOP_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  title={railCollapsed ? item.label : undefined}
                  aria-current={isActive ? 'page' : undefined}
                  className={`group relative flex w-full min-h-[44px] items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A78BFA] ${
                    isActive
                      ? 'bg-[#191925] text-[#F5F3FF]'
                      : 'text-[#9292A6] hover:bg-[#191925]/60 hover:text-[#F5F3FF]'
                  }`}
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute right-2 h-1.5 w-1.5 rounded-full bg-[#67E8F9]"
                    />
                  )}
                  <Icon
                    className={`h-5 w-5 shrink-0 transition-colors ${
                      isActive ? 'text-[#A78BFA]' : 'text-[#9292A6] group-hover:text-[#F5F3FF]'
                    }`}
                  />
                  {!railCollapsed && <span>{item.label}</span>}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Rail Bottom Controls */}
        <div className="p-3 border-t border-white/[0.06] space-y-2">
          {!isInstalled && (isInstallable || isIOS) && (
            <button
              type="button"
              onClick={() => (isInstallable ? void install() : setShowIOSInstallModal(true))}
              className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#191925] border border-[#A78BFA]/30 px-3 py-2 text-xs font-medium text-[#E9D5FF] transition-colors hover:bg-[#A78BFA]/15"
            >
              <Download className="h-4 w-4 shrink-0 text-[#67E8F9]" />
              {!railCollapsed && <span className="whitespace-nowrap">Install App</span>}
            </button>
          )}

          <button
            type="button"
            onClick={() => setRailCollapsed((c) => !c)}
            aria-label={railCollapsed ? 'Expand navigation rail' : 'Collapse navigation rail'}
            className="flex w-full min-h-[40px] items-center justify-center gap-2 rounded-xl text-xs text-[#9292A6] hover:bg-[#191925] hover:text-[#F5F3FF] transition-colors"
          >
            {railCollapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <>
                <ChevronLeft className="h-4 w-4" />
                <span>Collapse rail</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact Top App Bar (48px mobile) */}
        <header className="sticky top-0 z-30 flex h-12 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#09090F]/90 backdrop-blur-md px-3 sm:px-4 lg:h-14 lg:px-8 pt-safe">
          <div className="flex items-center gap-2 lg:hidden min-w-0">
            <TellTalkLogo size={26} className="shrink-0" />
            <span className="font-display text-sm font-bold tracking-tight text-[#F5F3FF] whitespace-nowrap">
              TELL TALK
            </span>
          </div>

          <div className="hidden lg:flex items-center gap-2 text-sm text-[#9292A6]">
            <AudioLines className="h-4 w-4 text-[#A78BFA]" />
            <span className="font-medium text-[#F5F3FF]">{formatTabTitle(activeTab)}</span>
            {lowDataMode && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-xs text-[#67E8F9]">Low-Data Mode</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!isOnline && (
              <span
                role="status"
                className="inline-flex items-center gap-1 text-xs font-medium text-amber-300 mr-1"
              >
                <WifiOff className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Offline</span>
              </span>
            )}

            {isOnline && justReconnected && (
              <span
                role="status"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#67E8F9] mr-1"
              >
                <Wifi className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Back online</span>
              </span>
            )}

            <button
              type="button"
              onClick={onOpenSearch}
              aria-label="Global workspace search"
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-2 rounded-xl bg-[#11111B] border border-white/[0.08] px-2.5 lg:px-3.5 text-xs text-[#9292A6] hover:text-[#F5F3FF] hover:border-[#A78BFA]/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A78BFA]"
            >
              <Search className="h-4 w-4 text-[#A78BFA]" />
              <span className="hidden lg:inline whitespace-nowrap">Search workspace...</span>
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('help')}
              aria-label="Open Studio Help and Guide"
              aria-current={activeTab === 'help' ? 'page' : undefined}
              className={`lg:hidden flex h-10 w-10 items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A78BFA] ${
                activeTab === 'help'
                  ? 'bg-[#191925] border-[#67E8F9]/50 text-[#67E8F9]'
                  : 'bg-[#11111B] border-white/[0.08] text-[#9292A6] hover:text-[#F5F3FF]'
              }`}
            >
              <HelpCircle className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('settings')}
              aria-label="Open Studio Settings"
              aria-current={activeTab === 'settings' ? 'page' : undefined}
              className={`lg:hidden flex h-10 w-10 items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A78BFA] ${
                activeTab === 'settings'
                  ? 'bg-[#191925] border-[#A78BFA]/50 text-[#A78BFA]'
                  : 'bg-[#11111B] border-white/[0.08] text-[#9292A6] hover:text-[#F5F3FF]'
              }`}
            >
              <Settings className="h-4 w-4" />
            </button>

            {!isInstalled && (isInstallable || isIOS) && (
              <button
                type="button"
                onClick={() => (isInstallable ? void install() : setShowIOSInstallModal(true))}
                className="lg:hidden inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#191925] border border-[#A78BFA]/30 px-2.5 text-xs font-medium text-[#E9D5FF]"
              >
                <Download className="h-3.5 w-3.5 text-[#67E8F9]" />
                <span>Install</span>
              </button>
            )}
          </div>
        </header>

        {/* Scrollable Page Content (padded for mobile bottom nav) */}
        <main className="flex-1 px-4 pt-5 pb-24 sm:px-6 lg:px-10 lg:py-8">
          <div className="mx-auto w-full max-w-6xl">{children}</div>
        </main>
      </div>

      {/* Mobile Compact Bottom Navigation Bar (56px + safe area) */}
      <nav
        aria-label="Mobile studio navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-white/[0.08] bg-[#11111B]/95 backdrop-blur-md pb-safe"
      >
        <div className="grid grid-cols-6 h-14 items-center">
          {MOBILE_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className="relative flex h-full min-h-[44px] flex-col items-center justify-center gap-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#A78BFA]"
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 h-[2px] w-7 rounded-full bg-[#67E8F9]"
                  />
                )}
                <Icon
                  className={`h-5 w-5 transition-colors ${
                    isActive ? 'text-[#A78BFA]' : 'text-[#9292A6]'
                  }`}
                />
                <span
                  className={`text-[10px] font-medium tracking-tight whitespace-nowrap ${
                    isActive ? 'text-[#F5F3FF]' : 'text-[#9292A6]'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* iOS Safari Install Guide Modal */}
      {showIOSInstallModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#191925] border border-white/[0.1] p-5">
            <h2 id="ios-install-title" className="font-display text-lg font-semibold text-[#F5F3FF]">
              Install TELL TALK
            </h2>
            <p className="mt-2 text-sm text-[#9292A6] leading-relaxed">
              Tap the <strong className="text-[#F5F3FF]">Share</strong> button in your browser toolbar, then select{' '}
              <strong className="text-[#F5F3FF]">Add to Home Screen</strong> to launch TELL TALK in standalone studio mode.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSInstallModal(false)}
              className="mt-5 w-full min-h-[44px] rounded-xl bg-[#A78BFA] text-sm font-semibold text-[#09090F]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
