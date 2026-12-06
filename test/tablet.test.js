'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter,once}=require('node:events');
const http=require('node:http');
const net=require('node:net');
const mqtt=require('mqtt');
const {Tablet,validate,cleanState,PATHS}=require('../lib/tablet');
const HTTP={transport:'http',host:'192.168.1.50',port:8765};
const MQTT={transport:'mqtt',broker:'127.0.0.1',brokerPort:1883,baseTopic:'meteotrust/test/hall'};
const KEY={controlKey:'a'.repeat(64)};
const STATE={ok:true,screen_on:true,keyguard_locked:false,meteotrust_visible:false,screen_off_allowed:true,last_command:'screen_on',last_result:'accepted'};
const until=async(fn)=>{const end=performance.now()+8000;while(performance.now()<end){if(fn())return;await new Promise(r=>setTimeout(r,20));}throw new Error('Condition timeout');};
for(const changes of [{host:'127.0.0.1'},{host:'8.8.8.8'},{host:'http://192.168.1.50'},{host:'192.168.01.50'},{host:'192.168.1.50/path'},{port:65536}]){
 test('reject HTTP destination '+JSON.stringify(changes),()=>assert.throws(()=>validate({...HTTP,...changes},KEY)));
}
test('keys and MQTT config validation',()=>{
 assert.throws(()=>validate(HTTP,{controlKey:'weather-api-key'}));
 for(const baseTopic of ['#','test/+','$SYS/tablet','a//b','a\n/b','a'.repeat(201)])assert.throws(()=>validate({...MQTT,baseTopic}));
 for(const broker of ['mqtt://host','host/path','user@host','x\ny'])assert.throws(()=>validate({...MQTT,broker}));
 assert.equal(validate({...HTTP,host:'172.16.0.4'},KEY).host,'172.16.0.4');
});
test('state types and diagnostic sanitization',()=>{
 assert.throws(()=>cleanState({...STATE,screen_on:'false'}));
 const state=cleanState({...STATE,secret:'private-key',last_result:'private-key'});
 assert.equal(state.meteotrust_visible,false);assert(!JSON.stringify(state).includes('private-key'));
});
test('HTTP real server: fixed method/path/header, empty body, no redirects, bounded responses, denied permission',async(t)=>{
 const seen=[];let mode='normal';
 const server=http.createServer((req,res)=>{
  let body='';req.on('data',b=>body+=b);req.on('end',()=>{
   seen.push({method:req.method,url:req.url,key:req.headers['x-meteotrust-key'],body});
   if(mode==='redirect'){res.writeHead(302,{Location:'http://example.com/private'});res.end('{}');return;}
   if(mode==='oversize'){res.end(JSON.stringify({ok:true,raw:'x'.repeat(9000)}));return;}
   if(mode==='denied'){res.writeHead(409);res.end(JSON.stringify({ok:false,error:'overlay_required',message:'private-key'}));return;}
   const command=Object.keys(PATHS).find(k=>PATHS[k]===req.url);
   res.writeHead(command==='status'?200:202,{'Content-Type':'application/json'});
   const value=JSON.stringify(command==='status'?STATE:{ok:true,status:'accepted',command});
   res.write(value.slice(0,4));setImmediate(()=>res.end(value.slice(4)));
  });
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>server.close());
 const client=new Tablet(HTTP,KEY,{request:(opts,cb)=>http.request({...opts,hostname:'127.0.0.1',port:server.address().port},cb)});
 t.after(()=>client.close());
 for(const command of Object.keys(PATHS)){
  await client.command(command);
  assert.deepEqual(seen.at(-1),{method:command==='status'?'GET':'POST',url:PATHS[command],key:KEY.controlKey,body:''});
 }
 mode='redirect';let count=seen.length;await assert.rejects(client.command('screen_off'));assert.equal(seen.length,count+1);
 mode='oversize';await assert.rejects(client.command('status'),{code:'response_too_large'});
 mode='denied';await assert.rejects(client.command('loxone'),{code:'overlay_required'});
 await assert.rejects(client.command('__proto__'),{code:'invalid_command'});
 client.close();await assert.rejects(client.command('screen_on'),{code:'closed'});
});
test('MQTT liveness, expiry, sanitization and no queue/replay options',async()=>{
 let now=1000,options,sent=[];
 const fake=new EventEmitter();fake.connected=true;fake.subscribe=(t,o,cb)=>cb(null,t.map(topic=>({topic,qos:0})));
 fake.publish=(...args)=>{sent.push(args.slice(0,3));args[3]();};fake.end=()=>{};
 const client=new Tablet(MQTT,{}, {clock:()=>now,connect:o=>{options=o;return fake;}});
 client.start();fake.emit('connect');
 const receive=(suffix,body,retain=false)=>client.receive(MQTT.baseTopic+'/'+suffix,Buffer.from(typeof body==='string'?body:JSON.stringify(body)),{retain});
 receive('availability','online',true);receive('state',STATE,true);
 await assert.rejects(client.command('screen_off'),{code:'tablet_offline'});
 receive('state',STATE);assert(client.ready);
 for(const c of Object.keys(PATHS)){const r=await client.command(c);assert.equal(r.confirmed,false);assert.deepEqual(sent.at(-1),[MQTT.baseTopic+'/command',c,{qos:0,retain:false}]);}
 assert.equal(options.clean,true);assert.equal(options.queueQoSZero,false);assert.equal(options.rejectUnauthorized,true);
 assert.equal(options.resubscribe,false);
 now+=91000;assert(!client.ready);receive('state',STATE);assert(client.ready);
 receive('availability','offline');assert(!client.ready);receive('availability','online');assert(!client.ready);
 receive('state',STATE);fake.emit('close');assert(!client.ready);fake.emit('connect');assert(!client.ready);
 assert.equal(sent.length,5);client.close();assert.equal(fake.listenerCount('error'),1);
});
test('actual MQTT broker: four commands, result, offline rejection, two tablet isolation', {timeout:15000},async(t)=>{
 const {Aedes}=await import('aedes');
 const broker=await Aedes.createBroker();
 const server=net.createServer(broker.handle);server.listen(0,'127.0.0.1');await once(server,'listening');
 const clients=[];
 t.after(async()=>{for(const c of clients)c.close();await new Promise(r=>broker.close(r));await new Promise(r=>server.close(r));});
 const port=server.address().port;
 const one=new Tablet({...MQTT,brokerPort:port}),two=new Tablet({...MQTT,brokerPort:port,baseTopic:'meteotrust/test/other'});
 clients.push(one,two);one.start();two.start();
 await until(()=>one.mqtt.connected&&two.mqtt.connected);
 await until(()=>Object.values(broker.clients).every(c=>Object.keys(c.subscriptions).length===3));
 const pub=(suffix,payload,retain=false)=>new Promise((resolve,reject)=>broker.publish({topic:MQTT.baseTopic+'/'+suffix,payload:Buffer.from(typeof payload==='string'?payload:JSON.stringify(payload)),qos:0,retain},e=>e?reject(e):resolve()));
 await pub('availability','online',true);await pub('state',STATE,true);await until(()=>one.ready);
 assert(!two.ready);
 const commands=[];broker.on('publish',(packet,client)=>{if(client&&packet.topic===MQTT.baseTopic+'/command')commands.push(packet);});
 for(const command of Object.keys(PATHS).filter(k=>k!=='status'))await one.command(command);
 await until(()=>commands.length===4);
 assert.deepEqual(commands.map(p=>p.payload.toString()),['meteotrust','loxone','screen_on','screen_off']);
 assert(commands.every(p=>!p.retain&&p.qos===0));
 const result=once(one,'result');await pub('result',{ok:false,error:'admin_required'});
 assert.deepEqual((await result)[0],{ok:false,error:'admin_required'});
 await pub('availability','offline');await until(()=>!one.ready);
 await assert.rejects(one.command('screen_off'),{code:'tablet_offline'});
 assert.equal(commands.length,4);
 // Reconnect receives retained state, but still requires a new live publication.
 one.mqtt.stream.destroy();await until(()=>!one.mqtt.connected);
 await until(()=>one.mqtt.connected);await pub('availability','online');assert(!one.ready);
 await pub('state',STATE);await until(()=>one.ready);
 assert.equal(commands.length,4);
});
