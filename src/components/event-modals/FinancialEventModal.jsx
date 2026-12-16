import React, { useState, useEffect, useRef } from 'react';
import {
  Zap,
  Repeat,
  ExternalLink,
  Scissors,
  Wallet
} from 'lucide-react';
import { format, parseISO, addMonths, getDaysInMonth } from 'date-fns';
import { canChangeFollowing } from '../../../shared/finance/seriesEdits.js';
import { EventRecurrence, EventPeriodicity, EventUpdateMode, EventType, TimelineColor, normalizeRecurrence, normalizePeriodicity } from '../../../shared/enums/index.js';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import { useModalEscape } from '../../hooks/useModalEscape.js';
import ModalShell from '../ui/ModalShell.jsx';
import EuroInput from '../ui/EuroInput.jsx';
import CategorySelector from '../ui/CategorySelector.jsx';
import RecurrenceSelector from '../ui/RecurrenceSelector.jsx';
import PeriodicitySelector from '../ui/PeriodicitySelector.jsx';
import MonthPickerPopover from '../ui/MonthPickerPopover.jsx';
import DueDatePicker, { clampDueDate } from '../ui/DueDatePicker.jsx';
import ToggleSwitch from '../ui/ToggleSwitch.jsx';
import BreakdownItems from '../ui/BreakdownItems.jsx';
import ObligationSelector from '../ObligationSelector.jsx';
import { EVENT_MODAL_CONFIG, resolveEventModalConfig } from './FinancialEventModalConfig.js';
import CategoryBoxSelector from '../ui/CategoryBoxSelector.jsx';
import OptionBoxGroup from '../ui/OptionBoxGroup.jsx';
import AccountSpaceSelector from '../ui/AccountSpaceSelector.jsx';
import { useTimeboard } from '../../context/TimeboardContext.jsx';
import SeriesNextChangeHint from '../ui/SeriesNextChangeHint.jsx';

