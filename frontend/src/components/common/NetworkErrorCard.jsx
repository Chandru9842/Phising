import React from 'react';
import { WifiOff, RefreshCw } from 'lucide-react';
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

  const finalTitle = title || t('network.offlineTitle', {}, 'Unable to connect');
  const finalMessage = message || t('network.offlineMessage', {}, 'Could not reach the verification service. Please check your connection and try again.');

  const statusText = diagnostics?.statusCode
    ? `HTTP ${diagnostics.statusCode}`
    : diagnostics?.kind === 'timeout'
      ? 'Request timed out'
      : diagnostics?.kind === 'cors_or_network'
        ? 'Network unreachable'
        : 'Offline';

  return (
    <div className="rounded-lg border border-verdict-dangerBorder bg-surface p-5 sm:p-6 space-y-4 animate-fadeIn">
      <div className="flex items-start gap-3">
        <WifiOff className="w-5 h-5 text-verdict-danger shrink-0 mt-0.5" />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-base font-heading font-semibold text-ink-primary">
              {finalTitle}
            </h3>
            <span className="text-xs font-mono font-medium text-verdict-dangerText">{statusText}</span>
          </div>
          <p className="text-sm text-ink-secondary leading-relaxed">
            {finalMessage}
          </p>
        </div>
      </div>

      <div className="p-3.5 rounded-md bg-surface-subtle border border-line space-y-2 text-xs">
        {diagnostics?.requestUrl && (
          <div className="space-y-0.5">
            <span className="text-ink-muted font-medium block">Endpoint</span>
            <code className="block font-mono text-ink-primary break-all">{diagnostics.requestUrl}</code>
          </div>
        )}

        <div className="space-y-0.5">
          <span className="text-ink-muted font-medium block">Details</span>
          <p className="text-ink-secondary break-all">
            {diagnostics?.reason || details || 'Please retry in a few seconds.'}
          </p>
        </div>

        {diagnostics?.attempts > 1 && (
          <p className="text-ink-muted tabular-nums">
            Tried {diagnostics.attempts} times with automatic backoff.
          </p>
        )}
      </div>

      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          disabled={isRetrying}
          className="cyber-btn-primary text-sm px-4 py-2"
        >
          <RefreshCw className={`w-4 h-4 ${isRetrying ? 'animate-spin' : ''}`} />
          <span>
            {isRetrying
              ? t('network.retrying', {}, 'Connecting...')
              : t('network.retryButton', {}, 'Retry connection')}
          </span>
        </button>
      )}
    </div>
  );
}
