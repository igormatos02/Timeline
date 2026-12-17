import React from 'react';
import { Layers, ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { BalanceViewMode, TimelineColor } from '../../enums/index.js';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import SegmentedSwitch from '../ui/SegmentedSwitch.jsx';

const MODE_OPTIONS = [
  { id: BalanceViewMode.ALL, labelKey: 'balanceHeader.viewModeAll', icon: Layers, color: TimelineColor.BALANCE },
  { id: BalanceViewMode.INCOME, labelKey: 'balanceHeader.viewModeIncome', icon: ArrowDownLeft, color: TimelineColor.INCOME },
  { id: BalanceViewMode.OUTFLOW, labelKey: 'balanceHeader.viewModeOutflow', icon: ArrowUpRight, color: TimelineColor.EXPENSE }
];

/** Segmented switch of the balance header: all movements, only income, only outflows. */
export default function BalanceModeSwitch({ value = BalanceViewMode.ALL, onChange }) {
  const { t } = useTranslation();
  return <SegmentedSwitch options={MODE_OPTIONS} value={value} onChange={onChange} ariaLabel={t('balanceHeader.viewModeLabel')} />;
}
