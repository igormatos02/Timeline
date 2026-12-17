import React from 'react';
import { Clock } from 'lucide-react';
import { EventPeriodicity } from '../../enums/index.js';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import SelectField from './SelectField.jsx';

/** How often a recurring movement repeats. Disabled (a movement that does not repeat), it stays empty in place. */
export default function PeriodicitySelector({
  value = EventPeriodicity.MONTHLY,
  onChange,
  label,
  isOpen,
  onToggle,
  disabled = false,
  marginBottom = '0'
}) {
  const { t } = useTranslation();
  const options = [
    { id: EventPeriodicity.MONTHLY, label: t('periodicity.monthly') },
    { id: EventPeriodicity.BIWEEKLY, label: t('periodicity.biweekly') },
    { id: EventPeriodicity.BIMONTHLY, label: t('periodicity.bimonthly') },
    { id: EventPeriodicity.SEMIANNUAL, label: t('periodicity.biannual') },
    { id: EventPeriodicity.ANNUAL, label: t('periodicity.annual') }
  ];

  return (
    <SelectField
      value={value}
      onChange={onChange}
      options={options}
      label={label || t('modal.periodicity')}
      triggerIcon={Clock}
      isOpen={isOpen}
      onToggle={onToggle}
      disabled={disabled}
      marginBottom={marginBottom}
    />
  );
}
