import React from 'react';

export default function MetricCard({
  title,
  value,
  subtext,
  color = 'charcoal',
  trend
}) {
  const colorStyles = {
    charcoal: 'text-[#0F172A]',
    blue: 'text-[#0F172A]',
    cyan: 'text-[#0F172A]',
    emerald: 'text-[#065F46]',
    rose: 'text-[#991B1B]',
    amber: 'text-[#0F172A]',
    indigo: 'text-[#0F172A]',
  };

  const valueColor = colorStyles[color] || colorStyles.charcoal;

  return (
    <div className="p-5 rounded-lg bg-white border border-[#E2E8F0] transition-colors">
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-[#475569] mb-2 truncate">
          {title}
        </p>
        <p className={`text-[28px] leading-tight font-heading font-bold tracking-tight tabular-nums ${valueColor}`}>
          {value}
        </p>
        {subtext && (
          <p className="text-xs text-[#64748B] mt-2 flex items-center gap-1.5 truncate">
            {trend && (
              <span className="text-xs font-semibold text-[#065F46] tabular-nums shrink-0">
                {trend}
              </span>
            )}
            <span className="truncate">{subtext}</span>
          </p>
        )}
      </div>
    </div>
  );
}
