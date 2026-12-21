import React from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell
} from 'recharts';
import { ArrowRight } from 'lucide-react';

export default function ThreatMapPreview({ history = [], stats = null, onTrySampleScan }) {
  const threatData = React.useMemo(() => {
    if (!history || history.length === 0) {
      if (stats && stats.total_scans > 0) {
        const fallback = [];
        if (stats.phishing_detected > 0) {
          fallback.push({ name: 'Phishing threats', count: stats.phishing_detected, fill: '#DC2626' });
        }
        if (stats.brand_impersonations > 0) {
          fallback.push({ name: 'Brand impersonation', count: stats.brand_impersonations, fill: '#991B1B' });
        }
        if (stats.safe_scans > 0) {
          fallback.push({ name: 'Safe verified', count: stats.safe_scans, fill: '#059669' });
        }
        return fallback;
      }
      return [];
    }

    let impersonationCount = 0;
    let smishingCount = 0;
    let urlPhishingCount = 0;
    let screenshotPhishCount = 0;
    let suspiciousCount = 0;
    let unconfirmedCount = 0;
    let safeCount = 0;

    history.forEach((item) => {
      const type = (item.scan_type || 'url').toLowerCase();
      const level = (item.risk_level || '').toUpperCase();

      if (item.is_brand_impersonation) {
        impersonationCount++;
      } else if (type === 'sms' && item.is_phishing) {
        smishingCount++;
      } else if (type === 'screenshot' && (level === 'CRITICAL' || level === 'HIGH' || item.is_phishing)) {
        screenshotPhishCount++;
      } else if (level === 'CRITICAL' || level === 'HIGH' || item.is_phishing) {
        urlPhishingCount++;
      } else if (level === 'SUSPICIOUS' || level === 'MEDIUM') {
        suspiciousCount++;
      } else if (level === 'INSUFFICIENT_EVIDENCE') {
        unconfirmedCount++;
      } else {
        safeCount++;
      }
    });

    const breakdown = [];
    if (impersonationCount > 0) {
      breakdown.push({ name: 'Brand impersonation', count: impersonationCount, fill: '#991B1B' });
    }
    if (screenshotPhishCount > 0) {
      breakdown.push({ name: 'Screenshot threats', count: screenshotPhishCount, fill: '#D97706' });
    }
    if (smishingCount > 0) {
      breakdown.push({ name: 'SMS scam lures', count: smishingCount, fill: '#1D4ED8' });
    }
    if (urlPhishingCount > 0) {
      breakdown.push({ name: 'Phishing links', count: urlPhishingCount, fill: '#DC2626' });
    }
    if (suspiciousCount > 0) {
      breakdown.push({ name: 'Suspicious links', count: suspiciousCount, fill: '#D97706' });
    }
    if (unconfirmedCount > 0) {
      breakdown.push({ name: 'Unconfirmed', count: unconfirmedCount, fill: '#64748B' });
    }
    if (safeCount > 0) {
      breakdown.push({ name: 'Safe verified', count: safeCount, fill: '#059669' });
    }

    return breakdown;
  }, [history, stats]);

  const totalCalculated = threatData.reduce((acc, curr) => acc + curr.count, 0);

  return (
    <div className="p-6 rounded-lg bg-white border border-[#E2E8F0] flex flex-col justify-between">
      <div>
        <div className="flex items-baseline justify-between gap-4 mb-1">
          <h2 className="text-base font-heading font-semibold text-[#0F172A]">
            Scan Breakdown
          </h2>
          <span className="text-xs text-[#64748B] tabular-nums shrink-0">
            {totalCalculated > 0 ? `${totalCalculated} analyzed` : 'No scans recorded'}
          </span>
        </div>
        <p className="text-sm text-[#475569] mb-4">
          Distribution of links, SMS messages, and screenshots checked in PhishShield.
        </p>

        {threatData.length > 0 ? (
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={threatData}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
              >
                <XAxis
                  type="number"
                  stroke="#94A3B8"
                  fontSize={12}
                  allowDecimals={false}
                />
                <YAxis
                  dataKey="name"
                  type="category"
                  stroke="#475569"
                  fontSize={12}
                  width={136}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(15, 23, 42, 0.04)' }}
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const data = payload[0].payload;
                      const percentage = totalCalculated > 0 ? ((data.count / totalCalculated) * 100).toFixed(1) : 0;
                      return (
                        <div className="p-3 rounded-md bg-white border border-[#E2E8F0] shadow-md text-xs space-y-1">
                          <p className="text-[#0F172A] font-semibold">{data.name}</p>
                          <p className="text-[#475569] tabular-nums">
                            {data.count} scans ({percentage}%)
                          </p>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                  {threatData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="py-10 px-4 flex flex-col items-center justify-center rounded-lg bg-[#F8FAFC] text-center space-y-3">
            <div className="space-y-1">
              <p className="text-sm font-medium text-[#0F172A]">No scan activity yet</p>
              <p className="text-xs text-[#64748B]">
                Run a link, SMS, or screenshot check to populate your summary.
              </p>
            </div>
            {onTrySampleScan && (
              <button
                type="button"
                onClick={onTrySampleScan}
                className="cyber-btn-secondary text-xs px-3.5 py-2"
              >
                <span>Try a sample scan</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
