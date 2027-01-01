import { test } from "node:test";
import { once } from "node:events";
import assert from "node:assert/strict";
import express from "express";
import { prisma } from "../src/lib/prisma.js";
import playlists from "../src/routes/playlists.js";

// Serve only the playlist router so the checks never run migrations or indexing.
test("playlist access and share metadata", async (t) => {
  const app = express();
  app.use("/playlists", playlists);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port + "/playlists";
  const link = base + "/8f8ddbfa-bd5f-4d30-8a27-0e699ddb4380";
  for (const [method, url] of [
    ["POST", base],
    ["PUT", link],
    ["DELETE", link],
    ["PUT", link + "/bookmark"],
  ]) {
    assert.equal((await fetch(url, { method })).status, 401);
  }
  assert.equal((await fetch(base + "/not-a-uuid")).status, 404);
  const row = {
    visibility: "unlisted",
    content: {
      name: "Secret <script>",
      creator: "Alice",
      description: "Hidden detail",
    },
  };
  const original = prisma.$queryRaw;
  prisma.$queryRaw = async () => [row];
  t.after(() => {
    prisma.$queryRaw = original;
  });
  const hidden = await fetch(link + "/preview");
  assert.match(hidden.headers.get("cache-control"), /no-store/);
  assert.doesNotMatch(
    await hidden.text(),
    /Secret|Alice|Hidden detail|og:image/,
  );
  assert.equal((await fetch(link + "/cover")).status, 404);
  row.visibility = "public";
  const html = await (await fetch(link + "/preview")).text();
  assert.match(html, /Secret &lt;script&gt;/);
  assert.match(html, /og:image/);
});
