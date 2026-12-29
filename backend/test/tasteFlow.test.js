import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import jwt from "jsonwebtoken";
import { once } from "node:events";

test("verified account can rate, inspect taste and undo only the unchanged rating", async t => {
  process.env.NODE_ENV = "test";
  process.env.JWT_SECRET = "isolated-local-fixture";
  const movie = {id:"m",tmdbId:123,genreIds:[53]};
  const user = {id:"fixture",emailVerifiedAt:new Date(),sessionVersion:0};
  let rating;
  const empty = {findMany:async()=>[]};
  globalThis.prisma = {
    user:{findUnique:async()=>user},
    movie:{findUnique:async()=>movie,update:async()=>movie},
    rating:{
      create:async({data})=>rating={...data,id:"r",updatedAt:new Date().toISOString(),movie},
      aggregate:async()=>({_avg:{score:rating?.score},_count:{_all:rating?1:0}}),
      findMany:async()=>rating?[rating]:[],
      findFirst:async({where})=>rating && Object.entries(where).every(([k,v])=>rating[k]===v)?rating:null,
      deleteMany:async()=>{rating=null;return {count:1};}
    },
    watchlistItem:empty,recommendationSession:empty,userSeenMovie:empty,
    $transaction:async fn=>fn(globalThis.prisma)
  };
  const routes = (await import("../src/routes/recommendations.js")).default;
  const server=express().use(express.json(),routes).listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(()=>server.close());
  const token=jwt.sign({sub:user.id,version:0},process.env.JWT_SECRET);
  const call=(method,body)=>fetch("http://127.0.0.1:"+server.address().port+(body?"/verdict":"/taste"),{
    method,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(body)
  });
  const response=await call("POST",{tmdbId:123,verdict:"love"});
  assert.equal(response.status,201);
  const receipt=await response.json();
  assert.equal((await (await call("GET")).json()).loved,1);
  assert.equal((await call("DELETE",{...receipt,updatedAt:new Date(0).toISOString()})).status,409);
  assert.equal((await call("DELETE",receipt)).status,200);
  assert.equal((await (await call("GET")).json()).watched,0);
});
