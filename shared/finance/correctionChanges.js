/**
 * Fields that a correction may change in a movement already done, and how they are compared. The month, the series
 * and the state of the movement stay the same.
 */
const read = (ev, names) => names.map((name) => ev?.[name]).find((value) => value !== undefined);
const text = (value) => String(value ?? '').trim();
const items = (value) => JSON.stringify((Array.isArray(value) ? value : []).map((it) => [it.name || '', Number(it.amount || 0)]));

const FIELDS = [
  ['amount', ['amount'], (value) => Math.round(Number(value || 0) * 100) / 100],
  ['date', ['date'], (value) => text(value).substring(0, 10)],
  ['title', ['title', 'name'], text],
  ['description', ['description'], text],
  ['category', ['category'], (value) => text(value).toLowerCase()],
  ['eventType', ['eventType', 'event_type'], text],
  ['isExternal', ['isExternal', 'is_external'], (value) => value === true || value === 'true'],
  ['obligationPersonId', ['obligationPersonId', 'obligation_person_id'], text],
  ['pocketId', ['pocketId', 'pocket_id'], text],
  ['targetPocketId', ['targetPocketId', 'target_pocket_id'], text],
  ['breakdownItems', ['breakdownItems', 'breakdown_items'], items]
];

/** Only the fields that a correction may write, from everything the form sends. */
export function correctionFields(updates) {
  const fields = {};
  FIELDS.forEach(([name, names]) => {
    const value = read(updates, names);
    if (value !== undefined) fields[name] = value;
  });
  if (fields.title !== undefined) fields.name = fields.title;
  if (fields.obligationPersonId !== undefined) fields.isObligation = Boolean(fields.obligationPersonId);
  return fields;
}

/** What really changes: [{ field, from, to }]. */
export function correctionChanges(before, fields) {
  return FIELDS
    .filter(([name]) => fields[name] !== undefined)
    .map(([name, names, normalize]) => ({ field: name, from: normalize(read(before, names)), to: normalize(fields[name]) }))
    .filter(({ from, to }) => from !== to);
}
