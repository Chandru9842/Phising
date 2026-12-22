import React, { useState } from 'react';
import { Globe, ArrowRight, AlertCircle, X, Check } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';

export default function QuickScanCard({ onNavigateToScanner }) {
  const { t } = useTranslation();
  const [inputUrl, setInputUrl] = useState('');
  const [validationError, setValidationError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const sampleTargets = [
    {
      label: t('dashboard.fakeKycTitle', {}, 'Fake Bank KYC Update'),
      url: 'http://pnb-kyc-verify-portal.in/login.php',
      brand: 'PNB',
    },
    {
      label: t('dashboard.fakeHdfcTitle', {}, 'Fake HDFC Points Claim'),
      url: 'https://hdfcbank-rewardpoint-redeem.in/claim',
      brand: 'HDFC',
    },
    {
      label: t('dashboard.officialIciciTitle', {}, 'Official ICICI NetBanking'),
      url: 'https://infinity.icicibank.com/corp/AuthenticationController',
      brand: 'ICICI',
    },
  ];

  const handleAnalyze = (targetUrl) => {
    const urlToTest = (targetUrl || inputUrl).trim();
    if (!urlToTest) {
      setValidationError(t('urlScan.inputPlaceholder', {}, 'Please enter or select a URL to analyze.'));
      return;
    }

    setValidationError('');
    setIsSubmitting(true);
    onNavigateToScanner(urlToTest);
  };

  const handleSelectSample = (sampleUrl) => {
    setInputUrl(sampleUrl);
    setValidationError('');
  };

  return (
    <div className="p-6 sm:p-7 rounded-lg bg-white border border-[#E2E8F0]">
      <div className="space-y-5">
        {/* Header */}
        <div className="space-y-1.5">
          <h1 className="text-xl sm:text-2xl font-heading font-bold text-[#0F172A] tracking-tight">
            {t('dashboard.quickScanTitle', {}, 'Verify a banking link or message')}
          </h1>
          <p className="text-sm text-[#475569] max-w-2xl leading-relaxed">
            Paste any suspicious banking link to check if it&apos;s real or a scam in 1 second.
          </p>
        </div>

        {/* Input Command Bar */}
        <div className="space-y-2">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Globe className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={t('dashboard.quickScanPlaceholder', {}, 'https://example-bank-login.in')}
                value={inputUrl}
                onChange={(e) => {
                  setInputUrl(e.target.value);
                  if (validationError) setValidationError('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    handleAnalyze();
                  }
                }}
                className={`w-full h-11 pl-10 pr-9 rounded-lg bg-white text-sm text-[#0F172A] placeholder-[#94A3B8] font-mono transition-colors focus:outline-none ${validationError
                  ? 'border border-[#DC2626] focus:border-[#DC2626]'
                  : 'border border-[#CBD5E1] focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15'
                  }`}
              />
              {inputUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setInputUrl('');
                    setValidationError('');
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#0F172A] p-0.5"
                  title="Clear input"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => handleAnalyze()}
              disabled={isSubmitting}
              className="cyber-btn-primary h-11 px-5 shrink-0 text-sm font-semibold"
            >
              <span>{isSubmitting ? t('common.analyzing', {}, 'Checking...') : t('dashboard.quickScanButton', {}, 'Check URL')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {validationError && (
            <div className="flex items-center gap-1.5 text-xs text-[#DC2626]">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}
        </div>

        {/* Clean Unboxed Sample Links */}
        <div className="pt-4 border-t border-[#E2E8F0]">
          <p className="text-xs font-medium text-[#64748B] mb-2.5">
            Sample links
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {sampleTargets.map((sample, idx) => {
              const isSelected = inputUrl === sample.url;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSelectSample(sample.url)}
                  className={`text-left py-2.5 px-3 rounded-lg transition-colors border ${isSelected
                    ? 'bg-[#EFF6FF] border-[#1D4ED8]'
                    : 'bg-[#F8FAFC] border-transparent hover:border-[#CBD5E1]'
                    }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[13px]">
                    <span className="text-[#0F172A] font-semibold truncate flex items-center gap-1.5">
                      {isSelected && <Check className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" />}
                      <span className="truncate">{sample.label}</span>
                    </span>
                    <span className="text-xs text-[#64748B] font-medium shrink-0">
                      {sample.brand}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-[#64748B] truncate mt-1">
                    {sample.url}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
