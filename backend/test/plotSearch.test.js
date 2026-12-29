import test from "node:test";
import assert from "node:assert/strict";
import { searchTerms } from "../src/services/plotSearch.js";

test("Indian spy search expands clues without assuming a destination", () => {
  const terms = searchTerms("A indian spy in other country, serving great purpose and it is very realistic movie.");
  assert.match(terms, /india\b/);
  assert.match(terms, /espionage/);
  assert.doesNotMatch(terms, /pakistan|country|movie/);
});

test("keyword input excludes query operators and stays bounded", () => {
  assert.equal(searchTerms("!(detective):* & detective"), "detective");
  assert.equal(searchTerms("the movie about"), "");
  assert.equal(searchTerms(Array.from({length: 50}, (_, i) => "term"+i).join(" ")).split(" | ").length, 32);
});
