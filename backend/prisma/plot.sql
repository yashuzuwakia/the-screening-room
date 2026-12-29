CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;
CREATE SCHEMA IF NOT EXISTS movie_search;
CREATE TABLE IF NOT EXISTS movie_search.plots (
  movie_id text PRIMARY KEY REFERENCES public.movies(id) ON DELETE CASCADE,
  source text NOT NULL,
  embedding extensions.vector(768) NOT NULL
);
CREATE TABLE IF NOT EXISTS movie_search.schedule (
  job text PRIMARY KEY,
  started timestamptz NOT NULL DEFAULT now(),
  batch integer NOT NULL DEFAULT 0
);
