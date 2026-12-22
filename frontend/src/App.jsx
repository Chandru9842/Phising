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
    <div className="flex flex-col items-center justify-center min-h-[320px] space-y-3 bg-white rounded-lg border border-[#E2E8F0] p-8">
      <div className="w-6 h-6 border-2 border-[#E2E8F0] border-t-[#1D4ED8] rounded-full animate-spin" />
      <span className="text-sm text-[#475569]">
        {t('common.loading', {}, 'Loading...')}
      </span>
    </div>
  );
}

import { apiService } from './services/api';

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
  const [historyData, setHistoryData] = useState([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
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

  const fetchHistory = async () => {
    setIsLoadingHistory(true);
    try {
      const records = await apiService.getHistory(100);
      setHistoryData(Array.isArray(records) ? records : []);
    } catch (err) {
      console.error('History fetch error:', err);
    } finally {
      setIsLoadingHistory(false);
    }
  };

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
    if (activeTab === 'history') {
      fetchHistory();
    }
  }, [activeTab]);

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
    <div className="min-h-screen bg-[#F6F8FA] text-[#0F172A] flex flex-col font-sans selection:bg-[#DBEAFE] selection:text-[#0F172A]">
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

              <div className="pt-2 border-t border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm text-[#475569]">
                <p>
                  <strong className="text-[#0F172A] font-semibold">{`${resolvedBankCount} Indian banks`}</strong>{' '}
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
                  onScanComplete={() => {
                    fetchHealthAndData({ background: true });
                    fetchHistory();
                  }}
                />
              )}

              {activeTab === 'sms_scan' && (
                <SmsScanner
                  initialMessage={selectedScanSms}
                  onScanComplete={() => {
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
                  onRefresh={fetchHistory}
                  onSelectUrlForScan={handleQuickScan}
                  onSelectSmsForScan={handleQuickScanSms}
                  onSelectScreenshotForScan={() => setActiveTab('screenshot')}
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

      <footer className="bg-white border-t border-[#E2E8F0] px-6 py-4 text-xs text-[#64748B]">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-center sm:text-left">
            © 2026 PhishShield · Independent fraud verification for Indian banking customers.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
            <button
              type="button"
              onClick={() => handleOpenLegal('privacy')}
              className="hover:text-[#0F172A] transition-colors whitespace-nowrap"
            >
              Privacy &amp; Disclaimer
            </button>
            <button
              type="button"
              onClick={() => handleOpenLegal('terms')}
              className="hover:text-[#0F172A] transition-colors whitespace-nowrap"
            >
              Terms
            </button>
            <button
              type="button"
              onClick={() => handleOpenLegal('refund')}
              className="hover:text-[#0F172A] transition-colors whitespace-nowrap"
            >
              Refund Policy
            </button>
            <button
              type="button"
              onClick={() => handleOpenLegal('contact')}
              className="hover:text-[#0F172A] transition-colors whitespace-nowrap"
            >
              Contact
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
