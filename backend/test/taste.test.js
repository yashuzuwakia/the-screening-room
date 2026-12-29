import test from "node:test";
import assert from "node:assert/strict";
import { summarize, adjust, personalize } from "../src/services/taste.js";

const film = (tmdbId,genre) => ({movie:{tmdbId,genreIds:[genre]}});
const taste = summarize([{...film(1,53),score:9},{...film(2,35),score:2}],
  [film(3,18),film(2,35)],[{genres:[18]}],[{tmdbId:1},{tmdbId:4}]);
test("watched counts combine ratings and explicit history without duplicates",()=>{
  assert.deepEqual(taste.summary,{genres:["Thriller","Drama"],watched:3,rated:2,loved:1});
  assert.ok(!taste.watched.has(3));
});
test("ratings outweigh a save and prior selection",()=>{
  const scores=[53,18,35].map(id=>adjust({score:0.6,genreIds:[id]},taste).score);
  assert.ok(scores[0]>scores[1] && scores[1]>0.6 && scores[2]<0.6);
});
test("no history leaves recommendations intact",async()=>{
  const movies=[{id:1}];
  assert.equal(await personalize(movies,summarize([],[],[],[]),"test",{}),movies);
});
test("uses stored vectors and preserves ranking on generation failure",async t=>{
  const db={$queryRaw:async sql=>sql.join("").includes("favorites")?[{id:2,similarity:0.9}]:[{batch:1}]};
  process.env.GEMINI_API_KEY="mock";
  const call=t.mock.method(globalThis,"fetch",async()=>new Response("",{status:429}));
  const movies=[1,2].map(id=>({id,score:0.6,genreIds:[53]}));
  const result=await personalize(movies,taste,"private-user",{mood:"thrilling",genres:[53]},db);
  assert.equal(result[0].id,2);
  assert.equal(call.mock.callCount(),1);
  assert.doesNotMatch(call.mock.calls[0].arguments[1].body,/private-user/);
});
