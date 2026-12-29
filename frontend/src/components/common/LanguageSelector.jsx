import React, { useState, useRef, useEffect } from 'react';
import { Globe, Check, ChevronDown } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';

export default function LanguageSelector({ className = '' }) {
  const { language, setLanguage, languages, t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);

  const currentLanguage = languages.find((l) => l.code === language) || languages[0];

  // Close dropdown on outside click or escape key
  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleSelect = (code) => {
    setLanguage(code);
    setIsOpen(false);
  };

  return (
    <div className={`relative inline-block text-left ${className}`} ref={dropdownRef}>
      {/* Selector Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-label={`${currentLanguage.nativeName} - ${t('nav.selectLanguage', {}, 'Select Language')}`}
        className="flex items-center space-x-1.5 px-2.5 h-9 sm:h-8 rounded-md bg-surface hover:bg-surface-muted border border-line text-ink-primary hover:border-line-strong transition-colors text-xs font-medium whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <Globe className="w-3.5 h-3.5 text-ink-secondary shrink-0" />
        <span className="font-sans font-medium">{currentLanguage.nativeName}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-ink-muted transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {/* Popover Dropdown Menu */}
      {isOpen && (
        <div
          role="listbox"
          aria-label={t('nav.selectLanguage', {}, 'Select Language')}
          className="absolute right-0 mt-1.5 w-48 max-w-[calc(100vw-1.5rem)] rounded-md bg-surface border border-line-strong shadow-sm py-1 z-[100] animate-fadeIn focus:outline-none"
        >
          <div className="px-3 py-1.5 border-b border-line text-xs font-medium text-ink-muted">
            {t('nav.selectLanguage', {}, 'Language')}
          </div>
          {languages.map((lang) => {
            const isSelected = lang.code === language;
            return (
              <button
                key={lang.code}
                role="option"
                aria-selected={isSelected}
                type="button"
                onClick={() => handleSelect(lang.code)}
                className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between transition-colors ${
                  isSelected
                    ? 'bg-accent-subtle text-accent font-semibold'
                    : 'text-ink-primary hover:bg-surface-muted'
                }`}
              >
                <div className="flex flex-col">
                  <span className="font-sans text-[13px]">{lang.nativeName}</span>
                  <span className="text-[10px] text-ink-muted font-mono">{lang.name}</span>
                </div>
                {isSelected && <Check className="w-4 h-4 text-accent shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
