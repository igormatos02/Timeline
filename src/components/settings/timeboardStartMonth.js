// Accounting start month (yyyy-MM) of a timeboard, '' when it counts from the beginning
export const startMonthOf = (timeboard) => {
  const raw = String(timeboard?.computeFrom || timeboard?.compute_from || '');
  return !raw || raw.startsWith('1900') ? '' : raw.substring(0, 7);
};
