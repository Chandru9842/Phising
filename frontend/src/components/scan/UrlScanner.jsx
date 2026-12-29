import React, { useState, useEffect, useMemo, useRef } from 'react';
import { apiService, diagnoseApiError } from '../../services/api';
import NetworkErrorCard from '../common/NetworkErrorCard';
import { SkeletonScanDossier } from '../common/SkeletonLoader';
import { useTranslation } from '../../i18n/LanguageContext';
import {
  Globe,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Cpu,
  Layers,
  ArrowRight,
  RefreshCw,
  Info,
  CheckCircle2,
  XCircle,
  Copy,
  Check,
  Landmark,
  BarChart3,
  AlertOctagon,
  FileText,
  Search,
  ExternalLink,
  Lock,
  Unlock,
  SlidersHorizontal,
  RotateCcw,
  HelpCircle
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
  ReferenceLine
} from 'recharts';

// Feature categorization map for the 26 static features
const FEATURE_CATEGORIES = {
  // Domain & Host (8)
  hostname_length: { cat: 'Domain & Host', desc: 'Length of the target host component' },
  domain_length: { cat: 'Domain & Host', desc: 'Length of the registered domain without subdomains' },
  num_dots: { cat: 'Domain & Host', desc: 'Total number of dots in the entire URL' },
  num_dots_hostname: { cat: 'Domain & Host', desc: 'Total number of dots in the hostname' },
  num_subdomains: { cat: 'Domain & Host', desc: 'Count of subdomain segments preceding the SLD' },
  subdomain_length: { cat: 'Domain & Host', desc: 'Total character length of the subdomain string' },
  has_suspicious_tld: { cat: 'Domain & Host', desc: 'Flag indicating a high-risk TLD (.xyz, .top, .buzz, etc.)' },
  has_port: { cat: 'Domain & Host', desc: 'Non-standard explicit network port specified in URL' },

  // Lexical & Path (8)
  url_length: { cat: 'Lexical & Path', desc: 'Total character length of the complete URL string' },
  path_length: { cat: 'Lexical & Path', desc: 'Length of the URL resource path string' },
  query_length: { cat: 'Lexical & Path', desc: 'Length of the query parameter string' },
  num_query_params: { cat: 'Lexical & Path', desc: 'Total number of parsed key-value query parameters' },
  shannon_entropy: { cat: 'Lexical & Path', desc: 'Shannon entropy score measuring character randomness' },
  num_hyphens: { cat: 'Lexical & Path', desc: 'Total hyphen characters in the complete URL' },
  num_hyphens_domain: { cat: 'Lexical & Path', desc: 'Hyphens located strictly within the domain name' },
  num_underscores: { cat: 'Lexical & Path', desc: 'Count of underscore characters in the URL' },

  // Obfuscation (7)
  num_digits: { cat: 'Obfuscation', desc: 'Count of numeric digits present throughout the URL' },
  digit_ratio: { cat: 'Obfuscation', desc: 'Ratio of numeric characters to total URL length' },
  num_special_chars: { cat: 'Obfuscation', desc: 'Count of punctuation & special delimiter symbols' },
  has_ip: { cat: 'Obfuscation', desc: 'Presence of an IPv4 address directly in the hostname' },
  has_at_symbol: { cat: 'Obfuscation', desc: '@ symbol used to deceive browsers into masking target host' },
  has_double_slash_path: { cat: 'Obfuscation', desc: 'Double forward slashes embedded in the path for redirection' },
  is_shortened: { cat: 'Obfuscation', desc: 'Known URL shortener service (bit.ly, tinyurl, t.co, etc.)' },

  // Brand & Security (3)
  is_https: { cat: 'Brand & Security', desc: 'SSL/TLS encryption scheme used in target protocol' },
  suspicious_keyword_count: { cat: 'Brand & Security', desc: 'Count of high-threat credential/KYC phishing keywords' },
  brand_impersonation_keyword: { cat: 'Brand & Security', desc: 'Presence of registered Indian banking brands in path/subdomain' },
};

