import { Router } from "express";
import { z } from "zod";
import {
  login,
  register,
  requestPasswordReset,
  resetPasswordWithToken,
  updateProfile,
  verifyEmail,
} from "../services/authService.js";
import { createGoogleChallenge, chooseSignInMethod, loginWithGoogle } from "../services/googleAuthService.js";
import { requireAuth } from "../middleware/auth.js";
import { toPublicUser } from "../services/authService.js";
import { passwordResetDeliveryStatus, requireAuthEmail } from "../services/emailService.js";

const router = Router();
const authAttempts = new Map();

// Count attempts within the current rate-limit window.
function takeAttempt(key, limit, windowMs) {
  const now = Date.now();
  let entry = authAttempts.get(key);
  if (!entry || entry.expiresAt <= now) {
    if (authAttempts.size >= 10000) {
      for (const [id, attempt] of authAttempts) {
        if (attempt.expiresAt <= now) authAttempts.delete(id);
      }
      if (authAttempts.size >= 10000) return false;
    }
    entry = { count: 0, expiresAt: now + windowMs };
    authAttempts.set(key, entry);
  }
  if (entry.count >= limit) return false;
  entry.count += 1;
  return true;
}

// Wrap sensitive account endpoints with a configurable request limit.
function limitAuth(max, windowMs = 15 * 60 * 1000) {
  return (req, res, next) => {
    if (takeAttempt(req.path + ":" + req.ip, max, windowMs)) return next();
    res.set("Retry-After", String(Math.ceil(windowMs / 1000)));
    return res.status(429).json({ error: "Too many attempts. Please try again later." });
  };
}

const accountEmailWindow = 60 * 60 * 1000;
const forgotMessage = "If an account exists for that email, a reset link will be sent.";
const verificationSchema = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/), password: z.string().min(1).max(128) });

const credentialsSchema = z.object({
  email: z.string().email().max(120),
  password: z.string().min(8).max(128),
  displayName: z.string().min(1).max(40).optional(),
  watchRegion: z.string().length(2).optional(),
});

const profilePatchSchema = z
  .object({
    watchRegion: z.string().length(2).optional(),
    displayName: z.string().min(1).max(40).optional(),
    avatarUrl: z.string().max(500).nullable().optional(),
    currentPassword: z.string().min(8).max(128).optional(),
    newPassword: z.string().min(8).max(128).optional(),
  })
  .refine((body) => !body.newPassword || body.currentPassword, {
    message: "currentPassword is required when setting newPassword",
    path: ["currentPassword"],
  });

const forgotSchema = z.object({
  email: z.string().email().max(120),
});

const resetSchema = z.object({
  token: z.string().min(16).max(128),
  password: z.string().min(8).max(128),
});

const googleCredentials = z.object({
  credential: z.string().min(1).max(10000),
  nonce: z.string().regex(/^[a-f0-9]{64}$/),
  watchRegion: z.string().length(2).optional(),
});

// Issue a challenge before accepting a Google credential.
router.post("/google/challenge", limitAuth(30), (_req, res, next) => {
  try {
    res.set("Cache-Control", "no-store").json(createGoogleChallenge());
  } catch (error) {
    next(error);
  }
});

// Verify the Google response before opening a session.
router.post("/google", limitAuth(15), async (req, res, next) => {
  try {
    res.json(await loginWithGoogle(googleCredentials.parse(req.body)));
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: "Invalid Google sign-in request." });
    next(error);
  }
});

// Bind a new challenge to the signed-in account.
router.post("/me/sign-in-method/challenge", requireAuth, limitAuth(30), (req, res, next) => {
  try {
    if (!req.user.googleIdentity || !req.user.passwordHash) return res.sendStatus(409);
    res.set("Cache-Control", "no-store").json(createGoogleChallenge(req.user));
  } catch (error) {
    next(error);
  }
});

// Confirm the requested authentication method change.
router.post("/me/sign-in-method", requireAuth, limitAuth(10), async (req, res, next) => {
  try {
    const body = z.discriminatedUnion("method", [
      googleCredentials.extend({ method: z.literal("google") }),
      z.object({ method: z.literal("password"), password: z.string().min(1).max(128) }),
    ]).parse(req.body);
    res.json(await chooseSignInMethod(req.user, body));
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: "Confirm the sign-in method you want to keep." });
    next(error);
  }
});

// Validate registration details before creating the account.
router.post("/register", limitAuth(8), async (req, res, next) => {
  try {
    const body = credentialsSchema.parse(req.body);
    if (!body.displayName) {
      return res.status(400).json({ error: "displayName is required" });
    }
    if (!body.watchRegion) {
      return res.status(400).json({ error: "watchRegion is required" });
    }
    const result = await register(body);
    res.status(201).json(result);
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: error.flatten() });
    next(error);
  }
});

// Rate-limit password checks and issue a session on success.
router.post("/login", limitAuth(20), async (req, res, next) => {
  try {
    const body = credentialsSchema.pick({ email: true, password: true }).parse(req.body);
    const result = await login(body);
    res.json(result);
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: error.flatten() });
    next(error);
  }
});

// Let the form check email recovery availability.
router.get("/password-reset/config", (_req, res) => {
  res.json(passwordResetDeliveryStatus());
});

// Start email recovery without exposing private account details.
router.post("/forgot-password", limitAuth(8), async (req, res, next) => {
  try {
    const body = forgotSchema.parse(req.body);
    requireAuthEmail();
    const address = body.email.trim().toLowerCase();
    const allowed = takeAttempt("reset-email:" + address, 3, accountEmailWindow);
    res.status(202).json({ message: forgotMessage });
    if (allowed) {
      void requestPasswordReset(address).catch(() => {
        console.error("[auth] Password reset delivery could not be completed");
      });
    }
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: error.flatten() });
    next(error);
  }
});

// Require a valid recovery token before changing a password.
router.post("/reset-password", limitAuth(15), async (req, res, next) => {
  try {
    const body = resetSchema.parse(req.body);
    const result = await resetPasswordWithToken(body.token, body.password);
    res.json(result);
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: error.flatten() });
    next(error);
  }
});

// Confirm ownership of the email address.
router.post("/verify-email", limitAuth(15), async (req, res, next) => {
  try {
    const { token, password } = verificationSchema.parse(req.body);
    res.json(await verifyEmail(token, password));
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: "Invalid verification link." });
    next(error);
  }
});

// Return the authenticated account's public fields.
router.get("/me", requireAuth, (req, res) => {
  res.json({ user: toPublicUser(req.user) });
});

// Restrict edits to the authenticated profile.
router.patch("/me", requireAuth, async (req, res, next) => {
  try {
    const body = profilePatchSchema.parse(req.body);
    const user = await updateProfile(req.user.id, body);
    res.json({ user });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: error.flatten() });
    next(error);
  }
});

export default router;
