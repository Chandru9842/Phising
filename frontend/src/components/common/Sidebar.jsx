import React from 'react';
import {
  LayoutDashboard,
  Globe,
  MessageSquare,
  History,
  Camera,
  FileText,
  Scale,
  RotateCcw,
  Mail
} from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';

export default function Sidebar({
  activeTab,
  setActiveTab,
  legalSection = 'privacy',
  onOpenLegal,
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

  const legalLinks = [
    { id: 'privacy', label: 'Privacy & Disclaimer', icon: FileText },
    { id: 'terms', label: 'Terms', icon: Scale },
    { id: 'refund', label: 'Refund Policy', icon: RotateCcw },
    { id: 'contact', label: 'Contact', icon: Mail },
  ];

  const handleSelect = (id) => {
    setActiveTab(id);
    if (onCloseMobile) {
      onCloseMobile();
    }
  };

  const handleLegalSelect = (sectionId) => {
    if (onOpenLegal) {
      onOpenLegal(sectionId);
    } else {
      setActiveTab('privacy');
    }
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
        className={`fixed inset-y-0 left-0 h-screen md:sticky md:top-14 md:h-[calc(100vh-3.5rem)] z-40 w-60 bg-surface border-r border-line flex flex-col justify-between py-5 px-3 shrink-0 overflow-y-auto transition-transform duration-150 ease-out md:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <nav className="space-y-0.5" aria-label="Primary Navigation">
          {primaryNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id || (item.id === 'dashboard' && !activeTab);

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-sm transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  isActive
                    ? 'bg-accent-subtle text-accent font-semibold'
                    : 'text-ink-secondary font-medium hover:text-ink-primary hover:bg-surface-muted'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-accent' : 'text-ink-muted'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-3 pt-4 border-t border-line shrink-0">
          <div className="space-y-0.5">
            {legalLinks.map((link) => {
              const Icon = link.icon;
              const isActive = activeTab === 'privacy' && legalSection === link.id;
              return (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => handleLegalSelect(link.id)}
                  className={`w-full flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    isActive
                      ? 'bg-accent-subtle text-accent font-semibold'
                      : 'text-ink-muted hover:text-ink-primary hover:bg-surface-muted'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{link.label}</span>
                </button>
              );
            })}
          </div>

          <p className="px-3 text-xs text-ink-muted leading-snug">
            {`${bankCount} RBI-listed banks covered`}
          </p>
        </div>
      </aside>
    </>
  );
}
