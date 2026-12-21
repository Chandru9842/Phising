import React, { useState } from 'react';
import { apiService, diagnoseApiError } from '../../services/api';
import NetworkErrorCard from '../common/NetworkErrorCard';
import { SkeletonScanDossier } from '../common/SkeletonLoader';
import { useTranslation } from '../../i18n/LanguageContext';
import {
  MessageSquare,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Cpu,
  ArrowRight,
  RefreshCw,
  Info,
  CheckCircle2,
  XCircle,
  Copy,
  Check,
  Landmark,
  AlertOctagon,
  FileText,
  Link as LinkIcon,
  RotateCcw,
  Shield,
  PhoneCall,
  Lock,
  ChevronDown,
  ChevronUp,
  Layers,
  SlidersHorizontal,
  BarChart3,
  ExternalLink
} from 'lucide-react';

export default function SmsScanner({ initialMessage, onScanComplete }) {
  const { t, localizeVerdict, localizeDirective, localizeRecommendation, localizeReason } = useTranslation();
  const [message, setMessage] = useState(initialMessage || '');
  const [isScanning, setIsScanning] = useState(false);
  const [scanResult, setScanResult] = useState(null);
  const [error, setError] = useState(null);
  const [errorDiagnostics, setErrorDiagnostics] = useState(null);
  const [copiedIndex, setCopiedIndex] = useState(null);
  const [copiedMessage, setCopiedMessage] = useState(false);
  const [expandedUrlFeatures, setExpandedUrlFeatures] = useState({});

  React.useEffect(() => {
    if (initialMessage && initialMessage !== message) {
      setMessage(initialMessage);
      handleScan(initialMessage);
    }
  }, [initialMessage]);

  const sampleMessages = [
    {
      label: 'Fake SBI YONO KYC Block',
      category: 'Banking scam',
      categoryColor: 'text-[#991B1B]',
      text: 'Dear SBI User, your YONO account is blocked today due to pending KYC. Click http://onlinesbi-pan-kyc-verification.com/login.php to update immediately.',
      desc: 'Impersonates SBI with an urgent KYC block warning and phishing link.',
    },
    {
      label: 'Electricity Power Cut Threat',
      category: 'Utility scam',
      categoryColor: 'text-[#92400E]',
      text: 'Electricity Power Cut Alert: Dear consumer, your electricity connection will be disconnected tonight at 9:30 PM due to unpaid bill. Pay immediately at http://ebill-update.xyz to avoid cutoff.',
      desc: 'Urgent disconnection threat with an untrusted payment link.',
    },
    {
      label: 'Fake HDFC Points Redemption',
      category: 'Reward scam',
      categoryColor: 'text-[#991B1B]',
      text: 'Dear HDFC customer, your reward points worth Rs 7,500 will expire tonight. Redeem cash in your account at http://hdfcbank-rewardpoint-redeem.in/claim now.',
      desc: 'Cash reward lure pointing to a lookalike HDFC domain.',
    },
    {
      label: 'Official SBI NEFT Credit Alert',
      category: 'Official',
      categoryColor: 'text-[#065F46]',
      text: 'Dear SBI Customer, your A/C ending 4589 is credited with Rs 45,000.00 on 15-Nov-26 by NEFT. Available Bal: Rs 68,450.00. Official portal: https://retail.onlinesbi.sbi -State Bank of India',
      desc: 'Legitimate transaction alert referencing the official .sbi domain.',
    },
    {
      label: 'Legitimate Bank OTP (No Link)',
      category: 'Official',
      categoryColor: 'text-[#065F46]',
      text: '349812 is your OTP for login to SBI NetBanking. Do not share this OTP with anyone, including bank staff. Valid for 10 minutes. -State Bank of India',
      desc: 'Standard OTP message with security advisory and no external links.',
    },
    {
      label: 'Axis Bank Security Alert',
      category: 'Banking scam',
      categoryColor: 'text-[#991B1B]',
      text: 'Urgent: Your Axis Bank NetBanking access has been suspended due to unusual activity. Verify your pan card now at http://axisbank-security-portal.com to restore access.',
      desc: 'Account suspension lure attempting to harvest credentials.',
    },
  ];

  const handleScan = async (targetText) => {
    const inputToScan = (targetText || message).trim();
    if (!inputToScan) {
      setError('Please provide an SMS message to evaluate.');
      return;
    }

    setIsScanning(true);
    setError(null);
    setErrorDiagnostics(null);

    try {
      const data = await apiService.scanSms(inputToScan);
      setScanResult(data);
      if (onScanComplete) onScanComplete(data);
    } catch (err) {
      console.error('SMS scan request error:', err);
      const diag = diagnoseApiError(err, '/api/v1/sms/scan');
      setErrorDiagnostics(diag);
      if (err.response && err.response.data && err.response.data.detail) {
        setError(err.response.data.detail);
      } else {
        setError(diag.reason);
      }
    } finally {
      setIsScanning(false);
    }
  };

  const handleClear = () => {
    setMessage('');
    setScanResult(null);
    setError(null);
    setExpandedUrlFeatures({});
  };

  const handleCopyUrl = (text, idx) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(idx);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const handleCopyMessage = (text) => {
    navigator.clipboard.writeText(text);
    setCopiedMessage(true);
    setTimeout(() => setCopiedMessage(false), 2000);
  };

  const toggleUrlFeatures = (idx) => {
    setExpandedUrlFeatures((prev) => ({
      ...prev,
      [idx]: !prev[idx],
    }));
  };

  const getRiskBadge = (level) => {
    const l = (level || '').toUpperCase();
    if (l === 'SAFE' || l === 'LOW') {
      return (
        <span className="cyber-badge cyber-badge-safe">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>{localizeVerdict('SAFE')}</span>
        </span>
      );
    }
    if (l === 'SUSPICIOUS' || l === 'MEDIUM') {
      return (
        <span className="cyber-badge cyber-badge-warn">
          <AlertTriangle className="w-3.5 h-3.5" />
          <span>{localizeVerdict('SUSPICIOUS')}</span>
        </span>
      );
    }
    if (l === 'HIGH') {
      return (
        <span className="cyber-badge cyber-badge-warn">
          <AlertOctagon className="w-3.5 h-3.5" />
          <span>{localizeVerdict('HIGH')}</span>
        </span>
      );
    }
    return (
      <span className="cyber-badge cyber-badge-danger">
        <ShieldAlert className="w-3.5 h-3.5" />
        <span>{localizeVerdict('CRITICAL')}</span>
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div className="cyber-card p-6 space-y-5">
        <div className="border-b border-[#E2E8F0] pb-4 space-y-1">
          <h1 className="text-lg font-heading font-bold text-[#0F172A]">
            SMS Scanner
          </h1>
          <p className="text-sm text-[#475569]">
            Paste any suspicious bank SMS or WhatsApp message to check for urgency tactics and unsafe links.
          </p>
        </div>

        {/* Text Area Form */}
        <div className="space-y-2">
          <div className="relative">
            <textarea
              rows={4}
              placeholder={t('smsScan.inputPlaceholder', {}, "Paste suspicious SMS message text here (e.g. 'Dear SBI user, your YONO account is blocked today due to pending KYC. Click http://...')...")}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full p-4 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-xs font-mono text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 resize-y transition-all"
            />
            <div className="absolute right-3 bottom-3 text-[10px] font-mono text-[#64748B] bg-white/80 px-2 py-0.5 rounded border border-[#E2E8F0]">
              {message.length} characters
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-[#64748B] flex items-center space-x-1">
              <Lock className="w-3 h-3 text-[#065F46]" />
              <span>{t('nav.sandboxNotice', {}, 'In-Memory Evaluation: URLs are extracted syntactically and analyzed without HTTP execution.')}</span>
            </span>

            <div className="flex items-center space-x-2 shrink-0 self-end sm:self-auto">
              {(message || scanResult) && (
                <button
                  type="button"
                  onClick={handleClear}
                  className="cyber-btn-secondary px-3 py-2.5 text-xs"
                  title="Reset console"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t('common.reset', {}, 'Reset')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => handleScan()}
                disabled={isScanning || !message.trim()}
                className="cyber-btn-primary px-5 py-2.5 text-xs"
              >
                {isScanning ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin text-white" />
                    <span>{t('smsScan.evaluating', {}, 'Analyzing SMS & URLs...')}</span>
                  </>
                ) : (
                  <>
                    <span>{t('smsScan.analyzeButton', {}, 'Analyze SMS Security')}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {error && (
          errorDiagnostics?.kind === 'cors_or_network' ||
          errorDiagnostics?.kind === 'timeout' ||
          (typeof error === 'string' && /network|connect|server|offline|failed|timeout|cors/i.test(error)) ? (
            <NetworkErrorCard
              title="SMS Gateway Connection Offline"
              message="Unable to reach the PhishShield SMS scanner. Check the request URL and error reason below."
              details={typeof error === 'string' ? error : JSON.stringify(error)}
              diagnostics={errorDiagnostics}
              onRetry={() => handleScan(message)}
              isRetrying={isScanning}
            />
          ) : (
            <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#7F1D1D] flex items-start space-x-3 shadow-sm">
              <AlertTriangle className="w-4 h-4 shrink-0 text-[#DC2626] mt-0.5" />
              <div className="flex-1 space-y-1">
                <span className="font-semibold block font-mono text-[11px] uppercase text-[#991B1B]">Smishing Engine Error:</span>
                <span className="opacity-95 leading-relaxed">{error}</span>
              </div>
            </div>
          )
        )}

        {/* Sample Messages */}
        <div className="pt-4 border-t border-[#E2E8F0]">
          <div className="flex items-baseline justify-between mb-3">
            <p className="text-xs font-medium text-[#64748B]">
              Sample banking messages
            </p>
            <span className="text-xs text-[#64748B]">Select any message to run a check</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {sampleMessages.map((item, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setMessage(item.text);
                  handleScan(item.text);
                }}
                className="text-left p-3 rounded-lg bg-[#F8FAFC] border border-transparent hover:border-[#CBD5E1] transition-colors group"
              >
                <div className="flex items-baseline justify-between gap-2 mb-1">
                  <span className="text-[13px] font-semibold text-[#0F172A] truncate">
                    {item.label}
                  </span>
                  <span className={`text-xs font-medium shrink-0 ${item.categoryColor}`}>
                    {item.category}
                  </span>
                </div>
                <p className="text-xs text-[#475569] line-clamp-2 mb-1.5 leading-relaxed">
                  &ldquo;{item.text}&rdquo;
                </p>
                <div className="flex items-center justify-between text-xs text-[#64748B]">
                  <span className="truncate max-w-[210px]">{item.desc}</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0 ml-1" />
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Loading Skeleton */}
      {isScanning && <SkeletonScanDossier />}

      {/* 2. SCAN RESULTS VIEW */}
      {scanResult && !isScanning && (
        <div className="space-y-6">
          <div className="cyber-card p-6 space-y-5">
            {/* Header info */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#E2E8F0]">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
                  <span className="font-medium text-[#475569]">Scanned message</span>
                  {scanResult.analyzed_at && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{scanResult.analyzed_at}</span>
                    </>
                  )}
                </div>

                <div className="flex items-start gap-2 pt-0.5">
                  <p className="text-sm text-[#0F172A] leading-relaxed max-w-3xl line-clamp-2">
                    &ldquo;{scanResult.message}&rdquo;
                  </p>
                  <button
                    type="button"
                    onClick={() => handleCopyMessage(scanResult.message)}
                    className="p-1.5 rounded-md hover:bg-[#F1F5F9] text-[#64748B] hover:text-[#0F172A] shrink-0"
                    title="Copy message"
                  >
                    {copiedMessage ? (
                      <Check className="w-4 h-4 text-[#065F46]" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="shrink-0 flex items-center">
                {getRiskBadge(scanResult.composite_risk_level)}
              </div>
            </div>

            {/* Actionable Safety Recommendation Directive */}
            <div
              className={`p-4 rounded-xl border flex items-start space-x-3.5 shadow-sm ${scanResult.composite_risk_level === 'CRITICAL' || scanResult.composite_risk_level === 'HIGH'
                  ? 'bg-[#FEF2F2] border-[#FECACA] text-[#7F1D1D]'
                  : scanResult.composite_risk_level === 'MEDIUM' || scanResult.composite_risk_level === 'SUSPICIOUS'
                    ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#78350F]'
                    : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#064E3B]'
                }`}
            >
              <div className="shrink-0 mt-0.5">
                {scanResult.composite_risk_level === 'CRITICAL' || scanResult.composite_risk_level === 'HIGH' ? (
                  <ShieldAlert className="w-5 h-5 text-[#DC2626]" />
                ) : scanResult.composite_risk_level === 'MEDIUM' || scanResult.composite_risk_level === 'SUSPICIOUS' ? (
                  <AlertTriangle className="w-5 h-5 text-[#D97706]" />
                ) : (
                  <ShieldCheck className="w-5 h-5 text-[#059669]" />
                )}
              </div>
              <div className="flex-1 text-xs">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span
                    className={`font-mono font-bold tracking-wider uppercase text-[11px] ${scanResult.composite_risk_level === 'CRITICAL' || scanResult.composite_risk_level === 'HIGH'
                        ? 'text-[#991B1B]'
                        : scanResult.composite_risk_level === 'MEDIUM' || scanResult.composite_risk_level === 'SUSPICIOUS'
                          ? 'text-[#92400E]'
                          : 'text-[#065F46]'
                      }`}
                  >
                    {localizeDirective(scanResult.recommendation)}
                  </span>
                </div>
                <p className="leading-relaxed opacity-95">
                  {localizeRecommendation(scanResult.recommendation_text, scanResult.recommendation)}
                </p>
                {scanResult.composite_risk_level === 'CRITICAL' && (
                  <div className="flex flex-wrap gap-2 mt-3">
                    <a
                      href="https://cybercrime.gov.in"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-md bg-[#991B1B] hover:bg-[#7F1D1D] text-white font-mono text-[11px] font-semibold transition-colors"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>Report Fraud (1930 / cybercrime.gov.in)</span>
                    </a>
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(
                        `SCAM WARNING: PhishShield flagged this SMS as a CRITICAL SMISHING attempt${scanResult.target_brand ? ` impersonating ${scanResult.target_brand}` : ''}. Do NOT click links or share OTPs/PINs. Report fraud at 1930 or cybercrime.gov.in.`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-md bg-[#059669] hover:bg-[#047857] text-white font-mono text-[11px] font-semibold transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Share Warning on WhatsApp</span>
                    </a>
                  </div>
                )}
              </div>
            </div>

            {/* 3-Column Flat Summary */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2 border-t border-[#E2E8F0]">
              <div className="space-y-2.5">
                <p className="text-xs font-medium text-[#64748B]">Overall risk score</p>
                <div className="flex items-baseline gap-2">
                  <span
                    className={`text-3xl font-heading font-bold tabular-nums ${scanResult.composite_risk_score >= 80
                      ? 'text-[#991B1B]'
                      : scanResult.composite_risk_score >= 60
                        ? 'text-[#B45309]'
                        : scanResult.composite_risk_score >= 30
                          ? 'text-[#92400E]'
                          : 'text-[#065F46]'
                      }`}
                  >
                    {scanResult.composite_risk_score}%
                  </span>
                  <span className="text-xs text-[#64748B] tabular-nums">
                    Text: {scanResult.sms_text_analysis?.sms_risk_score}%
                  </span>
                </div>
                <div className="w-full bg-[#F1F5F9] h-1.5 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${scanResult.composite_risk_score >= 80
                      ? 'bg-[#DC2626]'
                      : scanResult.composite_risk_score >= 30
                        ? 'bg-[#D97706]'
                        : 'bg-[#059669]'
                      }`}
                    style={{ width: `${Math.max(4, scanResult.composite_risk_score)}%` }}
                  />
                </div>
              </div>

              <div className="space-y-2 md:border-l md:border-[#E2E8F0] md:pl-6">
                <p className="text-xs font-medium text-[#64748B]">Message assessment</p>
                <div className="space-y-1.5 text-sm">
                  <div className="flex justify-between items-center">
                    <span className="text-[#475569]">Legitimate</span>
                    <span className="font-mono text-[#065F46] font-medium tabular-nums">
                      {((scanResult.sms_text_analysis?.probabilities?.legitimate || 0) * 100).toFixed(1)}%
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-[#475569]">Scam likelihood</span>
                    <span className="font-mono text-[#991B1B] font-medium tabular-nums">
                      {((scanResult.sms_text_analysis?.probabilities?.phishing || 0) * 100).toFixed(1)}%
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-[#475569]">Classification</span>
                    <span className={`text-xs font-semibold ${scanResult.is_smishing ? 'text-[#991B1B]' : 'text-[#065F46]'}`}>
                      {scanResult.is_smishing ? 'Scam message' : 'Appears legitimate'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-2 md:border-l md:border-[#E2E8F0] md:pl-6">
                <div className="flex items-center justify-between text-xs text-[#64748B]">
                  <span className="font-medium">Bank referenced</span>
                  <span className="tabular-nums">{scanResult.url_count} link{scanResult.url_count !== 1 ? 's' : ''}</span>
                </div>
                {scanResult.target_brand ? (
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-[#991B1B] flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4 shrink-0" />
                      <span>{scanResult.target_brand}</span>
                    </p>
                    <p className="text-xs text-[#475569]">
                      Brand impersonation detected in embedded link.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-[#0F172A]">No bank matched</p>
                    <p className="text-xs text-[#64748B]">
                      No registered Indian bank name found in links.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Urgency & Scam Keywords */}
          {scanResult.sms_text_analysis?.keywords_detected?.length > 0 && (
            <div className="cyber-card p-6 space-y-3">
              <div className="flex items-baseline justify-between border-b border-[#E2E8F0] pb-2.5">
                <h3 className="text-base font-heading font-semibold text-[#0F172A]">
                  Flagged Phrases
                </h3>
                <span className="text-xs text-[#64748B] tabular-nums">
                  {scanResult.sms_text_analysis.keywords_detected.length} found
                </span>
              </div>

              <p className="text-sm font-mono text-[#0F172A]">
                {scanResult.sms_text_analysis.keywords_detected.join(' · ')}
              </p>
              <p className="text-sm text-[#475569] leading-relaxed">
                Scam messages often use urgent phrases such as account blocking, KYC expiry, or reward deadlines to pressure quick action.
              </p>
            </div>
          )}

          {/* 4. EXTRACTED URLS AUTOMATIC DEEP SCAN */}
          <div className="cyber-card p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
              <div className="flex items-center space-x-2">
                <LinkIcon className="w-4 h-4 text-[#1D4ED8]" />
                <h3 className="text-sm font-heading font-semibold text-[#0F172A]">
                  Links found in message ({scanResult.url_count})
                </h3>
              </div>
              <span className="text-xs text-[#64748B]">
                Checked against 127 RBI-listed banks
              </span>
            </div>

            {scanResult.url_scan_results && scanResult.url_scan_results.length > 0 ? (
              <div className="space-y-4">
                {scanResult.url_scan_results.map((urlRes, idx) => {
                  const bData = urlRes.brand_analysis;
                  const sData = urlRes.shap_explanation;
                  const rData = urlRes.risk_assessment;
                  const isFeaturesOpen = expandedUrlFeatures[idx];

                  return (
                    <div
                      key={idx}
                      className="p-4 rounded-lg bg-[#F8FAFC] space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-[#E2E8F0]">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-medium text-[#64748B] shrink-0">
                            Link {idx + 1}
                          </span>
                          <span className="text-xs font-mono text-[#0F172A] truncate font-semibold">
                            {urlRes.url}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleCopyUrl(urlRes.url, idx)}
                            className="p-1.5 rounded-md hover:bg-[#E2E8F0]/60 text-[#475569] hover:text-[#0F172A] transition-colors"
                            title="Copy extracted link (do not open in browser)"
                          >
                            {copiedIndex === idx ? (
                              <Check className="w-3.5 h-3.5 text-[#065F46]" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                          {getRiskBadge(urlRes.risk_level)}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                        <div>
                          <span className="text-xs text-[#64748B] block">Risk score</span>
                          <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                            {urlRes.risk_score}%
                          </span>
                        </div>

                        <div>
                          <span className="text-xs text-[#64748B] block">Bank check</span>
                          <span className="font-medium mt-0.5 block truncate">
                            {bData?.is_official_domain ? (
                              <span className="text-[#065F46]">Official {bData.detected_brand}</span>
                            ) : bData?.impersonation_suspected ? (
                              <span className="text-[#991B1B]">Impersonates {bData.detected_brand}</span>
                            ) : (
                              <span className="text-[#475569]">No bank match</span>
                            )}
                          </span>
                        </div>

                        <div>
                          <span className="text-xs text-[#64748B] block">Match type</span>
                          <span className="text-[#334155] mt-0.5 block truncate">
                            {bData?.match_type ? bData.match_type.replace(/_/g, ' ') : 'None'}
                            {bData?.edit_distance >= 0 && ` (dist: ${bData.edit_distance})`}
                          </span>
                        </div>
                      </div>

                      {sData && sData.summary && (
                        <p className="text-xs text-[#334155] leading-relaxed pt-2 border-t border-[#E2E8F0]">
                          {sData.summary}
                        </p>
                      )}

                      {rData && rData.recommendation_text && (
                        <p className="text-xs text-[#475569] leading-relaxed">
                          {rData.recommendation_text}
                        </p>
                      )}

                      {urlRes.features && (
                        <div>
                          <button
                            type="button"
                            onClick={() => toggleUrlFeatures(idx)}
                            className="flex items-center gap-1.5 text-xs font-medium text-[#1D4ED8] hover:underline pt-1"
                          >
                            <span>
                              {isFeaturesOpen ? 'Hide link attributes' : 'View link attributes'}
                            </span>
                            {isFeaturesOpen ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>

                          {isFeaturesOpen && (
                            <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2 text-xs">
                              {Object.entries(urlRes.features).map(([fKey, fVal]) => (
                                <div
                                  key={fKey}
                                  className="py-1.5 px-2 rounded bg-white border border-[#E2E8F0] truncate"
                                >
                                  <span className="text-[#64748B] text-[11px] block truncate" title={fKey}>
                                    {fKey.replace(/_/g, ' ')}
                                  </span>
                                  <span className="font-mono text-[#0F172A] font-medium block mt-0.5 tabular-nums">
                                    {typeof fVal === 'number'
                                      ? Number.isInteger(fVal)
                                        ? fVal
                                        : fVal.toFixed(2)
                                      : String(fVal)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-4 rounded-lg bg-[#F8FAFC] text-sm text-[#475569] flex items-start gap-3">
                <CheckCircle2 className="w-4 h-4 text-[#065F46] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-semibold text-[#0F172A]">No links found in this message</p>
                  <p className="text-xs leading-relaxed">
                    Risk is assessed from message phrasing, urgency cues, and known scam patterns.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Customer Safety Guidance */}
          <div className="cyber-card p-6 space-y-4">
            <h4 className="text-base font-heading font-semibold text-[#0F172A] border-b border-[#E2E8F0] pb-2.5">
              Banking Safety Guidance
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 text-sm">
              <div className="space-y-1">
                <p className="font-semibold text-[#0F172A]">Never share OTPs or PINs</p>
                <p className="text-xs text-[#475569] leading-relaxed">
                  No bank representative will ever ask for your OTP, UPI PIN, or NetBanking password over SMS, call, or link.
                </p>
              </div>

              <div className="space-y-1">
                <p className="font-semibold text-[#0F172A]">Check the sender header</p>
                <p className="text-xs text-[#475569] leading-relaxed">
                  Official bank alerts come from 6-character sender IDs (such as <span className="font-mono text-[#0F172A]">VM-SBIINB</span> or <span className="font-mono text-[#0F172A]">AD-HDFCBK</span>), not personal 10-digit numbers.
                </p>
              </div>

              <div className="space-y-1">
                <p className="font-semibold text-[#0F172A]">Verify the official domain</p>
                <p className="text-xs text-[#475569] leading-relaxed">
                  RBI-listed banks are moving to <span className="font-mono text-[#065F46]">.bank.in</span> domains alongside their verified legacy websites.
                </p>
              </div>

              <div className="space-y-1">
                <p className="font-semibold text-[#0F172A]">Report suspected fraud</p>
                <p className="text-xs text-[#475569] leading-relaxed">
                  Call the National Cyber Crime Helpline at <span className="font-mono text-[#0F172A] font-semibold">1930</span> or file a report at <span className="font-mono text-[#0F172A]">cybercrime.gov.in</span>.
                </p>
              </div>
            </div>
          </div>

          {/* 6. FINDINGS SUMMARY */}
          {scanResult.reasons && scanResult.reasons.length > 0 && (
            <div className="cyber-card p-6 space-y-3">
              <h4 className="text-base font-heading font-semibold text-[#0F172A] border-b border-[#E2E8F0] pb-2.5">
                Assessment Findings
              </h4>
              <ul className="space-y-2 text-sm text-[#334155] list-disc list-inside">
                {scanResult.reasons.map((reason, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {localizeReason(reason)}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
