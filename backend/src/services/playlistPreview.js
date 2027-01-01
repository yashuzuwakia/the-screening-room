import { prisma } from "../lib/prisma.js";
import { config } from "../config.js";

// Encode curator text before inserting it into HTML titles or quoted attributes.
const escape = (text) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
/** Check sharing access again on every request, including cached image requests. */
async function lookup(id) {
  const [row] = await prisma.$queryRaw`SELECT visibility,content FROM library_private.playlists
    WHERE id=${id}::uuid AND visibility!='private'`;
  return row;
}

/** Send social metadata to link crawlers and forward readers to the interactive page. */
export async function preview(req, res) {
  const { id } = req.params;
  const row = await lookup(id);
  if (!row) return res.sendStatus(404);
  const origin = new URL(config.clientOrigin).origin;
  const target = origin + "/playlist/" + id;
  // Unlisted links never advertise a title, author or posters to preview crawlers.
  const item = row.visibility === "public" ? row.content : null;
  const title = item ? item.name + (item.creator ? " · " + item.creator : "") : "A private invitation";
  const desc = item?.description || "Open this movie playlist on The Screening Room.";
  res.set("X-Robots-Tag", "noindex").type("html").send(`<!doctype html><html><head><meta charset="utf-8">
    <title>${escape(title)}</title><meta property="og:type" content="website">
    <meta property="og:title" content="${escape(title)}">
    <meta property="og:site_name" content="The Screening Room">
    <meta property="og:description" content="${escape(desc)}">
    ${item ? '<meta property="og:image" content="' + origin + "/api/playlists/" + id + '/cover">' : ""}
    <meta name="twitter:card" content="summary_large_image">
    <meta http-equiv="refresh" content="0;url=${target}"></head>
    <body><a href="${target}">Open playlist</a></body></html>`);
}

const covers = new Map();
/** Compose a landscape JPEG using only TMDB posters that loaded successfully. */
async function render(movies) {
  const { default: sharp } = await import("sharp");
  const images = await Promise.all(
    movies
      .filter((m) => m.posterUrl)
      .slice(0, 4)
      .map(async (m) => {
        try {
          const url = new URL(m.posterUrl);
          if (url.origin !== "https://image.tmdb.org") return null;
          const r = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(4500) });
          return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
        } catch {
          return null;
        }
      }),
  );
  const available = images.filter(Boolean);
  const width = Math.floor(1200 / available.length);
  if (!available.length) return null;
  const layers = await Promise.all(
    available.map(async (image, i) => ({
      input: await sharp(image)
        .resize(width - 4, 630)
        .toBuffer(),
      top: 0,
      left: i * width,
    })),
  );
  return sharp({ create: { width: 1200, height: 630, channels: 3, background: "#15151a" } })
    .composite(layers)
    .jpeg()
    .toBuffer();
}
/** Share in-flight work across preview bots while bounding memory on the free server. */
export async function cover(req, res) {
  const row = await lookup(req.params.id);
  if (row?.visibility !== "public") return res.sendStatus(404);
  const key = JSON.stringify(
    row.content.movies
      .map((m) => m.posterUrl)
      .filter(Boolean)
      .slice(0, 4),
  );
  if (!covers.has(key)) {
    if (covers.size >= 16) covers.delete(covers.keys().next().value);
    covers.set(key, render(row.content.movies));
  }
  const image = await covers.get(key).catch(() => null);
  if (!image) {
    covers.delete(key);
    return res.sendStatus(404);
  }
  res.type("image/jpeg").send(image);
}
