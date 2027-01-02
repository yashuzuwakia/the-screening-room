import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { prisma } from "../lib/prisma.js";
import { config } from "../config.js";
import { normalizeWatchRegion } from "../constants/regions.js";
import { requireAuthEmail, sendAuthEmail } from "./emailService.js";

const AVATAR_PATH_RE = /^\/api\/uploads\/(avatars|community)\/[a-zA-Z0-9_.-]+$/i;

// Keep only a hash of the reset code. A copy of the database should not reveal usable reset links.
function hashResetToken(raw) {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

// Sign a token containing the account ID so the server can verify later requests without asking for the password again.
export function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role, version: user.sessionVersion }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
  });
}

// Choose the fields the browser may see. Never copy the entire account row into a response.
export function toPublicUser(user) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl ?? null,
    watchRegion: user.watchRegion,
    role: user.role,
    googleLinked: Boolean(user.googleIdentity),
    hasPassword: Boolean(user.passwordHash),
    createdAt: user.createdAt,
  };
}

// Reject unsupported profile image locations.
export function assertAvatarUrl(avatarUrl) {
  if (avatarUrl == null || avatarUrl === "") return null;
  if (typeof avatarUrl !== "string" || avatarUrl.length > 500) {
    const err = new Error("Invalid avatar URL");
    err.status = 400;
    throw err;
  }
  if (AVATAR_PATH_RE.test(avatarUrl)) return avatarUrl;
  if (/^https?:\/\//i.test(avatarUrl)) return avatarUrl;
  const err = new Error("Avatar must be an uploaded image URL");
  err.status = 400;
  throw err;
}

// Create an account from validated sign-up details.
export async function register({ email, password, displayName, watchRegion }) {
  const normalized = email.trim().toLowerCase();
  const exists = await prisma.user.findUnique({ where: { email: normalized }, include: { googleIdentity: true } });
  if (exists) {
    const err = new Error("Email already registered");
    err.status = 409;
    throw err;
  }

  requireAuthEmail();
  const passwordHash = await hashPassword(password);
  const user = await prisma.user.create({
    data: {
      email: normalized,
      passwordHash,
      displayName: displayName.trim(),
      watchRegion: normalizeWatchRegion(watchRegion, config.watchRegion),
    },
  });

  await sendVerification(user);
  return { message: "Check your inbox for a verification link before signing in." };
}

// Check credentials before signing the viewer in.
export async function login({ email, password }) {
  const normalized = email.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email: normalized }, include: { googleIdentity: true } });
  if (!user) {
    const err = new Error("Invalid email or password");
    err.status = 401;
    throw err;
  }

  const ok = user.passwordHash && await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    const err = new Error("Invalid email or password");
    err.status = 401;
    throw err;
  }

  if (!user.emailVerifiedAt) {
    await sendVerification(user);
    return { verificationRequired: true, message: "Check your inbox for a verification link before signing in." };
  }
  return { user: toPublicUser(user), token: signToken(user) };
}

// Look up the account referenced by a session.
export async function getUserById(id) {
  const user = await prisma.user.findUnique({ where: { id }, include: { googleIdentity: true } });
  return user ? toPublicUser(user) : null;
}

// Save the country used for provider and catalog queries.
export async function updateWatchRegion(userId, watchRegion) {
  const region = normalizeWatchRegion(watchRegion);
  const user = await prisma.user.update({
    where: { id: userId },
    data: { watchRegion: region },
    include: { googleIdentity: true },
  });
  return toPublicUser(user);
}

// Apply editable account fields after validation.
export async function updateProfile(userId, { displayName, avatarUrl, watchRegion, currentPassword, newPassword }) {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { googleIdentity: true } });
  if (!user) {
    const err = new Error("User not found");
    err.status = 404;
    throw err;
  }

  const data = {};

  if (displayName !== undefined) {
    const name = displayName.trim();
    if (!name) {
      const err = new Error("Display name is required");
      err.status = 400;
      throw err;
    }
    data.displayName = name;
  }

  if (avatarUrl !== undefined) {
    data.avatarUrl = assertAvatarUrl(avatarUrl);
  }

  if (watchRegion !== undefined) {
    data.watchRegion = normalizeWatchRegion(watchRegion, config.watchRegion);
  }

  if (newPassword) {
    if (!currentPassword) {
      const err = new Error("Current password is required");
      err.status = 400;
      throw err;
    }
    const ok = user.passwordHash && await bcrypt.compare(currentPassword, user.passwordHash);
    if (!ok) {
      const err = new Error("Current password is incorrect");
      err.status = 401;
      throw err;
    }
    data.passwordHash = await hashPassword(newPassword);
    data.sessionVersion = { increment: 1 };
  }

  if (!Object.keys(data).length) {
    return toPublicUser(user);
  }

  const updated = await prisma.user.update({ where: { id: userId, ...(data.passwordHash ? { passwordHash: user.passwordHash, sessionVersion: user.sessionVersion } : {}) }, data, include: { googleIdentity: true } });
  return toPublicUser(updated);
}

