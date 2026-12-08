'use strict';
// Adapter de lifecycle: el padre PS es exclusivamente custodio; un solo hijo Node
// fijo ejecuta Nest. El pipe privado solo lleva handshake/cierre, nunca claves.
const {EventEmitter}=require('node:events');
const net=require('node:net'),cp=require('node:child_process'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const entry=path.join(__dirname,'groq-servidor-fijo.cjs');
function spawnGroqLan(generation,verifyParent) {
  const child=new EventEmitter();child.pid=undefined;
  const pipe='\\\\.\\pipe\\samproject-groq-lan-'+crypto.randomBytes(16).toString('hex');
  const token=crypto.randomBytes(48).toString('hex');let socket,broker,authenticated=false;
  const server=net.createServer(s=>{
    s.setTimeout(30000,()=>{if(!authenticated)s.destroy();});s.on('error',()=>{});let input='';
    s.on('data',b=>{input+=b;if(input.length>4096)return s.destroy();let n;while((n=input.indexOf('\n'))>=0){const line=input.slice(0,n);input=input.slice(n+1);let m;try{m=JSON.parse(line);}catch{return s.destroy();}
      if(!authenticated){if(m.type!=='ready'||m.token!==token||!Number.isInteger(m.pid)||socket)return s.destroy();
        try{verifyParent(m.pid,broker.pid,entry);}catch{s.destroy();child.emit('message',{type:'startup-error'});return;}
        authenticated=true;socket=s;child.pid=m.pid;s.setTimeout(0);child.emit('message',{type:'ready',pid:m.pid});
      }else if(s===socket&&m.type==='closed'&&m.appCloseResolved===true)child.emit('message',{type:'closed',appCloseResolved:true});
    }});
  });
  child.send=m=>{if(!authenticated||!socket||m?.type!=='close')throw Error('GROQ_LAN_CHANNEL_OFF');socket.write('{"type":"close"}\n');};
  server.on('error',()=>child.emit('message',{type:'startup-error'}));
  server.listen(pipe,()=>{
    const env={...generation,SAM_GROQ_LAN_PIPE:pipe,SAM_GROQ_LAN_TOKEN:token};
    broker=cp.spawn('powershell.exe',['-NoProfile','-NonInteractive','-File',path.join(__dirname,'groq-custodia.ps1'),'-Accion','ServidorLAN'],{cwd:path.join(root,'.expo-go-sandbox-b679e217'),env,stdio:['pipe','ignore','ignore'],windowsHide:true});
    broker.once('error',()=>child.emit('message',{type:'startup-error'}));
    broker.once('close',code=>{socket?.destroy();server.close();child.emit('close',code);});
  });
  return child;
}
module.exports={spawnGroqLan,entry};
