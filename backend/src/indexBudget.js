export function budget(total, used, bytes) {
  if (bytes >= 420000000n) return 0;
  return Math.max(0, Math.min(180, 900 - used, 30000 - total));
}

export function discoveryPage(cursor) {
  const countries = ["IN", "US", "IN", "GB", "IN", "JP", "US", "KR", "FR", "ES"];
  const slot = cursor % countries.length;
  const country = countries[slot];
  const sequence = countries.filter(c => c === country).length * Math.floor(cursor / countries.length)
    + countries.slice(0, slot).filter(c => c === country).length;
  return { with_origin_country: country, page: sequence % 500 + 1 };
}
