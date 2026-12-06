import test from 'node:test';
import assert from 'node:assert/strict';
import {summaryFetch,summaryProvider,summaryModelLabel,DEFAULT_SUMMARY_MODEL,DEFAULT_GEMINI_MODEL,GEMINI_URL} from '../scripts/lib/summary-api.mjs';
test('retired model falls back only to free models',async()=>{
 const seen=[];const response=await summaryFetch('https://example.test',{body:JSON.stringify({model:'retired:free',messages:[]})},async(_,o)=>{seen.push(JSON.parse(o.body).model);return {ok:seen.length===2,status:seen.length===2?200:404}},{});
 assert.equal(response.status,200);assert.deepEqual(seen,['retired:free',DEFAULT_SUMMARY_MODEL]);
});
test('authentication failures do not retry other models',async()=>{
 let calls=0;await summaryFetch('https://example.test',{body:'{}'},async()=>{calls++;return {ok:false,status:401}},{});assert.equal(calls,1);
});
test('Gemini key routes the request to Gemini with its own key and model',async()=>{
 const seen=[];await summaryFetch('https://openrouter.test',{headers:{Authorization:'Bearer or-key','Content-Type':'application/json'},body:JSON.stringify({model:'some:free',max_tokens:700,reasoning:{enabled:false},messages:[]})},async(url,o)=>{seen.push({url,auth:o.headers.Authorization,body:JSON.parse(o.body)});return {ok:true,status:200}},{GEMINI_API_KEY:'g-key',OPENROUTER_API_KEY:'or-key'});
 assert.equal(seen.length,1);assert.equal(seen[0].url,GEMINI_URL);assert.equal(seen[0].auth,'Bearer g-key');
 assert.equal(seen[0].body.model,DEFAULT_GEMINI_MODEL);assert.equal(seen[0].body.reasoning,undefined);assert.equal(seen[0].body.reasoning_effort,'minimal');assert.ok(seen[0].body.max_tokens>=2000);
});
test('Gemini rate limit falls back to OpenRouter only when its key exists',async()=>{
 const run=async env=>{const urls=[];await summaryFetch('https://openrouter.test',{headers:{Authorization:'Bearer or-key'},body:JSON.stringify({model:'some:free',messages:[]})},async(url,o)=>{urls.push([url,o.headers.Authorization]);return {ok:false,status:429}},env);return urls;};
 const both=await run({GEMINI_API_KEY:'g-key',OPENROUTER_API_KEY:'or-key'});
 assert.deepEqual(both.at(-1),['https://openrouter.test','Bearer or-key']);assert.ok(both.some(([url])=>url===GEMINI_URL));
 assert.ok((await run({GEMINI_API_KEY:'g-key'})).every(([url])=>url===GEMINI_URL));
});
test('provider and stored label follow the key and the reported model',()=>{
 assert.equal(summaryProvider({}),null);assert.equal(summaryProvider({OPENROUTER_API_KEY:'x'}),'openrouter');assert.equal(summaryProvider({GEMINI_API_KEY:'x',OPENROUTER_API_KEY:'y'}),'gemini');
 assert.equal(summaryModelLabel('gemini-3.5-flash-lite'),'google:gemini-3.5-flash-lite');assert.equal(summaryModelLabel('google/gemma-4-26b-a4b-it:free'),'openrouter:google/gemma-4-26b-a4b-it:free');
});
