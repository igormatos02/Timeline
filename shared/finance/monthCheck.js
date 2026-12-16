const cents = (value) => Math.round((Number(value) || 0) * 100);

/**
 * The real money of a month (month check) against its closing: { wallet, account }, each { real, difference } or null
 * when it was not checked. difference > 0: there is more money than the app knows of; < 0: less.
 */
export function compareMonthCheck(closing, check) {
  const compare = (place) => {
    const real = check?.[place];
    if (real === null || real === undefined) return null;
    return { real, difference: (cents(real) - cents(closing[place].balance)) / 100 };
  };
  return { wallet: compare('wallet'), account: compare('account') };
}
