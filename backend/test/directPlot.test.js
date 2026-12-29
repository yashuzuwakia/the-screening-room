import test from "node:test";
import assert from "node:assert/strict";
import { plotPhrase, selectMatches } from "../src/services/plotSearch.js";

const query = "A indian spy in other country, serving great purpose and it is very realistic movie.";
const movies = ["Raazi", "Mission Majnu"].map((title,id) => ({title,id,direct:true}));
test("preserves both plot matches when the model returns one", async () => {
  assert.equal(plotPhrase(query), "indian spy");
  const results = await selectMatches(query, movies, async () => [movies[1]]);
  assert.deepEqual(results.map(m => m.title), ["Mission Majnu","Raazi"]);
});
test("avoids forcing exclusions, isolated words and separated clues", () => {
  for (const q of ["without an Indian spy", "spy movie", "detective in a village"]) assert.equal(plotPhrase(q), "");
});
test("falls back only to direct evidence on model failure", async () => {
  const results = await selectMatches(query, [...movies,{id:3}], async () => { throw Error("timeout"); });
  assert.deepEqual(results.map(m=>m.title), ["Raazi","Mission Majnu"]);
});