const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const VERIFY_RESEND_MS = 60 * 1000;

// Hash each password with a fresh random salt. Login can check the password later without storing the original text.
async function hashPassword(password) {
  if (Buffer.byteLength(password, "utf8") > 72) {
    const error = new Error("Password must be at most 72 bytes.");
    error.status = 400;
    throw error;
  }
  return bcrypt.hash(password, 12);
}

// Give the same message for expired and invalid links so a stranger cannot learn which codes existed.
function invalidLink() {
  const error = new Error("This link is invalid or has expired. Request a new one.");
  error.status = 400;
  return error;
}

// Build the frontend URL containing a one-time credential.
function accountLink(path, token) {
  return new URL(path + "#token=" + token, config.clientOrigin).href;
}

// Deliver the verification link to the account address.
async function sendVerification(user) {
  requireAuthEmail();
  const raw = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashResetToken(raw);
  const now = Date.now();
  const result = await prisma.user.updateMany({
    where: {
      id: user.id,
      emailVerifiedAt: null,
      OR: [
        { verificationExpiresAt: null },
        { verificationExpiresAt: { lte: new Date(now + VERIFY_TTL_MS - VERIFY_RESEND_MS) } },
      ],
    },
    data: { verificationTokenHash: tokenHash, verificationExpiresAt: new Date(now + VERIFY_TTL_MS) },
  });
  if (result.count === 0) return;

  try {
    await sendAuthEmail({
      to: user.email,
      subject: "Verify your email for The Screening Room",
      text: "If you requested access to The Screening Room, verify your email within 24 hours:\n\n"
        + accountLink("/verify-email", raw)
        + "\n\nIf you did not request this, ignore this message.",
    });
  } catch (error) {
    await prisma.user.updateMany({
      where: { id: user.id, verificationTokenHash: tokenHash },
      data: { verificationTokenHash: null, verificationExpiresAt: null },
    });
    throw error;
  }
}

// Validate and consume the email confirmation credential.
export async function verifyEmail(rawToken, password) {
  const tokenHash = hashResetToken(rawToken);
  const user = await prisma.user.findFirst({
    where: { verificationTokenHash: tokenHash, verificationExpiresAt: { gt: new Date() }, emailVerifiedAt: null },
  });
  if (!user?.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) throw invalidLink();
  const updated = await prisma.user.updateMany({
    where: {
      emailVerifiedAt: null,
      id: user.id,
      passwordHash: user.passwordHash,
      verificationTokenHash: tokenHash,
      verificationExpiresAt: { gt: new Date() },
    },
    data: { emailVerifiedAt: new Date(), verificationTokenHash: null, verificationExpiresAt: null },
  });
  if (updated.count !== 1) throw invalidLink();
  return { message: "Email verified. You can now sign in." };
}

// Arrange reset instructions for an eligible account.
export async function requestPasswordReset(email) {
  const user = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (!user?.passwordHash) return;

  await prisma.passwordResetToken.deleteMany({ where: { userId: user.id, expiresAt: { lte: new Date() } } });
  const raw = crypto.randomBytes(32).toString("hex");
  const token = await prisma.passwordResetToken.create({
    data: {
      userId: user.id,
      sessionVersion: user.sessionVersion,
      tokenHash: hashResetToken(raw),
      expiresAt: new Date(Date.now() + config.passwordResetTtlMinutes * 60 * 1000),
    },
  });

  try {
    await sendAuthEmail({
      to: user.email,
      subject: "Reset your The Screening Room password",
      text: "Choose a new password using this link. It expires in "
        + config.passwordResetTtlMinutes + " minutes:\n\n"
        + accountLink("/reset-password", raw)
        + "\n\nIf you did not request this, ignore this message.",
    });
  } catch (error) {
    await prisma.passwordResetToken.deleteMany({ where: { id: token.id } });
    throw error;
  }
}

// Consume the reset token and replace the stored password.
export async function resetPasswordWithToken(rawToken, newPassword) {
  const record = await prisma.passwordResetToken.findFirst({
    where: { tokenHash: hashResetToken(rawToken), expiresAt: { gt: new Date() } },
  });
  if (!record) throw invalidLink();
  const passwordHash = await hashPassword(newPassword);

  await prisma.$transaction(async (transaction) => {
    const changed = await transaction.user.updateMany({
      where: { id: record.userId, sessionVersion: record.sessionVersion, passwordHash: { not: null } },
      data: { passwordHash, sessionVersion: { increment: 1 } },
    });
    if (changed.count !== 1) throw invalidLink();
    const used = await transaction.passwordResetToken.deleteMany({
      where: { id: record.id, expiresAt: { gt: new Date() } },
    });
    if (used.count !== 1) throw invalidLink();
    await transaction.passwordResetToken.deleteMany({ where: { userId: record.userId } });
  });

  return { message: "Password updated. Sign in with your new password." };
}
