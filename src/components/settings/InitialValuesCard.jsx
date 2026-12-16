import React, { useEffect, useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { Coins, RefreshCw } from 'lucide-react';
import { TimelineColor } from '../../enums/index.js';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import * as api from '../../services/api.js';
import { formatCurrency } from '../../utils/formatCurrency';
import { InitialValueKind, initialValueChanges, initialValueRows, parseMoneyInput } from '../../utils/initialValues.js';

const listOf = (res) => (Array.isArray(res) ? res : res?.data || []);

/**
 * Initial values of the wallet, the account and its pockets: the money there was when the calculation starts.
 * Saved on its own (not with the form around it).
 * - timelines / pockets: the ones of the open board; read here when the settings are opened from outside it
 * - startMonth: 'yyyy-MM' of the start date ('' = from the beginning); onSaved: reloads the board
 */
export default function InitialValuesCard({ timeboardId, timelines = [], pockets = [], startMonth = '', onSaved, showToast }) {
  const { t, dateLocale } = useTranslation();
  const [loaded, setLoaded] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  const isOpenBoard = timelines.some((tl) => (tl.timeboardId || tl.timeboard_id) === timeboardId);

  const load = async () => {
    const [boardTimelines, boardPockets] = await Promise.all([api.fetchTimelines({ timeboardId }), api.getPockets({ timeboardId })]);
    setLoaded({ timelines: listOf(boardTimelines), pockets: listOf(boardPockets) });
  };
  useEffect(() => {
    setDrafts({});
    setLoaded(null);
    if (!isOpenBoard && timeboardId) load().catch((err) => console.error('Error loading the initial values:', err));
  }, [timeboardId, isOpenBoard]);

  const rows = useMemo(
    () => initialValueRows(isOpenBoard ? { timelines, pockets } : loaded || {}),
    [isOpenBoard, timelines, pockets, loaded]
  );
  if (rows.length === 0) return null;

  const hasPockets = rows.some((row) => row.kind === InitialValueKind.POCKET);
  const nameOf = (row) => (row.kind === InitialValueKind.ACCOUNT && hasPockets ? `${row.name} · ${t('account.general')}` : row.name);
  const valueOf = (row) => (drafts[row.id] === undefined ? row.value : parseMoneyInput(drafts[row.id]));
  const isInvalid = rows.some((row) => valueOf(row) === null);
  const changes = initialValueChanges(rows, drafts);
  const canSave = changes.length > 0 && !isInvalid && !isSaving;

  const handleSave = async () => {
    if (!canSave) return;
    setIsSaving(true);
    try {
      for (const { row, updates } of changes) {
        await (row.kind === InitialValueKind.POCKET ? api.updatePocket(row.id, updates) : api.updateTimeline(row.id, updates));
      }
      showToast(t('initialValues.saved'));
    } catch (err) {
      console.error('Error saving the initial values:', err);
      showToast(err.code === api.MONTH_CLOSED ? err.message : t('initialValues.saveFailed'), 'error');
    } finally {
      // Read again also after a failure: some of the values may be saved already
      try {
        await (isOpenBoard ? onSaved?.() : load());
        setDrafts({});
      } finally {
        setIsSaving(false);
      }
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-glass)', background: 'var(--bg-app)' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
        <Coins size={18} style={{ color: TimelineColor.PRIMARY, flexShrink: 0, marginTop: '2px' }} />
        <div>
          <strong style={{ fontSize: '0.9rem', color: 'var(--text-main)' }}>{t('initialValues.title')}</strong>
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>
            {startMonth
              ? t('initialValues.hintFrom', { month: format(parseISO(`${startMonth}-01`), 'MMMM yyyy', { locale: dateLocale }) })
              : t('initialValues.hintAll')}
          </div>
        </div>
      </div>

      {rows.map((row) => (
        <label
          key={row.id}
          style={{
            display: 'grid', gridTemplateColumns: '1fr 150px', alignItems: 'center', gap: '12px', fontSize: '0.86rem', color: 'var(--text-main)',
            paddingLeft: row.kind === InitialValueKind.POCKET ? '16px' : 0
          }}
        >
          <span style={{ fontWeight: row.kind === InitialValueKind.POCKET ? 500 : 700, overflowWrap: 'anywhere' }}>{nameOf(row)}</span>
          <input
            type="text"
            inputMode="decimal"
            value={drafts[row.id] ?? row.value.toFixed(2).replace('.', ',')}
            onChange={(e) => setDrafts({ ...drafts, [row.id]: e.target.value })}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              // Enter saves these values, not the form around them
              e.preventDefault();
              handleSave();
            }}
            disabled={isSaving}
            aria-invalid={valueOf(row) === null}
            className="form-control"
            style={{
              background: 'var(--bg-card-hover)', borderRadius: '10px', padding: '8px 12px', color: 'var(--text-main)', fontSize: '0.9rem', textAlign: 'right',
              border: `1px solid ${valueOf(row) === null ? TimelineColor.DANGER : 'var(--border-glass)'}`
            }}
          />
        </label>
      ))}

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', borderTop: '1px solid var(--border-glass)', paddingTop: '12px' }}>
        <span style={{ fontSize: '0.86rem', fontWeight: 700, color: isInvalid ? TimelineColor.DANGER : 'var(--text-main)' }}>
          {isInvalid ? t('initialValues.invalid') : t('initialValues.total', { amount: formatCurrency(rows.reduce((sum, row) => sum + valueOf(row), 0)) })}
        </span>
        <button
          type="button"
          onClick={handleSave}
          disabled={!canSave}
          className="btn btn-primary"
          style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '8px 18px', fontSize: '0.82rem', opacity: canSave ? 1 : 0.5, cursor: canSave ? 'pointer' : 'not-allowed' }}
        >
          {isSaving && <RefreshCw size={14} className="spin-animation" />}
          {t('initialValues.save')}
        </button>
      </div>
    </div>
  );
}
