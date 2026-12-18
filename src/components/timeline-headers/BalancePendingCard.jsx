import React from 'react';
import { TimelineType } from '../../enums/index.js';
import { formatCurrency } from '../../utils/formatCurrency';
import { PieDonut } from '../ui/DonutChart.jsx';

/**
 * Movements still to be done on one side (income or outflows) of the balance header: how many, and a pie of how
 * many are in the wallet and in the account. `side` comes from pendingByPlace: { [TimelineType.WALLET],
 * [TimelineType.INVESTMENT] } with { count, amount }.
 */
export default function BalancePendingCard({ title, side, walletName, walletColor, accountName, accountColor }) {
  const places = [
    { key: TimelineType.WALLET, name: walletName, color: walletColor, ...side[TimelineType.WALLET] },
    { key: TimelineType.INVESTMENT, name: accountName, color: accountColor, ...side[TimelineType.INVESTMENT] }
  ];
  const total = places.reduce((sum, place) => sum + place.count, 0);
  const slices = places
    .filter((place) => place.count > 0)
    .map((place) => ({
      name: place.name,
      percent: Math.round((place.count / total) * 100),
      color: place.color,
      title: `${place.name}: ${place.count}`
    }));

  return (
    <div style={{ background: 'var(--bg-glass)', padding: '14px', borderRadius: '10px', border: '1px solid var(--border-glass)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div style={{ fontSize: '0.74rem', fontWeight: '800', color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
        {title}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
        <PieDonut items={slices} centerLabel={String(total)} centerFontSize="0.9rem" empty={total === 0} emptyLabel="0" />
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', flex: 1, minWidth: 0 }}>
          {places.map((place) => (
            <div key={place.key} style={{ display: 'flex', flexDirection: 'column', gap: '1px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', fontSize: '0.74rem' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: 'var(--text-dim)', minWidth: 0 }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: place.color, flexShrink: 0 }} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{place.name}</span>
                </span>
                <strong style={{ color: 'var(--text-main)' }}>{place.count}</strong>
              </div>
              <span style={{ fontSize: '0.68rem', color: 'var(--text-dim)', paddingLeft: '14px' }}>{formatCurrency(place.amount)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
