'use strict';
const {test,before,after,afterEach,mock}=require('node:test');
const assert=require('node:assert/strict');
const helper=require('node-red-node-test-helper');
const {Tablet}=require('../lib/tablet');
const nodes=require('../nodes/tablet');
helper.init(require.resolve('node-red'));
before(()=>new Promise((resolve,reject)=>helper.startServer(e=>e?reject(e):resolve())));
after(()=>new Promise(resolve=>helper.stopServer(resolve)));
afterEach(async()=>{await helper.unload();mock.restoreAll();});
const load=flow=>new Promise((resolve,reject)=>helper.load(nodes,flow,{tablet:{controlKey:'a'.repeat(64)}},err=>err?reject(err):resolve()));
const commands={'open-meteotrust':'meteotrust','open-loxone':'loxone','screen-on':'screen_on','screen-off':'screen_off','tablet-state':'status'};
for(const [name,command] of Object.entries(commands))test('Node-RED fixed tablet action '+name,async()=>{
 mock.method(Tablet.prototype,'start',()=>{});
 await load([{id:'tablet',type:'meteotrust-tablet',transport:'http',host:'192.168.1.50',port:8765},
  {id:'action',type:'meteotrust-'+name,tablet:'tablet',wires:[['out']]},{id:'out',type:'helper'}]);
 const c=helper.getNode('tablet').client;let calls=[];
 c.command=async action=>{calls.push(action);return {status:'accepted',command:action};};
 const received=new Promise(r=>helper.getNode('out').once('input',r));
 helper.getNode('action').receive({payload:'screen_off',topic:'evil/command',url:'http://example.com',retain:true,custom:42});
 const msg=await received;
 assert.deepEqual(calls,[command]);assert.equal(msg.custom,42);assert.equal(msg.meteotrust.confirmed,false);
 assert(!JSON.stringify(msg).includes('a'.repeat(64)));
 await helper.unload();assert(c.closed);assert.equal(c.listenerCount('state'),0);
});
test('MQTT state node emits state/result separately, without claiming command correlation',async()=>{
 mock.method(Tablet.prototype,'start',()=>{});
 await load([{id:'tablet',type:'meteotrust-tablet',transport:'http',host:'192.168.1.50'},
  {id:'action',type:'meteotrust-tablet-state',tablet:'tablet',wires:[['out']]},{id:'out',type:'helper'}]);
 const c=helper.getNode('tablet').client;
 const received=new Promise(r=>helper.getNode('out').once('input',r));c.emit('result',{ok:false,error:'admin_required'});
 const msg=await received;assert.equal(msg.topic,'result');assert.equal(msg.meteotrust.correlated,false);
});
