import React from 'react';

export default function MetricCard({
  title,
  value,
  subtext,
  color = 'charcoal',
  trend
}) {
  const colorStyles = {
    charcoal: 'text-ink-primary',
    blue: 'text-ink-primary',
    cyan: 'text-ink-primary',
    emerald: 'text-verdict-safeText',
    rose: 'text-verdict-dangerText',
    amber: 'text-verdict-warnText',
    indigo: 'text-ink-primary',
  };

  const valueColor = colorStyles[color] || colorStyles.charcoal;

  return (
    <div className="p-5 rounded-lg bg-surface border border-line transition-colors">
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-ink-secondary mb-2 truncate">
          {title}
        </p>
        <p className={`text-[28px] leading-tight font-heading font-bold tracking-tight tabular-nums ${valueColor}`}>
          {value}
        </p>
        {subtext && (
          <p className="text-xs text-ink-muted mt-2 flex items-center gap-1.5 truncate">
            {trend && (
              <span className="text-xs font-semibold text-verdict-safeText tabular-nums shrink-0">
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
