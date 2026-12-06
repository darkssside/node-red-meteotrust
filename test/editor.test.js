"use strict";
const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs');const vm=require('node:vm');
test('editor declares all six node types and credentials without embedding keys',()=>{
 const text=fs.readFileSync('nodes/meteotrust.html','utf8'),types={};
 const RED={nodes:{registerType:(name,definition)=>{types[name]=definition;}}};
 for(const [,script] of text.matchAll(/<script type="text\/javascript">([\s\S]*?)<\/script>/g))vm.runInNewContext(script,{RED});
 assert.equal(Object.keys(types).length,6);assert.equal(types['meteotrust-account'].credentials.apiKey.type,'password');
 for(const name of Object.keys(types)){assert(text.includes('data-template-name="'+name+'"'));assert(text.includes('data-help-name="'+name+'"'));}
 assert(types['meteotrust-account'].defaults.cacheSeconds.validate(600));assert(!types['meteotrust-account'].defaults.cacheSeconds.validate(0));
});
test('example flows reference existing nodes and contain no credentials',()=>{
 for(const file of fs.readdirSync('examples')){
  const text=fs.readFileSync('examples/'+file,'utf8'),flow=JSON.parse(text),ids=new Set(flow.map(n=>n.id));
  assert.equal(ids.size,flow.length);assert(!text.includes('mt_live_'));assert(!flow.some(n=>n.credentials||n.apiKey));
  for(const node of flow)for(const output of node.wires||[])for(const id of output)assert(ids.has(id),file+': '+id);
  for(const node of flow.filter(n=>n.type==='mqtt out')){assert.equal(node.retain,'false');assert.equal(node.qos,'1');}
 }
});
test('tablet editor declares all runtime types and stores keys only as credentials',()=>{
 const html=fs.readFileSync('nodes/tablet.html','utf8'),types={};
 const RED={nodes:{registerType:(name,def)=>types[name]=def}};
 for(const [,script] of html.matchAll(/<script type="text\/javascript">([\s\S]*?)<\/script>/g))vm.runInNewContext(script,{RED});
 assert.equal(Object.keys(types).length,6);
 const config=types['meteotrust-tablet'];
 assert.equal(config.credentials.controlKey.type,'password');assert.equal(config.credentials.password.type,'password');
 assert(!Object.hasOwn(config.defaults,'controlKey'));assert(!Object.hasOwn(config.defaults,'password'));
 for(const name of Object.keys(types)){
  assert(html.includes('data-template-name="'+name+'"'));assert(html.includes('data-help-name="'+name+'"'));
 }
 for(const name of Object.keys(types).filter(t=>t!=='meteotrust-tablet')){
  assert.equal(types[name].inputs,1);assert.equal(types[name].outputs,1);assert.equal(types[name].defaults.tablet.type,'meteotrust-tablet');
 }
});