export default function FinancialEventModal({
  isOpen, onClose, onSave, initialData, defaultDate, timeline, timeboardId, eventType = 'income', pockets = []
}) {
  const { isCondoflow } = useTimeboard();
  const config = resolveEventModalConfig(EVENT_MODAL_CONFIG[eventType] || EVENT_MODAL_CONFIG.income, isCondoflow);
  const ACCENT = config.accent;
  const { t, dateLocale } = useTranslation();
  const titleInputRef = useRef(null);

  const [isDayPickerOpen, setIsDayPickerOpen] = useState(false);
  const [isEndMonthPickerOpen, setIsEndMonthPickerOpen] = useState(false);
  const [isCategoryDropdownOpen, setIsCategoryDropdownOpen] = useState(false);
  const [endMonthPickerYear, setEndMonthPickerYear] = useState(new Date().getFullYear());
  const [updateScope, setUpdateScope] = useState(EventUpdateMode.SINGLE);
  const [breakdownItems, setBreakdownItems] = useState([]);
  // Breakdown (subparts) works like the amount editor on the event card: the "split" option appears
  // after clicking the amount, and the breakdown box only after clicking "split".
  const [isAmountFocused, setIsAmountFocused] = useState(false);
  const [isBreakdownOpen, setIsBreakdownOpen] = useState(false);

  const [obligationError, setObligationError] = useState(false);

  const isEditing = Boolean(initialData?.id || initialData?.eventId);

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    date: defaultDate || format(new Date(), 'yyyy-MM-dd'),
    dayOfMonth: 1,
    time: '09:00',
    status: config.defaultStatus,
    recurrence: EventRecurrence.RECURRING,
    periodicity: EventPeriodicity.MONTHLY,
    recurrenceEndDate: '',
    amount: '',
    initialInvestedAmount: '',
    targetAmount: '',
    labelsInput: '',
    isAutomatic: false,
    isExternal: false,
    category: config.categoryDefault,
    isObligation: false,
    obligationPersonId: '',
    pocketId: null
  });

  // Deposits into a pocket: allowed between the pocket creation date and its closing date (if any)
  const activePocket = (pockets || []).find((p) => String(p.id) === String(formData.pocketId || initialData?.pocketId || initialData?.pocket_id || ''));
  const pocketCreated = activePocket?.dateCreated || activePocket?.date_created || null;
  const pocketClosed = activePocket?.dateClosed || activePocket?.date_closed || null;
  const pocketDateRange = {
    minDate: pocketCreated ? String(pocketCreated).substring(0, 10) : null,
    maxDate: pocketClosed ? String(pocketClosed).substring(0, 10) : null
  };

  // Keep the chosen date inside the pocket range (e.g. when "add" was clicked in a month before the pocket existed)
  useEffect(() => {
    if (!isOpen || (!pocketDateRange.minDate && !pocketDateRange.maxDate) || !formData.date) return;
    const clamped = clampDueDate({ date: formData.date, day: formData.dayOfMonth }, pocketDateRange.minDate, pocketDateRange.maxDate);
    const currentBase = format(parseISO(formData.date), 'yyyy-MM-01');
    if (clamped.date !== currentBase || clamped.day !== Number(formData.dayOfMonth)) {
      setFormData((prev) => ({ ...prev, date: clamped.date, dayOfMonth: clamped.day }));
    }
  }, [isOpen, formData.date, formData.dayOfMonth, pocketDateRange.minDate, pocketDateRange.maxDate]);

  useModalEscape(isOpen, onClose, [
    [isDayPickerOpen, setIsDayPickerOpen],
    [isEndMonthPickerOpen, setIsEndMonthPickerOpen],
    [isCategoryDropdownOpen, setIsCategoryDropdownOpen]
  ]);

  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        if (titleInputRef.current) {
          titleInputRef.current.focus();
          titleInputRef.current.select();
        }
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const cfg = resolveEventModalConfig(EVENT_MODAL_CONFIG[eventType] || EVENT_MODAL_CONFIG.income, isCondoflow);

    const today = format(new Date(), 'yyyy-MM-dd');
    const targetDate = initialData?.date || defaultDate || today;

    let parsedDay = 1;
    let initialYear = new Date().getFullYear();
    try {
      const d = parseISO(targetDate);
      if (!isNaN(d.getDate())) parsedDay = d.getDate();
      if (!isNaN(d.getFullYear())) initialYear = d.getFullYear();
    } catch {
      parsedDay = 1;
      initialYear = new Date().getFullYear();
    }

    if (isEditing) {
      const initRecurrence = normalizeRecurrence(initialData);
      const initPeriodicity = normalizePeriodicity(initialData.periodicity || initialData.aggregation);
      const endRecDate = initialData.limitDate || initialData.limit_date || initialData.recurrenceEndDate || initialData.endDate || '';
      if (endRecDate) {
        try {
          const ey = parseInt(endRecDate.split('-')[0], 10);
          if (!isNaN(ey)) setEndMonthPickerYear(ey);
        } catch { }
      }

      let cat = initialData.category || cfg.categoryDefault;
      if (cfg.categoryLegacyMap && cfg.categoryLegacyMap[cat]) {
        cat = cfg.categoryLegacyMap[cat];
      }
      // Selection boxes only offer their own categories: anything else falls back to the default one
      if (cfg.useCategoryBoxes && !cfg.categoryMeta[cat]) {
        cat = cfg.categoryDefault;
      }

      setFormData({
        title: initialData.title || initialData.name || '',
        description: initialData.description || initialData.notes || '',
        date: targetDate,
        dayOfMonth: parsedDay,
        time: initialData.time || '09:00',
        status: initialData.status || cfg.defaultStatus,
        recurrence: initRecurrence,
        periodicity: initPeriodicity,
        recurrenceEndDate: endRecDate,
        amount: initialData.amount !== undefined
          ? initialData.amount
          : (cfg.showInitialTarget ? (initialData.initialInvestedAmount || '') : ''),
        initialInvestedAmount: cfg.showInitialTarget && initialData.initialInvestedAmount !== undefined && initialData.initialInvestedAmount !== null ? initialData.initialInvestedAmount : '',
        targetAmount: cfg.showInitialTarget && initialData.targetAmount !== undefined && initialData.targetAmount !== null ? initialData.targetAmount : '',
        labelsInput: Array.isArray(initialData.labels) ? initialData.labels.join(', ') : '',
        isAutomatic: Boolean(initialData.isAutomatic),
        isExternal: cfg.showIsExternal ? Boolean(initialData.isExternal !== undefined ? initialData.isExternal : initialData.is_external) : false,
        category: cat,
        isObligation: Boolean(initialData.isObligation || initialData.is_obligation),
        obligationPersonId: initialData.obligationPersonId || initialData.obligation_person_id || '',
        pocketId: initialData.pocketId || initialData.pocket_id || null
      });
      setUpdateScope(canChangeFollowing(initialData.date, format(new Date(), 'yyyy-MM-dd')) ? EventUpdateMode.SUBSEQUENT : EventUpdateMode.SINGLE);
      if (cfg.useBreakdown) {
        setBreakdownItems(initialData.breakdownItems ? JSON.parse(JSON.stringify(initialData.breakdownItems)) : []);
        setIsBreakdownOpen(Array.isArray(initialData.breakdownItems) && initialData.breakdownItems.length > 0);
        setIsAmountFocused(false);
      }
    } else {
      let defaultEndMonth = format(addMonths(parseISO(targetDate), 6), 'yyyy-MM');
      try {
        const d6 = addMonths(parseISO(targetDate), 6);
        defaultEndMonth = format(d6, 'yyyy-MM');
        setEndMonthPickerYear(d6.getFullYear());
      } catch {
        setEndMonthPickerYear(initialYear);
      }

      let cat = initialData?.category || cfg.categoryDefault;
      if (cfg.categoryLegacyMap && cfg.categoryLegacyMap[cat]) {
        cat = cfg.categoryLegacyMap[cat];
      }
      // Selection boxes only offer their own categories: anything else falls back to the default one
      if (cfg.useCategoryBoxes && !cfg.categoryMeta[cat]) {
        cat = cfg.categoryDefault;
      }

      setFormData({
        title: initialData?.title || initialData?.name || '',
        description: initialData?.description || initialData?.notes || '',
        date: targetDate,
        dayOfMonth: parsedDay,
        time: initialData?.time || '09:00',
        status: initialData?.status || cfg.defaultStatus,
        recurrence: initialData?.recurrence || EventRecurrence.RECURRING,
        periodicity: initialData?.periodicity || EventPeriodicity.MONTHLY,
        recurrenceEndDate: initialData?.recurrenceEndDate || defaultEndMonth,
        amount: initialData?.amount !== undefined ? initialData.amount : '',
        initialInvestedAmount: '',
        targetAmount: '',
        labelsInput: Array.isArray(initialData?.labels) ? initialData.labels.join(', ') : '',
        isAutomatic: Boolean(initialData?.isAutomatic),
        isExternal: cfg.showIsExternal
          ? (initialData?.isExternal !== undefined || initialData?.is_external !== undefined
            ? Boolean(initialData?.isExternal !== undefined ? initialData.isExternal : initialData.is_external)
            : Boolean(cfg.defaultIsExternal))
          : false,
        category: cat,
        isObligation: Boolean(initialData?.isObligation || initialData?.is_obligation),
        obligationPersonId: initialData?.obligationPersonId || initialData?.obligation_person_id || '',
        pocketId: initialData?.pocketId || initialData?.pocket_id || null
      });
      setUpdateScope(EventUpdateMode.SINGLE);
      if (cfg.useBreakdown) {
        setBreakdownItems(initialData?.breakdownItems ? JSON.parse(JSON.stringify(initialData.breakdownItems)) : []);
        setIsBreakdownOpen(Array.isArray(initialData?.breakdownItems) && initialData.breakdownItems.length > 0);
        setIsAmountFocused(false);
      }
    }
    setObligationError(false);
  }, [initialData, defaultDate, isOpen, eventType, isEditing, isCondoflow]);

  const totalBreakdownAmount = breakdownItems.reduce(
    (acc, it) => acc + (parseFloat(it.amount) || 0), 0
  );

  const displayedAmount = config.useBreakdown && breakdownItems.length > 0
    ? totalBreakdownAmount
    : (formData.amount !== undefined ? formData.amount : '');

  const isFirstEvent = !initialData || Boolean(initialData.isFirstOccurrence) || (!initialData.isProjected && !initialData.id?.includes('_') && (initialData.version === undefined || Number(initialData.version) === 0));

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.title.trim()) return;
    if (formData.isObligation && !formData.obligationPersonId) {
      setObligationError(true);
      return;
    }
    setObligationError(false);

    const baseYearStr = format(parseISO(formData.date), 'yyyy');
    const baseMonthStr = format(parseISO(formData.date), 'MM');
    const totalDays = getDaysInMonth(parseISO(formData.date)) || 31;

    const safeDay = Math.min(totalDays, Math.max(1, Number(formData.dayOfMonth) || 1));
    const safeDayStr = safeDay.toString().padStart(2, '0');
    const finalDate = `${baseYearStr}-${baseMonthStr}-${safeDayStr}`;

    const finalAmount = config.showAmount === false
      ? 0
      : (config.useBreakdown && breakdownItems.length > 0
          ? totalBreakdownAmount
          : (parseFloat(formData.amount) || 0));

    const finalInitialAmount = config.showInitialTarget
      ? (isFirstEvent
        ? (formData.initialInvestedAmount !== '' ? (parseFloat(formData.initialInvestedAmount) || 0) : 0)
        : (initialData?.initialInvestedAmount !== undefined ? (parseFloat(initialData.initialInvestedAmount) || 0) : 0))
      : undefined;

    const finalTargetAmount = config.showInitialTarget
      ? (formData.targetAmount !== '' ? (parseFloat(formData.targetAmount) || 0) : 0)
      : undefined;

    const labels = formData.labelsInput
      ? formData.labelsInput.split(',').map((l) => l.trim()).filter(Boolean)
      : [];

    const isRecurring = formData.recurrence === EventRecurrence.RECURRING || formData.recurrence === EventRecurrence.LIMITED;
    const recurrenceEndDate = formData.recurrence === EventRecurrence.LIMITED && formData.recurrenceEndDate
      ? formData.recurrenceEndDate
      : null;

    const payload = {
      ...(isEditing ? (initialData || {}) : {}),
      name: formData.title.trim(),
      title: formData.title.trim(),
      description: formData.description ? formData.description.trim() : '',
      notes: formData.description ? formData.description.trim() : '',
      date: finalDate,
      time: formData.time,
      status: isEditing && initialData ? (initialData.status || config.defaultStatus) : config.defaultStatus,
      recurrence: formData.recurrence,
      periodicity: formData.periodicity || EventPeriodicity.MONTHLY,
      isRecurring,
      recurrenceEndDate,
      endDate: recurrenceEndDate,
      limitDate: recurrenceEndDate,
      limit_date: recurrenceEndDate,
      amount: finalAmount,
      eventType: config.eventType,
      timelineId: timeline?.id,
      timelineOriginId: timeline?.id,
      timeboardId: timeboardId || timeline?.timeboardId || timeline?.timeboard_id || null,
      labels,
      category: formData.category || config.categoryDefault,
      isAutomatic: config.showAutomatic !== false ? Boolean(formData.isAutomatic) : false,
      isObligation: Boolean(formData.isObligation),
      obligationPersonId: formData.isObligation ? formData.obligationPersonId : null,
      // Space of the account ("Where"): a pocket, or null for the General space
      pocketId: formData.pocketId || null,
      pocket_id: formData.pocketId || null,
      updateScope: (isEditing && (initialData?.seriesId || initialData?.eventId || initialData?.isRecurring || isRecurring)) ? updateScope : undefined,
      // "Correct" an effective movement: the original occurrence is cancelled once this one is saved
      correctionOf: initialData?.correctionOf || undefined
    };

    if (config.useBreakdown) {
      payload.breakdownItems = breakdownItems.length > 0 ? breakdownItems : undefined;
    }

    if (config.showInitialTarget) {
      if (finalInitialAmount !== undefined) payload.initialInvestedAmount = finalInitialAmount;
      if (finalTargetAmount !== undefined) payload.targetAmount = finalTargetAmount;
    }

    if (config.showIsExternal) {
      payload.isExternal = formData.isExternal;
      payload.is_external = formData.isExternal;
    }

    onSave(payload);
    onClose();
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      onSubmit={handleSubmit}
      accent={ACCENT}
      icon={config.icon}
      title={
        initialData?.correctionOf
          ? t('modal.correctMovement')
          : isEditing
            ? t(config.titleKeys?.editKey)
            : t(config.titleKeys?.newKey)
      }
      subtitle={timeline?.name}
      footer={
        <>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onClose}
            style={{ padding: '8px 16px', borderRadius: '8px' }}
          >
            {t('modal.cancel')}
          </button>
          <button
            type="submit"
            className="btn btn-primary btn-sm"
            style={{
              background: ACCENT,
              borderColor: ACCENT,
              padding: '8px 20px',
              borderRadius: '8px',
              fontWeight: '800'
            }}
          >
            {isEditing
              ? t('modal.saveChanges')
              : (t(config.titleKeys?.addKey))}
          </button>
        </>
      }
    >
      <div style={{ marginBottom: '14px' }}>
        <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', marginBottom: '6px', color: 'var(--text-main)' }}>
          {t(config.titleLabelKey)}
        </label>
        <input
          ref={titleInputRef}
          type="text"
          value={formData.title}
          onChange={(e) => setFormData({ ...formData, title: e.target.value })}
          placeholder={t(config.titlePlaceholderKey)}
          required
          style={{
            width: '100%',
            padding: '10px 12px',
            background: 'var(--bg-glass)',
            border: '1px solid var(--border-glass)',
            borderRadius: '8px',
            color: 'var(--text-main)',
            fontSize: '0.88rem',
            outline: 'none',
            boxSizing: 'border-box'
          }}
        />
      </div>

      {config.showDescription && (
        <div style={{ marginBottom: '14px' }}>
          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', marginBottom: '6px', color: 'var(--text-main)' }}>
            {t(config.descriptionLabelKey)}
          </label>
          <textarea
            rows={2}
            value={formData.description}
            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
            placeholder={t(config.descriptionPlaceholderKey)}
            style={{
              width: '100%',
              padding: '10px 12px',
              background: 'var(--bg-glass)',
              border: '1px solid var(--border-glass)',
              borderRadius: '8px',
              color: 'var(--text-main)',
              fontSize: '0.88rem',
              outline: 'none',
              boxSizing: 'border-box',
              resize: 'vertical',
              fontFamily: 'inherit'
            }}
          />
        </div>
      )}

      {config.showAmount !== false && (
        <div onFocus={() => setIsAmountFocused(true)}>
          <EuroInput
            label={t(config.amountLabelKey)}
            value={displayedAmount}
            accent={ACCENT}
            readOnly={config.useBreakdown && breakdownItems.length > 0}
            background={config.useBreakdown && breakdownItems.length > 0 ? config.amountBg : undefined}
            onChange={(e) => {
              if (!config.useBreakdown || breakdownItems.length === 0) {
                setFormData((prev) => ({ ...prev, amount: e.target.value }));
              }
            }}
            labelExtra={config.useBreakdown && breakdownItems.length > 0 ? (
              <span style={{ fontSize: '0.72rem', color: ACCENT, fontWeight: '800' }}>
                ({breakdownItems.length} {t('modal.subparts').toLowerCase()})
              </span>
            ) : null}
            marginBottom={config.useBreakdown && isAmountFocused && !isBreakdownOpen ? '6px' : '14px'}
          />

          {config.useBreakdown && isAmountFocused && !isBreakdownOpen && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '14px' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setIsBreakdownOpen(true)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.74rem', padding: '4px 10px' }}
              >
                <Scissors size={13} />
                <span>{t('actionSplitValue')}</span>
              </button>
            </div>
          )}

          {config.useBreakdown && isBreakdownOpen && (
            <BreakdownItems
              items={breakdownItems}
              onChange={setBreakdownItems}
              accent={ACCENT}
              t={t}
              initialAmount={formData.amount}
            />
          )}
        </div>
      )}

      {/* Account deposits: the space that receives the money ("Where") and where the money comes from */}
      {config.eventType === EventType.INVESTMENT && (
        <>
          {(pockets || []).length > 0 && (
            <AccountSpaceSelector
              label={t('account.where')}
              pockets={pockets}
            value={formData.pocketId || null}
              onChange={(pocketId) => setFormData((prev) => ({ ...prev, pocketId }))}
              generalLabel={t('account.general')}
              color={ACCENT}
            />
          )}
          {config.showIsExternal && (
            <OptionBoxGroup
              label={t('account.depositOrigin')}
              value={formData.isExternal}
              onChange={(isExternal) => setFormData((prev) => ({ ...prev, isExternal }))}
              options={[
                { id: false, label: t('account.depositInternal'), tooltip: t('account.depositInternalDesc'), icon: Wallet, color: ACCENT },
                { id: true, label: t('account.depositExternal'), tooltip: t('account.depositExternalDesc'), icon: ExternalLink, color: TimelineColor.CYAN }
              ]}
            />
          )}
        </>
      )}

      {config.showCategories !== false && config.useCategoryBoxes && (
        <CategoryBoxSelector
          value={formData.category}
          onChange={(category) => setFormData((prev) => ({ ...prev, category }))}
          categoryMeta={config.categoryMeta}
          translationPrefix={config.translationPrefix}
          descriptionPrefix={config.categoryDescriptionPrefix}
          label={t('modal.categoryLabel')}
          t={t}
        />
      )}

      {config.showCategories !== false && !config.useCategoryBoxes && (
        <CategorySelector
          value={formData.category}
          onChange={(category) => setFormData((prev) => ({ ...prev, category }))}
          categoryMeta={config.categoryMeta}
          accent={ACCENT}
          translationPrefix={config.translationPrefix}
          t={t}
          label={t('modal.categoryLabel')}
          isOpen={isCategoryDropdownOpen}
          onToggle={() => {
            setIsCategoryDropdownOpen(!isCategoryDropdownOpen);
            setIsDayPickerOpen(false);
            setIsEndMonthPickerOpen(false);
          }}
        />
      )}

      {config.showInitialTarget && (
        <div style={{
          display: 'grid',
          gridTemplateColumns: isFirstEvent ? '1fr 1fr' : '1fr',
          gap: '12px',
          marginBottom: '14px',
          background: 'var(--bg-glass)',
          padding: '12px',
          borderRadius: '10px',
          border: '1px solid var(--border-glass)'
        }}>
          {isFirstEvent && (
            <EuroInput
              label={t('modal.initialInvestedAmount')}
              value={formData.initialInvestedAmount}
              accent={ACCENT}
              required={false}
              fontSize="0.9rem"
              marginBottom="0"
              onChange={(e) => setFormData({ ...formData, initialInvestedAmount: e.target.value })}
            />
          )}
          <EuroInput
            label={t('modal.targetAmount')}
            value={formData.targetAmount}
            accent={ACCENT}
            required={false}
            fontSize="0.9rem"
            marginBottom="0"
            onChange={(e) => setFormData({ ...formData, targetAmount: e.target.value })}
          />
        </div>
      )}

      {!isEditing && (
        <>
          <RecurrenceSelector
            value={formData.recurrence}
            onChange={(id) => {
              setFormData((prev) => {
                if (id === EventRecurrence.LIMITED && !prev.recurrenceEndDate) {
                  return {
                    ...prev,
                    recurrence: id,
                    recurrenceEndDate: format(addMonths(parseISO(prev.date || format(new Date(), 'yyyy-MM-dd')), 6), 'yyyy-MM')
                  };
                }
                return { ...prev, recurrence: id };
              });
            }}
            accent={ACCENT}
            t={t}
          />

          {(formData.recurrence === EventRecurrence.RECURRING || formData.recurrence === EventRecurrence.LIMITED) && (
            <PeriodicitySelector
              value={formData.periodicity}
              onChange={(pId) => setFormData((prev) => ({ ...prev, periodicity: pId }))}
              accent={ACCENT}
              t={t}
            />
          )}

          {formData.recurrence === EventRecurrence.LIMITED && (
            <MonthPickerPopover
              value={formData.recurrenceEndDate}
              onChange={(month) => setFormData({ ...formData, recurrenceEndDate: month })}
              accent={ACCENT}
              dateLocale={dateLocale}
              label={t('modal.endMonth')}
              isOpen={isEndMonthPickerOpen}
              onToggle={() => {
                setIsEndMonthPickerOpen(!isEndMonthPickerOpen);
                setIsDayPickerOpen(false);
                setIsCategoryDropdownOpen(false);
              }}
              year={endMonthPickerYear}
              onYearChange={setEndMonthPickerYear}
              baseDate={formData.date}
              explanation={t('modal.periodExplanation', {
                start: format(parseISO(formData.date), 'MMMM yyyy', { locale: dateLocale }),
                end: formData.recurrenceEndDate
                  ? format(parseISO(`${formData.recurrenceEndDate}-01`), 'MMMM yyyy', { locale: dateLocale })
                  : '...'
              })}
            />
          )}
        </>
      )}

      <DueDatePicker
        date={formData.date}
        day={formData.dayOfMonth}
        minDate={pocketDateRange.minDate}
        maxDate={pocketDateRange.maxDate}
        onChange={({ date, day }) => setFormData((prev) => ({ ...prev, date, dayOfMonth: day }))}
        accent={ACCENT}
        dayLabel={t('modal.dayOfMonth')}
        onOpen={() => {
          setIsEndMonthPickerOpen(false);
          setIsCategoryDropdownOpen(false);
        }}
      />

      {config.showAutomatic !== false && (
        <ToggleSwitch
          checked={formData.isAutomatic}
          onChange={(val) => setFormData({ ...formData, isAutomatic: val })}
          label={t('modal.automatic')}
          icon={Zap}
          accent={ACCENT}
        />
      )}

      {isEditing && canChangeFollowing(initialData?.date, format(new Date(), 'yyyy-MM-dd')) && (initialData?.seriesId || initialData?.eventId || initialData?.isRecurring || formData.periodicity === EventPeriodicity.RECURRING || formData.periodicity === EventPeriodicity.PERIOD) && (
        <ToggleSwitch
          checked={updateScope === EventUpdateMode.SUBSEQUENT}
          onChange={(val) => setUpdateScope(val ? EventUpdateMode.SUBSEQUENT : EventUpdateMode.SINGLE)}
          label={t('modal.changeSubsequent')}
          icon={Repeat}
          accent={ACCENT}
        />
      )}
      {isEditing && canChangeFollowing(initialData?.date, format(new Date(), 'yyyy-MM-dd')) && updateScope === EventUpdateMode.SUBSEQUENT && <SeriesNextChangeHint nextChange={initialData?.nextChange} />}

      {config.showObligations !== false && (
        <ObligationSelector
          accentColor={ACCENT}
          isObligation={formData.isObligation}
          obligationPersonId={formData.obligationPersonId}
          onToggleObligation={(val) => {
            setFormData((prev) => ({
              ...prev,
              isObligation: val,
              obligationPersonId: val ? prev.obligationPersonId : ''
            }));
            if (!val) setObligationError(false);
          }}
          onSelectPerson={(personId) => {
            setFormData((prev) => ({ ...prev, obligationPersonId: personId }));
            if (personId) setObligationError(false);
          }}
          timeboardId={timeboardId || timeline?.timeboardId || timeline?.timeboard_id}
          accentColor={ACCENT}
          showError={obligationError}
        />
      )}
    </ModalShell>
  );
}