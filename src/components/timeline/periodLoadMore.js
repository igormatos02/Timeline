/**
 * Which "load more months" buttons still make sense with the period filter of the sidebar ('' = not chosen):
 * - a year (with or without a month) shows a fixed range: neither of them adds anything to it;
 * - a month alone (e.g. every August) goes up to the current year: only older years can still be loaded.
 */
export const periodLoadMore = ({ periodYear = '', periodMonth = '' }) => ({
  future: periodYear === '' && periodMonth === '',
  past: periodYear === ''
});
