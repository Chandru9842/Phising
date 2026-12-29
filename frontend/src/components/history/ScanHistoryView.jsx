import React, { useState, useMemo } from 'react';
import { useTranslation } from '../../i18n/LanguageContext';
import { apiService } from '../../services/api';
import { isLocalOnlyRecord } from '../../utils/localHistory';
import {
  History,
  Search,
  Filter,
  Globe,
  MessageSquare,
  Image as ImageIcon,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  AlertOctagon,
  ShieldAlert,
  ShieldCheck,
  RefreshCw,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Copy,
  Check,
  X,
  FileText,
  SlidersHorizontal,
  Landmark,
  Clock,
  RotateCcw,
  HelpCircle,
  Cpu
} from 'lucide-react';

export default function ScanHistoryView({
  history = [],
  isLoading = false,
  onRefresh,
  onSelectUrlForScan,
  onSelectSmsForScan,
  onSelectScreenshotForScan,
  authUser = null,
  isCloudSyncEnabled = false,
  onSignInForSync = null,
}) {
  const { t, localizeVerdict } = useTranslation();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState('ALL'); // 'ALL' | 'url' | 'sms' | 'screenshot'
  const [selectedVerdict, setSelectedVerdict] = useState('ALL'); // 'ALL' | 'PHISHING' | 'SUSPICIOUS' | 'SAFE' | 'INSUFFICIENT_EVIDENCE'
  const [sortBy, setSortBy] = useState('newest'); // 'newest' | 'oldest' | 'highest_risk' | 'lowest_risk'
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  // Selected record for details drawer
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [copiedTarget, setCopiedTarget] = useState(false);
  const [exportError, setExportError] = useState(null);

  // Filter and sort records
  const filteredRecords = useMemo(() => {
    return history.filter((item) => {
      // Type filter
      if (selectedType !== 'ALL') {
        const type = (item.scan_type || 'url').toLowerCase();
        if (type !== selectedType.toLowerCase()) return false;
      }

      // Verdict filter
      if (selectedVerdict !== 'ALL') {
        const level = (item.risk_level || '').toUpperCase();
        if (selectedVerdict === 'PHISHING') {
          if (level !== 'CRITICAL' && level !== 'HIGH' && level !== 'PHISHING' && !item.is_phishing) return false;
        } else if (selectedVerdict === 'SUSPICIOUS') {
          if (level !== 'SUSPICIOUS' && level !== 'MEDIUM') return false;
        } else if (selectedVerdict === 'SAFE') {
          if ((level !== 'SAFE' && level !== 'LOW') || item.is_phishing) return false;
        } else if (selectedVerdict === 'INSUFFICIENT_EVIDENCE') {
          if (level !== 'INSUFFICIENT_EVIDENCE') return false;
        }
      }

      // Search query filter
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const matchesTarget = (item.target_input || '').toLowerCase().includes(query);
        const matchesBrand = (item.target_brand || '').toLowerCase().includes(query);
        const matchesType = (item.scan_type || '').toLowerCase().includes(query);
        if (!matchesTarget && !matchesBrand && !matchesType) return false;
      }

      return true;
    }).sort((a, b) => {
      if (sortBy === 'newest') {
        return new Date(b.created_at || 0) - new Date(a.created_at || 0);
      }
      if (sortBy === 'oldest') {
        return new Date(a.created_at || 0) - new Date(b.created_at || 0);
      }
      if (sortBy === 'highest_risk') {
        return (b.risk_score || 0) - (a.risk_score || 0);
      }
      if (sortBy === 'lowest_risk') {
        return (a.risk_score || 0) - (b.risk_score || 0);
      }
      return 0;
    });
  }, [history, searchQuery, selectedType, selectedVerdict, sortBy]);

  // Pagination logic
  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
  const paginatedRecords = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredRecords.slice(start, start + pageSize);
  }, [filteredRecords, currentPage, pageSize]);

  // Reset to page 1 on filter change
  const handleTypeChange = (type) => {
    setSelectedType(type);
    setCurrentPage(1);
  };

  const handleVerdictChange = (verdict) => {
    setSelectedVerdict(verdict);
    setCurrentPage(1);
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedType('ALL');
    setSelectedVerdict('ALL');
    setSortBy('newest');
    setCurrentPage(1);
  };

  const handleCopy = (text) => {
    if (!text) return;
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedTarget(true);
    setTimeout(() => setCopiedTarget(false), 2000);
  };

  const formatDateTime = (isoString) => {
    if (!isoString) return 'Recent';
    try {
      const date = new Date(isoString);
      return date.toLocaleString([], {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
    } catch {
      return isoString;
    }
  };

  // Distinct risk badges ensuring INSUFFICIENT_EVIDENCE is never rendered as SAFE
  const getRiskBadge = (item) => {
    const level = (item.risk_level || '').toUpperCase();
    if (level === 'CRITICAL' || level === 'PHISHING' || item.is_phishing) {
      return (
        <span className="cyber-badge cyber-badge-danger">
          <ShieldAlert className="w-3.5 h-3.5 text-verdict-danger" />
          <span>{localizeVerdict('CRITICAL')}</span>
        </span>
      );
    }
    if (level === 'HIGH') {
      return (
        <span className="cyber-badge cyber-badge-warn">
          <AlertOctagon className="w-3.5 h-3.5 text-verdict-warnText" />
          <span>{localizeVerdict('HIGH')}</span>
        </span>
      );
    }
    if (level === 'SUSPICIOUS' || level === 'MEDIUM') {
      return (
        <span className="cyber-badge cyber-badge-warn">
          <AlertTriangle className="w-3.5 h-3.5 text-verdict-warn" />
          <span>{localizeVerdict('SUSPICIOUS')}</span>
        </span>
      );
    }
    if (level === 'INSUFFICIENT_EVIDENCE') {
      return (
        <span className="cyber-badge cyber-badge-neutral">
          <HelpCircle className="w-3.5 h-3.5 text-ink-secondary" />
          <span>{localizeVerdict('UNKNOWN')}</span>
        </span>
      );
    }
    return (
      <span className="cyber-badge cyber-badge-safe">
        <ShieldCheck className="w-3.5 h-3.5 text-verdict-safe" />
        <span>{localizeVerdict('SAFE')}</span>
      </span>
    );
  };

  const formatRiskScore = (score, level) => {
    if (score === null || score === undefined || level === 'INSUFFICIENT_EVIDENCE') {
      return 'N/A';
    }
    return typeof score === 'number' ? `${score.toFixed(1)}%` : `${score}%`;
  };

  const hasActiveFilters = searchQuery.trim() !== '' || selectedType !== 'ALL' || selectedVerdict !== 'ALL' || sortBy !== 'newest';

  return (
    <div className="space-y-6">
      {/* 1. Header Card */}
      <div className="cyber-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-4">
          <div>
            <h2 className="text-lg font-heading font-bold text-ink-primary">
              Scan History
            </h2>
            <p className="text-sm text-ink-secondary">
              {authUser?.email
                ? `Review URL, SMS, and screenshot scans. Synced with ${authUser.email} and saved locally.`
                : 'Review past URL, SMS, and screenshot scans. Anonymous URL and SMS scans stay saved on this device.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <span className="text-xs text-ink-muted tabular-nums">
              {history.length} total records
            </span>

            {!authUser && isCloudSyncEnabled && onSignInForSync && (
              <button
                type="button"
                onClick={onSignInForSync}
                className="cyber-btn-secondary text-xs px-3 py-1.5"
                title="Sign in with Google to sync history across devices"
              >
                <span>Sign in to sync</span>
              </button>
            )}

            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              className="cyber-btn-secondary text-xs px-3 py-1.5"
              title="Refresh scan history"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* 2. Search & Filter Bar */}
        <div className="space-y-3">
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
            {/* Search Input */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search by target URL, SMS text, screenshot file, or brand..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                className="cyber-input w-full pl-9 pr-8 py-2 text-base sm:text-sm"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary p-0.5"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Type Selector */}
            <div className="flex items-center space-x-1 p-1 bg-surface-muted rounded-lg shrink-0 overflow-x-auto">
              {[
                { id: 'ALL', label: 'All' },
                { id: 'url', label: 'URL' },
                { id: 'sms', label: 'SMS' },
                { id: 'screenshot', label: 'Screenshot' }
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleTypeChange(t.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${selectedType === t.id
                    ? 'bg-surface text-ink-primary '
                    : 'text-ink-secondary hover:text-ink-primary'
                    }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Verdict Selector */}
            <div className="flex items-center space-x-1 p-1 bg-surface-muted rounded-lg shrink-0 overflow-x-auto">
              {[
                { id: 'ALL', label: 'All verdicts' },
                { id: 'PHISHING', label: 'Phishing' },
                { id: 'SUSPICIOUS', label: 'Suspicious' },
                { id: 'SAFE', label: 'Safe' },
                { id: 'INSUFFICIENT_EVIDENCE', label: 'Unconfirmed' }
              ].map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => handleVerdictChange(v.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${selectedVerdict === v.id
                    ? 'bg-surface text-ink-primary '
                    : 'text-ink-secondary hover:text-ink-primary'
                    }`}
                >
                  {v.label}
                </button>
              ))}
            </div>

            {/* Sort Selector */}
            <div className="flex items-center space-x-2 shrink-0">
              <ArrowUpDown className="w-3.5 h-3.5 text-ink-muted" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="cyber-input py-1.5 px-2.5 text-base sm:text-xs"
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="highest_risk">Highest risk</option>
                <option value="lowest_risk">Lowest risk</option>
              </select>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="cyber-btn-secondary text-xs px-2.5 py-1.5"
                  title="Reset all filters"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Clear</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-ink-muted pt-1">
            <span className="tabular-nums">
              Showing {filteredRecords.length > 0 ? (currentPage - 1) * pageSize + 1 : 0}–
              {Math.min(currentPage * pageSize, filteredRecords.length)} of {filteredRecords.length} records
            </span>
            {hasActiveFilters && (
              <span className="text-ink-primary font-medium">Filters active</span>
            )}
          </div>
        </div>
      </div>

      {/* 3. History Table */}
      <div className="cyber-card overflow-hidden">
        {isLoading ? (
          <div className="py-16 text-center text-sm text-ink-muted flex flex-col items-center justify-center space-y-2">
            <RefreshCw className="w-5 h-5 animate-spin text-accent" />
            <span>Loading scan history...</span>
          </div>
        ) : paginatedRecords.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-subtle text-ink-muted font-medium border-b border-line">
                <tr>
                  <th className="py-3 px-4">Date &amp; time</th>
                  <th className="py-3 px-3">Type</th>
                  <th className="py-3 px-4">Scanned item</th>
                  <th className="py-3 px-4">Bank</th>
                  <th className="py-3 px-3 text-right">Risk score</th>
                  <th className="py-3 px-4">Verdict</th>
                  <th className="py-3 px-4 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-ink-secondary">
                {paginatedRecords.map((item) => {
                  const type = (item.scan_type || 'url').toLowerCase();
                  const isSms = type === 'sms';
                  const isScreenshot = type === 'screenshot';
                  const isSelected = selectedRecord?.id === item.id;
                  const formattedScore = formatRiskScore(item.risk_score, item.risk_level);

                  return (
                    <tr
                      key={item.id}
                      onClick={() => {
                        setSelectedRecord(item);
                        setExportError(null);
                      }}
                      className={`cursor-pointer transition-colors ${isSelected
                        ? 'bg-accent-subtle'
                        : 'hover:bg-surface-subtle'
                        }`}
                    >
                      <td className="py-3 px-4 font-mono tabular-nums text-[11px] text-ink-muted whitespace-nowrap">
                        {formatDateTime(item.created_at)}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap text-ink-secondary font-medium">
                        {isSms ? 'SMS' : isScreenshot ? 'Screenshot' : 'URL'}
                      </td>

                      <td className="py-3 px-4 font-mono text-ink-primary max-w-xs sm:max-w-md truncate" title={item.target_input}>
                        {item.target_input}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap text-ink-secondary">
                        {item.target_brand ? (
                          <div className="flex items-center space-x-1.5">
                            <span className="font-medium">{item.target_brand}</span>
                            {item.is_brand_impersonation && (
                              <span className="text-[11px] text-verdict-dangerText font-medium" title={item.impersonation_technique}>
                                (Lookalike)
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-ink-muted">—</span>
                        )}
                      </td>

                      <td className="py-3 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                        <span
                          className={`font-semibold ${formattedScore === 'N/A'
                            ? 'text-ink-muted'
                            : item.risk_score >= 80
                              ? 'text-verdict-dangerText'
                              : item.risk_score >= 60
                                ? 'text-verdict-warnText'
                                : item.risk_score >= 30
                                  ? 'text-verdict-warnText'
                                  : 'text-verdict-safeText'
                            }`}
                        >
                          {formattedScore}
                        </span>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        {getRiskBadge(item)}
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedRecord(item);
                            setExportError(null);
                          }}
                          className="text-xs font-medium text-accent hover:underline"
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-16 px-4 text-center space-y-3">
            <div className="w-10 h-10 rounded-md bg-surface-muted flex items-center justify-center mx-auto text-ink-muted">
              <History className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-heading font-semibold text-ink-primary">No matching records</h3>
            <p className="text-xs text-ink-secondary max-w-md mx-auto">
              {hasActiveFilters
                ? 'No scan records match your current search or filter selection. Try clearing your filters.'
                : 'No scans have been recorded yet. Run a URL, SMS, or screenshot scan to see it here.'}
            </p>
            {hasActiveFilters && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="cyber-btn-secondary text-xs"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Filters</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* 4. Pagination Footer */}
        {filteredRecords.length > pageSize && (
          <div className="p-4 bg-surface border-t border-line flex items-center justify-between text-xs font-mono">
            <span className="text-ink-secondary">
              Page {currentPage} of {totalPages}
            </span>

            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="p-1.5 rounded bg-surface-subtle border border-line text-ink-secondary hover:text-ink-primary disabled:opacity-40 disabled:cursor-not-allowed"
                title="Previous page"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="hidden sm:flex items-center flex-wrap gap-1">
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                  <button
                    key={page}
                    type="button"
                    onClick={() => setCurrentPage(page)}
                    className={`w-7 h-7 rounded text-xs transition-all ${currentPage === page
                      ? 'bg-accent text-white font-bold '
                      : 'bg-surface-subtle text-ink-secondary hover:text-ink-primary border border-line'
                      }`}
                  >
                    {page}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="p-1.5 rounded bg-surface-subtle border border-line text-ink-secondary hover:text-ink-primary disabled:opacity-40 disabled:cursor-not-allowed"
                title="Next page"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 5. Detail View Panel */}
      {selectedRecord && (
        <div className="cyber-card p-5 sm:p-6 space-y-5 animate-fadeIn">
          <div className="flex items-center justify-between border-b border-line pb-3">
            <div className="flex items-center space-x-2">
              <FileText className="w-4 h-4 text-accent" />
              <h3 className="text-sm font-heading font-semibold text-ink-primary">
                Scan details · <span className="font-mono tabular-nums text-ink-muted">#{selectedRecord.id}</span>
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedRecord(null)}
              className="text-ink-secondary hover:text-ink-primary p-1 rounded hover:bg-surface-subtle"
              title="Close details"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-px bg-line border border-line rounded-lg overflow-hidden text-xs">
            <div className="p-3.5 bg-surface-subtle">
              <span className="text-ink-muted block">Type</span>
              <span className="text-ink-primary font-semibold mt-0.5 flex items-center gap-1.5 capitalize">
                {selectedRecord.scan_type?.toLowerCase() === 'sms' ? (
                  <MessageSquare className="w-3.5 h-3.5 text-accent" />
                ) : selectedRecord.scan_type?.toLowerCase() === 'screenshot' ? (
                  <ImageIcon className="w-3.5 h-3.5 text-accent" />
                ) : (
                  <Globe className="w-3.5 h-3.5 text-accent" />
                )}
                <span>{selectedRecord.scan_type || 'URL'}</span>
              </span>
            </div>

            <div className="p-3.5 bg-surface-subtle">
              <span className="text-ink-muted block">Risk score</span>
              <span
                className={`font-heading font-semibold tabular-nums text-base mt-0.5 block ${selectedRecord.risk_score === null || selectedRecord.risk_level === 'INSUFFICIENT_EVIDENCE'
                  ? 'text-ink-muted'
                  : selectedRecord.risk_score >= 80
                    ? 'text-verdict-dangerText'
                    : selectedRecord.risk_score >= 60
                      ? 'text-verdict-warnText'
                      : selectedRecord.risk_score >= 30
                        ? 'text-verdict-warnText'
                        : 'text-verdict-safeText'
                  }`}
              >
                {formatRiskScore(selectedRecord.risk_score, selectedRecord.risk_level)}
              </span>
            </div>

            <div className="p-3.5 bg-surface-subtle">
              <span className="text-ink-muted block">Verdict</span>
              <div className="mt-1">
                {getRiskBadge(selectedRecord)}
              </div>
            </div>

            <div className="p-3.5 bg-surface-subtle">
              <span className="text-ink-muted block">Scanned at</span>
              <span className="text-ink-secondary font-mono tabular-nums text-[11px] mt-0.5 block">
                {formatDateTime(selectedRecord.created_at)}
              </span>
            </div>
          </div>

          {/* Scanned Input Content */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-ink-secondary">
              <span className="font-medium">
                {selectedRecord.scan_type === 'screenshot' ? 'Screenshot file' : 'Submitted content'}
              </span>
              <button
                type="button"
                onClick={() => handleCopy(selectedRecord.target_input)}
                className="flex items-center space-x-1 text-accent hover:underline font-medium"
              >
                {copiedTarget ? (
                  <>
                    <Check className="w-3 h-3 text-verdict-safeText" />
                    <span className="text-verdict-safeText">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>

            <div className="p-3 rounded-lg bg-surface-subtle border border-line font-mono text-xs text-ink-primary break-all select-all leading-relaxed max-h-40 overflow-y-auto">
              {selectedRecord.target_input}
            </div>
          </div>

          {/* Brand check */}
          <div className="p-4 rounded-lg bg-surface-subtle border border-line space-y-2 text-xs">
            <div className="flex items-center space-x-2 text-ink-primary font-semibold">
              <Landmark className="w-3.5 h-3.5 text-accent" />
              <span>Bank brand check</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div>
                <span className="text-ink-muted block">Matched bank</span>
                <span className="text-ink-primary font-medium">
                  {selectedRecord.target_brand || 'None identified'}
                </span>
              </div>

              <div>
                <span className="text-ink-muted block">Lookalike status</span>
                <span
                  className={
                    selectedRecord.is_brand_impersonation
                      ? 'text-verdict-dangerText font-semibold'
                      : 'text-verdict-safeText font-medium'
                  }
                >
                  {selectedRecord.is_brand_impersonation ? 'Possible impersonation' : 'No mismatch found'}
                </span>
              </div>

              <div>
                <span className="text-ink-muted block">Pattern</span>
                <span className="text-ink-secondary capitalize">
                  {selectedRecord.impersonation_technique
                    ? selectedRecord.impersonation_technique.replace(/_/g, ' ')
                    : '—'}
                </span>
              </div>
            </div>
          </div>

          {/* Recorded Reasons */}
          {selectedRecord.reasons && selectedRecord.reasons.length > 0 && (
            <div className="p-4 rounded-lg bg-surface-subtle border border-line space-y-2 text-xs">
              <span className="text-ink-primary font-semibold block">
                Key findings
              </span>
              <ul className="space-y-1 text-ink-secondary list-disc list-inside">
                {selectedRecord.reasons.map((r, rIdx) => (
                  <li key={rIdx} className="leading-relaxed">{r}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Recorded Signals */}
          {selectedRecord.shap_features && selectedRecord.shap_features.length > 0 && (
            <div className="p-4 rounded-lg bg-surface-subtle border border-line space-y-2 text-xs">
              <span className="text-ink-primary font-semibold block">
                Top contributing signals
              </span>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {selectedRecord.shap_features.map((feat, fIdx) => (
                  <span
                    key={fIdx}
                    className="px-2 py-0.5 rounded text-xs font-mono bg-surface border border-line text-ink-primary"
                  >
                    {feat.name || feat.token || JSON.stringify(feat)}
                    {feat.shap !== undefined && ` (+${feat.shap.toFixed(2)})`}
                  </span>
                ))}
              </div>
            </div>
          )}

          {exportError && (
            <div className="p-3 rounded-lg bg-verdict-dangerBg border border-verdict-dangerBorder text-xs text-verdict-dangerText flex items-center justify-between gap-2">
              <span>{exportError}</span>
              <button
                type="button"
                onClick={() => setExportError(null)}
                className="font-medium hover:underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Quick Actions */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-line">
            <span className="text-xs text-ink-muted">
              {isLocalOnlyRecord(selectedRecord)
                ? 'Saved locally in your browser.'
                : 'Historical scan records are read-only.'}
            </span>

            <div className="flex flex-wrap items-center gap-2">
              {!isLocalOnlyRecord(selectedRecord) && (
                <button
                  type="button"
                  onClick={async () => {
                    setExportError(null);
                    try {
                      await apiService.downloadDossierPdf(selectedRecord.id);
                    } catch (e) {
                      setExportError(
                        e?.response?.status === 401 || e?.response?.status === 403
                          ? 'PDF dossier export is available for analyst/admin accounts. Use Export JSON for local copies.'
                          : `PDF export failed: ${e?.message || 'Unable to download dossier.'}`
                      );
                    }
                  }}
                  className="cyber-btn-secondary text-xs flex items-center space-x-1.5"
                  title="Download PDF report"
                >
                  <FileText className="w-3.5 h-3.5 text-verdict-dangerText" />
                  <span>Export PDF</span>
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  setExportError(null);
                  try {
                    const data = isLocalOnlyRecord(selectedRecord)
                      ? selectedRecord
                      : await apiService.getDossierJson(selectedRecord.id);
                    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `phishshield-threat-dossier-${selectedRecord.id}.json`;
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                  } catch (e) {
                    setExportError(`Export failed: ${e.message}`);
                  }
                }}
                className="cyber-btn-secondary text-xs flex items-center space-x-1.5"
                title="Download JSON report"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Export JSON</span>
              </button>

              {selectedRecord.scan_type?.toLowerCase() === 'url' && onSelectUrlForScan && (
                <button
                  type="button"
                  onClick={() => onSelectUrlForScan(selectedRecord.target_input)}
                  className="cyber-btn-primary text-xs"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Re-check URL</span>
                </button>
              )}

              {selectedRecord.scan_type?.toLowerCase() === 'sms' && onSelectSmsForScan && (
                <button
                  type="button"
                  onClick={() => onSelectSmsForScan(selectedRecord.target_input)}
                  className="cyber-btn-primary text-xs"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Re-check SMS</span>
                </button>
              )}

              {selectedRecord.scan_type?.toLowerCase() === 'screenshot' && onSelectScreenshotForScan && (
                <button
                  type="button"
                  onClick={onSelectScreenshotForScan}
                  className="cyber-btn-primary text-xs"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Open Screenshot Scanner</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
