export const limits = { bytes: 420000000, daily: 900, titles: 30000, batch: 180 };

// Return the number of titles this run can process. For example, 895 daily reservations leave room for only five more.
export function budget(total, used, bytes) {
  if (bytes >= BigInt(limits.bytes)) return 0;
  return Math.max(0, Math.min(limits.batch, limits.daily - used, limits.titles - total));
}

// Choose which country to fetch next. Each country resumes on its own next page, even if it appears several times in the rotation.
export function discoveryPage(cursor) {
  const countries = ["IN", "US", "IN", "GB", "IN", "JP", "US", "KR", "FR", "ES"];
  const slot = cursor % countries.length;
  const country = countries[slot];
  const sequence = countries.filter(c => c === country).length * Math.floor(cursor / countries.length)
    + countries.slice(0, slot).filter(c => c === country).length;
  return { with_origin_country: country, page: sequence % 500 + 1 };
}
