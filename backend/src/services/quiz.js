import { prisma } from "../lib/prisma.js";

// Calculate each badge from the member's current activity. A movie that was both watched and rated counts only once.
export async function badgeProgress(member) {
  const [counts] = await prisma.$queryRaw`WITH watched AS (
    SELECT tmdb_id FROM public.user_seen_movies WHERE user_id=${member} AND source='watched'
    UNION SELECT m.tmdb_id FROM public.ratings r JOIN public.movies m ON m.id=r.movie_id WHERE r.user_id=${member}
  ) SELECT
    (SELECT count(*)::int FROM watched) AS debut,
    (SELECT count(*)::int FROM public.ratings WHERE user_id=${member}) AS critic,
    (SELECT count(DISTINCT g)::int FROM watched JOIN public.movies USING(tmdb_id)
      CROSS JOIN LATERAL unnest(genre_ids) g) AS explorer,
    (SELECT count(*)::int FROM library_private.quiz_games WHERE member=${member} AND best=5) AS perfect,
    (SELECT count(*)::int FROM library_private.quiz_games WHERE member=${member} AND completed>0) AS variety,
    (SELECT count(*)::int FROM library_private.playlists WHERE owner_id=${member}) AS maker,
    (SELECT count(*)::int FROM public.ratings r JOIN public.movies m ON m.id=r.movie_id
      WHERE r.user_id=${member} AND r.score >= 7.5 AND 53=ANY(m.genre_ids)) AS thriller,
    (SELECT count(*)::int FROM library_private.quiz_rounds
      WHERE member=${member} AND cardinality(answers)=5) + coalesce((SELECT sum(completed)::int FROM library_private.quiz_games WHERE member=${member}),0) AS buff,
    coalesce((SELECT count(DISTINCT b.viewer)::int FROM library_private.playlists p
      JOIN library_private.bookmarks b ON b.playlist=p.id WHERE p.owner_id=${member}
      AND p.visibility!='private' AND b.viewer<>${member} GROUP BY p.id ORDER BY 1 DESC LIMIT 1),0) AS curator,
    ARRAY(SELECT badge FROM library_private.badge_choices WHERE member=${member}) AS choices`;
  // The short ID is saved as the sharing preference. Keep it stable when changing a badge name.
  // Older weekly completions still count toward Movie Buff. New games add one on the last answer.
  return [
    ["debut", "Opening Night", 1, "Mark a title watched or give it a rating."],
    ["critic", "The Critic", 10, "Rate ten different titles."],
    ["explorer", "Genre Explorer", 8, "Watch titles spanning eight genres."],
    ["maker", "List Maker", 1, "Create your first playlist."],
    ["variety", "All Rounder", 4, "Complete a round in every theme."],
    ["perfect", "Flawless", 1, "Score five out of five in a round."],
    ["thriller", "Thriller Fan", 5, "Rate five different thrillers Good or Love."],
    ["buff", "Movie Buff", 3, "Finish three rounds at any score."],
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
