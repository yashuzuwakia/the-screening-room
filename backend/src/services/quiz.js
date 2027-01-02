import { randomInt } from "node:crypto";
import { prisma } from "../lib/prisma.js";
import { tmdbFetch } from "../lib/tmdb.js";
import { isSeries, titlePath } from "../utils/media.js";

// A small general round remains available when TMDB is offline or history is empty.
const classics = [
  [155, "The Dark Knight", 2008, "Christopher Nolan", 157336, "Interstellar"],
  [313369, "La La Land", 2016, "Damien Chazelle", 244786, "Whiplash"],
  [129, "Spirited Away", 2001, "Hayao Miyazaki", 128, "Princess Mononoke"],
  [329865, "Arrival", 2016, "Denis Villeneuve", 335984, "Blade Runner 2049"],
  [419430, "Get Out", 2017, "Jordan Peele", 458723, "Us"],
  [20453, "3 Idiots", 2009, "Rajkumar Hirani", 297222, "PK"],
  [120467, "The Grand Budapest Hotel", 2014, "Wes Anderson", 83666, "Moonrise Kingdom"],
  [546554, "Knives Out", 2019, "Rian Johnson", 59967, "Looper"],
  [346698, "Barbie", 2023, "Greta Gerwig", 391713, "Lady Bird"],
  [666277, "Past Lives", 2023, "Celine Song"],
  [76341, "Mad Max: Fury Road", 2015, "George Miller"],
  [76, "Before Sunrise", 1995, "Richard Linklater"],
];

// A single UTC boundary gives every device the same round, including across New Year.
export function currentWeek(now = new Date()) {
  const monday = new Date(now);
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  return monday.toISOString().slice(0, 10);
}

// Shuffle a copy so concurrent rounds cannot rearrange the shared question bank.
function shuffle(values) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// Prefer watched titles in frequently liked genres and original languages.
async function personalFilms(member) {
  return prisma.$queryRaw`
    WITH history AS (
      SELECT m.tmdb_id AS id, m.title, m.genre_ids, o.language, r.score
      FROM public.movies m
      LEFT JOIN public.ratings r ON r.movie_id=m.id AND r.user_id=${member}
      LEFT JOIN library_private.origins o ON o.id=m.tmdb_id
      WHERE r.id IS NOT NULL OR EXISTS (
        SELECT 1 FROM public.user_seen_movies s WHERE s.user_id=${member}
          AND s.tmdb_id=m.tmdb_id AND s.source='watched')
    ), favorites AS (
      SELECT genre FROM history CROSS JOIN LATERAL unnest(genre_ids) genre
      WHERE score >= 7.5 GROUP BY genre ORDER BY count(*) DESC, genre LIMIT 3
    ), languages AS (
      SELECT language FROM history WHERE language IS NOT NULL
      GROUP BY language ORDER BY count(*) DESC, language LIMIT 2
    )
    SELECT id FROM history
    ORDER BY random() + CASE WHEN genre_ids && ARRAY(SELECT genre FROM favorites) THEN 0.35 ELSE 0 END
      + CASE WHEN language IN (SELECT language FROM languages) THEN 0.35 ELSE 0 END DESC LIMIT 5`;
}

// Use one TMDB lookup per candidate. Only ask credit questions for a sole director.
async function filmFacts(id) {
  const known = classics.find(film => film[0] === id);
  if (known) return known;
  const tv = isSeries(id);
  const raw = await tmdbFetch(titlePath(id), { append_to_response: "credits" });
  const title = tv ? raw.name : raw.title;
  const date = tv ? raw.first_air_date : raw.release_date;
  if (raw.adult || !title || !date || date > new Date().toISOString().slice(0, 10)) return null;
  const year = Number(date.slice(0, 4));
  if (!Number.isInteger(year) || year < 1888) return null;
  const directors = raw.credits?.crew?.filter(person => person.job === "Director") ?? [];
  const director = !tv && directors.length === 1 ? directors[0].name : null;
  const other = director && classics.find(film => film[3] === director && film[0] !== id);
  return [id, title, year, director, other?.[0], other?.[1]];
}

// Store the approved facts and choices once. The client receives solutions only after answering.
function makeQuestion([id, title, year, director, nextId, nextTitle], index) {
  const credit = director && index % 2 === 0;
  const answer = credit ? director : String(year);
  const distractors = credit
    ? classics.map(film => film[3]).filter(name => name !== director)
    : [-6, -4, -2, -1, 1, 2, 4].map(offset => year + offset)
        .filter(value => value <= new Date().getUTCFullYear()).map(String);
  const options = shuffle([answer, ...shuffle(distractors).slice(0, 3)]);
  return {
    prompt: credit ? `Who directed “${title}” (${year})?`
      : `What year did “${title}” ${isSeries(id) ? "first air" : "premiere"}?`,
    options, correct: options.indexOf(answer),
    link: credit && nextId ? { id: nextId, title: nextTitle, related: true } : { id, title },
  };
}

// Cap generation latency and fill missing facts with known films without duplicating titles.
export async function generateRound(member, week) {
  const candidates = await personalFilms(member);
  const facts = await Promise.all(candidates.map(async ({ id }) => {
    let timer;
    try {
      return await Promise.race([filmFacts(id), new Promise(resolve => {
        timer = setTimeout(() => resolve(null), 4500);
      })]);
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }));
  const start = Math.floor(Date.parse(week) / 604800000) * 5 % classics.length;
  const films = new Map();
  for (const film of [...facts, ...classics.slice(start), ...classics.slice(0, start)]) {
    if (film && !films.has(film[1])) films.set(film[1], film);
    if (films.size === 5) break;
  }
  return [...films.values()].map(makeQuestion);
}

// A playlist must have five distinct current savers. Count each rated title once.
export async function badgeProgress(member) {
  const [counts] = await prisma.$queryRaw`SELECT
    (SELECT count(*)::int FROM public.ratings r JOIN public.movies m ON m.id=r.movie_id
      WHERE r.user_id=${member} AND r.score >= 7.5 AND 53=ANY(m.genre_ids)) AS thriller,
    (SELECT count(*)::int FROM library_private.quiz_rounds
      WHERE member=${member} AND cardinality(answers)=5) AS buff,
    coalesce((SELECT count(DISTINCT b.viewer)::int FROM library_private.playlists p
      JOIN library_private.bookmarks b ON b.playlist=p.id WHERE p.owner_id=${member}
      AND p.visibility!='private' AND b.viewer<>${member} GROUP BY p.id ORDER BY 1 DESC LIMIT 1),0) AS curator,
    ARRAY(SELECT badge FROM library_private.badge_choices WHERE member=${member}) AS choices`;
  return [
    ["thriller", "Thriller Fan", 5, "Rate five different thrillers Good or Love."],
    ["buff", "Movie Buff", 3, "Finish three weekly quizzes at any score."],
    ["curator", "Curator", 5, "Have five different people save the same shared playlist."],
  ].map(([id, name, goal, description]) => ({
    id, name, goal, description, count: counts[id], visible: counts.choices.includes(id),
  }));
}

// Never expose progress, member IDs, or scores through shared links.
export async function sharedBadges(member) {
  const badges = await badgeProgress(member);
  return badges.filter(badge => badge.visible && badge.count >= badge.goal).map(badge => badge.name);
}
