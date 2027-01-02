import test from "node:test";
import assert from "node:assert/strict";
import { movieQuery, filterSchema } from "../src/services/discoverFilters.js";

const base = { region: "IN", scope: "global", sort: "rating", page: "2" };

test("All six filters combine without restricting worldwide films to the viewer's country", () => {
  const query = movieQuery(filterSchema.parse({ ...base, language: "ko", genre: "53", platform: "prime",
    runtime: "standard", rating: "7", year: "2024" }));
  assert.equal(query.watch_region, "IN");
  assert.equal(query.with_watch_providers, "9|119");
  assert.equal(query.with_origin_country, undefined);
  assert.equal(query.with_genres, "53");
  assert.equal(query.with_original_language, "ko");
  assert.equal(query.primary_release_year, 2024);
  assert.equal(query["vote_average.gte"], "7");
  assert.equal(query["with_runtime.gte"], 90);
  assert.equal(query["with_runtime.lte"], 119);
  assert.equal(query.sort_by, "vote_average.desc");
  assert.equal(query.page, 2);
});

test("Local genre tabs retain their genre and country for long films", () => {
  const query = movieQuery(filterSchema.parse({ ...base, scope: "regional", category: "28", runtime: "epic" }));
  assert.equal(query.with_origin_country, "IN");
  assert.equal(query.with_genres, "28");
  assert.equal(query["with_runtime.gte"], 150);
  assert.equal(query["with_runtime.lte"], undefined);
  assert.equal(query.watch_region, undefined);
});

test("Reject unknown providers, invalid filters and out-of-range pages before contacting TMDB", () => {
  for (const input of [{page:501},{rating:"11"},{platform:"unknown"},{genre:"99999"},{runtime:"zero"},{year:1800}]) {
    assert.equal(filterSchema.safeParse({...base,...input}).success, false);
  }
});
