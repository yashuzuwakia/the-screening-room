import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { badgeProgress, currentWeek, generateRound } from "../services/quiz.js";
import { conflict } from "../services/library.js";

const router = Router();
// Keep personal quiz history behind authentication.
router.use(requireAuth, (req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});

// Profile reads never generate a quiz or use TMDB requests.
router.get("/", async (req, res) => {
  const member = req.user.id;
  const week = currentWeek();
  const [round] = await prisma.$queryRaw`SELECT cardinality(answers) AS answered
    FROM library_private.quiz_rounds WHERE member=${member} AND week=${week}::date`;
  res.json({ answered: round?.answered ?? 0, badges: await badgeProgress(member) });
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

// Only disclose answered questions and the next prompt, even on reload.
async function readRound(member, week) {
  const [row] = await prisma.$queryRaw`SELECT questions, answers FROM library_private.quiz_rounds
    WHERE member=${member} AND week=${week}::date`;
  if (!row) return null;
  const { answers, questions } = row;
  const review = answers.map((choice, index) => ({ ...questions[index], choice }));
  const next = questions[answers.length];
  return {
    week, review, total: questions.length,
    score: review.filter(q => q.choice === q.correct).length,
    next: next ? { prompt: next.prompt, options: next.options } : null,
  };
}

// The unique member/week pair resolves simultaneous starts on multiple devices.
router.post("/start", async (req, res) => {
  const member = req.user.id;
  const week = currentWeek();
  const round = await readRound(member, week);
  if (round) return res.json(round);
  const questions = await generateRound(member, week);
  await prisma.$executeRaw`INSERT INTO library_private.quiz_rounds(member,week,questions)
    VALUES (${member},${week}::date,${JSON.stringify(questions)}::jsonb) ON CONFLICT DO NOTHING`;
  res.json(await readRound(member, week));
});

// Append at the expected position only. A retry returns the already recorded answer.
router.post("/answer", async (req, res) => {
  const parsed = z.object({
    week: z.string(), index: z.number().int().min(0).max(4), choice: z.number().int().min(0).max(3),
  }).safeParse(req.body);
  if (!parsed.success) return res.sendStatus(400);
  const { week, index, choice } = parsed.data;
  if (week !== currentWeek()) conflict("A new week has started. Reload to play this week’s round.");
  const member = req.user.id;
  await prisma.$executeRaw`UPDATE library_private.quiz_rounds SET answers=array_append(answers,${choice}::int)
    WHERE member=${member} AND week=${week}::date AND cardinality(answers)=${index}::int`;
  const round = await readRound(member, week);
  if (!round || round.review.length <= index) conflict("Reload to resume your quiz.");
  res.json(round);
});

export default router;
