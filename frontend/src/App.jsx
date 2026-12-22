import React, { useState, useEffect } from 'react';
import Navbar from './components/common/Navbar';
import Sidebar from './components/common/Sidebar';
import MetricCard from './components/common/MetricCard';
import QuickScanCard from './components/dashboard/QuickScanCard';
import ThreatMapPreview from './components/dashboard/ThreatMapPreview';
import RecentActivityTable from './components/dashboard/RecentActivityTable';
import NetworkErrorCard from './components/common/NetworkErrorCard';
import TabErrorBoundary from './components/common/TabErrorBoundary';
import { SkeletonMetricCards } from './components/common/SkeletonLoader';
import { useTranslation } from './i18n/LanguageContext';

const UrlScanner = React.lazy(() => import('./components/scan/UrlScanner'));
const SmsScanner = React.lazy(() => import('./components/scan/SmsScanner'));
const ScanHistoryView = React.lazy(() => import('./components/history/ScanHistoryView'));
const ScreenshotGate = React.lazy(() => import('./components/screenshot/ScreenshotGate'));
const PrivacyDisclaimerView = React.lazy(() => import('./components/common/PrivacyDisclaimerView'));

function TabLoadingFallback() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center justify-center min-h-[320px] space-y-3 bg-surface rounded-lg border border-line p-8">
      <div className="w-6 h-6 border-2 border-line border-t-accent rounded-full animate-spin" />
      <span className="text-sm text-ink-secondary">
        {t('common.loading', {}, 'Loading...')}
      </span>
    </div>
  );
}

import { apiService } from './services/api';
import {
  loadLocalHistory,
  saveLocalHistoryEntry,
  normalizeUrlScanRecord,
  normalizeSmsScanRecord,
  mergeHistoryRecords,
  markLocalEntriesSynced,
} from './utils/localHistory';

const HAS_FIREBASE_ENV = [
  import.meta.env.VITE_FIREBASE_API_KEY,
  import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  import.meta.env.VITE_FIREBASE_PROJECT_ID,
  import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  import.meta.env.VITE_FIREBASE_APP_ID,
].every((v) => Boolean(String(v || '').trim()));

