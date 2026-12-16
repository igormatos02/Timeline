import React from 'react';
import { CalendarClock } from 'lucide-react';
import { useTranslation } from '../i18n/LanguageContext.jsx';
import BoardNotice from './BoardNotice.jsx';

/** Condominium without accounting start date: no entries can be created until it is set (Settings → Geral). */
export default function StartDateNotice({ canEdit, onOpenSettings }) {
  const { t } = useTranslation();
  return (
    <BoardNotice
      icon={CalendarClock}
      text={t(canEdit ? 'condoSettings.startDateMissing' : 'condoSettings.startDateMissingMember')}
      actionLabel={t('condoSettings.setStartDate')}
      onAction={canEdit ? onOpenSettings : undefined}
    />
  );
}
