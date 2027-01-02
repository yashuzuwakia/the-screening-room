import { isManagedImage, removeManagedImage } from "../lib/imageUpload.js";
import { prisma } from "../lib/prisma.js";
import { refreshCommunityStats } from "./ratingService.js";

const dayMs = 24 * 60 * 60 * 1000;

// Remove the account and handle its associated records.
export async function deleteAccount(email, operatorId) {
  return prisma.$transaction(async (tx) => {
    const [account] = await tx.$queryRaw`SELECT id FROM users WHERE email = ${email} FOR UPDATE`;
    if (!account) return false;
    if (account.id === operatorId) {
      throw Object.assign(new Error("Another administrator must process your account deletion."), { status: 400 });
    }
    const user = await tx.user.findUniqueOrThrow({
      where: { id: account.id },
      select: {
        avatarUrl: true,
        posts: { select: { mediaUrls: true } },
        replies: { select: { mediaUrls: true } },
        ratings: { select: { movieId: true } },
      },
    });
    const legacyUrls = [user.avatarUrl, ...[...user.posts, ...user.replies]
      .flatMap(({ mediaUrls }) => Array.isArray(mediaUrls) ? mediaUrls : [])];

    await tx.user.delete({ where: { id: account.id } });

    for (const url of new Set(legacyUrls.filter(isManagedImage))) {
      const [tracked, avatar, post, reply] = await Promise.all([
        tx.uploadedImage.findUnique({ where: { url }, select: { url: true } }),
        tx.user.findFirst({ where: { avatarUrl: url }, select: { id: true } }),
        tx.communityPost.findFirst({ where: { mediaUrls: { array_contains: [url] } }, select: { id: true } }),
        tx.communityReply.findFirst({ where: { mediaUrls: { array_contains: [url] } }, select: { id: true } }),
      ]);
      if (!tracked && !avatar && !post && !reply) {
        await tx.uploadedImage.create({ data: { url } });
      }
    }

    for (const { movieId } of user.ratings.sort((a, b) => a.movieId.localeCompare(b.movieId))) {
      await refreshCommunityStats(movieId, tx);
    }
    return true;
  }, { timeout: 30000 });
}

// Process pending privacy work and retained data.
export async function runPrivacyCleanup() {
  const cutoff = new Date(Date.now() - 90 * dayMs);
  await prisma.recommendationSession.deleteMany({ where: { createdAt: { lte: cutoff } } });

  // Null ownership means the account was deleted and the object is queued for removal.
  const images = await prisma.uploadedImage.findMany({ where: { userId: null }, select: { url: true } });
  for (const { url } of images) {
    try {
      await removeManagedImage(url);
      await prisma.uploadedImage.deleteMany({ where: { url, userId: null } });
    } catch (error) {
      console.error("[privacy] Image cleanup will retry:", error.message);
    }
  }
}

let cleanup;

// Request a cleanup pass outside the main user workflow.
export function requestPrivacyCleanup() {
  cleanup ??= runPrivacyCleanup()
    .catch((error) => console.error("[privacy] Cleanup failed:", error.message))
    .finally(() => { cleanup = undefined; });
  return cleanup;
}
