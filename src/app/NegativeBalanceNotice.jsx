import React, { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { TrendingDown } from 'lucide-react';
import { TimelineType, isWalletTimelineType, normalizeTimelineType } from '../enums/index.js';
import { useTranslation } from '../i18n/LanguageContext.jsx';
import { computeMoneySummary } from '../../shared/finance/moneySummary.js';
import { accountInitialValue } from '../../shared/finance/savingsSpaces.js';
import { formatCurrency } from '../utils/formatCurrency.js';
import { negativePlaces } from '../utils/moneyPlaces.js';
import BoardNotice from './BoardNotice.jsx';

/** Warns that the wallet, the current account or a pocket is below zero today, with a shortcut to the initial values. */
export default function NegativeBalanceNotice({ timelines, events, ledgerRows, pockets, fromMonth, onOpenSettings }) {
  const { t } = useTranslation();
  const [hidden, setHidden] = useState('');
  const currentMonth = format(new Date(), 'yyyy-MM');

  const places = useMemo(() => {
    const wallet = timelines.find((tl) => isWalletTimelineType(tl.type));
    const account = timelines.find((tl) => normalizeTimelineType(tl.type) === TimelineType.INVESTMENT);
    const summary = computeMoneySummary({
      ledgerRows, events, pockets, fromMonth,
      timelineTypeMap: new Map(timelines.map((tl) => [String(tl.id), tl.type])),
      asOfMonth: currentMonth,
      horizonMonth: currentMonth,
      initialAvailable: accountInitialValue(wallet),
      initialSavings: accountInitialValue(account)
    });
    return negativePlaces(summary, { walletName: wallet?.name || t('monthClosing.wallet'), generalName: t('account.general') });
  }, [timelines, events, ledgerRows, pockets, fromMonth, currentMonth, t]);

  const list = places.map(({ name, value }) => `${name} (${formatCurrency(value)})`).join(', ');
  if (!list || hidden === list) return null;
  return (
    <BoardNotice
      icon={TrendingDown}
      text={t('boardNotice.negative', { places: list })}
      actionLabel={t('boardNotice.reviewInitialValues')}
      onAction={onOpenSettings}
      onClose={() => setHidden(list)}
      closeLabel={t('common.close')}
    />
  );
}
