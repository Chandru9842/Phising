import React from 'react';
import { WifiOff, RefreshCw, AlertCircle } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';

export default function NetworkErrorCard({
  title,
  message,
  details,
  diagnostics = null,
  onRetry,
  isRetrying = false
}) {
  const { t } = useTranslation();

  const finalTitle = title || t('network.offlineTitle', {}, 'Connection / Network Error');
  const finalMessage = message || t('network.offlineMessage', {}, 'An error occurred while communicating with the security engine. Please check your internet connection and try again.');

  const statusBadge = diagnostics?.statusCode
    ? `HTTP ${diagnostics.statusCode}`
    : diagnostics?.kind === 'timeout'
      ? 'Timeout'
      : diagnostics?.kind === 'cors_or_network'
        ? 'No Response (CORS / Network)'
        : 'Offline';

  return (
    <div className="rounded-xl border border-[#CBD5E1] bg-white overflow-hidden shadow-sm animate-fadeIn">
      {/* Top Header Strip */}
      <div className="bg-[#1D4ED8] text-white px-5 py-3 font-semibold text-xs sm:text-sm flex items-center justify-between gap-3">
        <div className="flex items-center space-x-2 min-w-0">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span className="font-mono tracking-wide uppercase truncate">Network & Security Gateway Alert</span>
        </div>
        <span className="text-[11px] font-mono opacity-90 shrink-0">{statusBadge}</span>
      </div>

      {/* Main Card Body */}
      <div className="p-5 sm:p-6 space-y-4">
        <div>
          <h3 className="text-base font-bold text-[#0F172A]">
            {finalTitle}
          </h3>
          <p className="text-xs text-[#475569] mt-1 leading-relaxed">
            {finalMessage}
          </p>
        </div>

        {/* Technical Exception & Request Diagnostics Box */}
        <div className="p-3.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-xs font-mono text-[#334155] space-y-2">
          <div className="flex items-center space-x-1.5 text-[#991B1B] font-semibold text-[11px]">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{t('network.connectionDiagnostics', {}, 'Connection Diagnostics:')}</span>
          </div>

          {diagnostics?.requestUrl && (
            <div className="text-[11px] space-y-0.5">
              <span className="text-[#64748B] block uppercase text-[10px]">Request URL</span>
              <code className="block text-[#0F172A] break-all">{diagnostics.requestUrl}</code>
            </div>
          )}

          <div className="text-[11px] space-y-0.5">
            <span className="text-[#64748B] block uppercase text-[10px]">Error Reason</span>
            <p className="text-[#475569] break-all">
              {diagnostics?.reason || details || 'Unable to reach backend. Please retry in a few seconds.'}
            </p>
          </div>

          {diagnostics?.attempts > 1 && (
            <p className="text-[10px] text-[#64748B]">
              Attempts made: {diagnostics.attempts} (automatic cold-start backoff)
            </p>
          )}
        </div>

        {/* Prominent Action Button */}
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            disabled={isRetrying}
            className="w-full py-2.5 px-4 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors shadow-sm"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRetrying ? 'animate-spin' : ''}`} />
            <span>
              {isRetrying
                ? t('network.retrying', {}, 'Waking up engine...')
                : t('network.retryButton', {}, 'Retry Connection')}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
