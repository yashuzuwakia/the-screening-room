import test from "node:test";
import assert from "node:assert/strict";
import { budget, discoveryPage } from "../src/indexBudget.js";

test("caps daily attempts, database usage and remaining movies", () => {
  assert.equal(budget(100,0,0n),180);
  assert.equal(budget(100,899,0n),1);
  assert.equal(budget(100,900,0n),0);
  assert.equal(budget(29998,0,0n),2);
  assert.equal(budget(30000,0,0n),0);
  assert.equal(budget(100,0,420000000n),0);
});

test("rotating countries advance independent pages", () => {
  const pages = Array.from({length: 1500}, (_,i)=>JSON.stringify(discoveryPage(i)));
  assert.equal(new Set(pages).size,1500);
});
