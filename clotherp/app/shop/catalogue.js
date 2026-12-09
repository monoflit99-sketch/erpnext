const formatter = new Intl.NumberFormat('en-BD', {
  style: 'currency', currency: 'BDT', minimumFractionDigits: 0, maximumFractionDigits: 2,
});
export const money = value => value == null ? 'On request' : formatter.format(value);

export function productGroups(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = JSON.stringify([row.company_id, row.name, row.department, row.category]);
    if (!groups.has(key)) groups.set(key, { ...row, key, variants: [] });
    groups.get(key).variants.push(row);
  }
  return [...groups.values()];
}

export function photos(row) {
  return (row.image_urls ?? []).filter(src => typeof src === 'string' &&
    (src.startsWith('/hoor/') || /^https:\/\//i.test(src)));
}

export function priceRange(rows, field) {
  const prices = rows.map(row => row[field]).filter(value => value != null).map(Number);
  if (!prices.length) return money(null);
  const low = Math.min(...prices), high = Math.max(...prices);
  return low === high ? money(low) : `${money(low)}–${money(high)}`;
}
