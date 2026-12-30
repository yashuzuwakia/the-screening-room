import test from "node:test";
import assert from "node:assert/strict";
import { watchHistory } from "../src/services/watchHistory.js";

test("history includes ratings and watched titles beyond 24, newest first without duplicates", async () => {
  const rows = Array.from({length: 30}, (_, i) => ({tmdbId:i+1, createdAt:new Date(i)}));
  const history = await watchHistory("me", {
    userSeenMovie: { findMany({where}) {
      assert.deepEqual(where, {userId:"me", source:"watched"});
      return rows;
    }},
    rating: { findMany({where}) {
      assert.deepEqual(where, {userId:"me"});
      return [1,31].map(tmdbId => ({ movie:{tmdbId,title:"Rated",posterPath:null}, score:9, createdAt:new Date(40+tmdbId) }));
    }},
    movie: { findMany: () => [] },
  });
  assert.equal(history.length,31);
  assert.deepEqual(history.slice(0,3).map(m=>m.id),[31,1,30]);
  assert.equal(history[1].score,9);
  assert.equal(history[2].score,null);
});
