import React from 'react';
import { Repeat, Zap, Calendar } from 'lucide-react';
import { EventRecurrence } from '../../enums/index.js';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import SelectField from './SelectField.jsx';

/** Whether a movement happens once, repeats or repeats a set number of times (`unavailable` hides choices). */
export default function RecurrenceSelector({
  value = EventRecurrence.ONCE,
  onChange,
  label,
  isOpen,
  onToggle,
  disabled = false,
  unavailable = [],
  marginBottom = '0'
}) {
  const { t } = useTranslation();
  if (disabled) return null;

  const options = [
    { id: EventRecurrence.RECURRING, label: t('recurrence.recurring'), icon: Repeat },
    { id: EventRecurrence.ONCE, label: t('recurrence.once'), icon: Zap },
    { id: EventRecurrence.LIMITED, label: t('recurrence.limited'), icon: Calendar }
  ].filter((opt) => opt.id === value || !unavailable.includes(opt.id));

  return (
    <SelectField
      value={value}
      onChange={onChange}
      options={options}
      label={label || t('modal.recurrence')}
      isOpen={isOpen}
      onToggle={onToggle}
      marginBottom={marginBottom}
    />
  );
}
