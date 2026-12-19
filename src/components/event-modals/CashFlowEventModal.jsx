import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Zap,
  Users,
  FileText,
  Sparkles,
  Wallet,
  ExternalLink,
  TrendingUp,
  ShoppingCart,
  Banknote,
  TrendingDown,
  ArrowLeftRight
} from 'lucide-react';
import { format, parseISO, addMonths, getDaysInMonth } from 'date-fns';
import { canChangeFollowing, isSeriesMonth } from '../../../shared/finance/seriesEdits.js';
import {
  EventRecurrence,
  EventPeriodicity,
  EventUpdateMode,
  EventType,
  EventModalTab,
  normalizeRecurrence,
  normalizePeriodicity,
  TimelineType,
  InvestmentEventCategory,
  IncomeEventCategory,
  AccountOperation,
  accountOperationEventType,
  accountOperationOf,
  isAccountOutflowOperation,
  TimelineColor
} from '../../../shared/enums/index.js';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import { useModalEscape } from '../../hooks/useModalEscape.js';
import ModalShell from '../ui/ModalShell.jsx';
import { getPaletteGradient } from '../../../shared/config/colorPalettes.js';
import { getTimelineTypeIconComponent } from '../../utils/timelineConfig.jsx';
import EuroInput from '../ui/EuroInput.jsx';
import RecurrenceSelector from '../ui/RecurrenceSelector.jsx';
import PeriodicitySelector from '../ui/PeriodicitySelector.jsx';
import MonthPickerPopover from '../ui/MonthPickerPopover.jsx';
import CategorySelector from '../ui/CategorySelector.jsx';
import ReasonField from '../ui/ReasonField.jsx';
import DueDatePicker, { clampDueDate } from '../ui/DueDatePicker.jsx';
import AccountSpaceSelector from '../ui/AccountSpaceSelector.jsx';
import OptionBoxGroup from '../ui/OptionBoxGroup.jsx';
import FloatingBreakdownPopover from '../ui/FloatingBreakdownPopover.jsx';
import ObligationSelector from '../ObligationSelector.jsx';
import { EVENT_MODAL_CONFIG, resolveEventModalConfig } from './FinancialEventModalConfig.js';
import { useTimeboard } from '../../context/TimeboardContext.jsx';
import SeriesNextChangeHint from '../ui/SeriesNextChangeHint.jsx';

// Category of an existing event mapped to the categories this form offers
const resolveCategory = (config, category) => {
  let cat = category || config.categoryDefault;
  if (config.categoryLegacyMap?.[cat]) cat = config.categoryLegacyMap[cat];
  return config.categoryMeta[cat] ? cat : config.categoryDefault;
};

/**
 * Compact form for money coming in or going out: wallet income and expenses, and deposits into the bank account
 * (with the space that receives the money and where it comes from).
 * Colors, titles, labels and categories come from FinancialEventModalConfig for the given event type.
 */