export default function UrlScanner({ initialUrl, onScanComplete }) {
  const { t, localizeVerdict, localizeDirective, localizeRecommendation, localizeReason } = useTranslation();
  const [url, setUrl] = useState(initialUrl || '');
  const [isScanning, setIsScanning] = useState(false);
  const [scanResult, setScanResult] = useState(null);
  const [error, setError] = useState(null);
  const [errorDiagnostics, setErrorDiagnostics] = useState(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const resultsRef = useRef(null);

  // Feature filters state
  const [activeCategory, setActiveCategory] = useState('ALL');
  const [featureSearch, setFeatureSearch] = useState('');
  const [showAllFeatures, setShowAllFeatures] = useState(true);

  // Sync initialUrl prop
  useEffect(() => {
    if (initialUrl && initialUrl !== url) {
      setUrl(initialUrl);
      executeScan(initialUrl);
    }
  }, [initialUrl]);

  const sampleTargets = [
    {
      label: 'Fake Bank KYC Scam',
      category: 'Phishing',
      categoryColor: 'text-verdict-dangerText',
      url: 'http://axisbank-pan-kyc-verification.com/login.php',
      desc: 'Lookalike domain impersonating Axis Bank with an urgent KYC lure.',
    },
    {
      label: 'Typosquatted Bank Domain',
      category: 'Lookalike',
      categoryColor: 'text-verdict-warnText',
      url: 'http://hdfcb4nk-login.in/secure',
      desc: 'Character-substitution spoof mimicking an Indian banking login portal.',
    },
    {
      label: 'Official ICICI NetBanking',
      category: 'Official',
      categoryColor: 'text-verdict-safeText',
      url: 'https://infinity.icicibank.com/corp/AuthenticationController',
      desc: 'Verified ICICI Bank corporate and retail login domain.',
    },
    {
      label: 'Official HDFC NetBanking',
      category: 'Official',
      categoryColor: 'text-verdict-safeText',
      url: 'https://netbanking.hdfcbank.com/netbanking/',
      desc: 'Verified HDFC Bank portal on its official banking domain.',
    },
    {
      label: 'Reward Points Expiry Scam',
      category: 'Phishing',
      categoryColor: 'text-verdict-dangerText',
      url: 'http://kotak-rewardpoint-redeem.in/claim',
      desc: 'Reward redemption lure using Kotak branding on an unofficial domain.',
    },
    {
      label: 'Direct IP Address Link',
      category: 'Suspicious',
      categoryColor: 'text-verdict-warnText',
      url: 'http://192.168.1.105:8080/secure-update/login',
      desc: 'Uses a raw IP address and non-standard port instead of a bank domain.',
    },
  ];

  const executeScan = async (targetUrl) => {
    const inputToScan = (targetUrl || url).trim();
    if (!inputToScan) {
      setError('Please provide a valid URL string to evaluate.');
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
      const data = await apiService.scanUrl(inputToScan);
      setScanResult(data);
      if (onScanComplete) onScanComplete(data, inputToScan);
    } catch (err) {
      console.error('Scan request error:', err);
      const diag = diagnoseApiError(err, '/api/v1/urls/scan');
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

  const handleCopy = (text) => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  const handleClear = () => {
    setUrl('');
    setScanResult(null);
    setError(null);
  };

  // Determine protocol prefix
  const getProtocolDetails = (rawUrl) => {
    if (!rawUrl) return null;
    const lower = rawUrl.toLowerCase();
    if (lower.startsWith('https://')) {
      return { protocol: 'https', secure: true, label: 'HTTPS (SSL/TLS)' };
    }
    if (lower.startsWith('http://')) {
      return { protocol: 'http', secure: false, label: 'HTTP (Insecure)' };
    }
    return { protocol: 'none', secure: false, label: 'No Protocol Specified' };
  };

  const protocolDetails = getProtocolDetails(url);

  // Verdict Badge Helper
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

  const brandData = scanResult?.brand_analysis;
  const shapData = scanResult?.shap_explanation;
  const riskAssessment = scanResult?.risk_assessment;

  // Prepare chart data from SHAP feature attributions
  const chartData = useMemo(() => {
    if (!shapData) return [];
    const positive = (shapData.top_positive_contributors || []).slice(0, 4);
    const negative = (shapData.top_negative_contributors || []).slice(0, 3);
    const combined = [...positive, ...negative];

    return combined.map((item) => ({
      name: item.feature_name.replace(/_/g, ' '),
      shap: item.shap_value,
      value: item.feature_value,
      direction: item.direction,
      desc: item.description,
    }));
  }, [shapData]);

  // Filtered 26 features list
  const filteredFeatures = useMemo(() => {
    if (!scanResult?.features) return [];
    return Object.entries(scanResult.features).filter(([name, val]) => {
      const meta = FEATURE_CATEGORIES[name] || { cat: 'Other', desc: '' };
      // Category filter
      if (activeCategory !== 'ALL' && meta.cat !== activeCategory) {
        return false;
      }
      // Search filter
      if (featureSearch.trim()) {
        const query = featureSearch.toLowerCase();
        const matchesName = name.toLowerCase().includes(query);
        const matchesVal = String(val).toLowerCase().includes(query);
        const matchesDesc = (meta.desc || '').toLowerCase().includes(query);
        if (!matchesName && !matchesVal && !matchesDesc) return false;
      }
      return true;
    });
  }, [scanResult, activeCategory, featureSearch]);

  return (
    <div className="space-y-6">
      {/* 1. SCANNER INPUT CONSOLE */}
      <div className="cyber-card p-4 sm:p-6 space-y-5">
        <div className="border-b border-line pb-4 space-y-1">
          <h1 className="text-lg font-heading font-bold text-ink-primary">
            URL Scanner
          </h1>
          <p className="text-sm text-ink-secondary">
            Paste any suspicious banking link to check if it&apos;s real or a scam in 1 second.
          </p>
        </div>

        {/* Input Bar */}
        <div className="space-y-2.5">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <div className="absolute left-3.5 top-1/2 -translate-y-1/2 flex items-center gap-2 text-ink-secondary">
                <Globe className="w-4 h-4 text-ink-muted" />
                {protocolDetails && (
                  <span
                    className={`text-xs font-mono font-medium ${protocolDetails.secure
                      ? 'text-verdict-safeText'
                      : protocolDetails.protocol === 'http'
                        ? 'text-verdict-dangerText'
                        : 'text-ink-muted'
                      }`}
                  >
                    {protocolDetails.protocol === 'none' ? '' : protocolDetails.protocol.toUpperCase()}
                  </span>
                )}
              </div>

              <input
                type="text"
                placeholder={t('urlScan.inputPlaceholder', {}, 'https://example-bank-login.in')}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && executeScan()}
                className={`w-full h-11 pr-10 rounded-lg bg-surface border border-line-strong text-base sm:text-sm font-mono text-ink-primary placeholder:text-ink-muted focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition-colors ${protocolDetails && protocolDetails.protocol !== 'none' ? 'pl-24' : 'pl-10'}`}
              />

              {url && (
                <button
                  type="button"
                  onClick={() => setUrl('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary p-1"
                  title="Clear input"
                >
                  <XCircle className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => executeScan()}
                disabled={isScanning || !url.trim()}
                className="cyber-btn-primary h-11 px-5 w-full sm:w-auto text-sm"
              >
                {isScanning ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>{t('common.scanning', {}, 'Checking link...')}</span>
                  </>
                ) : (
                  <>
                    <span>{t('common.scanSecurity', {}, 'Check URL')}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              {(url || scanResult) && (
                <button
                  type="button"
                  onClick={handleClear}
                  className="cyber-btn-secondary h-11 px-3"
                  title="Clear result"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-ink-muted px-1">
            <span className="flex items-center space-x-1">
              <Lock className="w-3 h-3 text-verdict-safeText" />
              <span>{t('nav.sandboxNotice', {}, 'Safe Sandbox: URLs are never connected, fetched, or executed over HTTP.')}</span>
            </span>
          </div>
        </div>

        {error && (
          errorDiagnostics?.kind === 'cors_or_network' ||
          errorDiagnostics?.kind === 'timeout' ||
          (typeof error === 'string' && /network|connect|server|offline|failed|timeout|cors/i.test(error)) ? (
            <NetworkErrorCard
              title="Scanner Gateway Connection Offline"
              message="Unable to reach the PhishShield URL scanner. Check the request URL and error reason below."
              details={typeof error === 'string' ? error : JSON.stringify(error)}
              diagnostics={errorDiagnostics}
              onRetry={() => executeScan()}
              isRetrying={isScanning}
            />
          ) : (
            <div className="p-4 rounded-lg bg-verdict-dangerBg border border-verdict-dangerBorder text-xs text-verdict-dangerText flex items-start space-x-3 ">
              <AlertTriangle className="w-4 h-4 shrink-0 text-verdict-danger mt-0.5" />
              <div className="flex-1 space-y-1">
                <span className="font-semibold block font-mono text-[11px] uppercase text-verdict-dangerText">Security Engine Error:</span>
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

        {/* 2. SCAN RESULT DOSSIER */}
        {scanResult && !isScanning && (
          <div className="space-y-6">
            {/* Hero Assessment Card */}
            <div className="cyber-card p-4 sm:p-6 space-y-5">
            {/* Header info */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-line">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                  <span className="font-medium text-ink-secondary">Scanned link</span>
                  {scanResult.analyzed_at && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{scanResult.analyzed_at}</span>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-0.5">
                  <span className="text-sm font-mono font-semibold text-ink-primary break-all">
                    {scanResult.url}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(scanResult.url)}
                    className="p-1.5 rounded-md hover:bg-surface-muted text-ink-muted hover:text-ink-primary shrink-0"
                    title="Copy URL"
                  >
                    {copiedUrl ? (
                      <Check className="w-4 h-4 text-verdict-safeText" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="shrink-0 flex items-center">
                {getRiskBadge(scanResult.risk_level)}
              </div>
            </div>

            {/* Actionable Recommendation Directive */}
            {riskAssessment && (
              <div
                className={`p-4 rounded-lg border flex items-start space-x-3.5  ${riskAssessment.risk_level === 'CRITICAL' || riskAssessment.risk_level === 'HIGH'
                  ? 'bg-verdict-dangerBg border-verdict-dangerBorder text-verdict-dangerText'
                  : riskAssessment.risk_level === 'MEDIUM' || riskAssessment.risk_level === 'SUSPICIOUS'
                    ? 'bg-verdict-warnBg border-verdict-warnBorder text-verdict-warnText'
                    : 'bg-verdict-safeBg border-verdict-safeBorder text-verdict-safeText'
                  }`}
              >
                <div className="shrink-0 mt-0.5">
                  {riskAssessment.risk_level === 'CRITICAL' || riskAssessment.risk_level === 'HIGH' ? (
                    <ShieldAlert className="w-5 h-5 text-verdict-danger" />
                  ) : riskAssessment.risk_level === 'MEDIUM' || riskAssessment.risk_level === 'SUSPICIOUS' ? (
                    <AlertTriangle className="w-5 h-5 text-verdict-warn" />
                  ) : (
                    <ShieldCheck className="w-5 h-5 text-verdict-safe" />
                  )}
                </div>
                <div className="flex-1 text-sm">
                  <p className={`font-semibold mb-1 ${riskAssessment.risk_level === 'CRITICAL' || riskAssessment.risk_level === 'HIGH'
                    ? 'text-verdict-dangerText'
                    : riskAssessment.risk_level === 'MEDIUM' || riskAssessment.risk_level === 'SUSPICIOUS'
                      ? 'text-verdict-warnText'
                      : 'text-verdict-safeText'
                    }`}>
                    {localizeDirective(riskAssessment.recommendation)}
                  </p>
                  <p className="leading-relaxed text-[13.5px]">
                    {localizeRecommendation(riskAssessment.recommendation_text, riskAssessment.recommendation)}
                  </p>
                  {riskAssessment.risk_level === 'CRITICAL' && (
                    <div className="flex flex-wrap gap-2 mt-3">
                      <a
                        href="https://cybercrime.gov.in"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#991B1B] hover:opacity-90 text-white text-xs font-semibold transition-colors"
                      >
                        <ShieldAlert className="w-3.5 h-3.5" />
                        <span>Report fraud (1930 / cybercrime.gov.in)</span>
                      </a>
                      <a
                        href={`https://wa.me/?text=${encodeURIComponent(
                          `SCAM WARNING: PhishShield flagged this link as a phishing threat${scanResult?.brand_analysis?.detected_brand ? ` impersonating ${scanResult.brand_analysis.detected_brand}` : ''}: ${String(scanResult?.url || '').replace(/https?:\/\//gi, 'hxxps://').replace(/\./g, '[.]')} — Do NOT enter passwords or OTPs. Report fraud at 1930 or cybercrime.gov.in.`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#059669] hover:opacity-90 text-white text-xs font-semibold transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Share warning on WhatsApp</span>
                      </a>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Core Risk Summary (Flat 3-Column Divider Grid) */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2 border-t border-line">
              {/* Column 1: Risk Score */}
              <div className="space-y-2.5">
                <p className="text-xs font-medium text-ink-muted">Risk score</p>
                <div className="flex items-baseline gap-2">
                  <span
                    className={`text-3xl font-heading font-bold tabular-nums ${scanResult.risk_score >= 80
                      ? 'text-verdict-dangerText'
                      : scanResult.risk_score >= 60
                        ? 'text-verdict-warnText'
                        : scanResult.risk_score >= 30
                          ? 'text-verdict-warnText'
                          : 'text-verdict-safeText'
                      }`}
                  >
                    {scanResult.risk_score}%
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="w-full bg-surface-muted h-1.5 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${scanResult.risk_score >= 80
                        ? 'bg-verdict-danger'
                        : scanResult.risk_score >= 60
                          ? 'bg-verdict-warn'
                          : scanResult.risk_score >= 30
                            ? 'bg-verdict-warn'
                            : 'bg-verdict-safe'
                        }`}
                      style={{ width: `${Math.max(4, scanResult.risk_score)}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[11px] text-ink-muted">
                    <span>Safe</span>
                    <span>Suspicious</span>
                    <span>High risk</span>
                  </div>
                </div>
              </div>

              {/* Column 2: Bank Verification */}
              <div className="space-y-2 md:border-l md:border-line md:pl-6">
                <div className="flex items-center justify-between text-xs text-ink-muted">
                  <span className="font-medium">Bank verification</span>
                  <span>127-bank RBI list</span>
                </div>

                <div>
                  {brandData?.is_official_domain ? (
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-verdict-safeText flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>{brandData.detected_brand}</span>
                      </p>
                      <p className="text-xs text-ink-secondary font-mono truncate">
                        {brandData.official_domain}
                      </p>
                    </div>
                  ) : brandData?.impersonation_suspected ? (
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-verdict-dangerText flex items-center gap-1.5">
                        <ShieldAlert className="w-4 h-4 shrink-0" />
                        <span>Impersonating {brandData.detected_brand}</span>
                      </p>
                      <p className="text-xs text-ink-secondary truncate">
                        {brandData.match_type.replace(/_/g, ' ')}
                        {brandData.edit_distance >= 0 && ` (distance: ${brandData.edit_distance})`}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-ink-primary">
                        No bank domain matched
                      </p>
                      <p className="text-xs text-ink-muted">
                        Does not reference a registered Indian bank domain
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Column 3: Signal Breakdown */}
              <div className="space-y-2 md:border-l md:border-line md:pl-6">
                <p className="text-xs font-medium text-ink-muted">Detection signals</p>
                <div className="space-y-1.5 text-sm">
                  <div className="flex justify-between items-center">
                    <span className="text-ink-secondary">Baseline risk</span>
                    <span className="font-mono text-ink-primary tabular-nums">
                      {shapData ? (shapData.base_value * 100).toFixed(1) : '50.0'}%
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-ink-secondary">Calculated risk</span>
                    <span className="font-mono text-ink-primary font-semibold tabular-nums">
                      {shapData ? `${(shapData.model_output * 100).toFixed(1)}%` : `${scanResult.risk_score}%`}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-ink-secondary">Attributes checked</span>
                    <span className="font-mono text-ink-primary tabular-nums">
                      {Object.keys(scanResult.features || {}).length || 26}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 3. BANK DOMAIN COMPARISON */}
          {brandData && (
            <div className="cyber-card p-4 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-3">
                <h3 className="text-base font-heading font-semibold text-ink-primary">
                  Bank Domain Verification
                </h3>
                <span className="text-xs text-ink-muted">
                  Cross-checked against official RBI registry
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-ink-muted">Submitted domain</p>
                  <div className="font-mono text-sm font-semibold text-ink-primary break-all flex flex-wrap items-center gap-2">
                    <span>{brandData.submitted_domain}</span>
                    {brandData.is_official_domain ? (
                      <span className="cyber-badge cyber-badge-safe">Official</span>
                    ) : brandData.impersonation_suspected ? (
                      <span className="cyber-badge cyber-badge-danger">Lookalike</span>
                    ) : (
                      <span className="cyber-badge cyber-badge-neutral">Non-bank</span>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5 md:border-l md:border-line md:pl-6">
                  <p className="text-xs font-medium text-ink-muted">Matched official domain</p>
                  <div className="font-mono text-sm font-semibold text-verdict-safeText break-all">
                    {brandData.official_domain || 'No bank match'}
                  </div>
                  <p className="text-xs text-ink-secondary tabular-nums">
                    Similarity: <span className="font-medium text-ink-primary">{(brandData.similarity_score * 100).toFixed(1)}%</span>
                    {brandData.edit_distance >= 0 && (
                      <span className="ml-2">
                        · Edit distance: {brandData.edit_distance}
                      </span>
                    )}
                  </p>
                </div>
              </div>

              {/* Reasons if any */}
              {brandData.reasons && brandData.reasons.length > 0 && (
                <div className="p-3 rounded-lg bg-surface-subtle border border-line space-y-1.5">
                  <span className="text-[10px] font-mono uppercase text-ink-secondary font-semibold block">
                    Brand Analysis Findings:
                  </span>
                  <ul className="space-y-1">
                    {brandData.reasons.map((r, i) => (
                      <li key={i} className="text-xs text-ink-secondary flex items-start space-x-2">
                        <span className="text-ink-primary font-mono font-bold">•</span>
                        <span>{r}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* 4. RISK FACTORS BREAKDOWN */}
          {shapData && chartData.length > 0 && (
            <div className="cyber-card p-4 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-line pb-3">
                <h3 className="text-base font-heading font-semibold text-ink-primary">
                  Key Risk Contributors
                </h3>
                <div className="flex items-center gap-4 text-xs">
                  <span className="text-verdict-dangerText font-medium">Increases risk</span>
                  <span className="text-verdict-safeText font-medium">Reduces risk</span>
                </div>
              </div>

              <p className="text-sm text-ink-secondary leading-relaxed">
                {shapData.summary}
              </p>

              {/* Divergent Horizontal Bar Chart */}
              <div className="h-72 w-full pt-2">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={chartData}
                    layout="vertical"
                    margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                  >
                    <XAxis
                      type="number"
                      domain={['auto', 'auto']}
                      tick={{ fill: 'var(--text-muted)', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
                      tickFormatter={(val) => `${val > 0 ? '+' : ''}${val.toFixed(2)}`}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      tick={{ fill: 'var(--text-secondary)', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
                      width={112}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (active && payload && payload.length) {
                          const data = payload[0].payload;
                          return (
                            <div className="p-3 bg-surface border border-line-strong rounded-lg text-xs space-y-1.5 max-w-sm">
                              <p className="font-mono font-bold text-ink-primary uppercase text-[11px] border-b border-line pb-1">
                                {data.name}
                              </p>
                              <div className="flex justify-between text-ink-secondary font-mono text-[11px]">
                                <span>Feature Value:</span>
                                <span className="font-bold text-ink-primary">{String(data.value)}</span>
                              </div>
                              <div className="flex justify-between font-mono text-[11px]">
                                <span>SHAP Attribution:</span>
                                <span
                                  className={`font-bold ${data.shap > 0 ? 'text-verdict-dangerText' : 'text-verdict-safeText'
                                    }`}
                                >
                                  {data.shap > 0 ? '+' : ''}
                                  {data.shap.toFixed(4)}
                                </span>
                              </div>
                              <p className="text-[11px] text-ink-secondary pt-1 border-t border-line leading-relaxed">
                                {data.desc}
                              </p>
                            </div>
                          );
                        }
                        return null;
                      }}
                    />
                    <ReferenceLine x={0} stroke="var(--text-muted)" strokeDasharray="3 3" />
                    <Bar dataKey="shap" radius={[3, 3, 3, 3]}>
                      {chartData.map((entry, index) => (
                        <Cell
                          key={`cell-${index}`}
                          fill={entry.shap >= 0 ? 'var(--danger)' : 'var(--safe)'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <p className="text-xs text-ink-muted pt-2 border-t border-line">
                Shows which URL characteristics moved the risk assessment higher or lower.
              </p>
            </div>
          )}

          {/* 5. URL ATTRIBUTES BREAKDOWN */}
          <div className="cyber-card p-4 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-3">
              <h3 className="text-base font-heading font-semibold text-ink-primary">
                Inspected Link Attributes ({Object.keys(scanResult.features || {}).length})
              </h3>
              <button
                type="button"
                onClick={() => setShowAllFeatures(!showAllFeatures)}
                className="cyber-btn-secondary text-xs px-3 py-1.5"
              >
                <span>{showAllFeatures ? 'Hide attributes' : 'Show attributes'}</span>
              </button>
            </div>

            {showAllFeatures && (
              <div className="space-y-3">
                {/* Search & Category Filter Toolbar */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                  <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-surface-subtle">
                    {['ALL', 'Domain & Host', 'Lexical & Path', 'Obfuscation', 'Brand & Security'].map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setActiveCategory(cat)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${activeCategory === cat
                          ? 'bg-surface text-ink-primary '
                          : 'text-ink-secondary hover:text-ink-primary'
                          }`}
                      >
                        {cat === 'ALL' ? 'All' : cat}
                      </button>
                    ))}
                  </div>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Filter features..."
                      value={featureSearch}
                      onChange={(e) => setFeatureSearch(e.target.value)}
                      className="pl-8 pr-3 py-1.5 sm:py-1 rounded bg-surface-subtle border border-line text-base sm:text-xs font-mono text-ink-primary placeholder:text-ink-muted focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/20 w-full sm:w-44"
                    />
                  </div>
                </div>

                {/* Features Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
                  {filteredFeatures.map(([key, val]) => {
                    const meta = FEATURE_CATEGORIES[key] || { cat: 'General', desc: '' };
                    const isFlagged =
                      (key === 'has_ip' && val === 1) ||
                      (key === 'is_shortened' && val === 1) ||
                      (key === 'has_at_symbol' && val === 1) ||
                      (key === 'has_double_slash_path' && val === 1) ||
                      (key === 'has_suspicious_tld' && val === 1) ||
                      (key === 'is_https' && val === 0) ||
                      (key === 'suspicious_keyword_count' && val > 0) ||
                      (key === 'brand_impersonation_keyword' && val === 1);

                    return (
                      <div
                        key={key}
                        className={`p-2.5 rounded-lg bg-surface-subtle border transition-all ${isFlagged
                          ? 'border-verdict-dangerBorder bg-verdict-dangerBg'
                          : 'border-line hover:border-line-strong'
                          }`}
                        title={meta.desc}
                      >
                        <div className="flex items-center justify-between text-[10px] font-mono text-ink-muted mb-1">
                          <span className="truncate" title={key}>
                            {key}
                          </span>
                          {isFlagged && (
                            <span className="w-1.5 h-1.5 rounded-full bg-verdict-danger shrink-0" />
                          )}
                        </div>
                        <div
                          className={`text-xs font-mono font-bold truncate ${isFlagged ? 'text-verdict-dangerText' : 'text-ink-primary'
                            }`}
                        >
                          {typeof val === 'number'
                            ? Number.isInteger(val)
                              ? val
                              : val.toFixed(3)
                            : String(val)}
                        </div>
                        <span className="text-[9px] text-ink-muted block truncate mt-1">
                          {meta.cat}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 6. SUMMARY FINDINGS */}
          {riskAssessment && riskAssessment.reasons && riskAssessment.reasons.length > 0 && (
            <div className="cyber-card p-4 sm:p-6 space-y-3">
              <h4 className="text-base font-heading font-semibold text-ink-primary border-b border-line pb-2.5">
                Assessment Findings
              </h4>
              <ul className="space-y-2 text-sm text-ink-secondary list-disc list-inside">
                {riskAssessment.reasons.map((reason, idx) => (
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

      {/* Sample Links (directly below input initially, below results after scanning) */}
      <div className="cyber-card p-4 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 mb-3">
          <p className="text-xs font-medium text-ink-muted">
            Sample banking links
          </p>
          <span className="text-xs text-ink-muted">Select any link to run a check</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {sampleTargets.map((item, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                setUrl(item.url);
                executeScan(item.url);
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
              <p className="text-xs text-ink-secondary line-clamp-1 mb-1.5">
                {item.desc}
              </p>
              <div className="flex items-center justify-between gap-2 text-xs font-mono text-ink-muted min-w-0">
                <span className="truncate min-w-0 flex-1">{item.url}</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
