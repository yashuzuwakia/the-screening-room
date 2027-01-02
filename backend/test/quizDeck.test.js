import { test } from "node:test";
import assert from "node:assert/strict";
import { deal, present } from "../src/services/quizDeck.js";

for (const theme of ["plot", "director", "year", "india"]) {
  test(theme + " deals five distinct questions and avoids the previous round", () => {
    const first = deal(theme);
    const next = deal(theme, first);
    assert.equal(first.length, 5);
    assert.equal(new Set([...first, ...next].map(q => q.title)).size, 10);
    for (const item of next) {
      assert.equal(new Set(item.options).size, 4);
      assert.ok(item.options[item.correct]);
    }
  });
}

test("Only answered questions include solutions and contribute to the score", () => {
  const questions = deal("plot");
  const result = present({ questions, answers: [questions[0].correct] });
  assert.equal(result.score, 1);
  assert.equal(result.review.length, 1);
  assert.deepEqual(Object.keys(result.next).sort(), ["kind", "options", "prompt"]);
});
