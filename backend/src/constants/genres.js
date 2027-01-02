export const GENRE_NAME_BY_ID = Object.fromEntries(
  [
    [28, "Action"],
    [12, "Adventure"],
    [16, "Animation"],
    [35, "Comedy"],
    [80, "Crime"],
    [99, "Documentary"],
    [18, "Drama"],
    [10751, "Family"],
    [14, "Fantasy"],
    [36, "History"],
    [27, "Horror"],
    [10402, "Music"],
    [9648, "Mystery"],
    [10749, "Romance"],
    [878, "Sci-Fi"],
    [53, "Thriller"],
    [10752, "War"],
    [37, "Western"],
  ].map(([id, name]) => [id, name]),
);

// Translate a TMDB genre ID into display text.
export const getGenreName = (id) => GENRE_NAME_BY_ID[id];
// Resolve multiple genre IDs for a title.
export const getGenreNames = (ids = []) => ids.map(getGenreName).filter(Boolean);
