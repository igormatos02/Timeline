import React from 'react';
import { TimelineColor } from '../../enums/index.js';
import { PieDonut, DonutLegend } from '../ui/DonutChart.jsx';

const cardStyle = {
  background: 'var(--bg-app)',
  padding: '14px',
  borderRadius: '10px',
  border: '1px solid var(--border-glass)',
  display: 'flex',
  flexDirection: 'column',
  gap: '8px'
};
const titleStyle = { fontSize: '0.74rem', fontWeight: '800', color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.5px' };

// Charts of a header (wallet, account): a card with a title and a donut with its legend
function ChartCard({ title, children }) {
  return (
    <div style={cardStyle}>
      <div style={titleStyle}>{title}</div>
      {children}
    </div>
  );
}

/**
 * Amounts per category in a donut: rows [{ category, amount }] (biggest first), labelOf(category) gives each name
 * and `colors` the palette they take in order.
 */
export function CategoryDonutCard({ title, rows = [], labelOf, colors, centerColor, emptyLabel }) {
  const total = rows.reduce((acc, row) => acc + row.amount, 0);
  const items = rows.map((row, idx) => ({
    rawCat: row.category,
    name: labelOf(row.category),
    amount: row.amount,
    percent: total > 0 ? Math.round((row.amount / total) * 100) : 0,
    color: colors[idx % colors.length]
  }));
  return (
    <ChartCard title={title}>
      {items.length === 0 ? (
        <span style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--text-muted)', padding: '6px 0' }}>{emptyLabel}</span>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginTop: '2px' }}>
          <PieDonut items={items} centerColor={centerColor} />
          <DonutLegend items={items} />
        </div>
      )}
    </ChartCard>
  );
}

// Color of how much of the income is committed: calm while little of it is, alarming when nearly all
export const consumptionColor = (percent) => {
  if (percent <= 30) return TimelineColor.EMERALD;
  if (percent <= 50) return TimelineColor.CYAN;
  if (percent <= 75) return TimelineColor.WARNING;
  return TimelineColor.DANGER;
};

/**
 * How much of the income is committed (percent) and how much is left free, in a donut. `movedPercent` / `movedLabel`:
 * a part that is neither spent nor free (the wallet's deposits in the bank), shown apart.
 */
export function ConsumptionDonutCard({ title, percent, committedLabel, freeLabel, movedPercent = 0, movedLabel = '' }) {
  const color = consumptionColor(percent);
  const committed = Math.min(100, percent);
  const moved = Math.min(Math.max(0, movedPercent), 100 - committed);
  const items = [
    { name: committedLabel, percent: committed, color },
    ...(moved > 0 ? [{ name: movedLabel, percent: moved, color: TimelineColor.INFO }] : []),
    { name: freeLabel, percent: Math.max(0, 100 - committed - moved), color: TimelineColor.SUCCESS }
  ];
  return (
    <ChartCard title={title}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginTop: '2px' }}>
        {/* Past 999% the label would not fit in the center */}
        <PieDonut items={items} centerLabel={percent > 999 ? '999+%' : `${percent}%`} centerColor={color} />
        <DonutLegend items={items} />
      </div>
    </ChartCard>
  );
}
