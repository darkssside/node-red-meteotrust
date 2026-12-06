"use strict";
const {test,before,after,afterEach}=require('node:test');
const assert=require('node:assert/strict');
const helper=require('node-red-node-test-helper');
const nodes=require('../nodes/meteotrust');
helper.init(require.resolve('node-red'));
before(()=>new Promise((resolve,reject)=>helper.startServer(err=>err?reject(err):resolve())));
after(()=>new Promise(resolve=>helper.stopServer(resolve)));
afterEach(()=>helper.unload());
const load=(flow)=>new Promise((resolve,reject)=>helper.load(nodes,flow,{account:{apiKey:'private-fixture-key'}},err=>err?reject(err):resolve()));
for(const operation of ['weather','current','hourly','daily','building']){
 test('real Node-RED runtime: '+operation,async()=>{
  await load([{id:'account',type:'meteotrust-account',cacheSeconds:600},{id:'source',type:'meteotrust-'+operation,account:'account',latitude:0,longitude:0,wires:[['out']]},{id:'out',type:'helper'}]);
  const account=helper.getNode('account'),source=helper.getNode('source');
  assert.equal(account.credentials.apiKey,'private-fixture-key');
  let calls=0;
  account.client.fetch=async()=>{
   calls++;const current={temperature_c:0,observed_at:new Date().toISOString(),updated_at:new Date().toISOString()};
   return Response.json({data:operation==='weather'?{current,forecast:{hours:[]}}:operation==='hourly'?{hours:[]}:operation==='daily'?{days:[]}:current});
  };
  const received=new Promise(resolve=>helper.getNode('out').once('input',resolve));
  source.receive({payload:'trigger',custom:'preserved'});
  const msg=await received;assert.equal(msg.custom,'preserved');assert.equal(msg.meteotrust.operation,operation);assert.equal(calls,1);
  assert(!JSON.stringify(msg).includes('private-fixture-key'));
 });
}
test('closing the runtime account aborts its client',async()=>{
 await load([{id:'account',type:'meteotrust-account',cacheSeconds:600}]);const client=helper.getNode('account').client;
 await helper.unload();assert.equal(client.closed,true);
});
