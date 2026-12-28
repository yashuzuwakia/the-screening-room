import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { OAuth2Client } from "google-auth-library";
import { config } from "../config.js";
import { prisma } from "../lib/prisma.js";
import { normalizeWatchRegion } from "../constants/regions.js";
import { signToken, toPublicUser } from "./authService.js";

const client = new OAuth2Client();
const challenges = new Map();
const CHALLENGE_TTL = 5 * 60 * 1000;

function authError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

export function createGoogleChallenge(user = null) {
  if (!config.googleClientId) return { enabled: false };

  const now = Date.now();
  for (const [nonce, challenge] of challenges) {
    if (challenge.expiresAt <= now) challenges.delete(nonce);
  }
  if (challenges.size >= 5000) throw authError("Please try Google sign-in again in a few minutes.", 503);

  const nonce = randomBytes(32).toString("hex");
  challenges.set(nonce, {
    expiresAt: now + CHALLENGE_TTL,
    userId: user?.id ?? null,
    sessionVersion: user?.sessionVersion ?? null,
  });
  return { enabled: true, clientId: config.googleClientId, nonce };
}

async function googleIdentity(credential, nonce, user = null) {
  if (!config.googleClientId) throw authError("Google sign-in is unavailable.", 503);
  const challenge = challenges.get(nonce);
  if (!challenge || challenge.expiresAt <= Date.now() ||
    challenge.userId !== (user?.id ?? null) ||
    challenge.sessionVersion !== (user?.sessionVersion ?? null)) {
    throw authError("Google sign-in expired. Refresh and try again.", 401);
  }

  let payload;
  try {
    const ticket = await client.verifyIdToken({ idToken: credential, audience: config.googleClientId });
    payload = ticket.getPayload();
  } catch {
    throw authError("Google sign-in could not be verified.", 401);
  }

  if (!payload?.sub || payload.nonce !== nonce || challenges.get(nonce) !== challenge ||
    challenge.expiresAt <= Date.now()) {
    throw authError("Google sign-in expired. Refresh and try again.", 401);
  }
  challenges.delete(nonce);

  const email = payload.email?.trim().toLowerCase();
  if (payload.email_verified !== true || !email || email.length > 120) {
    throw authError("Choose a Google account with a verified email address.", 403);
  }
  return { subject: payload.sub, email, name: payload.name?.trim(), hosted: email.endsWith("@gmail.com") || Boolean(payload.hd) };
}

const sessionFor = (user) => ({ user: toPublicUser(user), token: signToken(user) });

export async function loginWithGoogle({ credential, nonce, watchRegion }) {
  const identity = await googleIdentity(credential, nonce);
  const linked = await prisma.googleIdentity.findUnique({
    where: { subject: identity.subject }, include: { user: { include: { googleIdentity: true } } },
  });
  if (linked?.user.emailVerifiedAt) return sessionFor(linked.user);
  if (linked) throw authError("Verify your account email before signing in.", 403);

  const emailOwner = await prisma.user.findUnique({ where: { email: identity.email }, select: { id: true } });
  if (emailOwner) throw authError("Sign in with your existing password, then link Google from your profile.", 409);
  if (!identity.hosted) {
    throw authError("Create an email and password account first, then link this Google account from your profile.", 403);
  }

  try {
    const user = await prisma.user.create({
      data: {
        email: identity.email,
        displayName: (identity.name || identity.email.split("@")[0]).slice(0, 40),
        emailVerifiedAt: new Date(),
        googleIdentity: { create: { subject: identity.subject } },
        watchRegion: normalizeWatchRegion(watchRegion, config.watchRegion),
      },
      include: { googleIdentity: true },
    });
    return sessionFor(user);
  } catch (error) {
    if (error.code === "P2002") throw authError("An account was already created. Try signing in again.", 409);
    throw error;
  }
}

export async function linkGoogleAccount(user, { credential, nonce, password }) {
  if (!user.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
    throw authError("Enter your current Screening Room password to link Google.", 401);
  }

  const identity = await googleIdentity(credential, nonce, user);
  const emailOwner = await prisma.user.findUnique({ where: { email: identity.email }, select: { id: true } });
  if (emailOwner && emailOwner.id !== user.id) {
    throw authError("This Google email is used by a different Screening Room account.", 409);
  }

  try {
    const updated = await prisma.user.update({
      where: {
        id: user.id,
        sessionVersion: user.sessionVersion,
        googleIdentity: null,
        emailVerifiedAt: { not: null },
      },
      data: { googleIdentity: { create: { subject: identity.subject } } },
      include: { googleIdentity: true },
    });
    return { user: toPublicUser(updated) };
  } catch (error) {
    if (error.code === "P2002") throw authError("This Google account is already linked.", 409);
    if (error.code === "P2025") throw authError("Your account already has Google linked or your session changed.", 409);
    throw error;
  }
}
