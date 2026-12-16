/** Each timeline that receives and pays (wallet, account) numbers its receipts in two independent series. */
export const ReceiptSeries = Object.freeze({
  INCOME: 'income', // money that comes in
  OUTFLOW: 'outflow' // money that goes out
});
