import test from "node:test";
import assert from "node:assert/strict";
import { GoogleGenAI } from "@google/genai";

test("batch SDK keeps separate films and reads inline vectors in order", async t => {
  const ai = new GoogleGenAI({apiKey:"mock"});
  const vectors = [1,2].map(n=>Array(768).fill(n));
  const output = {inlinedResponses:{inlinedResponses:vectors.map(values=>({response:{embedding:{values}}}))}};
  const mock = t.mock.method(globalThis,"fetch",async()=>Response.json({
    name:"batches/mock",metadata:{state:"BATCH_STATE_SUCCEEDED",output}
  }));
  await ai.batches.createEmbeddings({model:"gemini-embedding-2",src:{inlinedRequests:{
    contents:["first","second"],config:{outputDimensionality:768}
  }},config:{displayName:"pilot"}});
  const requests = JSON.parse(mock.mock.calls[0].arguments[1].body).batch.inputConfig.requests.requests;
  assert.deepEqual(requests.map(r=>r.request.content.parts[0].text),["first","second"]);
  assert.equal(requests[1].request.outputDimensionality,768);
  const job = await ai.batches.get({name:"batches/mock"});
  assert.deepEqual(job.dest.inlinedEmbedContentResponses.map(r=>r.response.embedding.values),vectors);
});
