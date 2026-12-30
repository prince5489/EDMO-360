const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2,
});

export const formatInr = (amount: number) => currency.format(amount);

// Frozen USD conversion for legacy campaign records. Only convert old keys once.
const fromUsd = (amount: number) => Math.round(amount * 9284) / 100;
export function convertLegacyText(text: string) {
  return text.replace(/\$([\d,]+(?:\.\d+)?)/g, (_, value: string) =>
    formatInr(fromUsd(Number(value.replace(/,/g, '')))));
}

export function upgradeCurrency(record: object) {
  const data = record as Record<string, unknown>;
  for (const key of ['totalBudget', 'allocatedBudget', 'illustrativeCpr', 'totalAllocatedBudget']) {
    const value = data[key + 'Usd'];
    if (value === undefined) continue;
    if (!(key + 'Inr' in data)) {
      data[key + 'Inr'] = typeof value === 'number' ? fromUsd(value) : value;
    }
    delete data[key + 'Usd'];
  }
  if (typeof data.cprAssumptionNote === 'string') {
    data.cprAssumptionNote = convertLegacyText(data.cprAssumptionNote);
  }
  if (data.eventSnapshot && typeof data.eventSnapshot === 'object') upgradeCurrency(data.eventSnapshot);
  if (data.brief && typeof data.brief === 'object') upgradeCurrency(data.brief);
  for (const rows of [data.recommendations, data.selectedChannels]) {
    if (Array.isArray(rows)) rows.forEach(upgradeCurrency);
  }
}
