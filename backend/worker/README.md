# Local catalogue builder

From backend/worker run npm ci after installing backend dependencies and generating Prisma.
Set INDEX_DATABASE_URL (production Supabase pooled URL) and INDEX_GEMINI_KEY (separate prepaid project) in .env.local. TMDB_API_KEY defaults to backend/.env.
Keep auto-reload off. Confirm your TMDB permissions for bulk indexing before submitting.

- node run.js check reads current database size and plot count.
- node run.js pilot submits up to ten films and imports them.
- node run.js build continues in batches of 500 toward 30,000 total indexed movies. Selection rotates languages by vote count, without fixed category quotas.
- Repeat the same command after interruption. Keep progress.local private and intact. An unconfirmed submission requires checking the displayed label in Google's batch records before recovery. Do not restart from scratch.
- The worker stops at 420 MB before a batch or 30,000 submitted requests. These are safeguards, not spending guarantees. Keep the laptop awake. Check Google billing after the pilot.

The database must already have the production movie_search schema. No migration is run. Existing embeddings are skipped. Use node --test batch.test.js for an offline SDK check.
