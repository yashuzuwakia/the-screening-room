import jwt from "jsonwebtoken";
import { config } from "../config.js";
import { prisma } from "../lib/prisma.js";

// Require a valid session before passing control to protected routes.
export async function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Authentication required" });
  }

  try {
    const payload = jwt.verify(header.slice(7), config.jwtSecret);
    const user = await prisma.user.findUnique({ where: { id: payload.sub }, include: { googleIdentity: true } });
    if (!user?.emailVerifiedAt || user.sessionVersion !== payload.version) {
      return res.status(401).json({ error: "Sign in again with a verified email." });
    }
    req.user = user;
    next();
  } catch (error) {
    if (!(error instanceof jwt.JsonWebTokenError)) {
      return res.status(503).json({ error: "Could not check your session. Please retry." });
    }
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

// Use account details for signed-in viewers. Visitors can still open the public page without signing in.
export async function optionalAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return next();

  try {
    const payload = jwt.verify(header.slice(7), config.jwtSecret);
    const user = await prisma.user.findUnique({ where: { id: payload.sub } });
    if (user?.emailVerifiedAt && user.sessionVersion === payload.version) req.user = user;
  } catch {
    /* ignore */
  }
  next();
}
