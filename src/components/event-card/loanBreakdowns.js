/**
 * Original values of an amortized loan installment (capital, interest, fee, total): stored on the event or,
 * for older events, read from its description ("X € capital + Y € juros").
 */
export function amortizedInstallmentBreakdown(event) {

  let origCapital = Number(
    event.originalInstallmentCapital ??
    event.originalCapital ??
    event.principalAmount ??
    0
  );
  let origInterest = Number(
    event.originalInstallmentInterest ??
    event.originalInterest ??
    event.savedInterest ??
    event.interestPortion ??
    event.interestAmount ??
    0
  );
  let origFee = Number(
    event.originalInstallmentFee ??
    event.installmentFee ??
    event.taxAmount ??
    0
  );
  let origTotal = Number(
    event.originalInstallmentAmount ??
    event.originalAmount ??
    0
  );

  // If values were not stored directly, extract them from description
  if ((!origCapital || !origInterest) && event.description) {
    const match = event.description.match(/([\d\s.,]+)\s*€?\s*capital\s*\+\s*([\d\s.,]+)\s*€?\s*(?:interest|juros)/i);
    if (match && match[1] && match[2]) {
      const parsedCap = parseFloat(match[1].replace(/\s/g, '').replace(',', '.'));
      const parsedInt = parseFloat(match[2].replace(/\s/g, '').replace(',', '.'));
      if (!isNaN(parsedCap) && parsedCap > 0) origCapital = parsedCap;
      if (!isNaN(parsedInt) && parsedInt > 0) origInterest = parsedInt;
    }
  }

  if (!origTotal) {
    origTotal = origCapital + origInterest + origFee;
  }

  return { origTotal, origCapital, origInterest, origFee };
}

/** An installment made smaller by an amortization: its original and current totals and what was amortized, or null. */
export function reducedInstallmentBreakdown(event) {
  const currentTotal = Number(event.installmentAmount ?? event.amount ?? 0);
  const origTotal = Number(event.originalInstallmentAmount ?? event.originalAmount ?? 0);
  const origCap = Number(event.originalInstallmentCapital ?? event.originalCapital ?? 0);
  const currentCap = Number(event.installmentCapital ?? event.principalAmount ?? event.principal_amount ?? 0);

  const isReduced =
    origTotal > 0 &&
    currentTotal > 0 &&
    origTotal > currentTotal + 0.01;

  if (!isReduced) return null;

  const amortizedAmount = Math.max(0, Math.round((origTotal - currentTotal) * 100) / 100);
  const amortizedCapital = origCap > currentCap ? Math.max(0, Math.round((origCap - currentCap) * 100) / 100) : amortizedAmount;

  return {
    isReduced: true,
    origTotal,
    currentTotal,
    amortizedAmount,
    amortizedCapital
  };
}
