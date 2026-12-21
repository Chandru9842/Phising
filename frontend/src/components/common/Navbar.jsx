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

export default function Navbar({
  health,
  isChecking,
  isWakingUp = false,
  wakeRetryStatus = null,
  activeTab = 'dashboard',
  isSidebarOpen,
  onToggleSidebar
}) {
  const { t } = useTranslation();
  const isHealthy = health?.status === 'ok' || health?.status === 'healthy';
  const [isDark, setIsDark] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      return localStorage.getItem('phishshield_theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', isDark);
    }
    try {
      localStorage.setItem('phishshield_theme', isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [isDark]);

  return (
    <header className="sticky top-0 z-50 bg-white border-b border-[#E2E8F0] px-4 lg:px-6 h-14 flex items-center transition-colors">
      <div className="flex items-center justify-between gap-6 w-full">
        {/* Zone 1: Wordmark + Active Context */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label="Toggle Navigation Sidebar"
            className="md:hidden p-2 rounded-md text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC] transition-colors shrink-0"
          >
            {isSidebarOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-7 h-7 rounded-md bg-[#1D4ED8] flex items-center justify-center text-white shrink-0">
              <Shield className="w-4 h-4 stroke-[2.2]" />
            </div>
            <span className="text-[15px] font-heading font-bold tracking-tight text-[#0F172A] whitespace-nowrap">
              PhishShield
            </span>
          </div>

          <span className="hidden lg:inline text-[#CBD5E1] select-none" aria-hidden="true">
            /
          </span>
          <span className="hidden lg:inline text-sm text-[#475569] font-medium truncate max-w-[240px]">
            {t(TAB_KEY_MAP[activeTab] || 'nav.overview', {}, 'Overview')}
          </span>
        </div>

        {/* Zone 2: Quiet Status + Display Controls */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {(isWakingUp || (isChecking && !isHealthy) || !isHealthy) && (
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-[#92400E] whitespace-nowrap shrink-0">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              <span>
                {wakeRetryStatus?.attempt
                  ? `Connecting (${wakeRetryStatus.attempt}/${wakeRetryStatus.maxAttempts})`
                  : t('nav.engineDegraded', {}, 'Connecting...')}
              </span>
            </span>
          )}

          {isHealthy && !isWakingUp && (
            <span className="hidden sm:inline text-xs font-medium text-[#065F46] whitespace-nowrap shrink-0">
              {t('nav.engineOnline', {}, 'Service operational')}
            </span>
          )}

          <span className="hidden sm:inline h-4 w-px bg-[#E2E8F0]" aria-hidden="true" />

          <button
            type="button"
            onClick={() => setIsDark((prev) => !prev)}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="p-2 rounded-md text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC] transition-colors shrink-0"
          >
            {isDark ? (
              <Sun className="w-4 h-4 text-[#F59E0B]" />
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
