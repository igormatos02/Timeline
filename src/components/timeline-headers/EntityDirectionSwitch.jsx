import React from 'react';
import { ArrowUpRight, ArrowDownLeft } from 'lucide-react';
import { EntityDirection, TimelineColor } from '../../enums/index.js';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import SegmentedSwitch from '../ui/SegmentedSwitch.jsx';

const SIDE_OPTIONS = [
  { id: EntityDirection.OWES, labelKey: 'individualHeader.sideOwes', icon: ArrowDownLeft, color: TimelineColor.INCOME },
  { id: EntityDirection.RECEIVES, labelKey: 'individualHeader.sideReceives', icon: ArrowUpRight, color: TimelineColor.EXPENSE }
];

/** Switch of the individual header: what the entity owes / what it has to receive (shown when it has both). */
export default function EntityDirectionSwitch({ value = EntityDirection.OWES, onChange }) {
  const { t } = useTranslation();
  return <SegmentedSwitch options={SIDE_OPTIONS} value={value} onChange={onChange} ariaLabel={t('individualHeader.sideLabel')} />;
}
