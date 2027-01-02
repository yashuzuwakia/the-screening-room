// Resolve environment settings once for the API and its dependencies.
import "dotenv/config";

const required = ["DATABASE_URL", "JWT_SECRET"];

for (const key of required) {
  if (!process.env[key]) {
    console.warn(`[config] Missing ${key} — copy backend/.env.example to backend/.env`);
  }
}

export const config = {
  storageUrl: process.env.SUPABASE_URL?.replace(/\/$/, ""),
  storageKey: process.env.SUPABASE_STORAGE_KEY,
  port: Number(process.env.PORT) || 5000,
  databaseUrl: process.env.DATABASE_URL,
  jwtSecret: process.env.JWT_SECRET || "dev-only-insecure-secret",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  tmdbApiKey: process.env.TMDB_API_KEY,
  watchRegion: process.env.WATCH_REGION || "US",
  clientOrigin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
  publicApiOrigin: process.env.PUBLIC_API_ORIGIN || "",
  giphyApiKey: process.env.GIPHY_API_KEY || "",
  movieStaleDays: Number(process.env.MOVIE_STALE_DAYS) || 14,
  passwordResetTtlMinutes: Number(process.env.PASSWORD_RESET_TTL_MINUTES) || 60,
  googleClientId: process.env.GOOGLE_CLIENT_ID?.trim(),
  authEmailApiKey: process.env.BREVO_API_KEY,
  authEmailFrom: process.env.AUTH_EMAIL_FROM,
};
