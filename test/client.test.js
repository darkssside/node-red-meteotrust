"use strict";
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Client,parameters,retrySeconds}=require('../lib/client');
const current=()=>({temperature_c:0,observed_at:new Date().toISOString()});
const bundle=()=>({data:{current:current(),forecast:{hours:[]},location:{}},meta:{request_id:'fixture'}});
test('fixed URL, credentials headers, redirect rejection and zero coordinates',async()=>{
 let request;
 const client=new Client('test-secret',{fetchImpl:async(...args)=>{request=args;return Response.json(bundle());}});
 const r=await client.request('weather',{latitude:0,longitude:0,hours:168});
 assert.equal(r.body.data.current.temperature_c,0);
 assert.equal(request[0],'https://meteotrust.ru/v1/weather?lat=0&lon=0&forecast_hours=168');
 assert.equal(request[1].headers.Authorization,'Bearer test-secret');assert.equal(request[1].redirect,'error');
 client.close();
});
test('concurrent requests are coalesced and cached results cannot mutate the cache',async()=>{
 let calls=0;
 const client=new Client('test',{fetchImpl:async()=>{calls++;await new Promise(r=>setTimeout(r,10));return Response.json(bundle());}});
 const cfg={latitude:1,longitude:2};
 const [a,b]=await Promise.all([client.request('weather',cfg),client.request('weather',cfg)]);
 a.body.data.current.temperature_c=999;
 assert.equal(b.body.data.current.temperature_c,0);
 const c=await client.request('weather',cfg);assert(c.cached);assert.equal(c.body.data.current.temperature_c,0);assert.equal(calls,1);
 client.close();
});
test('expired cache makes a new request',async()=>{
 let now=Date.now(),calls=0;
 const client=new Client('test',{now:()=>now,fetchImpl:async()=>{calls++;return Response.json(bundle());}});
 await client.request('weather',{latitude:1,longitude:2});now+=600001;
 await client.request('weather',{latitude:1,longitude:2});assert.equal(calls,2);client.close();
});
for(const [status,code] of [[401,'AUTH'],[403,'ACCESS'],[429,'RATE_LIMIT'],[500,'HTTP'],[302,'HTTP']]){
 test('sanitized HTTP '+status,async()=>{
  const c=new Client('sensitive',{fetchImpl:async()=>new Response('sensitive private response',{status})});
  await assert.rejects(c.request('current',{latitude:0,longitude:0}),e=>e.code===code&&!e.message.includes('sensitive'));c.close();
 });
}
test('Retry-After blocks more network traffic until elapsed',async()=>{
 let calls=0,now=Date.now();
 const c=new Client('test',{now:()=>now,fetchImpl:async()=>{calls++;return new Response('',{status:429,headers:{'retry-after':'1200'}});}});
 for(let i=0;i<2;i++)await assert.rejects(c.request('current',{latitude:0,longitude:0}),{code:'RATE_LIMIT'});
 assert.equal(calls,1);now+=1200001;await assert.rejects(c.request('current',{latitude:0,longitude:0}),{code:'RATE_LIMIT'});assert.equal(calls,2);c.close();
});
for(const value of ['',null,undefined,true,NaN,Infinity,91])test('invalid latitude '+value,()=>{
 assert.throws(()=>parameters('current',{latitude:value,longitude:0}),{code:'CONFIG'});
});
test('saved locations, parameters and endpoint restrictions',()=>{
 const uuid='00000000-0000-0000-0000-000000000001';
 assert.deepEqual(parameters('building',{locationId:uuid}),{location_id:uuid});
 assert.throws(()=>parameters('building',{locationId:'bad'}),{code:'CONFIG'});
 assert.throws(()=>parameters('https://evil.invalid',{}),{code:'CONFIG'});
 assert.throws(()=>parameters('hourly',{latitude:0,longitude:0,hours:2.5}),{code:'CONFIG'});
 assert.throws(()=>parameters('daily',{latitude:0,longitude:0,days:8}),{code:'CONFIG'});
});
for(const [body,code] of [[{},'SCHEMA'],[{data:{temperature_c:null,observed_at:new Date().toISOString()}},'STALE'],[{data:{temperature_c:1,observed_at:'2000-01-01T00:00:00Z'}},'STALE']])test('reject malformed/stale data '+JSON.stringify(body),async()=>{
 const c=new Client('test',{fetchImpl:async()=>Response.json(body)});await assert.rejects(c.request('current',{latitude:0,longitude:0}),{code});c.close();
});
test('network errors do not reveal request secrets',async()=>{
 const c=new Client('sensitive',{fetchImpl:async()=>{throw new Error('Bearer sensitive');}});
 await assert.rejects(c.request('current',{latitude:0,longitude:0}),e=>e.code==='NETWORK'&&!e.message.includes('sensitive'));c.close();
});
test('large and non-JSON responses are rejected',async()=>{
 for(const [text,code] of [['invalid','SCHEMA'],['x'.repeat(2000001),'SIZE']]){
  const c=new Client('test',{fetchImpl:async()=>new Response(text)});await assert.rejects(c.request('current',{latitude:0,longitude:0}),{code});c.close();
 }
});
test('closing aborts requests',async()=>{
 const c=new Client('test',{fetchImpl:async(url,{signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('aborted'))))});
 const pending=c.request('current',{latitude:0,longitude:0});c.close();await assert.rejects(pending,{code:'NETWORK'});await assert.rejects(c.request('current',{}),{code:'CLOSED'});
});
test('Retry-After accepts seconds and HTTP dates',()=>{
 assert.equal(retrySeconds('120'),120);assert.equal(retrySeconds('bad'),600);
 assert.equal(retrySeconds(new Date(120000).toUTCString(),0),120);
});
