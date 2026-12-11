// Keyfall online server. No packages needed: run "node server.js" and open the printed address.
const http=require("http"),fs=require("fs"),path=require("path"),crypto=require("crypto"),os=require("os");
const KF=require("./engine.js");
const PORT=+process.env.PORT||3000;
const file=n=>fs.readFileSync(path.join(__dirname,n),"utf8");
const page=()=>file("index.html").replace('<script src="words.js">','<script>window.KF_SERVER=true</script>\n<script src="words.js">');
const server=http.createServer((req,res)=>{
  const url=req.url.split("?")[0];
  const hit=url==="/"?["text/html",page()]:url==="/engine.js"?["text/javascript",file("engine.js")]:url==="/words.js"?["text/javascript",file("words.js")]:null;
  if(!hit){res.writeHead(404);return res.end("not found")}
  res.writeHead(200,{"content-type":hit[0]+"; charset=utf-8"});res.end(hit[1]);
});

// minimal WebSocket: small text messages only
function frame(op,data){
  const n=data.length;
  const head=n<126?Buffer.from([128|op,n]):n<65536?Buffer.from([128|op,126,n>>8,n&255]):Buffer.concat([Buffer.from([128|op,127,0,0,0,0]),Buffer.from([n>>>24,n>>16&255,n>>8&255,n&255])]);
  return Buffer.concat([head,data]);
}
server.on("upgrade",(req,socket)=>{
  const key=req.headers["sec-websocket-key"];
  if(!key)return socket.destroy();
  const accept=crypto.createHash("sha1").update(key+"258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  socket.setNoDelay(true);
  const client={send:m=>{if(!socket.destroyed)socket.write(frame(1,Buffer.from(JSON.stringify(m))))},room:null,slot:-1,name:""};
  let buf=Buffer.alloc(0),gone=false;
  const drop=()=>{if(!gone){gone=true;leave(client);socket.destroy()}};
  socket.on("data",chunk=>{
    buf=Buffer.concat([buf,chunk]);
    while(buf.length>=2){
      const op=buf[0]&15;let n=buf[1]&127,at=2;
      if(n===126){if(buf.length<4)return;n=buf.readUInt16BE(2);at=4}
      else if(n===127)return drop();
      if(!(buf[1]&128))return drop();
      if(buf.length<at+4+n)return;
      const mask=buf.subarray(at,at+4),data=Buffer.from(buf.subarray(at+4,at+4+n));
      for(let i=0;i<n;i++)data[i]^=mask[i%4];
      buf=buf.subarray(at+4+n);
      if(op===8)return drop();
      if(op===9){socket.write(frame(10,data));continue}
      if(op===1)try{handle(client,JSON.parse(data.toString()))}catch(e){console.error(e.message)}
    }
  });
  socket.on("close",drop);socket.on("error",drop);socket.on("end",drop);
});

const rooms=new Map();
const wpm=v=>Math.max(10,Math.min(250,v|0||45));
function lobby(r){
  const slots=Array(16).fill(null);for(const c of r.clients)slots[c.slot]=c.name;
  for(const c of r.clients)c.send({t:"lobby",code:r.code,you:c.slot,host:r.clients[0]===c,mode:r.mode,size:r.size,wpms:r.wpms,slots});
}
const freeSlot=(r,n)=>{for(let i=0;i<n;i++)if(!r.clients.some(c=>c.slot===i))return i;return -1};
function leave(c){
  const r=c.room;if(!r)return;
  c.room=null;r.clients.splice(r.clients.indexOf(c),1);
  if(r.game)r.game.leave(c.slot);
  if(!r.clients.length){clearInterval(r.timer);rooms.delete(r.code)}else lobby(r);
}
function handle(c,m){
  if(m.t==="join"){
    if(c.room)return;
    const code=String(m.code||"").toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,8)||crypto.randomBytes(2).toString("hex").toUpperCase();
    let r=rooms.get(code);
    if(!r){r={code,clients:[],mode:"1v1",size:8,wpms:Array(16).fill(45),game:null,timer:null};rooms.set(code,r)}
    if(r.game)return c.send({t:"err",msg:"That room is mid-match. Try again in a minute."});
    const slot=freeSlot(r,KF.sizeOf(r.mode,r.size));
    if(slot<0)return c.send({t:"err",msg:"That room is full."});
    c.room=r;c.slot=slot;c.name=String(m.name||"").trim().slice(0,14)||"Player "+(slot+1);r.clients.push(c);
    return lobby(r);
  }
  const r=c.room;if(!r)return;
  if(m.t==="quit")return leave(c);
  if(r.game){
    if(m.t==="type")r.game.input(c.slot,String(m.v).slice(0,24));
    else if(m.t==="bank")r.game.bank(c.slot);
    else if(m.t==="target")r.game.target(c.slot,m.j|0);
    else return;
    return broadcast(r);
  }
  const n=KF.sizeOf(r.mode,r.size);
  if(m.t==="sit"){
    const s=m.slot|0;
    if(s>=0&&s<n&&!r.clients.some(o=>o.slot===s))c.slot=s;
  }else if(r.clients[0]!==c)return;
  else if(m.t==="set"){
    const mode=["1v1","2v2","royale"].includes(m.mode)?m.mode:"1v1",size=KF.sizeOf("royale",m.size);
    const next=KF.sizeOf(mode,size);
    if(r.clients.length>next)c.send({t:"err",msg:"Too many people in the room for that mode."});
    else{
      r.mode=mode;r.size=size;
      for(const o of r.clients)if(o.slot>=next){o.slot=-1;o.slot=freeSlot(r,next)}
    }
    if(Array.isArray(m.wpms))r.wpms=Array.from({length:16},(_,i)=>wpm(m.wpms[i]));
  }else if(m.t==="start")return start(r,String(m.words||"").slice(0,20000));
  lobby(r);
}
function broadcast(r){
  for(const c of r.clients){const view=r.game.view(c.slot);c.send({t:"state",count:r.count,view})}
  r.game.fx.length=0;
  if(r.game.over){clearInterval(r.timer);r.game=null;lobby(r)}
}
function start(r,words){
  const roster=Array.from({length:KF.sizeOf(r.mode,r.size)},(_,i)=>{
    const person=r.clients.find(c=>c.slot===i);
    return {name:person?person.name:"Bot "+(i+1),team:KF.teamOf(r.mode,i),wpm:person?0:r.wpms[i]};
  });
  r.game=KF.createGame(roster,words);r.count=3;
  for(const c of r.clients)c.send({t:"start",me:c.slot});
  let last=Date.now();
  r.timer=setInterval(()=>{
    const now=Date.now(),dt=Math.min(.25,(now-last)/1000);last=now;
    if(r.count>0)r.count=Math.max(0,r.count-dt);else r.game.tick(dt);
    broadcast(r);
  },50);
}
server.listen(PORT,()=>{
  console.log(`Keyfall is running.\n  This computer:  http://localhost:${PORT}`);
  for(const list of Object.values(os.networkInterfaces()))for(const a of list)if(a.family==="IPv4"&&!a.internal)console.log(`  Same Wi-Fi:     http://${a.address}:${PORT}`);
});
