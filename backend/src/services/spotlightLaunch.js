import { randomUUID } from "node:crypto";
import { tmdbImage } from "../lib/tmdb.js";

const stories = [
  {
    category: "Opinion",
    title: "Why we keep going back to 3 Idiots",
    summary: "The jokes are easy to remember. The quiet terror of telling your parents what you really want is harder to shake.",
    body: `On a first watch, I wanted to be Rancho. On a second, I kept looking at Farhan. He’s the friend with a camera, an engineering seat and a whole conversation with his father rehearsed in his head.

That conversation is the part of 3 Idiots I’d show someone who’s never seen a Hindi campus comedy. Farhan knows exactly what his family has given up for him. Every bit of kindness makes it a little harder to say he wants a different life.

The film gives its three friends room to be ridiculous together. It also catches the particular relief of having a friend who can say the thing you’ve been afraid to admit. Years after graduation, that’s the bit of college I miss most.`,
    films: [[20453, "3 Idiots", "2009", "Watch for Farhan’s reactions whenever someone else starts planning his future."]],
  },
  {
    category: "Hidden gems",
    title: "Two walks, two cities, one almost-romance",
    summary: "Pair Before Sunrise with Past Lives and give yourself a little time between them.",
    body: `Start in Vienna. Two strangers have until morning, so every side street offers an excuse to stretch the night a few minutes longer. There’s a record shop listening booth where the smallest glance feels like a grand gesture.

Then move to New York. In Past Lives, two people already know the childhood version of each other. The question hanging over their walk is how much of that person a grown stranger could possibly recognise.

Watch the space between the couples as they walk. By the end of the second film you may find yourself measuring an entire relationship in the width of a pavement.`,
    films: [[76, "Before Sunrise", "1995", "First up, a night on borrowed time."], [666277, "Past Lives", "2023", "Follow with a reunion decades in the making."]],
  },
  {
    category: "Top 10",
    title: "Ten films to get a room full of friends talking",
    summary: "From a spinning top to a very opinionated family of superheroes, here are ten ways to keep movie night going after the credits.",
    body: "Give everyone one pick. Whoever wins has to ask the first question when the lights come back on. Here are ours, in order of how long we’d happily stay up arguing.",
    poll: { question: "Which conversation would you start with?", options: ["Dreams", "Time travel", "First contact", "Artificial intelligence"] },
    films: [
      [27205, "Inception", "2010", "If a dream gave you a memory you treasured, would you care that it never happened?"],
      [157336, "Interstellar", "2014", "How much time would you give up for a chance to save someone?"],
      [329865, "Arrival", "2016", "Who would you trust to speak for Earth?"],
      [152601, "Her", "2013", "Does being understood feel the same as being loved?"],
      [155, "The Dark Knight", "2008", "Which decision would you have made differently on the ferry?"],
      [38, "Eternal Sunshine of the Spotless Mind", "2004", "Would you erase a painful memory if the good ones went with it?"],
      [354912, "Coco", "2017", "Which family story do you want someone to pass down?"],
      [76341, "Mad Max: Fury Road", "2015", "Who is really leading the chase?"],
      [313369, "La La Land", "2016", "Can a happy ending still break your heart?"],
      [9806, "The Incredibles", "2004", "Which superpower would cause the most trouble in your household?"],
    ],
  },
];

// Seed once in the same transaction as the tables. Keep later edits and deletions.
export async function seedSpotlight(db) {
  await db.$executeRaw`CREATE TABLE IF NOT EXISTS library_private.editions (name text PRIMARY KEY)`;
  const firstRun = await db.$executeRaw`INSERT INTO library_private.editions VALUES ('spotlight-launch')
    ON CONFLICT DO NOTHING`;
  if (!firstRun) return;
  const ids = stories.flatMap(story => story.films.map(([id]) => id));
  const catalog = await db.movie.findMany({
    where: { tmdbId: { in: ids } }, select: { tmdbId: true, posterPath: true, backdropPath: true },
  });
  for (const [index, { films, ...story }] of stories.entries()) {
    const movies = films.map(([id, title, year, note]) => {
      const film = catalog.find(item => item.tmdbId === id);
      return { id, title, year, note, posterUrl: tmdbImage(film?.posterPath), backdropUrl: tmdbImage(film?.backdropPath, "w1280") };
    });
    const content = { spoilers: false, source: "", poll: null, ...story, movies };
    await db.$executeRaw`INSERT INTO library_private.articles(id,content,published)
      VALUES (${randomUUID()}::uuid,${JSON.stringify(content)}::jsonb,now() - ${index}::int * interval '1 minute')`;
  }
}
