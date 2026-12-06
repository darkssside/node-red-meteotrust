"use strict";
const {EventEmitter}=require("node:events");
const {randomUUID}=require("node:crypto");
const http=require("node:http");
const mqtt=require("mqtt");
const PATHS=Object.freeze({meteotrust:"/api/v1/apps/meteotrust",loxone:"/api/v1/apps/loxone",screen_on:"/api/v1/screen/on",screen_off:"/api/v1/screen/off",status:"/api/v1/status"});
const BOOLS=["screen_on","keyguard_locked","meteotrust_visible","overlay_allowed","screen_off_allowed","loxone_installed","battery_optimization_exempt"];
const CODES=new Set(["accepted","admin_required","overlay_required","screen_off","unlock_required","loxone_missing","permission_denied","command_failed","disabled","busy","ip_denied","unauthorized","rate_limited"]);
const error=(code)=>Object.assign(new Error("MeteoTrust tablet: "+code),{code});
function privateIp(host){
    if(!/^\d{1,3}(\.\d{1,3}){3}$/.test(host))return false;
    const a=host.split('.').map(Number);
    return a.every((n,i)=>n<=255&&String(n)===host.split('.')[i])&&(a[0]===10||(a[0]===172&&a[1]>=16&&a[1]<=31)||(a[0]===192&&a[1]===168));
}
function validate(config,credentials={}){
    const c={...config,...credentials};
    if(c.transport==='http'){
        c.host=String(c.host||'').trim();c.port=Number(c.port||8765);
        if(!privateIp(c.host)||!Number.isInteger(c.port)||c.port<1024||c.port>65535)throw error('invalid_tablet_address');
        c.controlKey=String(c.controlKey||'').trim();
        if(!/^[a-fA-F0-9]{64}$/.test(c.controlKey))throw error('invalid_control_key');
    }else if(c.transport==='mqtt'){
        c.broker=String(c.broker||'').trim();c.tls=c.tls===true;
        c.brokerPort=Number(c.brokerPort||(c.tls?8883:1883));
        c.baseTopic=String(c.baseTopic||'').trim().replace(/\/+$/,'');
        if(!/^[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?$/.test(c.broker)||c.broker.length>253||!Number.isInteger(c.brokerPort)||c.brokerPort<1||c.brokerPort>65535)throw error('invalid_broker');
        if(!/^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(c.baseTopic)||c.baseTopic.length>200)throw error('invalid_topic');
    }else throw error('invalid_transport');
    return c;
}
function cleanState(value){
    if(!value||value.ok!==true||!BOOLS.slice(0,3).every(k=>typeof value[k]==='boolean'))throw error('invalid_state');
    const result={};for(const k of BOOLS)if(typeof value[k]==='boolean')result[k]=value[k];
    result.last_command=Object.hasOwn(PATHS,value.last_command)?value.last_command:'';
    result.last_result=CODES.has(value.last_result)?value.last_result:'';
    return result;
}
class Tablet extends EventEmitter{
    constructor(config,credentials={},deps={}){
        super();this.config=validate(config,credentials);this.closed=false;this.online=false;this.seen=0;this.state=null;
        this.clock=deps.clock||(()=>performance.now());this.request=deps.request||http.request;
        this.connect=deps.connect||mqtt.connect;this.pending=new Set();this.polling=false;
    }
    get ready(){return !this.closed&&this.online&&this.seen>0&&this.clock()-this.seen<90000&&(!this.mqtt||this.mqtt.connected);}
    start(){
        if(this.timer||this.closed)return;
        this.timer=setInterval(()=>{if(this.config.transport==='http')void this.refresh();else this.emit('availability',this.ready);},this.config.transport==='http'?30000:10000);
        this.timer.unref?.();
        if(this.config.transport==='http'){void this.refresh();return;}
        const c=this.config;
        this.mqtt=this.connect({protocol:c.tls?'mqtts':'mqtt',host:c.broker,port:c.brokerPort,username:c.username||undefined,password:c.password||undefined,
            clientId:'meteotrust-nr-'+randomUUID(),protocolVersion:4,clean:true,reconnectPeriod:3000,connectTimeout:8000,
            queueQoSZero:false,rejectUnauthorized:true,resubscribe:false});
        const offline=()=>{this.online=false;this.seen=0;this.emit('availability',false);};
        this.mqtt.on('connect',()=>{
            offline();
            this.mqtt.subscribe(['availability','state','result'].map(s=>c.baseTopic+'/'+s),{qos:0},(err,granted)=>{
                if(err||granted?.some(g=>g.qos===128)){offline();this.emit('fault',error('subscription_denied'));}
            });
        });
        this.mqtt.on('close',offline);this.mqtt.on('offline',offline);
        this.mqtt.on('error',()=>{offline();this.emit('fault',error('mqtt_connection_failed'));});
        this.mqtt.on('message',(topic,buffer,packet)=>this.receive(topic,buffer,packet));
    }
    receive(topic,buffer,packet={}){
        if(this.closed||buffer.length>8192)return;
        const base=this.config.baseTopic;
        if(topic===base+'/availability'){
            this.online=buffer.toString()==='online';if(!this.online)this.seen=0;
            this.emit('availability',this.ready);return;
        }
        // Retained state/result cannot establish liveness or confirm a new command.
        if(packet.retain)return;
        try{
            const value=JSON.parse(buffer.toString('utf8'));
            if(topic===base+'/state')this.update(cleanState(value));
            else if(topic===base+'/result'){
                if(value.ok===true&&value.status==='accepted'&&Object.hasOwn(PATHS,value.command)){
                    this.emit('result',{ok:true,status:'accepted',command:value.command});
                }else if(value.ok===false)this.emit('result',{ok:false,error:CODES.has(value.error)?value.error:'request_rejected'});
            }
        }catch{ /* malformed/unrelated broker messages never affect state */ }
    }
    update(state){
        if(this.closed)return;
        this.state=state;this.seen=this.clock();if(this.config.transport==='http')this.online=true;
        this.emit('state',structuredClone(state));this.emit('availability',this.ready);
    }
    async refresh(){
        if(this.closed||this.polling)return;
        this.polling=true;
        try{this.update(await this.http('status'));}
        catch(e){if(!this.closed){this.online=false;this.emit('availability',false);this.emit('fault',e);}}
        finally{this.polling=false;}
    }
    async command(command){
        if(!Object.hasOwn(PATHS,command))throw error('invalid_command');
        if(this.closed)throw error('closed');
        if(this.config.transport==='http'){
            const reply=await this.http(command);
            if(command==='status')this.update(reply);
            return reply;
        }
        if(!this.ready)throw error('tablet_offline');
        // QoS 0 + queueQoSZero:false: do not replay delayed controls after reconnect.
        return new Promise((resolve,reject)=>{
            const timer=setTimeout(()=>reject(error('publish_timeout')),5000);
            this.mqtt.publish(this.config.baseTopic+'/command',command,{qos:0,retain:false},err=>{
                clearTimeout(timer);
                if(err||this.closed)reject(error('publish_failed'));
                else resolve({command,status:'sent',confirmed:false});
            });
        });
    }
    http(command){
        const c=this.config;
        return new Promise((resolve,reject)=>{
            let req,finished=false;
            const finish=(err,value)=>{
                if(finished)return;finished=true;clearTimeout(timer);this.pending.delete(req);
                if(err){req?.destroy();reject(err);}else resolve(value);
            };
            const timer=setTimeout(()=>finish(error('request_timeout')),5000);
            try{
                req=this.request({hostname:c.host,port:c.port,path:PATHS[command],method:command==='status'?'GET':'POST',
                    headers:{'X-MeteoTrust-Key':c.controlKey},agent:false},res=>{
                    const chunks=[];let size=0;
                    res.on('data',chunk=>{size+=chunk.length;if(size>8192)finish(error('response_too_large'));else chunks.push(chunk);});
                    res.on('error',()=>finish(error('connection_failed')));
                    res.on('end',()=>{
                        if(finished)return;
                        try{
                            const v=JSON.parse(Buffer.concat(chunks).toString('utf8'));
                            if(res.statusCode!==(command==='status'?200:202)||v.ok!==true)throw error(CODES.has(v.error)?v.error:'request_rejected');
                            if(command==='status')finish(null,cleanState(v));
                            else if(v.status==='accepted'&&v.command===command)finish(null,{command,status:'accepted',confirmed:false});
                            else throw error('invalid_response');
                        }catch(e){finish(e.code&&CODES.has(e.code)?e:error('invalid_response'));}
                    });
                });
                this.pending.add(req);req.on('error',()=>finish(error('connection_failed')));req.end();
            }catch{finish(error('connection_failed'));}
        });
    }
    close(){
        this.closed=true;clearInterval(this.timer);this.timer=null;
        for(const req of this.pending)req.destroy();this.pending.clear();
        this.mqtt?.end(true);this.removeAllListeners();
    }
}
module.exports={Tablet,validate,cleanState,PATHS};
