import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "performance-test-only";
let deletion, inserted;
globalThis.prisma = {
  user: { findUnique: async () => { throw new Error("database offline"); } },
  watchlistItem: { deleteMany: async ({where}) => { deletion = where; return {count:1}; } },
  movie: { findMany:async()=>[], createMany:async ({data})=> {inserted=data;} },
};
const { requireAuth } = await import("../src/middleware/auth.js");
const { removeFromWatchlist, removeManyFromWatchlist } = await import("../src/services/watchlistService.js");
const { enrichMoviesFromDb } = await import("../src/services/movieSync.js");

test("single and bulk removal constrain the account and TMDB IDs", async()=>{
  await removeFromWatchlist("a", 27);
  assert.deepEqual(deletion, {userId:"a",movie:{tmdbId:{in:[27]}}});
  await removeManyFromWatchlist("b", [2,3,2]);
  assert.deepEqual(deletion, {userId:"b",movie:{tmdbId:{in:[2,3]}}});
});

test("invalid credentials and DB outages are distinct", async()=>{
  const status = token => requireAuth({headers:{authorization:"Bearer "+token}},{
    status: code => ({json:()=>code})
  });
  assert.equal(await status("invalid"),401);
  assert.equal(await status(jwt.sign({sub:"a"},process.env.JWT_SECRET)),503);
});

test("list imports batch metadata without calling TMDB again",async t=>{
  const fetch=t.mock.method(globalThis,"fetch",async()=>{throw Error("unnecessary request");});
  const rows=await enrichMoviesFromDb([1,2].map(id=>({id,title:"Test",posterUrl:"https://image.tmdb.org/t/p/w500/test.jpg"})));
  assert.equal(rows.length,2);
  assert.equal(inserted.length,2);
  assert.equal(inserted[0].posterPath,"/test.jpg");
  assert.equal(fetch.mock.callCount(),0);
});