export default function CashFlowEventModal({
  isOpen,
  onClose,
  onSave,
  initialData,
  defaultDate,
  timeline,
  timeboardId,
  eventType = EventType.INCOME,
  allowTypeSwitch = false,
  // Bank account pockets (deposits choose the space that receives the money)
  pockets = []
}) {
  const { isCondoflow, baseFeeAmount } = useTimeboard();
  // Condominiums: a new condominium payment starts with the base monthly fee (settings → Geral)
  const baseFeeFor = (category) => (
    isCondoflow && (category === IncomeEventCategory.CONDO_PAYMENT || category === InvestmentEventCategory.CONDO_PAYMENT) && baseFeeAmount !== null && baseFeeAmount !== undefined
      ? String(baseFeeAmount) : ''
  );
  const [currentEventType, setCurrentEventType] = useState(
    initialData?.eventType || eventType || EventType.INCOME
  );

  useEffect(() => {
    if (isOpen) {
      setCurrentEventType(initialData?.eventType || eventType || EventType.INCOME);
    }
  }, [isOpen, initialData?.eventType, eventType]);

  const config = useMemo(
    () => resolveEventModalConfig(EVENT_MODAL_CONFIG[currentEventType] || EVENT_MODAL_CONFIG[EventType.INCOME], isCondoflow),
    [currentEventType, isCondoflow]
  );
  const { t, dateLocale } = useTranslation();
  const titleInputRef = useRef(null);

  const isInvestmentTimeline = timeline?.type === TimelineType.INVESTMENT ||
    initialData?.eventType === EventType.INVESTMENT ||
    eventType === EventType.INVESTMENT;
  // Current account of the bank account: four operations (receive / deposit from the cash wallet / pay /
  // withdraw to the cash wallet), each stored as an existing movement type; pockets never take them
  const isAccountMode = isInvestmentTimeline;
  const [accountOperation, setAccountOperation] = useState(() => accountOperationOf(initialData));
  useEffect(() => {
    if (isOpen) setAccountOperation(accountOperationOf(initialData));
  }, [isOpen, initialData]);
  const isAccountTransferOperation = isAccountMode &&
    (accountOperation === AccountOperation.DEPOSIT || accountOperation === AccountOperation.WITHDRAW);
  const isInflow = isAccountMode
    ? !isAccountOutflowOperation(accountOperation)
    : (currentEventType === EventType.INCOME || currentEventType === EventType.INVESTMENT);
  const isOutflow = isAccountMode
    ? isAccountOutflowOperation(accountOperation)
    : (currentEventType === EventType.EXPENSE || currentEventType === EventType.WITHDRAWAL);
  // Account: green for what comes in and red for what goes out, as the income and expense forms (not the account's color)
  const ACCENT = isAccountMode
    ? EVENT_MODAL_CONFIG[isInflow ? EventType.INCOME : EventType.EXPENSE].accent
    : config.accent;

  const handleTypeSwitch = (nextType) => {
    const targetType = isInvestmentTimeline && (nextType === EventType.INCOME || nextType === EventType.INVESTMENT)
      ? EventType.INVESTMENT
      : nextType;
    if (targetType === currentEventType) return;
    setCurrentEventType(targetType);
    const nextConfig = resolveEventModalConfig(EVENT_MODAL_CONFIG[targetType] || EVENT_MODAL_CONFIG[EventType.INCOME], isCondoflow);
    setFormData((prev) => ({
      ...prev,
      category: nextConfig.categoryDefault,
      status: nextConfig.defaultStatus,
      amount: prev.amount === '' ? baseFeeFor(nextConfig.categoryDefault) : prev.amount
    }));
  };

  const handleAccountOperation = (operation) => {
    if (operation === accountOperation) return;
    setAccountOperation(operation);
    handleTypeSwitch(operation === AccountOperation.PAY ? EventType.EXPENSE : EventType.INVESTMENT);
    if (operation === AccountOperation.WITHDRAW) {
      setFormData((prev) => ({ ...prev, recurrence: EventRecurrence.ONCE }));
    }
  };
  const handleFlowSwitch = (isOutflowSide) => {
    if (isAccountMode) handleAccountOperation(isOutflowSide ? AccountOperation.PAY : AccountOperation.RECEIVE);
    else handleTypeSwitch(isOutflowSide ? EventType.EXPENSE : EventType.INCOME);
  };

  const isEditing = Boolean(initialData?.id || initialData?.eventId);
  const isSeriesMovement = Boolean(initialData?.seriesId || initialData?.isRecurring || initialData?.is_recurring) ||
    (isEditing && normalizeRecurrence(initialData || {}) !== EventRecurrence.ONCE);
  // A month of a series that still repeats (not one already changed on its own): "one-time" makes it the last one
  const isRepeatingSeries = isEditing && isSeriesMovement && normalizeRecurrence(initialData || {}) !== EventRecurrence.ONCE;
  // How a series repeats only changes from the current month on, and never in a month already changed on its own
  const isRecurrenceFixed = isEditing && isSeriesMonth(initialData) &&
    (!isRepeatingSeries || !canChangeFollowing(initialData?.date, format(new Date(), 'yyyy-MM-dd')));
  const categoryMeta = config.categoryMeta;
  const isAccountDeposit = config.eventType === EventType.INVESTMENT || isInvestmentTimeline;
  // Moves between the cash wallet and the bank have no category nor person: only money changing place
  const showCategories = config.showCategories !== false && !isAccountTransferOperation;
  const allowsObligation = !isAccountTransferOperation;
  const useBreakdown = config.useBreakdown !== false;

  const effectivePockets = (pockets && pockets.length > 0) ? pockets : (timeline?.pockets || []);
  // Account movements happen in the current account (pockets only take contributions / withdrawals)
  const showSpaceSelector = false;

  // Active section disclosures / tabs
  const [activeTab, setActiveTab] = useState(EventModalTab.OBLIGATION);
  const [isBreakdownOpen, setIsBreakdownOpen] = useState(false);

  const [isCategoryOpen, setIsCategoryOpen] = useState(false);
  const [isRecurrenceOpen, setIsRecurrenceOpen] = useState(false);
  const [isPeriodicityOpen, setIsPeriodicityOpen] = useState(false);
  const [isEndMonthPickerOpen, setIsEndMonthPickerOpen] = useState(false);
  const [endMonthPickerYear, setEndMonthPickerYear] = useState(new Date().getFullYear());
  const [updateScope, setUpdateScope] = useState(EventUpdateMode.SINGLE);
  const [breakdownItems, setBreakdownItems] = useState([]);
  const [correctionReason, setCorrectionReason] = useState('');

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    date: defaultDate || format(new Date(), 'yyyy-MM-dd'),
    dayOfMonth: 1,
    time: '09:00',
    status: config.defaultStatus,
    recurrence: EventRecurrence.ONCE,
    periodicity: EventPeriodicity.MONTHLY,
    recurrenceEndDate: '',
    amount: '',
    isAutomatic: false,
    category: config.categoryDefault,
    isObligation: false,
    obligationPersonId: '',
    pocketId: null,
    isExternal: Boolean(config.defaultIsExternal)
  });
  const isPeriodChanged = isRepeatingSeries && formData.recurrence !== EventRecurrence.ONCE &&
    formData.periodicity !== normalizePeriodicity(initialData?.periodicity || initialData?.aggregation);

  // Deposits into a pocket: allowed between the pocket creation date and its closing date (if any)
  const activePocket = (effectivePockets || []).find((p) => String(p.id) === String(formData.pocketId || ''));
  const pocketMinDate = activePocket?.dateCreated || activePocket?.date_created ? String(activePocket.dateCreated || activePocket.date_created).substring(0, 10) : null;
  const pocketMaxDate = activePocket?.dateClosed || activePocket?.date_closed ? String(activePocket.dateClosed || activePocket.date_closed).substring(0, 10) : null;

  // Keep the chosen date inside the pocket range (e.g. "add" clicked in a month before the pocket existed)
  useEffect(() => {
    if (!isOpen || !isAccountDeposit || (!pocketMinDate && !pocketMaxDate) || !formData.date) return;
    const clamped = clampDueDate({ date: formData.date, day: formData.dayOfMonth }, pocketMinDate, pocketMaxDate);
    const currentBase = format(parseISO(formData.date), 'yyyy-MM-01');
    if (clamped.date !== currentBase || clamped.day !== Number(formData.dayOfMonth)) {
      setFormData((prev) => ({ ...prev, date: clamped.date, dayOfMonth: clamped.day }));
    }
  }, [isOpen, isAccountDeposit, formData.date, formData.dayOfMonth, pocketMinDate, pocketMaxDate]);

  // A single subpart is not a breakdown: closing the popover with one (or none) goes back to the plain amount
  const closeBreakdown = () => {
    setIsBreakdownOpen(false);
    if (breakdownItems.length > 1) return;
    const onlyAmount = breakdownItems[0]?.amount;
    if (onlyAmount !== undefined && onlyAmount !== '') {
      setFormData((prev) => ({ ...prev, amount: onlyAmount }));
    }
    setBreakdownItems([]);
  };

  // Escape on the breakdown popover is handled by the popover itself (onClose -> closeBreakdown)
  useModalEscape(isOpen, onClose, [
    [isBreakdownOpen, setIsBreakdownOpen],
    [isCategoryOpen, setIsCategoryOpen],
    [isRecurrenceOpen, setIsRecurrenceOpen],
    [isPeriodicityOpen, setIsPeriodicityOpen],
    [isEndMonthPickerOpen, setIsEndMonthPickerOpen]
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

    const today = format(new Date(), 'yyyy-MM-dd');
    const targetDate = initialData?.date || defaultDate || today;

    let parsedDay = 1;
    if (initialData?.dayOfMonth) {
      parsedDay = Number(initialData.dayOfMonth);
    } else if (initialData?.date) {
      try {
        const parts = initialData.date.split('-');
        if (parts.length === 3) parsedDay = parseInt(parts[2], 10) || 1;
      } catch {
        parsedDay = 1;
      }
    } else {
      parsedDay = new Date().getDate();
    }

    const defaultEndMonth = format(addMonths(parseISO(targetDate), 6), 'yyyy-MM');
    const initialConfig = resolveEventModalConfig(
      EVENT_MODAL_CONFIG[initialData?.eventType || eventType || EventType.INCOME] || EVENT_MODAL_CONFIG[EventType.INCOME],
      isCondoflow
    );

    if (initialData) {
      // Saved events keep their recurrence in several legacy shapes (isRecurring, limitDate...)
      const endDate = initialData.limitDate || initialData.limit_date || initialData.recurrenceEndDate || initialData.endDate || '';
      setFormData({
        title: initialData?.title || initialData?.name || '',
        description: initialData?.description || initialData?.notes || '',
        date: targetDate,
        dayOfMonth: parsedDay,
        time: initialData?.time || '09:00',
        status: initialData?.status || initialConfig.defaultStatus,
        recurrence: isEditing ? normalizeRecurrence(initialData) : (initialData?.recurrence || EventRecurrence.ONCE),
        periodicity: normalizePeriodicity(initialData?.periodicity || initialData?.aggregation),
        recurrenceEndDate: endDate ? String(endDate).substring(0, 7) : defaultEndMonth,
        amount: initialData?.amount !== undefined ? initialData.amount : '',
        isAutomatic: Boolean(initialData?.isAutomatic),
        category: resolveCategory(initialConfig, initialData?.category),
        isObligation: Boolean(initialData?.isObligation || initialData?.is_obligation),
        obligationPersonId: initialData?.obligationPersonId || initialData?.obligation_person_id || '',
        pocketId: initialData?.pocketId || initialData?.pocket_id || null,
        isExternal: initialConfig.showIsExternal
          ? Boolean(initialData?.isExternal ?? initialData?.is_external ?? initialConfig.defaultIsExternal)
          : false
      });

      // Default active tab to obligation or description if editing
      if (initialData?.description && !initialData?.isObligation && !initialData?.obligationPersonId) {
        setActiveTab(EventModalTab.DESCRIPTION);
      } else {
        setActiveTab(EventModalTab.OBLIGATION);
      }

      if (Array.isArray(initialData?.breakdownItems) && initialData.breakdownItems.length > 0) {
        setBreakdownItems(JSON.parse(JSON.stringify(initialData.breakdownItems)));
      } else {
        setBreakdownItems([]);
      }
    } else {
      setFormData({
        title: '',
        description: '',
        date: targetDate,
        dayOfMonth: parsedDay,
        time: '09:00',
        status: initialConfig.defaultStatus,
        recurrence: EventRecurrence.ONCE,
        periodicity: EventPeriodicity.MONTHLY,
        recurrenceEndDate: defaultEndMonth,
        amount: baseFeeFor(initialConfig.categoryDefault),
        isAutomatic: false,
        category: initialConfig.categoryDefault,
        isObligation: false,
        obligationPersonId: '',
        pocketId: null,
        isExternal: Boolean(initialConfig.defaultIsExternal)
      });
      setActiveTab(EventModalTab.OBLIGATION);
      setBreakdownItems([]);
    }
    setIsBreakdownOpen(false);
    setCorrectionReason('');
    setUpdateScope(canChangeFollowing(initialData?.date, today) ? EventUpdateMode.SUBSEQUENT : EventUpdateMode.SINGLE);
  }, [initialData, defaultDate, isOpen, isEditing, eventType, isCondoflow, baseFeeAmount]);

  const totalBreakdownAmount = breakdownItems.reduce(
    (acc, it) => acc + (parseFloat(it.amount) || 0), 0
  );

  const displayedAmount = breakdownItems.length > 0
    ? totalBreakdownAmount
    : (formData.amount !== undefined ? formData.amount : '');

  const handleSubmit = (e) => {
    if (e) e.preventDefault();
    if (!formData.title.trim()) return;
    if (initialData?.correctionOf && !correctionReason.trim()) return;

    const baseYearStr = format(parseISO(formData.date), 'yyyy');
    const baseMonthStr = format(parseISO(formData.date), 'MM');
    const totalDays = getDaysInMonth(parseISO(formData.date)) || 31;

    const safeDay = Math.min(totalDays, Math.max(1, Number(formData.dayOfMonth) || 1));
    const safeDayStr = safeDay.toString().padStart(2, '0');
    const finalDate = `${baseYearStr}-${baseMonthStr}-${safeDayStr}`;

    const finalAmount = breakdownItems.length > 0
      ? totalBreakdownAmount
      : (parseFloat(formData.amount) || 0);

    // The obligation follows the selected person: a person means obligation, no person means none
    const isObligation = Boolean(formData.obligationPersonId);
    const isRecurring = formData.recurrence === EventRecurrence.RECURRING || formData.recurrence === EventRecurrence.LIMITED;
    const recurrenceEndDate = formData.recurrence === EventRecurrence.LIMITED && formData.recurrenceEndDate
      ? formData.recurrenceEndDate
      : null;

    const payload = {
      // Editing keeps the fields this form doesn't show (labels, series ids...)
      ...(isEditing ? (initialData || {}) : {}),
      ...formData,
      name: formData.title.trim(),
      title: formData.title.trim(),
      description: formData.description ? formData.description.trim() : '',
      notes: formData.description ? formData.description.trim() : '',
      isObligation,
      obligationPersonId: isObligation ? formData.obligationPersonId : null,
      amount: finalAmount,
      date: finalDate,
      dayOfMonth: safeDay,
      periodicity: formData.periodicity || EventPeriodicity.MONTHLY,
      isRecurring,
      recurrenceEndDate,
      endDate: recurrenceEndDate,
      limitDate: recurrenceEndDate,
      limit_date: recurrenceEndDate,
      eventType: config.eventType,
      timelineId: timeline?.id,
      timelineOriginId: timeline?.id,
      timeboardId: timeboardId || timeline?.timeboardId || timeline?.timeboard_id || null,
      pocketId: formData.pocketId || null,
      pocket_id: formData.pocketId || null,
      breakdownItems: useBreakdown && breakdownItems.length > 0 ? breakdownItems : undefined,
      // Deposits: new money from outside or money coming from the wallet
      ...(config.showIsExternal ? { isExternal: Boolean(formData.isExternal), is_external: Boolean(formData.isExternal) } : {}),
      updateScope: isEditing ? updateScope : undefined,
      // "Correct" a movement already done: changed in place, with the reason
      correctionOf: initialData?.correctionOf || undefined,
      correctionReason: initialData?.correctionOf ? correctionReason.trim() : undefined
    };

    if (isAccountMode) {
      const isOutflowOperation = isAccountOutflowOperation(accountOperation);
      payload.eventType = accountOperationEventType(accountOperation);
      // New movements belong to the current account (an edited legacy pocket movement keeps its space)
      if (!isEditing) {
        payload.pocketId = null;
        payload.pocket_id = null;
      }
      if (isOutflowOperation) {
        // Stored like the account outflow form: negative amount, flagged as an account movement
        payload.amount = -Math.abs(finalAmount);
        payload.isInvestment = true;
        payload.isWithdrawal = accountOperation === AccountOperation.WITHDRAW;
        delete payload.isExternal;
        delete payload.is_external;
      } else {
        const isExternal = accountOperation === AccountOperation.RECEIVE;
        payload.isExternal = isExternal;
        payload.is_external = isExternal;
      }
      if (isAccountTransferOperation) {
        payload.isObligation = false;
        payload.obligationPersonId = null;
        payload.category = InvestmentEventCategory.OTHER;
        payload.breakdownItems = undefined;
      }
      if (accountOperation === AccountOperation.WITHDRAW) {
        payload.recurrence = EventRecurrence.ONCE;
        payload.isRecurring = false;
        payload.recurrenceEndDate = null;
        payload.endDate = null;
        payload.limitDate = null;
        payload.limit_date = null;
      }
    }

    onSave(payload);
    onClose();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && e.target.tagName !== 'TEXTAREA') {
      e.preventDefault();
      handleSubmit();
    }
  };

  if (!isOpen) return null;

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      onSubmit={handleSubmit}
      title={
        initialData?.correctionOf
          ? t('modal.correctMovement')
          : initialData?.isDuplicate
          ? t('modal.duplicateMovement')
          : isEditing
            ? t(config.titleKeys.editKey)
            : (allowTypeSwitch ? t('buttons.addMovement') : t(config.titleKeys.newKey))
      }
      subtitle={timeline?.name || t(config.subtitleKey)}
      accent={ACCENT}
      barHeader
      icon={getTimelineTypeIconComponent(timeline?.type) || ArrowLeftRight}
      headerBanner={
        // Temporariamente escondido a pedido do usuário
        /* allowTypeSwitch ? (
          <FlowStreamAnimation type={currentEventType} />
        ) : null */
        null
      }
      minHeight="520px"
      headerRight={
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '3px 8px',
            background: `${ACCENT}1f`,
            borderRadius: '6px',
            fontSize: '0.72rem',
            fontWeight: '700',
            color: ACCENT,
            border: `1px solid ${ACCENT}40`
          }}
        >
          <Sparkles size={11} />
          <span>{t(config.subtitleKey)}</span>
        </div>
      }
      footer={
        <>
          {/* The scope only matters for movements that repeat, from the current month on (a past month only changes itself) */}
          {isEditing && isSeriesMovement && !isPeriodChanged && !(isRepeatingSeries && formData.recurrence === EventRecurrence.ONCE) && canChangeFollowing(initialData?.date, format(new Date(), 'yyyy-MM-dd')) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                {t('modal.scope')}:
              </span>
              <select
                value={updateScope}
                onChange={(e) => setUpdateScope(e.target.value)}
                style={{
                  padding: '4px 8px',
                  borderRadius: '6px',
                  background: 'var(--bg-glass)',
                  border: '1px solid var(--border-glass)',
                  color: 'var(--text-main)',
                  fontSize: '0.76rem',
                  outline: 'none',
                  cursor: 'pointer'
                }}
              >
                <option value={EventUpdateMode.SINGLE}>{t('modal.scopeSingle')}</option>
                <option value={EventUpdateMode.SUBSEQUENT}>{t('modal.scopeFuture')}</option>
              </select>
              {updateScope === EventUpdateMode.SUBSEQUENT && <SeriesNextChangeHint nextChange={initialData?.nextChange} />}
            </div>
          )}

          <div style={{ flex: 1 }} />

          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '7px 14px',
              borderRadius: '8px',
              border: '1px solid var(--border-glass)',
              background: 'transparent',
              color: 'var(--text-muted)',
              fontSize: '0.84rem',
              fontWeight: '600',
              cursor: 'pointer'
            }}
          >
            {t('buttons.cancel')}
          </button>

          <button
            type="submit"
            style={{
              padding: '7px 18px',
              borderRadius: '8px',
              border: 'none',
              // Darker, as the bottom part of a settled card
              background: getPaletteGradient(ACCENT),
              color: 'var(--text-white)',
              fontSize: '0.84rem',
              fontWeight: '700',
              cursor: 'pointer',
              boxShadow: `0 4px 14px ${ACCENT}40`
            }}
          >
            {isEditing ? t('buttons.save') : (allowTypeSwitch ? t('buttons.addMovement') : t(config.titleKeys.addKey))}
          </button>
        </>
      }
    >
      {initialData?.correctionOf && <ReasonField value={correctionReason} onChange={setCorrectionReason} />}
      <div onKeyDown={handleKeyDown} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {/* 🌟 TYPE SELECTOR (PRIMEIRA ESCOLHA NO CORPO - FLUID SLIDING SEGMENTED CONTROL) */}
        {allowTypeSwitch && (
          <div
            style={{
              position: 'relative',
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '6px',
              padding: '4px',
              borderRadius: '12px',
              border: '1px solid var(--border-glass)'
            }}
          >
            {/* One highlight that slides to the chosen type */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                top: '4px',
                bottom: '4px',
                left: '4px',
                width: 'calc(50% - 7px)',
                borderRadius: '8px',
                background: isOutflow
                  ? `linear-gradient(135deg, ${TimelineColor.EXPENSE}, ${TimelineColor.ROSE})`
                  // The green of a received income card's bottom part
                  : getPaletteGradient(TimelineColor.INCOME),
                boxShadow: `0 4px 14px ${isOutflow ? TimelineColor.EXPENSE : TimelineColor.EMERALD}55, var(--shadow-xs)`,
                transform: isOutflow ? 'translateX(calc(100% + 6px))' : 'none',
                transition: 'transform 0.25s cubic-bezier(0.3, 1.1, 0.4, 1)'
              }}
            />
            {/* ENTRADA */}
            <button
              type="button"
              onClick={() => handleFlowSwitch(false)}
              style={{
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '10px 14px',
                borderRadius: '8px',
                border: 'none',
                background: 'transparent',
                cursor: 'pointer',
                outline: 'none'
              }}
            >
              <div
                style={{
                  position: 'relative',
                  zIndex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  color: isInflow ? TimelineColor.WHITE : 'var(--text-muted)',
                  fontSize: '0.88rem',
                  fontWeight: isInflow ? '700' : '600',
                  transition: 'color 0.2s ease'
                }}
              >
                <div
                  style={{
                    width: '24px',
                    height: '24px',
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: isInflow
                      ? 'color-mix(in srgb, var(--text-white) 25%, transparent)'
                      : `${TimelineColor.EMERALD}20`,
                    color: isInflow
                      ? TimelineColor.WHITE
                      : TimelineColor.EMERALD,
                    transition: 'all 0.2s ease'
                  }}
                >
                  <TrendingUp size={14} strokeWidth={2.6} />
                </div>
                <span>{t('movement.movementInflow')}</span>
              </div>
            </button>

            {/* SAÍDA */}
            <button
              type="button"
              onClick={() => handleFlowSwitch(true)}
              style={{
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '10px 14px',
                borderRadius: '8px',
                border: 'none',
                background: 'transparent',
                cursor: 'pointer',
                outline: 'none'
              }}
            >
              <div
                style={{
                  position: 'relative',
                  zIndex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  color: isOutflow ? TimelineColor.WHITE : 'var(--text-muted)',
                  fontSize: '0.88rem',
                  fontWeight: isOutflow ? '700' : '600',
                  transition: 'color 0.2s ease'
                }}
              >
                <div
                  style={{
                    width: '24px',
                    height: '24px',
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: isOutflow
                      ? 'color-mix(in srgb, var(--text-white) 25%, transparent)'
                      : `${TimelineColor.EXPENSE}20`,
                    color: isOutflow
                      ? TimelineColor.WHITE
                      : TimelineColor.EXPENSE,
                    transition: 'all 0.2s ease'
                  }}
                >
                  <TrendingDown size={14} strokeWidth={2.6} />
                </div>
                <span>{t('movement.movementOutflow')}</span>
              </div>
            </button>
          </div>
        )}

        {/* Current account: which kind of inflow / outflow */}
        {isAccountMode && (allowTypeSwitch || !isAccountOutflowOperation(accountOperation)) && (
          <OptionBoxGroup
            label={t('account.operationLabel')}
            value={accountOperation}
            onChange={handleAccountOperation}
            options={(isOutflow
              ? [
                { id: AccountOperation.PAY, label: t('account.opPay'), tooltip: t('account.opPayDesc'), icon: ShoppingCart, color: TimelineColor.EXPENSE },
                { id: AccountOperation.WITHDRAW, label: t('account.opWithdraw'), tooltip: t('account.opWithdrawDesc'), icon: Banknote, color: TimelineColor.AMBER }
              ]
              : [
                { id: AccountOperation.RECEIVE, label: t('account.opReceive'), tooltip: t('account.opReceiveDesc'), icon: ExternalLink, color: TimelineColor.EMERALD },
                { id: AccountOperation.DEPOSIT, label: t('account.opDeposit'), tooltip: t('account.opDepositDesc'), icon: Wallet, color: TimelineColor.CYAN }
              ])}
          />
        )}

        {/* 🌟 1. SECTION: TITLE & CATEGORY */}
        <div
          style={{
            position: 'relative',
            display: 'grid',
            gridTemplateColumns: showCategories ? 'minmax(200px, 1.5fr) minmax(150px, 1fr)' : '1fr',
            gap: '10px',
            alignItems: 'flex-start',
            padding: '10px 12px',
            borderRadius: '12px',
            border: '1px solid var(--border-glass)'
          }}
        >
          {/* Hero Title Column */}
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: '600', marginBottom: '5px', color: 'var(--text-muted)' }}>
              {t(isAccountMode ? 'modal.incomeTitleLabel' : config.titleLabelKey)}
            </label>
            <input
              ref={titleInputRef}
              type="text"
              required
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              placeholder={t(isAccountMode ? `account.${accountOperation}Placeholder` : config.titlePlaceholderKey)}
              className="form-input"
              style={{
                width: '100%',
                height: '42px',
                padding: '0 14px',
                borderRadius: '8px',
                color: 'var(--text-main)',
                fontSize: '0.92rem',
                fontWeight: '600',
                boxSizing: 'border-box',
                display: 'flex',
                alignItems: 'center'
              }}
            />
          </div>

          {/* Category Column */}
          {showCategories && (
          <div>
            <CategorySelector
              value={formData.category}
              onChange={(catKey) => setFormData((prev) => ({ ...prev, category: catKey, amount: prev.amount === '' ? baseFeeFor(catKey) : prev.amount }))}
              categoryMeta={categoryMeta}
              accent={ACCENT}
              translationPrefix={config.translationPrefix}
              label={t('modal.categoryLabel')}
              isOpen={isCategoryOpen}
              onToggle={() => {
                setIsCategoryOpen((prev) => !prev);
                setIsRecurrenceOpen(false);
                setIsPeriodicityOpen(false);
                setIsEndMonthPickerOpen(false);
                if (isBreakdownOpen) closeBreakdown();
              }}
              marginBottom="0"
            />
          </div>
          )}
        </div>

        {/* 🌟 2. SECTION: AMOUNT & DUE DATE */}
        <div
          style={{
            position: 'relative',
            display: 'grid',
            gridTemplateColumns: 'minmax(130px, 0.75fr) minmax(260px, 1.25fr)',
            gap: '10px',
            alignItems: 'flex-start',
            padding: '10px 12px',
            borderRadius: '12px',
            border: '1px solid var(--border-glass)'
          }}
        >
          {/* Amount Column */}
          <div style={{ position: 'relative' }}>
            <EuroInput
              label={t(isAccountMode ? 'modal.amountLabel' : config.amountLabelKey)}
              value={displayedAmount}
              accent={ACCENT}
              readOnly={breakdownItems.length > 0}
              onChange={(e) => {
                if (breakdownItems.length === 0) {
                  setFormData((prev) => ({ ...prev, amount: e.target.value }));
                }
              }}
              labelExtra={breakdownItems.length > 0 ? (
                <span style={{ fontSize: '0.72rem', color: ACCENT, fontWeight: '800' }}>
                  ({breakdownItems.length} {t('modal.subparts').toLowerCase()})
                </span>
              ) : null}
              onBreakdownToggle={!useBreakdown ? undefined : () => {
                if (isBreakdownOpen) closeBreakdown();
                else setIsBreakdownOpen(true);
                setIsCategoryOpen(false);
                setIsRecurrenceOpen(false);
                setIsPeriodicityOpen(false);
                setIsEndMonthPickerOpen(false);
              }}
              isBreakdownActive={isBreakdownOpen || breakdownItems.length > 0}
              breakdownCount={breakdownItems.length}
              breakdownTitle={t('modal.splitIntoSubparts')}
              marginBottom="0"
            />

            <FloatingBreakdownPopover
              isOpen={useBreakdown && isBreakdownOpen}
              onClose={closeBreakdown}
              items={breakdownItems}
              onChange={setBreakdownItems}
              accent={ACCENT}
              t={t}
              initialAmount={formData.amount}
            />
          </div>

          {/* Date & Day Column */}
          <div>
            <DueDatePicker
              date={formData.date}
              day={formData.dayOfMonth}
              onChange={({ date, day }) => setFormData((prev) => ({ ...prev, date, dayOfMonth: day }))}
              accent={ACCENT}
              dayLabel={t('modal.dayOfMonth')}
              minDate={isAccountDeposit ? pocketMinDate : null}
              maxDate={isAccountDeposit ? pocketMaxDate : null}
              onOpen={() => {
                setIsEndMonthPickerOpen(false);
                setIsCategoryOpen(false);
                setIsRecurrenceOpen(false);
                setIsPeriodicityOpen(false);
                if (isBreakdownOpen) closeBreakdown();
              }}
              marginBottom="0"
            />
          </div>
        </div>

        {/* Deposits into the bank account: the space that receives the money and where the money comes from */}
        {showSpaceSelector && effectivePockets.length > 0 && (
          <AccountSpaceSelector
            label={t('account.where')}
            pockets={effectivePockets}
            value={formData.pocketId || null}
            onChange={(pocketId) => setFormData((prev) => ({ ...prev, pocketId }))}
            generalLabel={t('account.general')}
            color={ACCENT}
          />
        )}
        {!isAccountMode && isInflow && isAccountDeposit && config.showIsExternal && (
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

        {/* 🌟 3. SECTION: RECURRENCE & PERIODICITY */}
        <div
          style={{
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            padding: '10px 12px',
            borderRadius: '12px',
            border: '1px solid var(--border-glass)'
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', alignItems: 'flex-start' }}>
            {/* Recurrence */}
            <div>
              <RecurrenceSelector
                disabled={Boolean(initialData?.correctionOf) || (isAccountMode && accountOperation === AccountOperation.WITHDRAW)}
                value={formData.recurrence}
                unavailable={isRecurrenceFixed ? Object.values(EventRecurrence) : []}
                onChange={(recId) => {
                  setFormData((prev) => {
                    if (recId === EventRecurrence.LIMITED && !prev.recurrenceEndDate) {
                      return {
                        ...prev,
                        recurrence: recId,
                        recurrenceEndDate: format(addMonths(parseISO(prev.date || format(new Date(), 'yyyy-MM-dd')), 6), 'yyyy-MM')
                      };
                    }
                    return { ...prev, recurrence: recId };
                  });
                }}
                accent={ACCENT}
                label={t('modal.recurrence')}
                isOpen={isRecurrenceOpen}
                onToggle={() => {
                  setIsRecurrenceOpen((prev) => !prev);
                  setIsCategoryOpen(false);
                  setIsPeriodicityOpen(false);
                  setIsEndMonthPickerOpen(false);
                  if (isBreakdownOpen) closeBreakdown();
                }}
                marginBottom="0"
              />
            </div>

            {/* Periodicity (disabled and empty for movements that don't repeat; none for withdrawals) */}
            {!(isAccountMode && accountOperation === AccountOperation.WITHDRAW) && (
            <div>
              <PeriodicitySelector
                value={formData.periodicity}
                onChange={(pId) => setFormData((prev) => ({ ...prev, periodicity: pId }))}
                accent={ACCENT}
                label={t('modal.periodicity')}
                isOpen={isPeriodicityOpen}
                onToggle={() => {
                  setIsPeriodicityOpen((prev) => !prev);
                  setIsCategoryOpen(false);
                  setIsRecurrenceOpen(false);
                  setIsEndMonthPickerOpen(false);
                  if (isBreakdownOpen) closeBreakdown();
                }}
                disabled={formData.recurrence === EventRecurrence.ONCE || isRecurrenceFixed}
                marginBottom="0"
              />
            </div>
            )}
          </div>

          {isRepeatingSeries && formData.recurrence === EventRecurrence.ONCE && (
            <span role="note" style={{ fontSize: '0.76rem', lineHeight: 1.4, color: 'var(--text-muted)' }}>{t('modal.onceEndsSeriesHint')}</span>
          )}

          {isPeriodChanged && (
            <span role="note" style={{ fontSize: '0.76rem', lineHeight: 1.4, color: 'var(--text-muted)' }}>{t('modal.periodChangeHint')}</span>
          )}

          {/* Floating End Month Picker when Limited */}
          {formData.recurrence === EventRecurrence.LIMITED && !isRecurrenceFixed && (
            <MonthPickerPopover
              value={formData.recurrenceEndDate}
              onChange={(month) => setFormData({ ...formData, recurrenceEndDate: month })}
              accent={ACCENT}
              dateLocale={dateLocale}
              label={t('modal.endMonth')}
              isOpen={isEndMonthPickerOpen}
              onToggle={() => {
                setIsEndMonthPickerOpen((prev) => !prev);
                setIsCategoryOpen(false);
                setIsRecurrenceOpen(false);
                setIsPeriodicityOpen(false);
                if (isBreakdownOpen) closeBreakdown();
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
        </div>

        {/* 🌟 4. SECTION: MORE OPTIONS / TABS (RESTANTE ABAIXO) */}
        <div
          style={{
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            gap: activeTab ? '8px' : '0px',
            padding: '8px 12px',
            borderRadius: '12px',
            border: '1px solid var(--border-glass)'
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderBottom: activeTab ? '1px solid var(--border-glass)' : 'none',
              paddingBottom: activeTab ? '6px' : '0px'
            }}
          >
            {/* Left: Tab items with underline indicator */}
            <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
              {/* Obligation Tab */}
              {allowsObligation && (
              <button
                type="button"
                onClick={() => setActiveTab((prev) => (prev === EventModalTab.OBLIGATION ? null : EventModalTab.OBLIGATION))}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '4px 2px 6px 2px',
                  background: 'transparent',
                  border: 'none',
                  borderBottom: activeTab === EventModalTab.OBLIGATION ? `2px solid ${ACCENT}` : '2px solid transparent',
                  color: activeTab === EventModalTab.OBLIGATION ? 'var(--text-main)' : 'var(--text-muted)',
                  fontSize: '0.8rem',
                  fontWeight: activeTab === EventModalTab.OBLIGATION ? '700' : '500',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  position: 'relative'
                }}
              >
                <Users size={14} style={{ color: activeTab === EventModalTab.OBLIGATION ? ACCENT : 'var(--text-muted)' }} />
                <span>{t('modal.obligationBadge')}</span>
                {formData.obligationPersonId ? (
                  <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: ACCENT }} />
                ) : null}
              </button>
              )}

              {/* Separator */}
              {allowsObligation && <span style={{ color: 'var(--border-glass)', fontSize: '0.85rem', userSelect: 'none', opacity: 0.8 }}>|</span>}

              {/* Description Tab */}
              <button
                type="button"
                onClick={() => setActiveTab((prev) => (prev === EventModalTab.DESCRIPTION ? null : EventModalTab.DESCRIPTION))}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '4px 2px 6px 2px',
                  background: 'transparent',
                  border: 'none',
                  borderBottom: activeTab === EventModalTab.DESCRIPTION ? `2px solid ${ACCENT}` : '2px solid transparent',
                  color: activeTab === EventModalTab.DESCRIPTION ? 'var(--text-main)' : 'var(--text-muted)',
                  fontSize: '0.8rem',
                  fontWeight: activeTab === EventModalTab.DESCRIPTION ? '700' : '500',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  position: 'relative'
                }}
              >
                <FileText size={14} style={{ color: activeTab === EventModalTab.DESCRIPTION ? ACCENT : 'var(--text-muted)' }} />
                <span>{t('modal.description')}</span>
                {formData.description ? (
                  <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: ACCENT }} />
                ) : null}
              </button>
            </div>

            {/* Right: Inline Clean Switch for Automatic */}
            <div
              onClick={() => setFormData((prev) => ({ ...prev, isAutomatic: !prev.isAutomatic }))}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                cursor: 'pointer',
                padding: '2px 0 4px 0',
                userSelect: 'none'
              }}
            >
              <Zap size={13} style={{ color: formData.isAutomatic ? ACCENT : 'var(--text-muted)' }} />
              <span style={{ fontSize: '0.76rem', fontWeight: '600', color: formData.isAutomatic ? 'var(--text-main)' : 'var(--text-muted)' }}>
                {t('modal.automatic')}
              </span>
              {/* Sleek toggle switch */}
              <div
                style={{
                  width: '28px',
                  height: '16px',
                  borderRadius: '10px',
                  background: formData.isAutomatic ? ACCENT : 'var(--border-glass)',
                  position: 'relative',
                  transition: 'background 0.2s ease'
                }}
              >
                <div
                  style={{
                    width: '12px',
                    height: '12px',
                    borderRadius: '50%',
                    background: 'var(--bg-main)',
                    position: 'absolute',
                    top: '2px',
                    left: formData.isAutomatic ? '14px' : '2px',
                    transition: 'left 0.2s ease',
                    boxShadow: 'var(--shadow-xs)'
                  }}
                />
              </div>
            </div>
          </div>

          {/* Active Tab Panel */}
          {activeTab && (
            <div style={{ marginTop: '4px', minHeight: '68px' }}>
              {activeTab === EventModalTab.DESCRIPTION && (
                <textarea
                  rows={2}
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder={t('modal.descriptionNotesPlaceholder')}
                  className="form-textarea"
                  style={{
                    width: '100%',
                    height: '56px',
                    minHeight: '56px',
                    padding: '8px 10px',
                    borderRadius: '8px',
                    color: 'var(--text-main)',
                    fontSize: '0.84rem',
                    boxSizing: 'border-box',
                    resize: 'none',
                    fontFamily: 'inherit'
                  }}
                />
              )}

              {allowsObligation && activeTab === EventModalTab.OBLIGATION && (
                <div style={{ width: '100%' }}>
                  <ObligationSelector
                    isObligation={Boolean(formData.obligationPersonId)}
                    obligationPersonId={formData.obligationPersonId}
                    timeboardId={timeboardId}
                    accentColor={ACCENT}
                    t={t}
                    onChange={({ isObligation, obligationPersonId }) => {
                      setFormData((prev) => ({ ...prev, isObligation, obligationPersonId }));
                    }}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </ModalShell>
  );
}