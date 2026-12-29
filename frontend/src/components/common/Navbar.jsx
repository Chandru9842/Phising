import React, { useState, useEffect } from 'react';
import {
  Shield,
  Menu,
  X,
  Moon,
  Sun,
  RefreshCw
} from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import LanguageSelector from './LanguageSelector';

const TAB_KEY_MAP = {
  dashboard: 'nav.overview',
  url_scan: 'nav.urlScanner',
  sms_scan: 'nav.smsScanner',
  screenshot: 'nav.screenshotScanner',
  history: 'nav.scanHistory',
  privacy: 'nav.privacy',
};

const THEME_STORAGE_KEY = 'phishshield_theme';

function getInitialDarkMode() {
  if (typeof window === 'undefined') return false;
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  } catch {
    return false;
  }
}

export default function Navbar({
  health,
  isChecking,
  isWakingUp = false,
  wakeRetryStatus = null,
  activeTab = 'dashboard',
  isSidebarOpen,
  onToggleSidebar,
  onNavigateHome
}) {
  const { t } = useTranslation();
  const isHealthy = health?.status === 'ok' || health?.status === 'healthy';
  const [isDark, setIsDark] = useState(getInitialDarkMode);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', isDark);
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [isDark]);

  return (
    <header className="sticky top-0 z-50 bg-surface border-b border-line px-3 sm:px-4 lg:px-6 h-14 flex items-center transition-colors">
      <div className="flex items-center justify-between gap-2 sm:gap-6 w-full min-w-0">
        {/* Brand & Active View Context */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label="Toggle Navigation Sidebar"
            aria-expanded={isSidebarOpen}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 -ml-1 rounded-md text-ink-secondary hover:text-ink-primary hover:bg-surface-muted transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {isSidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={onNavigateHome}
            className="flex items-center gap-2 shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            aria-label="PhishShield Home"
          >
            <div className="w-7 h-7 rounded-md bg-accent flex items-center justify-center text-white shrink-0">
              <Shield className="w-4 h-4 stroke-[2.2]" />
            </div>
            <span className="text-[15px] font-heading font-bold tracking-tight text-ink-primary whitespace-nowrap">
              PhishShield
            </span>
          </button>

          <span className="hidden lg:inline text-line-strong select-none" aria-hidden="true">
            /
          </span>
          <span className="hidden lg:inline text-sm text-ink-secondary font-medium truncate max-w-[240px]">
            {t(TAB_KEY_MAP[activeTab] || 'nav.overview', {}, 'Overview')}
          </span>
        </div>

        {/* Status & Controls */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {(isWakingUp || (isChecking && !isHealthy) || !isHealthy) && (
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-mono font-medium text-verdict-warnText whitespace-nowrap shrink-0">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              <span>
                {wakeRetryStatus?.attempt
                  ? `Connecting (${wakeRetryStatus.attempt}/${wakeRetryStatus.maxAttempts})`
                  : t('nav.engineDegraded', {}, 'Connecting...')}
              </span>
            </span>
          )}

          {isHealthy && !isWakingUp && (
            <span className="hidden sm:inline text-xs font-mono font-medium text-verdict-safeText whitespace-nowrap shrink-0">
              {t('nav.engineOnline', {}, 'Service operational')}
            </span>
          )}

          <span className="hidden sm:inline h-4 w-px bg-line" aria-hidden="true" />

          <button
            type="button"
            onClick={() => setIsDark((prev) => !prev)}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex items-center justify-center w-9 h-9 sm:w-8 sm:h-8 rounded-md border border-line bg-surface hover:bg-surface-muted text-ink-secondary hover:text-ink-primary transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {isDark ? (
              <Sun className="w-4 h-4 text-verdict-warn" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
          </button>

          <LanguageSelector />
        </div>
      </div>
    </header>
  );
}