export default function App() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [legalSection, setLegalSection] = useState('privacy');
  const [health, setHealth] = useState({
    status: 'checking',
    bank_count: 127,
    services: {
      supported_banks_count: 127,
    }
  });
  const [isCheckingHealth, setIsCheckingHealth] = useState(true);
  const [isWakingUp, setIsWakingUp] = useState(true);
  const [wakeRetryStatus, setWakeRetryStatus] = useState(null);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [banksData, setBanksData] = useState([]);
  const [historyData, setHistoryData] = useState(() => loadLocalHistory());
  const [authUser, setAuthUser] = useState(null);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const serverHistoryRef = React.useRef([]);
  const cloudHistoryRef = React.useRef([]);
  const authUserRef = React.useRef(null);
  const firebaseModuleRef = React.useRef(null);
  const [stats, setStats] = useState({
    total_scans: 0,
    phishing_detected: 0,
    brand_impersonations: 0,
    safe_scans: 0,
    protection_status: 'Active',
  });
  const [selectedScanUrl, setSelectedScanUrl] = useState(null);
  const [selectedScanSms, setSelectedScanSms] = useState(null);
  const [networkDiagnostics, setNetworkDiagnostics] = useState(null);

  const rebuildMergedHistory = React.useCallback((overrideLocal) => {
    const localRecords = Array.isArray(overrideLocal) ? overrideLocal : loadLocalHistory();
    setHistoryData(
      mergeHistoryRecords(serverHistoryRef.current, cloudHistoryRef.current, localRecords)
    );
  }, []);

  const fetchSecondaryData = async () => {
    const [banksRes, statsRes] = await Promise.all([
      apiService.getRegisteredBanks(),
      apiService.getStats(),
    ]);
    if (banksRes && banksRes.banks) {
      setBanksData(banksRes.banks);
    }
    if (statsRes) {
      setStats(statsRes);
    }
  };

  const fetchHistory = React.useCallback(async (targetUser) => {
    const activeUser = targetUser !== undefined ? targetUser : authUserRef.current;
    const fb = firebaseModuleRef.current;
    setIsLoadingHistory(true);
    try {
      let idToken = null;
      if (activeUser && typeof activeUser.getIdToken === 'function') {
        try {
          idToken = await activeUser.getIdToken();
        } catch (tokenErr) {
          console.warn('Unable to retrieve Firebase ID token for history:', tokenErr?.message || tokenErr);
        }
      }

      const serverPromise = idToken
        ? apiService.getHistory(100, {}, idToken)
        : Promise.resolve([]);
      const cloudPromise =
        activeUser?.uid && fb?.getUserScanHistory
          ? fb.getUserScanHistory(activeUser.uid, 100)
          : Promise.resolve([]);

      const [serverRecords, cloudRecords] = await Promise.all([serverPromise, cloudPromise]);
      serverHistoryRef.current = Array.isArray(serverRecords) ? serverRecords : [];
      cloudHistoryRef.current = Array.isArray(cloudRecords) ? cloudRecords : [];
      rebuildMergedHistory();
    } catch (err) {
      console.error('History fetch error:', err);
      rebuildMergedHistory();
    } finally {
      setIsLoadingHistory(false);
    }
  }, [rebuildMergedHistory]);

  const fetchHealthAndData = async ({ background = false } = {}) => {
    setIsCheckingHealth(true);
    if (!background) {
      setIsWakingUp(true);
      setNetworkDiagnostics(null);
      setWakeRetryStatus(null);
    }

    try {
      const healthRes = await apiService.getHealth({
        retries: background ? 1 : 3,
        timeoutMs: 60000,
        onRetry: ({ attempt, maxAttempts }) => {
          setIsWakingUp(true);
          setNetworkDiagnostics(null);
          setWakeRetryStatus({ attempt, maxAttempts });
        },
      });

      if (healthRes) {
        setHealth(healthRes);
        if (healthRes.status === 'disconnected') {
          setNetworkDiagnostics(
            healthRes.diagnostics || {
              reason: healthRes.error || 'Service unreachable',
            }
          );
        } else {
          setNetworkDiagnostics(null);
          await Promise.all([fetchSecondaryData(), fetchHistory()]);
        }
      }
    } catch (err) {
      console.error('Data fetch error:', err);
      setNetworkDiagnostics({
        reason: err?.message || 'Unable to reach PhishShield backend.',
      });
    } finally {
      setIsCheckingHealth(false);
      setIsWakingUp(false);
      setWakeRetryStatus(null);
    }
  };

  useEffect(() => {
    let isMounted = true;

    const skeletonTimer = setTimeout(() => {
      if (isMounted) {
        setIsInitialLoading(false);
      }
    }, 1500);

    fetchHealthAndData({ background: false });

    const interval = setInterval(() => {
      fetchHealthAndData({ background: true });
    }, 30000);

    return () => {
      isMounted = false;
      clearTimeout(skeletonTimer);
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (!HAS_FIREBASE_ENV) return undefined;
    let active = true;
    let unsubscribe = null;

    import('./firebase')
      .then((fb) => {
        if (!active || !fb?.isFirebaseConfigured) return;
        firebaseModuleRef.current = fb;
        unsubscribe = fb.subscribeToAuth(async (firebaseUser) => {
          authUserRef.current = firebaseUser;
          setAuthUser(firebaseUser);

          if (!firebaseUser) {
            cloudHistoryRef.current = [];
            rebuildMergedHistory();
            return;
          }

          // Warm payment unlock status silently alongside cloud history merge on sign-in
          if (typeof firebaseUser.getIdToken === 'function') {
            firebaseUser
              .getIdToken()
              .then((token) => (token ? apiService.getPaymentStatus(token) : null))
              .catch((err) => {
                if (err?.response?.status === 401) {
                  return firebaseUser
                    .getIdToken(true)
                    .then((fresh) => (fresh ? apiService.getPaymentStatus(fresh) : null))
                    .catch(() => null);
                }
                return null;
              });
          }

          const localRecords = loadLocalHistory();
          const cloudRecords = await fb.getUserScanHistory(firebaseUser.uid, 100);
          if (!active) return;
          cloudHistoryRef.current = Array.isArray(cloudRecords) ? cloudRecords : [];
          rebuildMergedHistory(localRecords);

          // Best-effort sync of unsynced local URL/SMS scans into Firestore
          const unsynced = localRecords.filter((item) => item && !item.synced);
          if (unsynced.length > 0) {
            const syncedIds = await fb.syncScanHistoryToFirestore(firebaseUser.uid, unsynced);
            if (syncedIds.length > 0) {
              markLocalEntriesSynced(syncedIds);
              if (active) {
                const refreshedCloud = await fb.getUserScanHistory(firebaseUser.uid, 100);
                if (active) {
                  cloudHistoryRef.current = Array.isArray(refreshedCloud) ? refreshedCloud : [];
                  rebuildMergedHistory();
                }
              }
            }
          }

          if (active) {
            fetchHistory(firebaseUser);
          }
        });
      })
      .catch((err) => {
        console.warn('Unable to initialize optional cloud sync:', err?.message || err);
      });

    return () => {
      active = false;
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [fetchHistory, rebuildMergedHistory]);

  useEffect(() => {
    if (activeTab === 'history') {
      fetchHistory();
    }
  }, [activeTab, fetchHistory]);

  const handleRecordLocalScan = React.useCallback((entry) => {
    if (!entry) return;
    const updatedLocal = saveLocalHistoryEntry(entry);
    rebuildMergedHistory(updatedLocal);

    const activeUser = authUserRef.current;
    const fb = firebaseModuleRef.current;
    if (activeUser?.uid && fb?.syncScanHistoryToFirestore) {
      fb.syncScanHistoryToFirestore(activeUser.uid, [entry]).then((syncedIds) => {
        if (syncedIds.length > 0) {
          markLocalEntriesSynced(syncedIds);
        }
      });
    }
  }, [rebuildMergedHistory]);

  const handleSignInForSync = async () => {
    if (!HAS_FIREBASE_ENV) return;
    try {
      const fb = firebaseModuleRef.current || (await import('./firebase'));
      firebaseModuleRef.current = fb;
      await fb.signInWithGoogle();
    } catch (err) {
      console.error('Google sign-in for history sync failed:', err);
    }
  };

  const handleQuickScan = (url) => {
    setSelectedScanUrl(url);
    setActiveTab('url_scan');
  };

  const handleQuickScanSms = (smsText) => {
    setSelectedScanSms(smsText);
    setActiveTab('sms_scan');
  };

  const handleOpenLegal = (sectionId = 'privacy') => {
    setLegalSection(sectionId);
    setActiveTab('privacy');
  };

  const resolvedBankCount =
    health?.bank_count ??
    health?.services?.supported_banks_count ??
    (banksData.length > 0 ? banksData.length : 127);

  return (
    <div className="min-h-screen bg-canvas text-ink-primary flex flex-col font-sans selection:bg-accent-subtle selection:text-ink-primary transition-colors">
      <Navbar
        health={health}
        isChecking={isCheckingHealth}
        isWakingUp={isWakingUp}
        wakeRetryStatus={wakeRetryStatus}
        activeTab={activeTab}
        isSidebarOpen={isSidebarOpen}
        onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
      />

      <div className="flex-1 flex flex-col md:flex-row md:items-start">
        <Sidebar
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          legalSection={legalSection}
          onOpenLegal={handleOpenLegal}
          isOpen={isSidebarOpen}
          onCloseMobile={() => setIsSidebarOpen(false)}
          bankCount={resolvedBankCount}
        />

        <main className="flex-1 p-5 sm:p-6 lg:p-8 overflow-y-auto max-w-6xl mx-auto w-full space-y-6">
          {!isWakingUp && networkDiagnostics && (
            <NetworkErrorCard
              title="Service temporarily unavailable"
              message="We could not reach the PhishShield verification service after automatic retries. Please review the details below and try again."
              details={networkDiagnostics.reason}
              diagnostics={networkDiagnostics}
              onRetry={() => fetchHealthAndData({ background: false })}
              isRetrying={isCheckingHealth}
            />
          )}

          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              <QuickScanCard onNavigateToScanner={handleQuickScan} />

              {isInitialLoading ? (
                <SkeletonMetricCards />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-fadeIn">
                  <MetricCard
                    title="Total Scans"
                    value={stats?.total_scans !== undefined ? stats.total_scans : 0}
                    subtext="Links, SMS & screenshots"
                    color="blue"
                  />
                  <MetricCard
                    title="Scams Blocked"
                    value={stats?.phishing_detected !== undefined ? stats.phishing_detected : 0}
                    subtext={
                      stats?.total_scans > 0
                        ? `${((stats.phishing_detected / stats.total_scans) * 100).toFixed(1)}% threat rate`
                        : 'Flagged phishing & smishing'
                    }
                    color="rose"
                  />
                  <MetricCard
                    title="Banks Protected"
                    value={resolvedBankCount}
                    subtext="Official RBI .bank.in registry"
                    color="amber"
                  />
                  <MetricCard
                    title={t('dashboard.safeVerified', {}, 'Safe Verified')}
                    value={stats?.safe_scans !== undefined ? stats.safe_scans : 0}
                    subtext="Clean & legitimate checks"
                    color="emerald"
                  />
                </div>
              )}

              <ThreatMapPreview
                history={historyData}
                stats={stats}
                onTrySampleScan={() => handleQuickScan('http://pnb-kyc-verify-portal.in/login.php')}
              />

              <RecentActivityTable
                scans={historyData}
                isLoading={isInitialLoading || isLoadingHistory}
                onViewAllHistory={() => setActiveTab('history')}
                onSelectUrlForScan={handleQuickScan}
              />

              <div className="pt-2 border-t border-line flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm text-ink-secondary">
                <p>
                  <strong className="text-ink-primary font-semibold">{`${resolvedBankCount} Indian banks`}</strong>{' '}
                  {t('dashboard.protectedRegistryDesc', {}, 'cross-referenced against official RBI .bank.in and legacy domains.')}
                </p>
              </div>
            </div>
          )}

          <TabErrorBoundary resetKey={activeTab}>
            <React.Suspense fallback={<TabLoadingFallback />}>
              {activeTab === 'url_scan' && (
                <UrlScanner
                  initialUrl={selectedScanUrl}
                  onScanComplete={(data, submittedUrl) => {
                    const entry = normalizeUrlScanRecord(data, submittedUrl);
                    handleRecordLocalScan(entry);
                    fetchHealthAndData({ background: true });
                    fetchHistory();
                  }}
                />
              )}

              {activeTab === 'sms_scan' && (
                <SmsScanner
                  initialMessage={selectedScanSms}
                  onScanComplete={(data, submittedMessage) => {
                    const entry = normalizeSmsScanRecord(data, submittedMessage);
                    handleRecordLocalScan(entry);
                    fetchHealthAndData({ background: true });
                    fetchHistory();
                  }}
                />
              )}

              {activeTab === 'screenshot' && (
                <ScreenshotGate
                  onScanComplete={() => {
                    fetchHealthAndData({ background: true });
                    fetchHistory();
                  }}
                />
              )}

              {activeTab === 'history' && (
                <ScanHistoryView
                  history={historyData}
                  isLoading={isLoadingHistory}
                  onRefresh={() => fetchHistory()}
                  onSelectUrlForScan={handleQuickScan}
                  onSelectSmsForScan={handleQuickScanSms}
                  onSelectScreenshotForScan={() => setActiveTab('screenshot')}
                  authUser={authUser}
                  isCloudSyncEnabled={HAS_FIREBASE_ENV}
                  onSignInForSync={handleSignInForSync}
                />
              )}

              {activeTab === 'privacy' && (
                <PrivacyDisclaimerView
                  section={legalSection}
                  onChangeSection={setLegalSection}
                />
              )}
            </React.Suspense>
          </TabErrorBoundary>
        </main>
      </div>

      <footer className="bg-surface border-t border-line px-6 py-4 text-xs text-ink-muted transition-colors">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-center sm:text-left">
            © 2026 PhishShield · Independent fraud verification for Indian banking customers.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
            <button
              type="button"
              onClick={() => handleOpenLegal('privacy')}
              className="hover:text-ink-primary transition-colors whitespace-nowrap"
            >
              Privacy &amp; Disclaimer
            </button>
            <button
              type="button"
              onClick={() => handleOpenLegal('terms')}
              className="hover:text-ink-primary transition-colors whitespace-nowrap"
            >
              Terms
            </button>
            <button
              type="button"
              onClick={() => handleOpenLegal('refund')}
              className="hover:text-ink-primary transition-colors whitespace-nowrap"
            >
              Refund Policy
            </button>
            <button
              type="button"
              onClick={() => handleOpenLegal('contact')}
              className="hover:text-ink-primary transition-colors whitespace-nowrap"
            >
              Contact
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
