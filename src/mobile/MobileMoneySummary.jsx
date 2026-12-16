import React, { useState } from 'react';
import { Compass, ChevronDown } from 'lucide-react';
import { MoneyTree } from '../components/summary/MoneySummaryPanel.jsx';
import { formatCurrency } from '../utils/formatCurrency.js';
import { moneyPlaces } from '../utils/moneyPlaces.js';
import styles from './MobileApp.module.css';

/**
 * Admin view of the mobile app: "where is the money" of the timeboard (GET /api/me/summary), collapsed by default.
 * Same total and tree as the web balance.
 */
export default function MobileMoneySummary({ summary, t }) {
  const [isOpen, setIsOpen] = useState(false);
  if (!summary) return null;
  const { walletName, accountName } = summary;
  const money = moneyPlaces(summary, { hasAccount: Boolean(accountName) });

  return (
    <div className={styles.card}>
      <button type="button" className={styles.summaryToggle} onClick={() => setIsOpen((open) => !open)} aria-expanded={isOpen}>
        <span className={styles.summaryTitle}>
          <Compass size={16} />
          {t('moneySummary.tab')}
        </span>
        <span className={styles.summaryTotal}>
          {formatCurrency(money.total)}
          <ChevronDown size={16} style={{ transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.18s ease' }} />
        </span>
      </button>
      {isOpen && (
        <div className={styles.summaryTree}>
          <MoneyTree money={money} walletName={walletName} accountName={accountName} t={t} />
        </div>
      )}
    </div>
  );
}
