"use strict";
const BASE = "https://meteotrust.ru";
const PATHS = Object.freeze({weather:"/v1/weather",current:"/v1/current",hourly:"/v1/hourly",daily:"/v1/daily",building:"/v1/integrations/smart-building/weather"});
class ApiError extends Error {
    constructor(code, message, retryAfter=0) {super(message);this.name="MeteoTrustError";this.code=code;this.retryAfter=retryAfter;}
}
function numeric(value,min,max,label) {
    if(value===null||value===undefined||String(value).trim()===""||typeof value==="boolean")throw new ApiError("CONFIG",label+" is required");
    const n=Number(value);
    if(!Number.isFinite(n)||n<min||n>max)throw new ApiError("CONFIG",label+" is outside its allowed range");
    return n;
}
function parameters(mode,config) {
    if(!Object.hasOwn(PATHS,mode))throw new ApiError("CONFIG","Unknown operation");
    const params={};
    const id=String(config.locationId||"").trim();
    if(id&&(mode==="weather"||mode==="building")) {
        if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id))throw new ApiError("CONFIG","Saved location must be a UUID");
        params.location_id=id;
    }else {
        params.lat=numeric(config.latitude,-90,90,"Latitude");
        params.lon=numeric(config.longitude,-180,180,"Longitude");
    }
    if(mode==="weather"||mode==="hourly") {
        const hours=numeric(config.hours??24,1,168,"Forecast hours");
        if(!Number.isInteger(hours))throw new ApiError("CONFIG","Forecast hours must be an integer");
        params[mode==="weather"?"forecast_hours":"hours"]=hours;
    }
    if(mode==="daily") {
        const days=numeric(config.days??7,1,7,"Forecast days");
        if(!Number.isInteger(days))throw new ApiError("CONFIG","Forecast days must be an integer");
        params.days=days;
    }
    return params;
}
function retrySeconds(value,now=Date.now()) {
    let seconds=value===null?600:Number(value);
    if(!Number.isFinite(seconds))seconds=(Date.parse(value)-now)/1000;
    return Number.isFinite(seconds)?Math.min(86400,Math.max(60,seconds)):600;
}
function validate(body,mode,now) {
    if(!body||typeof body!=="object"||!body.data||typeof body.data!=="object"||Array.isArray(body.data))throw new ApiError("SCHEMA","Invalid API response");
    const d=body.data, current=mode==="weather"?d.current:mode==="current"||mode==="building"?d:null;
    if(current) {
        const time=Date.parse(current.observed_at||current.updated_at);
        if(!Number.isFinite(current.temperature_c)||!Number.isFinite(time)||now-time>7200000||time-now>300000)throw new ApiError("STALE","Current weather is incomplete or stale");
    }else if(mode==="weather"||mode==="current"||mode==="building")throw new ApiError("SCHEMA","Current weather is missing");
    if(mode==="weather"&&!Array.isArray(d.forecast?.hours))throw new ApiError("SCHEMA","Forecast is missing");
    if(mode==="hourly"&&!Array.isArray(d.hours))throw new ApiError("SCHEMA","Hourly forecast is missing");
    if(mode==="daily"&&!Array.isArray(d.days))throw new ApiError("SCHEMA","Daily forecast is missing");
    return body;
}
class Client {
    constructor(apiKey,{fetchImpl=globalThis.fetch,now=Date.now,cacheSeconds=600}={}) {
        this.key=String(apiKey||"").trim();this.fetch=fetchImpl;this.now=now;
        this.cacheMs=numeric(cacheSeconds,60,86400,"Cache seconds")*1000;
        this.cache=new Map();this.pending=new Map();this.controllers=new Set();this.retryAt=0;this.closed=false;
    }
    close(){this.closed=true;for(const c of this.controllers)c.abort();this.cache.clear();}
    async request(mode,config) {
        if(this.closed)throw new ApiError("CLOSED","Connection is closed");
        if(!this.key)throw new ApiError("AUTH","Enter a MeteoTrust API key in the account node");
        const params=parameters(mode,config),url=BASE+PATHS[mode]+"?"+new URLSearchParams(params),key=mode+JSON.stringify(params);
        const cached=this.cache.get(key);
        if(cached&&cached.expires>this.now()) {
            try {validate(cached.body,mode,this.now());return {...structuredClone(cached),cached:true};}
            catch {this.cache.delete(key);}
        }
        if(this.retryAt>this.now())throw new ApiError("RATE_LIMIT","API request limit reached",Math.ceil((this.retryAt-this.now())/1000));
        if(this.pending.has(key))return structuredClone(await this.pending.get(key));
        const promise=this.load(url,mode).then(body=>{
            const result={body,receivedAt:new Date(this.now()).toISOString(),expires:this.now()+this.cacheMs,cached:false};
            if(!this.closed){if(this.cache.size>=100)this.cache.delete(this.cache.keys().next().value);this.cache.set(key,result);}
            return result;
        });
        this.pending.set(key,promise);
        try{return structuredClone(await promise);}finally{this.pending.delete(key);}
    }
    async load(url,mode) {
        const controller=new AbortController();this.controllers.add(controller);
        const timer=setTimeout(()=>controller.abort(),25000);
        try {
            const r=await this.fetch(url,{headers:{Authorization:"Bearer "+this.key,Accept:"application/json","User-Agent":"MeteoTrustNodeRED/0.1.0"},redirect:"error",signal:controller.signal});
            if(r.status!==200) {
                await r.body?.cancel();
                if(r.status===401)throw new ApiError("AUTH","The MeteoTrust API key is invalid or revoked");
                if(r.status===402||r.status===403)throw new ApiError("ACCESS","Subscription or location access denied");
                if(r.status===429) {const delay=retrySeconds(r.headers.get("retry-after"),this.now());this.retryAt=this.now()+delay*1000;throw new ApiError("RATE_LIMIT","API request limit reached",delay);}
                throw new ApiError("HTTP","MeteoTrust HTTP "+r.status);
            }
            let size=0;const chunks=[];
            for await(const chunk of r.body) {size+=chunk.length;if(size>2000000){controller.abort();throw new ApiError("SIZE","API response is too large");}chunks.push(chunk);}
            let body;try{body=JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{throw new ApiError("SCHEMA","Invalid API response");}
            return validate(body,mode,this.now());
        }catch(error) {
            if(error instanceof ApiError)throw error;
            throw new ApiError("NETWORK",this.closed?"Connection is closed":"Cannot connect to MeteoTrust");
        }finally{clearTimeout(timer);this.controllers.delete(controller);}
    }
}
module.exports={Client,ApiError,parameters,retrySeconds,validate};
