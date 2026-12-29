import React from 'react';
import { SkeletonTableRows } from '../common/SkeletonLoader';
import { useTranslation } from '../../i18n/LanguageContext';
import {
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  HelpCircle,
  AlertOctagon
} from 'lucide-react';

export default function RecentActivityTable({
  scans = [],
  isLoading = false,
  onViewAllHistory,
}) {
  const { t, localizeVerdict } = useTranslation();
  const displayScans = scans.slice(0, 6);

  const formatTimestamp = (isoString) => {
    if (!isoString) return 'Just now';
    try {
      const date = new Date(isoString);
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch {
      return 'Recent';
    }
  };

  const formatTypeLabel = (scanType) => {
    if (scanType === 'sms') return 'SMS';
    if (scanType === 'screenshot') return 'Screenshot';
    return 'URL';
  };

  const renderVerdictBadge = (item) => {
    const level = (item.risk_level || '').toUpperCase();
    if (level === 'CRITICAL' || level === 'PHISHING' || item.is_phishing) {
      return (
        <span className="cyber-badge cyber-badge-danger">
          <XCircle className="w-3.5 h-3.5" /> {localizeVerdict('CRITICAL')}
        </span>
      );
    }
    if (level === 'HIGH') {
      return (
        <span className="cyber-badge cyber-badge-warn">
          <AlertOctagon className="w-3.5 h-3.5" /> {localizeVerdict('HIGH')}
        </span>
      );
    }
    if (level === 'SUSPICIOUS' || level === 'MEDIUM') {
      return (
        <span className="cyber-badge cyber-badge-warn">
          <AlertTriangle className="w-3.5 h-3.5" /> {localizeVerdict('SUSPICIOUS')}
        </span>
      );
    }
    if (level === 'INSUFFICIENT_EVIDENCE') {
      return (
        <span className="cyber-badge cyber-badge-neutral">
          <HelpCircle className="w-3.5 h-3.5" /> {localizeVerdict('UNKNOWN')}
        </span>
      );
    }
    return (
      <span className="cyber-badge cyber-badge-safe">
        <CheckCircle2 className="w-3.5 h-3.5" /> {localizeVerdict('SAFE')}
      </span>
    );
  };

  const renderRiskScore = (item) => {
    const level = (item.risk_level || '').toUpperCase();
    if (item.risk_score === null || item.risk_score === undefined || level === 'INSUFFICIENT_EVIDENCE') {
      return <span className="text-ink-muted text-xs">—</span>;
    }
    const val = typeof item.risk_score === 'number' ? item.risk_score.toFixed(1) : item.risk_score;
    return (
      <span
        className={`font-mono tabular-nums font-medium ${
          item.risk_score >= 70
            ? 'text-verdict-dangerText'
            : item.risk_score >= 30
              ? 'text-verdict-warnText'
              : 'text-verdict-safeText'
        }`}
      >
        {val}%
      </span>
    );
  };

  return (
    <div className="p-4 sm:p-6 rounded-lg bg-surface border border-line space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-heading font-semibold text-ink-primary">
            {t('dashboard.recentScans', {}, 'Recent Scans')}
          </h2>
          <p className="text-sm text-ink-secondary">
            Latest checked links, SMS messages, and screenshots.
          </p>
        </div>

        {scans.length > 0 && (
          <button
            type="button"
            onClick={onViewAllHistory}
            className="cyber-btn-secondary text-xs self-start sm:self-auto px-3 py-1.5"
          >
            <span>{t('dashboard.viewAllHistory', {}, 'View all history')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {isLoading ? (
        <div className="divide-y divide-line">
          <SkeletonTableRows rows={4} />
        </div>
      ) : displayScans.length > 0 ? (
        <div className="overflow-x-auto -mx-4 px-4 sm:-mx-6 sm:px-6">
          <table className="w-full text-left text-sm border-collapse">
            <thead className="text-ink-muted text-xs border-b border-line">
              <tr>
                <th className="py-2.5 pr-4 font-medium">{t('common.timestamp', {}, 'Time')}</th>
                <th className="py-2.5 px-3 font-medium">{t('common.type', {}, 'Type')}</th>
                <th className="py-2.5 px-3 font-medium">{t('common.target', {}, 'Target')}</th>
                <th className="py-2.5 px-3 font-medium">{t('urlScan.targetBrand', {}, 'Bank')}</th>
                <th className="py-2.5 px-3 font-medium text-right">{t('urlScan.calibratedScore', {}, 'Risk')}</th>
                <th className="py-2.5 pl-3 text-right font-medium">{t('common.status', {}, 'Verdict')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {displayScans.map((item) => {
                const scanType = (item.scan_type || 'url').toLowerCase();

                return (
                  <tr key={item.id} className="hover:bg-surface-subtle transition-colors">
                    <td className="py-3 pr-4 font-mono text-xs text-ink-muted whitespace-nowrap tabular-nums">
                      {formatTimestamp(item.created_at)}
                    </td>
                    <td className="py-3 px-3 text-xs font-mono text-ink-secondary whitespace-nowrap">
                      {formatTypeLabel(scanType)}
                    </td>
                    <td className="py-3 px-3 font-mono text-[13px] text-ink-primary max-w-[280px] truncate" title={item.target_input}>
                      {item.target_input}
                    </td>
                    <td className="py-3 px-3 text-xs text-ink-secondary whitespace-nowrap">
                      {item.target_brand || <span className="text-ink-muted">—</span>}
                    </td>
                    <td className="py-3 px-3 text-xs text-right whitespace-nowrap">
                      {renderRiskScore(item)}
                    </td>
                    <td className="py-3 pl-3 text-right whitespace-nowrap">
                      {renderVerdictBadge(item)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="py-8 px-4 rounded-md bg-surface-subtle border border-line text-center space-y-1">
          <p className="text-sm font-medium text-ink-primary">No scans yet</p>
          <p className="text-xs text-ink-muted">Check a link, SMS, or screenshot to see your results here.</p>
        </div>
      )}
    </div>
  );
}
