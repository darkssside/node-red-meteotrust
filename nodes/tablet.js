"use strict";
const {Tablet}=require('../lib/tablet');
module.exports=function(RED){
    function TabletConfig(config){
        RED.nodes.createNode(this,config);
        try{
            this.client=new Tablet(config,this.credentials);
            // Consumers expose sanitized diagnostics through Catch/status.
            this.client.on('fault',()=>{});this.client.start();
        }catch(e){this.error(e.message);}
        this.on('close',()=>this.client?.close());
    }
    RED.nodes.registerType('meteotrust-tablet',TabletConfig,{credentials:{controlKey:{type:'password'},username:{type:'text'},password:{type:'password'}}});
    const actions={'open-meteotrust':'meteotrust','open-loxone':'loxone','screen-on':'screen_on','screen-off':'screen_off','tablet-state':'status'};
    for(const [name,command] of Object.entries(actions)){
        function TabletNode(config){
            RED.nodes.createNode(this,config);
            const client=RED.nodes.getNode(config.tablet)?.client;let closed=false;
            const status=online=>this.status({fill:online?'green':'grey',shape:online?'dot':'ring',text:online?'На связи':'Нет связи'});
            const state=payload=>{if(!closed)this.send({topic:'state',payload,meteotrust:{transport:client.config.transport,tablet:config.tablet,event:'state'}});};
            const result=payload=>{if(!closed)this.send({topic:'result',payload,meteotrust:{transport:client.config.transport,tablet:config.tablet,event:'result',correlated:false}});};
            const fault=e=>{if(!closed)this.status({fill:'red',shape:'ring',text:e.code});};
            if(client){
                client.on('availability',status);client.on('fault',fault);status(client.ready);
                if(command==='status'){client.on('state',state);client.on('result',result);}
            }else this.status({fill:'red',shape:'ring',text:'Настройте планшет'});
            this.on('close',()=>{closed=true;client?.off('availability',status);client?.off('fault',fault);client?.off('state',state);client?.off('result',result);});
            this.on('input',async(msg,send,done)=>{
                send=send||this.send.bind(this);done=done||((e)=>{if(e)this.error(e,msg);});
                if(!client){done(new Error('Настройте подключение планшета'));return;}
                try{
                    const reply=await client.command(command);
                    if(!closed){
                        msg.payload=reply;
                        msg.meteotrust={transport:client.config.transport,tablet:config.tablet,command,event:'command',confirmed:false};
                        send(msg);
                    }done();
                }catch(e){if(closed){done();return;}fault(e);done(e);}
            });
        }
        RED.nodes.registerType('meteotrust-'+name,TabletNode);
    }
};
