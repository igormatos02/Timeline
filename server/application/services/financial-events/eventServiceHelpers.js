import { STRUCTURE_FIELDS } from '../../../domain/services/seriesEditPlan.js';
import { seriesWideFields } from '../../../../shared/finance/seriesEdits.js';
import { createT } from '../../../../shared/i18n/index.js';

// Helpers shared by the parts of FinancialEventService
export const t = createT('en');

// Public shape of an occurrence comment
export const toMonthNote = (row) => ({
  id: row.id,
  content: row.content,
  authorId: row.author_id || null,
  authorName: row.author_name || null,
  createdAt: row.created_at
});

export const monthOf = (day) => String(day).substring(0, 7);

// What belongs to every month of a series: the name, the automatic switch... but not how it repeats nor its end
export const wholeSeriesUpdates = (updates) => Object.fromEntries(Object.entries(seriesWideFields(updates)).filter(([name]) => !STRUCTURE_FIELDS.has(name)));

// Refusal with the translation key, so that the screen shows it in its own language
export const refuse = (name, code, params) => {
  const key = `backend.validation.${name}`;
  throw Object.assign(new Error(t(key, params)), { code, key, params });
};
