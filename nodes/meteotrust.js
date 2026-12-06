"use strict";
const {Client}=require("../lib/client");
module.exports=function(RED) {
    function Account(config) {
        RED.nodes.createNode(this,config);
        try{this.client=new Client(this.credentials?.apiKey,{cacheSeconds:config.cacheSeconds||600});}
        catch(error){this.error(error.message);}
        this.on("close",()=>this.client?.close());
    }
    RED.nodes.registerType("meteotrust-account",Account,{credentials:{apiKey:{type:"password"}}});
    for(const mode of ["weather","current","hourly","daily","building"]) {
        function WeatherNode(config) {
            RED.nodes.createNode(this,config);
            const account=RED.nodes.getNode(config.account);let closed=false;
            this.on("close",()=>{closed=true;});
            this.on("input",async(msg,send,done)=>{
                send=send||this.send.bind(this);done=done||((err)=>{if(err)this.error(err,msg);});
                if(!account?.client){this.status({fill:"red",shape:"ring",text:"configure account"});done(new Error("Configure the MeteoTrust account node"));return;}
                this.status({fill:"blue",shape:"dot",text:"requesting"});
                try {
                    const r=await account.client.request(mode,config);
                    if(!closed) {
                        msg.payload=r.body.data;
                        msg.meteotrust={operation:mode,cached:r.cached,received_at:r.receivedAt,meta:r.body.meta||{}};
                        send(msg);this.status({fill:"green",shape:r.cached?"ring":"dot",text:r.cached?"cache":"updated"});
                    }
                    done();
                }catch(error) {
                    if(closed){done();return;}
                    this.status({fill:"red",shape:"ring",text:error.code||"error"});
                    // The client exposes only sanitized errors, never raw request/response objects.
                    done(error);
                }
            });
        }
        RED.nodes.registerType("meteotrust-"+mode,WeatherNode);
    }
};
