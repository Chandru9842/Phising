import React from 'react';
import { AlertTriangle, RefreshCw, Loader2 } from 'lucide-react';

const CHUNK_RELOAD_STORAGE_KEY = 'phishshield_chunk_reload_ts';
const CHUNK_RELOAD_COOLDOWN_MS = 15000;

export function isChunkLoadError(error) {
  if (!error) return false;
  const name = typeof error?.name === 'string' ? error.name : '';
  const message =
    typeof error === 'string'
      ? error
      : typeof error?.message === 'string'
        ? error.message
        : '';

  if (name === 'ChunkLoadError') return true;
  return (
    /Failed to fetch dynamically imported module/i.test(message) ||
    /Importing a module script failed/i.test(message) ||
    /error loading dynamically imported module/i.test(message) ||
    /Loading chunk [\w-]+ failed/i.test(message) ||
    /Loading CSS chunk [\w-]+ failed/i.test(message) ||
    /Unable to preload CSS/i.test(message)
  );
}

export function tryChunkReload() {
  if (typeof window === 'undefined') return false;
  try {
    const rawTs = window.sessionStorage?.getItem(CHUNK_RELOAD_STORAGE_KEY);
    const lastTs = rawTs ? Number(rawTs) : 0;
    const now = Date.now();
    if (Number.isFinite(lastTs) && lastTs > 0 && now - lastTs < CHUNK_RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage?.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
  } catch {
    // If sessionStorage is blocked, avoid an infinite automatic reload loop.
    return false;
  }

  window.location.reload();
  return true;
}

export function clearChunkReloadFlag() {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage?.removeItem(CHUNK_RELOAD_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
}

export default class TabErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      isChunkError: false,
      isReloading: false,
    };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error instanceof Error ? error.message : String(error),
      isChunkError: isChunkLoadError(error),
    };
  }

  componentDidCatch(error, info) {
    console.error('View error boundary caught error:', error, info);
    if (isChunkLoadError(error)) {
      const triggered = tryChunkReload();
      if (triggered) {
        this.setState({ isReloading: true });
      }
    }
  }

  componentDidUpdate(prevProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError && !this.state.isReloading) {
      this.setState({
        hasError: false,
        errorMessage: '',
        isChunkError: false,
        isReloading: false,
      });
    }
  }

  handleManualReload = () => {
    clearChunkReloadFlag();
    if (this.state.isChunkError && typeof window !== 'undefined') {
      window.location.reload();
      return;
    }
    this.setState({
      hasError: false,
      errorMessage: '',
      isChunkError: false,
      isReloading: false,
    });
  };

  render() {
    if (this.state.isReloading) {
      return (
        <div className="cyber-card p-8 sm:p-10 flex flex-col items-center justify-center text-center space-y-3">
          <Loader2 className="w-6 h-6 text-accent animate-spin" />
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-ink-primary">
              Updating PhishShield
            </h3>
            <p className="text-xs text-ink-secondary">
              A newer version was deployed. Refreshing automatically...
            </p>
          </div>
        </div>
      );
    }

    if (this.state.hasError) {
      return (
        <div className="cyber-card p-6 sm:p-8 text-center space-y-4">
          <div className="w-11 h-11 rounded-md bg-verdict-dangerBg border border-verdict-dangerBorder text-verdict-danger flex items-center justify-center mx-auto">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-ink-primary">
              {this.state.isChunkError
                ? 'A newer version of this page is available'
                : 'Something went wrong in this view'}
            </h3>
            <p className="text-xs text-ink-secondary font-mono break-all max-w-lg mx-auto">
              {this.state.isChunkError
                ? 'Please reload the page to load the latest update.'
                : this.state.errorMessage || 'Unexpected rendering error.'}
            </p>
          </div>
          <button
            type="button"
            onClick={this.handleManualReload}
            className="cyber-btn-primary text-xs px-4 py-2 inline-flex items-center space-x-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{this.state.isChunkError ? 'Reload Page' : 'Reload View'}</span>
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
