/**
 * Years offered by the period filter, newest first: from the calculation start (or the first event of the
 * timeline, whichever comes first) up to the last month shown, so the years of the future months loaded
 * can be chosen too. `eventDates`: 'yyyy-MM-dd' of the timeline's events; `lastShownYear`: year of the
 * last month on screen.
 */
export function periodYearsOf({ currentYear, computeFromMonth = null, eventDates = [], lastShownYear = currentYear }) {
  const pastYears = [currentYear];
  if (computeFromMonth) pastYears.push(Number(computeFromMonth.substring(0, 4)));
  eventDates.forEach((date) => pastYears.push(Number(String(date).substring(0, 4))));
  const min = Math.min(...pastYears.filter((year) => year && year <= currentYear));
  const max = Math.max(currentYear, lastShownYear);
  return Array.from({ length: max - min + 1 }, (_, i) => max - i);
}
