import test from "node:test";
import assert from "node:assert/strict";
import { shortlist } from "../src/services/plotClues.js";
import { rankMovies } from "../src/services/recommendationEngine.js";

test("independent story clues beat repeated mentions of a single term", () => {
  const results = shortlist("Man with memory loss uses tattoos and photographs to track a killer", [
    {id:1, overview:"A man with a memory of a man and his memory."},
    {id:2, overview:"A man with amnesia uses photos and a tattoo to solve a murder."},
  ]);
  assert.equal(results[0].id,2);
});
test("explicit negative genre constraints override even direct matches", () => {
  const pool = [{id:1, genres:[27], direct:true}, {id:2, genres:[35]}];
  assert.deepEqual(shortlist("haunted house without horror",pool).map(m=>m.id),[2]);
  assert.equal(shortlist("ghost comedy",pool).length,2);
});
test("full genre coverage beats a much more popular two-genre film", () => {
  const ranked = rankMovies([
    {id:1,genreIds:[878,9648],popularity:2000},
    {id:2,genreIds:[878,9648,53],popularity:3},
  ], { mood:"mind-blowing",genres:[878,9648,53],runtime:"any",platforms:["any"] });
  assert.equal(ranked[0].id,2);
  assert.ok(ranked[0].breakdown.genre > ranked[1].breakdown.genre);
});
