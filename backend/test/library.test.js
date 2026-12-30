import test from "node:test";
import assert from "node:assert/strict";
import { snapshot } from "../src/services/library.js";
import { hasReview } from "../src/services/watchHistory.js";
const source = [{id:1,title:"Example",year:"2026",posterUrl:null,score:9,review:"private",userId:"owner"}];
test("list defaults to no ratings or personal fields and deduplicates",()=>{
  assert.deepEqual(snapshot(source,[1,1]),[{id:1,title:"Example",year:"2026",posterUrl:null}]);
});
test("rating sharing is explicit and frozen",()=>{
  const copy = structuredClone(source);
  const result = snapshot(copy,[1],true);
  copy[0].score=2;
  assert.equal(result[0].score,9);
  assert.equal("review" in result[0],false);
});
test("rejects titles outside authenticated history",()=>assert.throws(()=>snapshot(source,[2]),{status:409}));
test("written reviews are distinct from quick verdicts",()=>{
  assert.equal(hasReview("verdict:love"),false);
  assert.equal(hasReview("verdict:love and more"),true);
  assert.equal(hasReview(null),false);
});
