import React, { useEffect, useRef, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { Trash2, Undo2, Ban, Wrench, History, Loader2, RotateCcw, CalendarOff, CalendarSync, CalendarClock, Lock, LockOpen, Search, Tag } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import { AuditAction, AuditActionGroup, EventPeriodicity, ExpenseEventCategory, IncomeEventCategory, TimelineColor } from '../../enums/index.js';
import { useToast } from '../../context/ToastContext.jsx';
import { formatCurrency } from '../../utils/formatCurrency.js';
import { AuditPeriod, auditInstants, auditPeriodDays } from '../../utils/auditFilters.js';
import * as api from '../../services/api.js';

const PAGE_SIZE = 100;
const SEARCH_DELAY_MS = 350;
const NO_FILTERS = { from: '', to: '', group: '', search: '' };
const FIELD = { padding: '6px 10px', borderRadius: '8px', border: '1px solid var(--border-glass)', background: 'var(--bg-card)', color: 'var(--text-main)', fontSize: '0.8rem', fontFamily: 'inherit' };
const FILTER_ROW = { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' };

// Icon and color of each audited action
const ACTION_STYLE = {
  [AuditAction.DELETE_EVENT]: { icon: Trash2, color: TimelineColor.DANGER },
  [AuditAction.DELETE_SERIES]: { icon: Trash2, color: TimelineColor.DANGER },
  [AuditAction.END_SERIES]: { icon: CalendarOff, color: TimelineColor.WARNING },
  [AuditAction.CHANGE_SERIES]: { icon: CalendarSync, color: TimelineColor.PRIMARY },
  [AuditAction.REACTIVATE]: { icon: RotateCcw, color: TimelineColor.SUCCESS },
  [AuditAction.REVERT_TO_PENDING]: { icon: Undo2, color: TimelineColor.WARNING },
  [AuditAction.CANCEL]: { icon: Ban, color: TimelineColor.SLATE },
  [AuditAction.CORRECT]: { icon: Wrench, color: TimelineColor.PRIMARY },
  [AuditAction.CHANGE_PAYMENT_DATE]: { icon: CalendarClock, color: TimelineColor.PRIMARY },
  [AuditAction.CHANGE_CATEGORY]: { icon: Tag, color: TimelineColor.PRIMARY },
  [AuditAction.CLOSE_MONTH]: { icon: Lock, color: TimelineColor.PRIMARY },
  [AuditAction.REOPEN_MONTH]: { icon: LockOpen, color: TimelineColor.WARNING }
};

const PERIODICITY_LABEL = {
  [EventPeriodicity.MONTHLY]: 'periodicity.monthly',
  [EventPeriodicity.BIWEEKLY]: 'periodicity.biweekly',
  [EventPeriodicity.BIMONTHLY]: 'periodicity.bimonthly',
  [EventPeriodicity.SEMIANNUAL]: 'periodicity.biannual',
  [EventPeriodicity.ANNUAL]: 'periodicity.annual'
};

// Fields shown with their old and new values; the others (ids, internal codes) only say that they changed
// Name of a category in the history: an outflow or an income category (shared ids, such as "other", read as outflows)
const categoryName = (value, t) => {
  if (!value) return '';
  if (Object.values(ExpenseEventCategory).includes(value)) return t(`expenseCategories.${value}`);
  if (Object.values(IncomeEventCategory).includes(value)) return t(`incomeCategories.${value}`);
  return String(value);
};

const VALUE_FIELDS = {
  category: categoryName,
  amount: (value) => formatCurrency(Math.abs(Number(value || 0))),
  date: (value) => (value ? format(parseISO(value), 'dd/MM/yyyy') : ''),
  paymentDate: (value) => (value ? format(parseISO(value), 'dd/MM/yyyy') : ''),
  seriesEnd: (value) => (value ? format(parseISO(`${value}-01`), 'MM/yyyy') : ''),
  periodicity: (value, t) => t(PERIODICITY_LABEL[value] || PERIODICITY_LABEL[EventPeriodicity.MONTHLY]),
  title: String,
  description: String
};

/**
 * Change history of the timeboard (admins): deletions, reverts to pending, cancellations and corrections of
 * money already recorded, with who did it and when (GET /api/timeboards/:id/audit). The last ones are read first, and
 * the older ones when asked; the filters search the whole history.
 */
export default function AuditHistoryTab({ timeboardId }) {
  const { t, dateLocale } = useTranslation();
  const { showToast } = useToast();
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [filters, setFilters] = useState(NO_FILTERS);
  // The search waits for a pause in the typing
  const [searchText, setSearchText] = useState('');
  // Only the answer to the last request is shown
  const requestRef = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setFilters((prev) => (prev.search === searchText.trim() ? prev : { ...prev, search: searchText.trim() })), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [searchText]);

  // One more than the page is asked for: when it comes, there are older ones
  const readPage = (before = '') => api.fetchAuditLog(timeboardId, {
    ...auditInstants(filters), group: filters.group, search: filters.search, before, limit: PAGE_SIZE + 1
  });

  useEffect(() => {
    if (!timeboardId) return undefined;
    requestRef.current += 1;
    const request = requestRef.current;
    const isCurrent = () => request === requestRef.current;
    setEntries(null);
    setIsLoadingMore(false);
    readPage()
      .then((rows) => { if (isCurrent()) { setEntries(rows.slice(0, PAGE_SIZE)); setHasMore(rows.length > PAGE_SIZE); setError(''); } })
      .catch(() => { if (isCurrent()) { setEntries([]); setHasMore(false); setError(t('auditLog.loadError')); } });
    return () => { requestRef.current += 1; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeboardId, filters, t]);

  const handleLoadMore = async () => {
    const request = requestRef.current;
    setIsLoadingMore(true);
    try {
      const rows = await readPage(entries[entries.length - 1].createdAt);
      if (request !== requestRef.current) return;
      setEntries((prev) => [...prev, ...rows.slice(0, PAGE_SIZE)]);
      setHasMore(rows.length > PAGE_SIZE);
    } catch {
      if (request === requestRef.current) showToast(t('auditLog.loadMoreError'), 'error');
    } finally {
      if (request === requestRef.current) setIsLoadingMore(false);
    }
  };

  const hasFilters = Object.values(filters).some(Boolean) || Boolean(searchText);
  const clearFilters = () => { setSearchText(''); setFilters(NO_FILTERS); };
  const isPeriod = (period) => {
    const days = auditPeriodDays(period);
    return days.from === filters.from && days.to === filters.to;
  };

  return (
    <div style={{ maxWidth: '720px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <div>
        <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: '700', color: 'var(--text-main)' }}>{t('auditLog.title')}</h3>
        <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: 'var(--text-muted)' }}>{t('auditLog.subtitle')}</p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={FILTER_ROW}>
          {Object.values(AuditPeriod).map((period) => (
            <button
              key={period}
              type="button"
              aria-pressed={isPeriod(period)}
              className={`btn btn-sm ${isPeriod(period) ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setFilters((prev) => ({ ...prev, ...auditPeriodDays(period) }))}
            >
              {t(`auditLog.periods.${period}`)}
            </button>
          ))}
          {['from', 'to'].map((side) => (
            <label key={side} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              {t(`auditLog.${side}`)}
              <input
                type="date"
                value={filters[side]}
                min={side === 'to' ? filters.from : undefined}
                max={side === 'from' ? filters.to : undefined}
                onChange={(e) => setFilters((prev) => ({ ...prev, [side]: e.target.value }))}
                style={FIELD}
              />
            </label>
          ))}
        </div>
        <div style={FILTER_ROW}>
          <select aria-label={t('auditLog.group')} value={filters.group} onChange={(e) => setFilters((prev) => ({ ...prev, group: e.target.value }))} style={FIELD}>
            <option value="">{t('auditLog.allGroups')}</option>
            {Object.values(AuditActionGroup).map((group) => <option key={group} value={group}>{t(`auditLog.groups.${group}`)}</option>)}
          </select>
          <div style={{ position: 'relative', flex: '1 1 200px' }}>
            <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-dim)' }} />
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder={t('auditLog.search')}
              aria-label={t('auditLog.search')}
              style={{ ...FIELD, width: '100%', boxSizing: 'border-box', paddingLeft: '30px' }}
            />
          </div>
          {hasFilters && <button type="button" className="btn btn-sm btn-secondary" onClick={clearFilters}>{t('auditLog.clear')}</button>}
        </div>
      </div>

      {entries === null ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
          <Loader2 size={16} className="spin" /> {t('auditLog.loading')}
        </div>
      ) : error ? (
        <div style={{ fontSize: '0.85rem', color: TimelineColor.DANGER }}>{error}</div>
      ) : entries.length === 0 ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
          <History size={16} /> {t(hasFilters ? 'auditLog.noMatch' : 'auditLog.empty')}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {entries.map((entry) => {
            const style = ACTION_STYLE[entry.action] || ACTION_STYLE[AuditAction.CANCEL];
            const Icon = style.icon;
            return (
              <div
                key={entry.id}
                style={{
                  display: 'flex',
                  gap: '12px',
                  alignItems: 'flex-start',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-glass)',
                  background: 'var(--bg-glass)'
                }}
              >
                <div style={{ padding: '6px', borderRadius: '8px', background: `${style.color}1f`, color: style.color, display: 'flex' }}>
                  <Icon size={15} />
                </div>
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.86rem', fontWeight: '700', color: 'var(--text-main)' }}>
                      {t(`auditLog.actions.${entry.action}`)} · {entry.entityName || t('auditLog.unnamed')}
                    </span>
                    {entry.amount != null && (
                      <span style={{ fontSize: '0.86rem', fontWeight: '800', color: style.color }}>{formatCurrency(entry.amount)}</span>
                    )}
                  </div>
                  <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                    {t('auditLog.byOn', {
                      user: entry.userName || t('auditLog.unknownUser'),
                      date: entry.createdAt ? format(parseISO(entry.createdAt), 'PPp', { locale: dateLocale }) : ''
                    })}
                    {entry.occurrenceDate ? ` · ${t('auditLog.occurrence', { date: format(parseISO(entry.occurrenceDate), 'PP', { locale: dateLocale }) })}` : ''}
                  </span>
                  {entry.details?.previousStatus && entry.details?.newStatus && (
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>
                      {t('auditLog.statusChange', { from: t(`status.${entry.details.previousStatus}`), to: t(`status.${entry.details.newStatus}`) })}
                    </span>
                  )}
                  {(entry.details?.changes || []).map((change) => (
                    <span key={change.field} style={{ fontSize: '0.74rem', color: 'var(--text-main)' }}>
                      {VALUE_FIELDS[change.field]
                        ? t('auditLog.fieldChange', {
                          field: t(`auditLog.fields.${change.field}`),
                          from: VALUE_FIELDS[change.field](change.from, t) || t('auditLog.emptyValue'),
                          to: VALUE_FIELDS[change.field](change.to, t) || t('auditLog.emptyValue')
                        })
                        : t('auditLog.fieldChanged', { field: t(`auditLog.fields.${change.field}`) })}
                    </span>
                  ))}
                  {entry.details?.reason && (
                    <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{t('auditLog.reason', { reason: entry.details.reason })}</span>
                  )}
                  {entry.details?.doneCount > 0 && (
                    <span style={{ fontSize: '0.72rem', color: TimelineColor.WARNING, fontWeight: '700' }}>
                      {t('auditLog.doneRemoved', { count: entry.details.doneCount, amount: formatCurrency(entry.details.doneTotal) })}
                    </span>
                  )}
                  {entry.details?.touchesEffective && entry.details.doneCount === undefined && (
                    <span style={{ fontSize: '0.72rem', color: TimelineColor.WARNING, fontWeight: '700' }}>{t('auditLog.hadEffective')}</span>
                  )}
                </div>
              </div>
            );
          })}
          {hasMore ? (
            <button type="button" className="btn btn-secondary" disabled={isLoadingMore} onClick={handleLoadMore} style={{ alignSelf: 'center', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              {isLoadingMore && <Loader2 size={14} className="animate-spin" />}
              {t('auditLog.loadMore', { count: PAGE_SIZE })}
            </button>
          ) : (
            <span style={{ alignSelf: 'center', fontSize: '0.74rem', color: 'var(--text-dim)' }}>{t('auditLog.allShown')}</span>
          )}
        </div>
      )}
    </div>
  );
}
