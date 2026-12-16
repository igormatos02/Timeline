/** Short amount for the axis of a chart: 250 € · 1,5k € · 20k € */
export function axisMoney(value) {
  const amount = Number(value) || 0;
  if (Math.abs(amount) < 1000) return `${Math.round(amount)} €`;
  return `${(amount / 1000).toLocaleString('pt-PT', { maximumFractionDigits: 1 })}k €`;
}
