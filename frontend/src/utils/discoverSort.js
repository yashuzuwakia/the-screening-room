// Use a stable rank order even if a hidden or unavailable title leaves a gap.
export function sortDiscoverMovies(movies, compare) {
  const featured = [];
  const catalog = [];
  for (const movie of movies ?? []) {
    if (movie.pinnedRank > 0) featured.push(movie);
    else catalog.push(movie);
  }
  featured.sort((a, b) => a.pinnedRank - b.pinnedRank);
  return [...featured, ...catalog.sort(compare)];
}
