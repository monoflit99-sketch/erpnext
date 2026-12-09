export const demo = [
  ['ivory', 'Ivory Embroidered Three-Piece', 'Women', 'Three-Piece', 'Ivory', 1450, 2290, 6, 'An embroidered three-piece with a coordinated dupatta.'],
  ['sand', 'Sand Cotton Panjabi', 'Men', 'Panjabi', 'Sand', 950, 1590, 6, 'A traditional straight-cut panjabi in a warm sand tone.'],
  ['wine', 'Wine Printed Co-ord', 'Women', 'Co-ords', 'Wine', 1120, 1790, 6, 'A matching printed top and trouser set in deep wine.'],
  ['sage', 'Sage Cotton Shirt', 'Men', 'Shirts', 'Sage', 640, 1090, 12, 'A relaxed button-front shirt in soft sage.'],
].flatMap(([key, name, department, category, colour, price, retail_price, minimum, description]) =>
  ['S', 'M', 'L', 'XL'].map(size => ({
    id: key + size, company_id: 'preview', name, department, category, colour, size,
    price, retail_price, minimum, description, image_urls: ['/hoor/' + key + '.webp'],
  }))
);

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
