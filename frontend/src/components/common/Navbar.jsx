import React from 'react';
import {
  Shield,
  Activity,
  Menu,
  X,
  ChevronRight,
  CheckCircle2,
  RefreshCw,
  AlertCircle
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

  return (
    <header className="sticky top-0 z-50 bg-white border-b border-[#E2E8F0] px-4 lg:px-6 py-2.5 transition-colors shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
      <div className="flex items-center justify-between gap-4">
        {/* Left Section: Mobile Toggle + Brand + Breadcrumbs */}
        <div className="flex items-center space-x-3 sm:space-x-4 min-w-0">
          {/* Mobile Sidebar Hamburger Toggle */}
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label="Toggle Navigation Sidebar"
            className="md:hidden p-1.5 rounded-md text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC] border border-[#E2E8F0] transition-colors"
          >
            {isSidebarOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>

          {/* Clean Enterprise Brand Mark */}
          <div className="flex items-center space-x-2.5 shrink-0">
            <div className="w-7 h-7 rounded-md bg-[#1D4ED8] flex items-center justify-center text-white shrink-0">
              <Shield className="w-4 h-4 stroke-[2.2]" />
            </div>

            <span className="text-sm font-heading font-bold tracking-tight text-[#0F172A]">
              PhishShield
            </span>
          </div>

          {/* Active View Label (Desktop) */}
          <div className="hidden lg:flex items-center pl-3 border-l border-[#E2E8F0] text-xs">
            <span className="text-[#475569] font-medium truncate max-w-[240px]">
              {t(TAB_KEY_MAP[activeTab] || 'nav.overview', {}, 'Overview')}
            </span>
          </div>
        </div>

        {/* Right Section: Language Selector + Real-time API Status */}
        <div className="flex items-center space-x-2 sm:space-x-3 shrink-0">
          {/* Global User-Selectable Multilingual Switcher */}
          <LanguageSelector />

          {/* Backend Engine Status Pill */}
          {isWakingUp || (isChecking && !isHealthy) ? (
            <div className="flex items-center space-x-1.5 bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] font-mono text-xs px-2.5 py-1 rounded-md">
              <RefreshCw className="w-3.5 h-3.5 text-[#D97706] animate-spin" />
              <span>
                {wakeRetryStatus?.attempt
                  ? `Waking up engine... (${wakeRetryStatus.attempt}/${wakeRetryStatus.maxAttempts})`
                  : t('nav.engineDegraded', {}, 'Waking up engine...')}
              </span>
            </div>
          ) : isHealthy ? (
            <div className="flex items-center space-x-1.5 bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] font-mono text-xs px-2.5 py-1 rounded-md">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#059669]" />
              <span>{t('nav.engineOnline', {}, 'Engine: Online')}</span>
            </div>
          ) : (
            <div className="flex items-center space-x-1.5 bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] font-mono text-xs px-2.5 py-1 rounded-md">
              <RefreshCw className="w-3.5 h-3.5 text-[#D97706] animate-spin" />
              <span>{t('nav.engineDegraded', {}, 'Waking up engine...')}</span>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
