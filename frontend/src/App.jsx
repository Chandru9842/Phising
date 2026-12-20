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

// Lazy-loaded views for optimal code-splitting and bundle performance
const UrlScanner = React.lazy(() => import('./components/scan/UrlScanner'));
const SmsScanner = React.lazy(() => import('./components/scan/SmsScanner'));
const ScanHistoryView = React.lazy(() => import('./components/history/ScanHistoryView'));
const ScreenshotGate = React.lazy(() => import('./components/screenshot/ScreenshotGate'));
const PrivacyDisclaimerView = React.lazy(() => import('./components/common/PrivacyDisclaimerView'));

function TabLoadingFallback() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center justify-center min-h-[350px] space-y-3 bg-white rounded-lg border border-[#E2E8F0] shadow-sm p-8">
      <div className="w-8 h-8 border-2 border-slate-200 border-t-[#0F172A] rounded-full animate-spin" />
      <span className="text-sm text-[#475569] font-mono tracking-wider">
        {t('common.loading', {}, 'Loading cybersecurity module...')}
      </span>
    </div>
  );
}

import { apiService } from './services/api';
import {
  ShieldAlert,
  ShieldCheck,
  Building2,
  Activity
} from 'lucide-react';

export default function App() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [health, setHealth] = useState({
    status: 'checking',
    app_name: 'PhishShield',
    version: '0.2.0',
    environment: 'production',
    bank_count: 127,
    services: {
      database: 'connecting',
      supported_banks_count: 127,
      url_model: 'loaded',
      sms_model: 'loaded'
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
              reason: healthRes.error || 'Security Gateway offline',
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

    // Guaranteed 1.5s skeleton presentation, then reveal real content
    const skeletonTimer = setTimeout(() => {
      if (isMounted) {
        setIsInitialLoading(false);
      }
    }, 1500);

    // Ping /api/health with cold-start retry first; secondary fetches follow once awake
    fetchHealthAndData({ background: false });

    // Background telemetry polling every 30s (does not flash cold-start UI)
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

  const resolvedBankCount =
    health?.bank_count ??
    health?.services?.supported_banks_count ??
    (banksData.length > 0 ? banksData.length : 127);

  return (
    <div className="min-h-screen bg-[#F6F8FA] text-[#0F172A] flex flex-col font-sans selection:bg-slate-200 selection:text-[#0F172A]">
      {/* Top Application Bar */}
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
        {/* Responsive Sidebar Navigation */}
        <Sidebar
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          isOpen={isSidebarOpen}
          onCloseMobile={() => setIsSidebarOpen(false)}
          bankCount={resolvedBankCount}
        />

        {/* Primary Workspace Scroll Area */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto max-w-7xl mx-auto w-full space-y-6">
          {/* Network Offline Alert — shown ONLY after all retries fail */}
          {!isWakingUp && networkDiagnostics && (
            <NetworkErrorCard
              title="Security Gateway Connection Offline"
              message="Could not reach the PhishShield detection engine after automatic cold-start retries. Check the request URL and error reason below."
              details={networkDiagnostics.reason}
              diagnostics={networkDiagnostics}
              onRetry={() => fetchHealthAndData({ background: false })}
              isRetrying={isCheckingHealth}
            />
          )}

          {/* TAB 1: OVERVIEW DASHBOARD */}
          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              {/* Telemetry Metric Cards (Real Database Numbers or Skeleton) */}
              {isInitialLoading ? (
                <SkeletonMetricCards />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-fadeIn">
                  <MetricCard
                    title="Total Scans"
                    value={stats?.total_scans !== undefined ? stats.total_scans : 0}
                    subtext="Links, SMS & screenshots checked"
                    icon={Activity}
                    color="blue"
                  />
                  <MetricCard
                    title="Scams Blocked"
                    value={stats?.phishing_detected !== undefined ? stats.phishing_detected : 0}
                    subtext={
                      stats?.total_scans > 0
                        ? `${((stats.phishing_detected / stats.total_scans) * 100).toFixed(1)}% threat rate`
                        : 'Fake links & smishing caught'
                    }
                    icon={ShieldAlert}
                    color="rose"
                  />
                  <MetricCard
                    title="Banks Protected"
                    value={resolvedBankCount}
                    subtext="Official RBI .bank.in & legacy list"
                    icon={Building2}
                    color="amber"
                  />
                  <MetricCard
                    title={t('dashboard.safeVerified', {}, 'Safe Verified')}
                    value={stats?.safe_scans !== undefined ? stats.safe_scans : 0}
                    subtext="Trusted & clean results"
                    icon={ShieldCheck}
                    color="emerald"
                  />
                </div>
              )}

              {/* Quick Scan Input Terminal */}
              <QuickScanCard onNavigateToScanner={handleQuickScan} />

              {/* Real Threat Breakdown */}
              <ThreatMapPreview history={historyData} stats={stats} />

              {/* Live Recent Activity Table */}
              <RecentActivityTable
                scans={historyData}
                isLoading={isInitialLoading || isLoadingHistory}
                onViewAllHistory={() => setActiveTab('history')}
                onSelectUrlForScan={handleQuickScan}
              />

              {/* Compact Protected Banks Summary Banner */}
              <div className="p-4 rounded-lg bg-white border border-[#E2E8F0] shadow-sm flex items-center space-x-3">
                <div className="p-2 rounded-md bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] shrink-0">
                  <Building2 className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-[#0F172A] uppercase tracking-wider font-mono">
                    {t('dashboard.protectedRegistry', {}, 'Protected Indian Banking Registry')}
                  </h4>
                  <p className="text-sm text-[#475569]">
                    {`${resolvedBankCount} ${t('dashboard.protectedRegistryDesc', {}, 'official RBI-listed banks checked against typosquatting & fake domains.')}`}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Lazy-Loaded Tab Views */}
          <TabErrorBoundary resetKey={activeTab}>
          <React.Suspense fallback={<TabLoadingFallback />}>
            {/* TAB 2: URL PHISHING SCANNER */}
            {activeTab === 'url_scan' && (
              <UrlScanner
                initialUrl={selectedScanUrl}
                onScanComplete={() => {
                  fetchHealthAndData({ background: true });
                  fetchHistory();
                }}
              />
            )}

            {/* TAB 3: SMS SMISHING SCANNER */}
            {activeTab === 'sms_scan' && (
              <SmsScanner
                initialMessage={selectedScanSms}
                onScanComplete={() => {
                  fetchHealthAndData({ background: true });
                  fetchHistory();
                }}
              />
            )}

            {/* TAB 4: SCREENSHOT THREAT SCANNER (Gated by Google Login + Razorpay) */}
            {activeTab === 'screenshot' && (
              <ScreenshotGate
                onScanComplete={() => {
                  fetchHealthAndData({ background: true });
                  fetchHistory();
                }}
              />
            )}

            {/* TAB 5: SCAN HISTORY */}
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

            {/* PRIVACY & DISCLAIMER */}
            {activeTab === 'privacy' && (
              <PrivacyDisclaimerView />
            )}
          </React.Suspense>
          </TabErrorBoundary>
        </main>
      </div>

      {/* Footer */}
      <footer className="bg-white border-t border-[#E2E8F0] px-6 py-4 text-center text-xs text-[#64748B]">
        <p className="font-mono text-xs">
          PhishShield — Brand-Aware, Explainable Phishing Protection for Indian Banking Customers.
        </p>
      </footer>
    </div>
  );
}
