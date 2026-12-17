// When a movement was received or paid, compared with the month it was due (see paymentTimingOf)
export const PaymentTiming = Object.freeze({
  LATE: 'late', // in a later month
  EARLY: 'early' // in an earlier month
});
