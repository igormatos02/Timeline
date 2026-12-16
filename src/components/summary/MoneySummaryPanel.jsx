import React from 'react';
import { Landmark, PiggyBank, Wallet } from 'lucide-react';
import { TimelineColor } from '../../enums/index.js';
import { formatCurrency } from '../../utils/formatCurrency.js';
import { moneyPlaces } from '../../utils/moneyPlaces.js';

const PLACES = {
  wallet: { icon: Wallet, color: TimelineColor.INCOME },
  account: { icon: Landmark, color: TimelineColor.INVESTMENT }
};
const ROW_HEIGHT = 36;
const INDENT = 26;
const inkOf = (value) => (value < 0 ? TimelineColor.DANGER : 'var(--text-main)');
const number = { textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' };

/** A row of the tree tied to the one above it: ├ with more rows after it, └ in the last one. Its own rows go inside. */
function Branch({ isLast, children }) {
  const stroke = '1px solid var(--text-dim)';
  return (
    <div style={{ position: 'relative', paddingLeft: `${INDENT}px` }}>
      <span aria-hidden="true" style={{ position: 'absolute', left: '7px', top: 0, height: isLast ? `${ROW_HEIGHT / 2}px` : '100%', borderLeft: stroke, opacity: 0.6 }} />
      <span aria-hidden="true" style={{ position: 'absolute', left: '7px', top: `${ROW_HEIGHT / 2}px`, width: `${INDENT - 12}px`, borderTop: stroke, opacity: 0.6 }} />
      {children}
    </div>
  );
}

/** Name, part of the total (bar and percentage, when there is one) and value. */
function Row({ icon: Icon, color, name, value, percent = null, isMain = false }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minHeight: `${ROW_HEIGHT}px` }}>
      <span style={{ flex: 1, minWidth: 0, display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: isMain ? '0.86rem' : '0.8rem', fontWeight: isMain ? '700' : '500', color: isMain ? 'var(--text-main)' : 'var(--text-muted)' }}>
        {Icon && <Icon size={isMain ? 15 : 13} style={{ color, flexShrink: 0 }} />}
        <span style={{ overflowWrap: 'anywhere' }}>{name}</span>
      </span>
      {percent !== null && (
        <>
          <span aria-hidden="true" style={{ width: 'clamp(40px, 18vw, 170px)', height: '8px', borderRadius: '4px', background: 'var(--border-glass)', overflow: 'hidden', flexShrink: 0 }}>
            <span style={{ display: 'block', width: `${percent}%`, height: '100%', background: color, borderRadius: '0 4px 4px 0' }} />
          </span>
          <span style={{ ...number, width: '36px', fontSize: '0.76rem', fontWeight: '600', color: 'var(--text-muted)' }}>{percent}%</span>
        </>
      )}
      <span style={{ ...number, minWidth: '96px', fontSize: isMain ? '0.92rem' : '0.82rem', fontWeight: isMain ? '800' : '700', color: inkOf(value) }}>{formatCurrency(value)}</span>
    </div>
  );
}

/**
 * The tree of "where is the money": the wallet and the account, and the spaces of the account. With loans to pay, also
 * what is owed and the net worth. `money`: moneyPlaces result.
 */
export function MoneyTree({ money: { places, spaces, debt }, walletName, accountName, t }) {
  const names = { wallet: walletName || t('monthClosing.wallet'), account: accountName || t('monthClosing.account') };

  return (
    <>
      {places.map(({ key, value, percent }, index) => (
        <Branch key={key} isLast={index === places.length - 1}>
          <Row {...PLACES[key]} name={names[key]} value={value} percent={places.length > 1 ? percent : null} isMain />
          {key === 'account' && spaces.map((space, i) => (
            <Branch key={space.id} isLast={i === spaces.length - 1}>
              <Row
                icon={space.isGeneral ? Landmark : PiggyBank}
                color="var(--text-muted)"
                name={space.isGeneral ? t('account.general') : space.name}
                value={space.balance}
              />
            </Branch>
          ))}
        </Branch>
      ))}

      {debt && (
        <div style={{ marginTop: '8px', paddingTop: '6px', borderTop: '1px solid var(--border-glass)' }}>
          <Row name={t('moneySummary.loansToPay')} value={-debt.owed} />
          <Row name={t('moneySummary.netWorth')} value={debt.netWorth} isMain />
        </div>
      )}
    </>
  );
}

/**
 * "Where is the money": the total and its tree (MoneyTree).
 *
 * Props: summary (computeMoneySummary result), walletName / accountName (names of the timelines), asOfLabel, t
 */
export default function MoneySummaryPanel({ summary, walletName, accountName, asOfLabel, t }) {
  if (!summary) return null;
  const money = moneyPlaces(summary, { hasAccount: Boolean(accountName) });

  return (
    <div style={{ maxWidth: '680px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', paddingBottom: '6px' }}>
        <span style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
          <span style={{ fontSize: '0.9rem', fontWeight: '800', color: 'var(--text-main)' }}>{t('moneySummary.tab')}</span>
          {asOfLabel && <span style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>{t('moneySummary.asOf', { date: asOfLabel })}</span>}
        </span>
        <strong style={{ ...number, fontSize: '1.4rem', fontWeight: '800', color: inkOf(money.total) }}>{formatCurrency(money.total)}</strong>
      </div>
      <MoneyTree money={money} walletName={walletName} accountName={accountName} t={t} />
    </div>
  );
}
