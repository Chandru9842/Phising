import React, { useState, useRef } from 'react';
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
  const resultsRef = useRef(null);

  React.useEffect(() => {
    if (initialMessage && initialMessage !== message) {
      setMessage(initialMessage);
      handleScan(initialMessage);
    }
  }, [initialMessage]);

  const sampleMessages = [
    {
      label: 'Fake Bank KYC Block Alert',
      category: 'Banking scam',
      categoryColor: 'text-verdict-dangerText',
      text: 'Dear Customer, your bank account is blocked today due to pending KYC. Click http://pnb-kyc-verify-portal.in/login.php to update immediately.',
      desc: 'Impersonates a bank with an urgent KYC block warning and phishing link.',
    },
    {
      label: 'Electricity Power Cut Threat',
      category: 'Utility scam',
      categoryColor: 'text-verdict-warnText',
      text: 'Electricity Power Cut Alert: Dear consumer, your electricity connection will be disconnected tonight at 9:30 PM due to unpaid bill. Pay immediately at http://ebill-update.xyz to avoid cutoff.',
      desc: 'Urgent disconnection threat with an untrusted payment link.',
    },
    {
      label: 'Fake HDFC Points Redemption',
      category: 'Reward scam',
      categoryColor: 'text-verdict-dangerText',
      text: 'Dear HDFC customer, your reward points worth Rs 7,500 will expire tonight. Redeem cash in your account at http://hdfcbank-rewardpoint-redeem.in/claim now.',
      desc: 'Cash reward lure pointing to a lookalike HDFC domain.',
    },
    {
      label: 'Official ICICI NEFT Credit Alert',
      category: 'Official',
      categoryColor: 'text-verdict-safeText',
      text: 'Dear ICICI Bank Customer, your A/C ending 4589 is credited with Rs 45,000.00 on 15-Nov-26 by NEFT. Available Bal: Rs 68,450.00. Official portal: https://www.icicibank.com -ICICI Bank',
      desc: 'Legitimate transaction alert referencing an official banking domain.',
    },
    {
      label: 'Legitimate Bank OTP (No Link)',
      category: 'Official',
      categoryColor: 'text-verdict-safeText',
      text: '349812 is your OTP for login to NetBanking. Do not share this OTP with anyone, including bank staff. Valid for 10 minutes. -Bank Security',
      desc: 'Standard OTP message with security advisory and no external links.',
    },
    {
      label: 'Axis Bank Security Alert',
      category: 'Banking scam',
      categoryColor: 'text-verdict-dangerText',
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

    if (typeof window !== 'undefined') {
      requestAnimationFrame(() => {
        resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }

    try {
      const data = await apiService.scanSms(inputToScan);
      setScanResult(data);
      if (onScanComplete) onScanComplete(data, inputToScan);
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
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedIndex(idx);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const handleCopyMessage = (text) => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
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
      <div className="cyber-card p-4 sm:p-6 space-y-5">
        <div className="border-b border-line pb-4 space-y-1">
          <h1 className="text-lg font-heading font-bold text-ink-primary">
            SMS Scanner
          </h1>
          <p className="text-sm text-ink-secondary">
            Paste any suspicious bank SMS or WhatsApp message to check for urgency tactics and unsafe links.
          </p>
        </div>

        {/* Text Area Form */}
        <div className="space-y-2">
          <div className="relative">
            <textarea
              rows={4}
              placeholder={t('smsScan.inputPlaceholder', {}, "Paste suspicious SMS message text here (e.g. 'Dear Customer, your bank account is blocked due to pending KYC. Click http://...')...")}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full p-3.5 sm:p-4 pb-8 rounded-lg bg-surface-subtle border border-line text-base sm:text-xs font-mono text-ink-primary placeholder:text-ink-muted focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 resize-y transition-all"
            />
            <div className="absolute right-3 bottom-3 text-[10px] font-mono text-ink-muted bg-surface px-2 py-0.5 rounded border border-line">
              {message.length} characters
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
            <span className="text-[11px] text-ink-muted flex items-center space-x-1">
              <Lock className="w-3 h-3 text-verdict-safeText shrink-0" />
              <span>{t('nav.sandboxNotice', {}, 'In-Memory Evaluation: URLs are extracted syntactically and analyzed without HTTP execution.')}</span>
            </span>

            <div className="flex items-center space-x-2 shrink-0 w-full sm:w-auto justify-end">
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
                className="cyber-btn-primary px-5 py-2.5 text-xs flex-1 sm:flex-initial"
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
            <div className="p-4 rounded-lg bg-verdict-dangerBg border border-verdict-dangerBorder text-xs text-verdict-dangerText flex items-start space-x-3 ">
              <AlertTriangle className="w-4 h-4 shrink-0 text-verdict-danger mt-0.5" />
              <div className="flex-1 space-y-1">
                <span className="font-semibold block font-mono text-[11px] uppercase text-verdict-dangerText">Smishing Engine Error:</span>
                <span className="opacity-95 leading-relaxed">{error}</span>
              </div>
            </div>
          )
        )}
      </div>

      {/* Results Anchor (always directly below the input bar) */}
      <div ref={resultsRef} className="scroll-mt-20 space-y-6">
        {/* Loading Skeleton */}
        {isScanning && <SkeletonScanDossier />}

        {/* 2. SCAN RESULTS VIEW */}
        {scanResult && !isScanning && (
          <div className="space-y-6">
            <div className="cyber-card p-4 sm:p-6 space-y-5">
            {/* Header info */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-line">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                  <span className="font-medium text-ink-secondary">Scanned message</span>
                  {scanResult.analyzed_at && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{scanResult.analyzed_at}</span>
                    </>
                  )}
                </div>

                <div className="flex items-start gap-2 pt-0.5">
                  <p className="text-sm text-ink-primary leading-relaxed max-w-3xl line-clamp-2">
                    &ldquo;{scanResult.message}&rdquo;
                  </p>
                  <button
                    type="button"
                    onClick={() => handleCopyMessage(scanResult.message)}
                    className="p-1.5 rounded-md hover:bg-surface-muted text-ink-muted hover:text-ink-primary shrink-0"
                    title="Copy message"
                  >
                    {copiedMessage ? (
                      <Check className="w-4 h-4 text-verdict-safeText" />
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
              className={`p-4 rounded-lg border flex items-start space-x-3.5  ${scanResult.composite_risk_level === 'CRITICAL' || scanResult.composite_risk_level === 'HIGH'
                  ? 'bg-verdict-dangerBg border-verdict-dangerBorder text-verdict-dangerText'
                  : scanResult.composite_risk_level === 'MEDIUM' || scanResult.composite_risk_level === 'SUSPICIOUS'
                    ? 'bg-verdict-warnBg border-verdict-warnBorder text-verdict-warnText'
                    : 'bg-verdict-safeBg border-verdict-safeBorder text-verdict-safeText'
                }`}
            >
              <div className="shrink-0 mt-0.5">
                {scanResult.composite_risk_level === 'CRITICAL' || scanResult.composite_risk_level === 'HIGH' ? (
                  <ShieldAlert className="w-5 h-5 text-verdict-danger" />
                ) : scanResult.composite_risk_level === 'MEDIUM' || scanResult.composite_risk_level === 'SUSPICIOUS' ? (
                  <AlertTriangle className="w-5 h-5 text-verdict-warn" />
                ) : (
                  <ShieldCheck className="w-5 h-5 text-verdict-safe" />
                )}
              </div>
              <div className="flex-1 text-xs">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span
                    className={`font-mono font-bold tracking-wider uppercase text-[11px] ${scanResult.composite_risk_level === 'CRITICAL' || scanResult.composite_risk_level === 'HIGH'
                        ? 'text-verdict-dangerText'
                        : scanResult.composite_risk_level === 'MEDIUM' || scanResult.composite_risk_level === 'SUSPICIOUS'
                          ? 'text-verdict-warnText'
                          : 'text-verdict-safeText'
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
                      className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-md bg-[#991B1B] hover:opacity-90 text-white font-mono text-[11px] font-semibold transition-colors"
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
                      className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-md bg-[#059669] hover:opacity-90 text-white font-mono text-[11px] font-semibold transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Share Warning on WhatsApp</span>
                    </a>
                  </div>
                )}
              </div>
            </div>

            {/* 3-Column Flat Summary */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2 border-t border-line">
              <div className="space-y-2.5">
                <p className="text-xs font-medium text-ink-muted">Overall risk score</p>
                <div className="flex items-baseline gap-2">
                  <span
                    className={`text-3xl font-heading font-bold tabular-nums ${scanResult.composite_risk_score >= 80
                      ? 'text-verdict-dangerText'
                      : scanResult.composite_risk_score >= 60
                        ? 'text-verdict-warnText'
                        : scanResult.composite_risk_score >= 30
                          ? 'text-verdict-warnText'
                          : 'text-verdict-safeText'
                      }`}
                  >
                    {scanResult.composite_risk_score}%
                  </span>
                  <span className="text-xs text-ink-muted tabular-nums">
                    Text: {scanResult.sms_text_analysis?.sms_risk_score}%
                  </span>
                </div>
                <div className="w-full bg-surface-muted h-1.5 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${scanResult.composite_risk_score >= 80
                      ? 'bg-verdict-danger'
                      : scanResult.composite_risk_score >= 30
                        ? 'bg-verdict-warn'
                        : 'bg-verdict-safe'
                      }`}
                    style={{ width: `${Math.max(4, scanResult.composite_risk_score)}%` }}
                  />
                </div>
              </div>

              <div className="space-y-2 md:border-l md:border-line md:pl-6">
                <p className="text-xs font-medium text-ink-muted">Message assessment</p>
                <div className="space-y-1.5 text-sm">
                  <div className="flex justify-between items-center">
                    <span className="text-ink-secondary">Legitimate</span>
                    <span className="font-mono text-verdict-safeText font-medium tabular-nums">
                      {((scanResult.sms_text_analysis?.probabilities?.legitimate || 0) * 100).toFixed(1)}%
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-ink-secondary">Scam likelihood</span>
                    <span className="font-mono text-verdict-dangerText font-medium tabular-nums">
                      {((scanResult.sms_text_analysis?.probabilities?.phishing || 0) * 100).toFixed(1)}%
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-ink-secondary">Classification</span>
                    <span className={`text-xs font-semibold ${scanResult.is_smishing ? 'text-verdict-dangerText' : 'text-verdict-safeText'}`}>
                      {scanResult.is_smishing ? 'Scam message' : 'Appears legitimate'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-2 md:border-l md:border-line md:pl-6">
                <div className="flex items-center justify-between text-xs text-ink-muted">
                  <span className="font-medium">Bank referenced</span>
                  <span className="tabular-nums">{scanResult.url_count} link{scanResult.url_count !== 1 ? 's' : ''}</span>
                </div>
                {scanResult.target_brand ? (
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-verdict-dangerText flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4 shrink-0" />
                      <span>{scanResult.target_brand}</span>
                    </p>
                    <p className="text-xs text-ink-secondary">
                      Brand impersonation detected in embedded link.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-ink-primary">No bank matched</p>
                    <p className="text-xs text-ink-muted">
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
              <div className="flex items-baseline justify-between border-b border-line pb-2.5">
                <h3 className="text-base font-heading font-semibold text-ink-primary">
                  Flagged Phrases
                </h3>
                <span className="text-xs text-ink-muted tabular-nums">
                  {scanResult.sms_text_analysis.keywords_detected.length} found
                </span>
              </div>

              <p className="text-sm font-mono text-ink-primary">
                {scanResult.sms_text_analysis.keywords_detected.join(' · ')}
              </p>
              <p className="text-sm text-ink-secondary leading-relaxed">
                Scam messages often use urgent phrases such as account blocking, KYC expiry, or reward deadlines to pressure quick action.
              </p>
            </div>
          )}

          {/* 4. EXTRACTED URLS AUTOMATIC DEEP SCAN */}
          <div className="cyber-card p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-line pb-3">
              <div className="flex items-center space-x-2">
                <LinkIcon className="w-4 h-4 text-accent" />
                <h3 className="text-sm font-heading font-semibold text-ink-primary">
                  Links found in message ({scanResult.url_count})
                </h3>
              </div>
              <span className="text-xs text-ink-muted">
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
                      className="p-4 rounded-lg bg-surface-subtle space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-line">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-medium text-ink-muted shrink-0">
                            Link {idx + 1}
                          </span>
                          <span className="text-xs font-mono text-ink-primary truncate font-semibold">
                            {urlRes.url}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleCopyUrl(urlRes.url, idx)}
                            className="p-1.5 rounded-md hover:bg-surface-muted text-ink-secondary hover:text-ink-primary transition-colors"
                            title="Copy extracted link (do not open in browser)"
                          >
                            {copiedIndex === idx ? (
                              <Check className="w-3.5 h-3.5 text-verdict-safeText" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                          {getRiskBadge(urlRes.risk_level)}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                        <div>
                          <span className="text-xs text-ink-muted block">Risk score</span>
                          <span className="font-mono font-semibold text-ink-primary tabular-nums">
                            {urlRes.risk_score}%
                          </span>
                        </div>

                        <div>
                          <span className="text-xs text-ink-muted block">Bank check</span>
                          <span className="font-medium mt-0.5 block truncate">
                            {bData?.is_official_domain ? (
                              <span className="text-verdict-safeText">Official {bData.detected_brand}</span>
                            ) : bData?.impersonation_suspected ? (
                              <span className="text-verdict-dangerText">Impersonates {bData.detected_brand}</span>
                            ) : (
                              <span className="text-ink-secondary">No bank match</span>
                            )}
                          </span>
                        </div>

                        <div>
                          <span className="text-xs text-ink-muted block">Match type</span>
                          <span className="text-ink-secondary mt-0.5 block truncate">
                            {bData?.match_type ? bData.match_type.replace(/_/g, ' ') : 'None'}
                            {bData?.edit_distance >= 0 && ` (dist: ${bData.edit_distance})`}
                          </span>
                        </div>
                      </div>

                      {sData && sData.summary && (
                        <p className="text-xs text-ink-secondary leading-relaxed pt-2 border-t border-line">
                          {sData.summary}
                        </p>
                      )}

                      {rData && rData.recommendation_text && (
                        <p className="text-xs text-ink-secondary leading-relaxed">
                          {rData.recommendation_text}
                        </p>
                      )}

                      {urlRes.features && (
                        <div>
                          <button
                            type="button"
                            onClick={() => toggleUrlFeatures(idx)}
                            className="flex items-center gap-1.5 text-xs font-medium text-accent hover:underline pt-1"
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
                                  className="py-1.5 px-2 rounded bg-surface border border-line truncate"
                                >
                                  <span className="text-ink-muted text-[11px] block truncate" title={fKey}>
                                    {fKey.replace(/_/g, ' ')}
                                  </span>
                                  <span className="font-mono text-ink-primary font-medium block mt-0.5 tabular-nums">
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
              <div className="p-4 rounded-lg bg-surface-subtle text-sm text-ink-secondary flex items-start gap-3">
                <CheckCircle2 className="w-4 h-4 text-verdict-safeText shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-semibold text-ink-primary">No links found in this message</p>
                  <p className="text-xs leading-relaxed">
                    Risk is assessed from message phrasing, urgency cues, and known scam patterns.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Customer Safety Guidance */}
          <div className="cyber-card p-6 space-y-4">
            <h4 className="text-base font-heading font-semibold text-ink-primary border-b border-line pb-2.5">
              Banking Safety Guidance
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 text-sm">
              <div className="space-y-1">
                <p className="font-semibold text-ink-primary">Never share OTPs or PINs</p>
                <p className="text-xs text-ink-secondary leading-relaxed">
                  No bank representative will ever ask for your OTP, UPI PIN, or NetBanking password over SMS, call, or link.
                </p>
              </div>

              <div className="space-y-1">
                <p className="font-semibold text-ink-primary">Check the sender header</p>
                <p className="text-xs text-ink-secondary leading-relaxed">
                  Official bank alerts come from 6-character sender IDs (such as <span className="font-mono text-ink-primary">VM-SBIINB</span> or <span className="font-mono text-ink-primary">AD-HDFCBK</span>), not personal 10-digit numbers.
                </p>
              </div>

              <div className="space-y-1">
                <p className="font-semibold text-ink-primary">Verify the official domain</p>
                <p className="text-xs text-ink-secondary leading-relaxed">
                  RBI-listed banks are moving to <span className="font-mono text-verdict-safeText">.bank.in</span> domains alongside their verified legacy websites.
                </p>
              </div>

              <div className="space-y-1">
                <p className="font-semibold text-ink-primary">Report suspected fraud</p>
                <p className="text-xs text-ink-secondary leading-relaxed">
                  Call the National Cyber Crime Helpline at <span className="font-mono text-ink-primary font-semibold">1930</span> or file a report at <span className="font-mono text-ink-primary">cybercrime.gov.in</span>.
                </p>
              </div>
            </div>
          </div>

          {/* 6. FINDINGS SUMMARY */}
          {scanResult.reasons && scanResult.reasons.length > 0 && (
            <div className="cyber-card p-4 sm:p-6 space-y-3">
              <h4 className="text-base font-heading font-semibold text-ink-primary border-b border-line pb-2.5">
                Assessment Findings
              </h4>
              <ul className="space-y-2 text-sm text-ink-secondary list-disc list-inside">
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

      {/* Sample Messages (directly below input initially, below results after scanning) */}
      <div className="cyber-card p-4 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 mb-3">
          <p className="text-xs font-medium text-ink-muted">
            Sample banking messages
          </p>
          <span className="text-xs text-ink-muted">Select any message to run a check</span>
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
              className="text-left p-3 rounded-lg bg-surface-subtle border border-transparent hover:border-line-strong transition-colors group"
            >
              <div className="flex items-baseline justify-between gap-2 mb-1">
                <span className="text-[13px] font-semibold text-ink-primary truncate">
                  {item.label}
                </span>
                <span className={`text-xs font-medium shrink-0 ${item.categoryColor}`}>
                  {item.category}
                </span>
              </div>
              <p className="text-xs text-ink-secondary line-clamp-2 mb-1.5 leading-relaxed">
                &ldquo;{item.text}&rdquo;
              </p>
              <div className="flex items-center justify-between gap-2 text-xs text-ink-muted min-w-0">
                <span className="truncate min-w-0 flex-1">{item.desc}</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
