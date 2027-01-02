import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { randomUUID } from "node:crypto";
import { deal, present } from "../services/quizDeck.js";
import { badgeProgress } from "../services/quiz.js";
import { conflict } from "../services/library.js";

const router = Router();
// Require sign-in and prevent browsers from caching private quiz history.
router.use(requireAuth, (req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});

// Opening Profile only reads existing results. It should never deal new questions or use the movie provider's request allowance.
router.get("/", async (req, res) => {
  const member = req.user.id;
  const games = await prisma.$queryRaw`SELECT theme, game, best, completed, cardinality(answers) AS answered
    FROM library_private.quiz_games WHERE member=${member}`;
  res.json({ games, badges: await badgeProgress(member) });
});

// Change the selected badge's sharing preference.
router.put("/badges/:id", async (req, res) => {
  const member = req.user.id;
  const id = req.params.id;
  const badge = (await badgeProgress(member)).find(item => item.id === id);
  if (!badge || typeof req.body?.visible !== "boolean") return res.sendStatus(400);
  if (req.body.visible) {
    if (badge.count < badge.goal) conflict("This badge is still locked.");
    await prisma.$executeRaw`INSERT INTO library_private.badge_choices(member,badge)
      VALUES (${member},${id}) ON CONFLICT DO NOTHING`;
  } else {
    await prisma.$executeRaw`DELETE FROM library_private.badge_choices WHERE member=${member} AND badge=${id}`;
  }
  res.sendStatus(204);
});

const themeSchema = z.enum(["plot", "director", "year", "india"]);

// Return the saved round unless the client explicitly replaces a completed game.
// Comparing game IDs makes a double click or second device resume the same new deal.
router.post("/start", async (req, res) => {
  const input = z.object({ theme: themeSchema, replay: z.string().uuid().optional() }).safeParse(req.body);
  if (!input.success) return res.status(400).json({ error: "Select a theme to start." });
  const { theme, replay } = input.data;
  const member = req.user.id;
  // Only the owner may resume the current game.
  const read = async () => (await prisma.$queryRaw`SELECT game, questions, answers, best
    FROM library_private.quiz_games WHERE member=${member} AND theme=${theme}`)[0];
  const saved = await read();
  if (saved && (saved.game !== replay || saved.answers.length < 5)) return res.json(present(saved));
  const questions = deal(theme, saved?.questions);
  await prisma.$executeRaw`INSERT INTO library_private.quiz_games(member, theme, game, questions)
    VALUES (${member}, ${theme}, ${randomUUID()}::uuid, ${JSON.stringify(questions)}::jsonb)
    ON CONFLICT(member, theme) DO UPDATE SET game=excluded.game, questions=excluded.questions, answers='{}'
    WHERE quiz_games.game=${replay ?? null}::uuid AND cardinality(quiz_games.answers)=5`;
  res.json(present(await read()));
});

// Process one answer at a time. Two clicks on the final question must count as one completed round.
router.post("/answer", async (req, res) => {
  const input = z.object({ theme: themeSchema, game: z.string().uuid(),
    index: z.number().int().min(0).max(4), choice: z.number().int().min(0).max(3) }).safeParse(req.body);
  if (!input.success) return res.sendStatus(400);
  const { theme, game, index, choice } = input.data;
  const member = req.user.id;
  const result = await prisma.$transaction(async db => {
    const [row] = await db.$queryRaw`SELECT game, questions, answers, best FROM library_private.quiz_games
      WHERE member=${member} AND theme=${theme} AND game=${game}::uuid FOR UPDATE`;
    if (!row || index > row.answers.length) conflict("Reopen this theme to resume the current round.");
    // A retry may arrive after the first answer has already been saved. Return that result unchanged.
    if (index < row.answers.length) return present(row);
    row.answers.push(choice);
    const state = present(row);
    // A zero is a real score. A null best means the player has never finished this theme.
    const best = state.next ? row.best : Math.max(row.best ?? 0, state.score);
    await db.$executeRaw`UPDATE library_private.quiz_games SET answers=${row.answers}::int[],
      best=${best}::int, completed=completed+${state.next ? 0 : 1}::int
      WHERE member=${member} AND theme=${theme}`;
    return { ...state, best };
  });
  res.json(result);
});

export default router;
