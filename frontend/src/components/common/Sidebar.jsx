import React from 'react';
import {
  LayoutDashboard,
  Globe,
  MessageSquare,
  History,
  ShieldCheck,
  Camera,
  Lock,
  FileText
} from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';

export default function Sidebar({
  activeTab,
  setActiveTab,
  isOpen = false,
  onCloseMobile,
  bankCount = 127
}) {
  const { t } = useTranslation();

  const primaryNavItems = [
    {
      id: 'dashboard',
      label: t('nav.overview', {}, 'Overview'),
      icon: LayoutDashboard,
    },
    {
      id: 'url_scan',
      label: t('nav.urlScanner', {}, 'URL Scanner'),
      icon: Globe,
    },
    {
      id: 'sms_scan',
      label: t('nav.smsScanner', {}, 'SMS Scanner'),
      icon: MessageSquare,
    },
    {
      id: 'screenshot',
      label: t('nav.screenshotScanner', {}, 'Screenshot Threat Scanner'),
      icon: Camera,
    },
    {
      id: 'history',
      label: t('nav.scanHistory', {}, 'Scan History'),
      icon: History,
    },
  ];

  const handleSelect = (id) => {
    setActiveTab(id);
    if (onCloseMobile) {
      onCloseMobile();
    }
  };

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 md:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed md:sticky top-0 h-screen inset-y-0 left-0 z-40 w-64 bg-white border-r border-[#E2E8F0] flex flex-col justify-between py-5 px-3 shrink-0 overflow-y-auto transition-transform duration-150 ease-in-out md:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <nav className="space-y-1" aria-label="Primary Navigation">
          {primaryNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id || (item.id === 'dashboard' && !activeTab);

            return (
              <button
                key={item.id}
                onClick={() => handleSelect(item.id)}
                className={`w-full flex items-center space-x-2.5 px-3 py-2.5 rounded-md text-[13.5px] font-medium transition-colors duration-100 group text-left ${
                  isActive
                    ? 'bg-[#EFF6FF] text-[#1D4ED8] font-semibold border-l-2 border-[#1D4ED8] rounded-l-none'
                    : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC]'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 transition-colors ${
                    isActive ? 'text-[#1D4ED8]' : 'text-[#64748B] group-hover:text-[#0F172A]'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-3 pt-4 border-t border-[#E2E8F0]">
          {/* Privacy & Disclaimer Link */}
          <button
            type="button"
            onClick={() => handleSelect('privacy')}
            className={`w-full flex items-center space-x-2 px-3 py-2 rounded-md text-xs font-medium transition-colors ${
              activeTab === 'privacy'
                ? 'bg-[#EFF6FF] text-[#1D4ED8] font-semibold'
                : 'text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8FAFC]'
            }`}
          >
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span>Privacy & Disclaimer</span>
          </button>

          {/* Bottom Callout: Dynamic Bank Count */}
          <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] space-y-1.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-1.5">
                <ShieldCheck className="w-4 h-4 text-[#065F46]" />
                <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[#0F172A]">
                  {t('nav.zeroTrustActive', {}, 'Zero-Trust Active')}
                </span>
              </div>
              <Lock className="w-3.5 h-3.5 text-[#065F46]" />
            </div>
            <p className="text-xs text-[#475569] leading-snug">
              {`Strict domain validation against ${bankCount} official RBI-listed banking institutions.`}
            </p>
          </div>
        </div>
      </aside>
    </>
  );
}
