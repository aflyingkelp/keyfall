// One online room: lobby and match. Used by server.js.
(function(root){
function createRoom(code,KF,onEmpty){
const r={code,clients:[],mode:"1v1",size:8,shared:false,letters:false,mods:{rise:false,dark:false,decay:false},wpms:Array(16).fill(45),game:null,timer:null,count:0};
const wpm=v=>Math.max(10,Math.min(250,v|0||45));
function lobby(){
  const slots=Array(16).fill(null);for(const c of r.clients)slots[c.slot]=c.name;
  for(const c of r.clients)c.send({t:"lobby",code:r.code,you:c.slot,host:r.clients[0]===c,mode:r.mode,size:r.size,shared:r.shared,letters:r.letters,mods:r.mods,wpms:r.wpms,slots});
}
const freeSlot=n=>{for(let i=0;i<n;i++)if(!r.clients.some(c=>c.slot===i))return i;return -1};
function join(c,name){
  if(r.clients.includes(c))return;
  if(r.game)return c.send({t:"err",msg:"That room is mid-match. Try again in a minute."});
  const slot=freeSlot(KF.sizeOf(r.mode,r.size));
  if(slot<0)return c.send({t:"err",msg:"That room is full."});
  c.slot=slot;c.name=String(name||"").trim().slice(0,14)||"Player "+(slot+1);r.clients.push(c);
  lobby();
}
const stop=()=>{clearInterval(r.timer);r.game=null};
function leave(c){
  const at=r.clients.indexOf(c);if(at<0)return;
  r.clients.splice(at,1);
  if(r.game)r.game.leave(c.slot);
  if(!r.clients.length){stop();onEmpty&&onEmpty()}else lobby();
}
function handle(c,m){
  if(!r.clients.includes(c))return;
  if(m.t==="quit")return leave(c);
  if(r.game){
    if(m.t==="type")r.game.input(c.slot,String(m.v).slice(0,24));
    else if(m.t==="bank")r.game.bank(c.slot);
    else if(m.t==="target")r.game.target(c.slot,m.j|0);
    else return;
    return broadcast();
  }
  const n=KF.sizeOf(r.mode,r.size);
  if(m.t==="sit"){
    const s=m.slot|0;
    if(s>=0&&s<n&&!r.clients.some(o=>o.slot===s))c.slot=s;
  }else if(r.clients[0]!==c)return;
  else if(m.t==="set"){
    const mode=["1v1","2v2","royale","custom","boss"].includes(m.mode)?m.mode:"1v1",size=mode==="custom"?KF.split(m.size).reduce((x,y)=>x*100+y):mode==="boss"?Math.max(1,Math.min(4,m.size|0||1)):KF.sizeOf("royale",m.size);
    r.shared=!!m.shared;r.letters=!!m.letters;
    r.mods={rise:!!(m.mods&&m.mods.rise),dark:!!(m.mods&&m.mods.dark),decay:!!(m.mods&&m.mods.decay)};
    const next=KF.sizeOf(mode,size);
    if(r.clients.length>next)c.send({t:"err",msg:"Too many people in the room for that mode."});
    else{
      r.mode=mode;r.size=size;
      for(const o of r.clients)if(o.slot>=next){o.slot=-1;o.slot=freeSlot(next)}
    }
    if(Array.isArray(m.wpms))r.wpms=Array.from({length:16},(_,i)=>wpm(m.wpms[i]));
  }else if(m.t==="start")return start(String(m.words||"").slice(0,20000),!!m.forfeit);
  lobby();
}
function broadcast(){
  for(const c of r.clients)c.send({t:"state",count:r.count,view:r.game.view(c.slot)});
  r.game.fx.length=0;
  if(r.game.over){
    const data=r.game.replay();
    for(const c of r.clients)c.send({t:"replay",data});
    stop();lobby();
  }
}
function start(words,forfeit){
  const roster=Array.from({length:KF.sizeOf(r.mode,r.size)},(_,i)=>{
    const person=r.clients.find(c=>c.slot===i);
    const boss=r.mode==="boss"&&i===KF.sizeOf(r.mode,r.size)-1;
    return {name:person?person.name:boss?"Boss":"Bot "+(i+1),team:KF.teamOf(r.mode,i,r.size),wpm:person?0:r.wpms[i],boss};
  });
  r.game=KF.createGame(roster,words,{sharedBank:r.shared,forfeit,letters:r.letters,mods:r.mods});r.count=3;
  for(const c of r.clients)c.send({t:"start",me:c.slot});
  let last=Date.now();
  r.timer=setInterval(()=>{
    // a hidden tab only fires about once a second, so catch up in small steps
    const now=Date.now();let left=Math.min(2,(now-last)/1000);last=now;
    while(left>0&&!r.game.over){
      const dt=Math.min(.05,left);left-=dt;
      if(r.count>0)r.count=Math.max(0,r.count-dt);else r.game.tick(dt);
    }
    broadcast();
  },50);
}
return {join,handle,leave,stop};
}
if(typeof module!=="undefined")module.exports=createRoom;else root.KFRoom=createRoom;
})(this);
