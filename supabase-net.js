// Online play through Supabase Realtime (broadcast channels), shaped like a WebSocket.
// The first person in a room is the host: their browser runs the match for everyone.
window.KFNet=function(config){
  const LIB="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js";
  const PRIVATE=["hand","typed","resets","keys","errs","sent","best"];
  const sock={readyState:1,onopen:null,onmessage:null,onclose:null,reason:""};
  const id=Math.random().toString(36).slice(2,10);
  let client=null,chan=null,hosting=null,me=null,hostId=null,slot=-1,closed=false,live=false,name="",wpm=45;
  const clients=new Map(),parts={};
  const deliver=m=>{const data=JSON.stringify(m);queueMicrotask(()=>{if(!closed&&sock.onmessage)sock.onmessage({data})})};
  const fail=text=>{if(closed)return;sock.reason=text;sock.close()};
  const emit=(event,payload)=>chan?chan.send({type:"broadcast",event,payload}):Promise.resolve();
  const loadLib=()=>window.supabase?Promise.resolve():new Promise((ok,no)=>{
    const s=document.createElement("script");s.src=LIB;s.onload=ok;
    s.onerror=()=>no(new Error("Could not load Supabase."));document.head.append(s);
  });

  // host side: one remote player. Match state goes out as one message per tick, at most 10 a second.
  const waiting=new Map();let timer=null,sentAt=0;
  function flush(){
    clearTimeout(timer);timer=null;
    if(!waiting.size||closed)return;
    sentAt=Date.now();
    const list=[...waiting.values()];waiting.clear();
    const priv={},fx=[];
    for(const e of list){
      fx.push(...e.fx);
      const p=e.m.view.players.find(q=>q.hand);
      if(p)priv[p.i]=Object.fromEntries(PRIVATE.map(k=>[k,p[k]]));
    }
    const first=list[0].m;
    const players=first.view.players.map(p=>{const q={...p};for(const k of PRIVATE)delete q[k];return q});
    emit("down",{to:null,m:{t:"state",count:first.count,view:{...first.view,players,fx},priv}});
  }
  function remote(cid){
    return {slot:-1,name:"",send(m){
      if(m.t==="replay"){
        // a whole match is too big for one broadcast, so it goes out in pieces
        const text=JSON.stringify(m),n=Math.ceil(text.length/30000),key=Math.random().toString(36).slice(2,8);
        for(let i=0;i<n;i++)emit("down",{to:cid,m:{t:"part",key,i,n,s:text.slice(i*30000,(i+1)*30000)}});
        return;
      }
      if(m.t!=="state"){flush();emit("down",{to:cid,m});return}
      const old=waiting.get(cid);
      waiting.set(cid,{m,fx:(old?old.fx:[]).concat(m.view.fx)});
      const wait=100-(Date.now()-sentAt);
      if(m.view.over||wait<=0)flush();else if(!timer)timer=setTimeout(flush,wait);
    }};
  }
  const upFrom=(from,m)=>{
    let c=clients.get(from);
    if(!c){c=remote(from);clients.set(from,c)}
    if(m.t==="join")hosting.join(c,m.name,m.wpm);else hosting.handle(c,m);
  };
  function becomeHost(code){
    hosting=KFRoom(code,KF);me={send:deliver,slot:-1,name:""};
    hosting.join(me,name,wpm);
    emit("host",{id});
  }

  function onDown({to,m}){
    if(hosting||(to&&to!==id))return;
    if(m.t==="closed")return fail("The host left the room.");
    if(m.t==="part"){
      const got=parts[m.key]||(parts[m.key]=[]);got[m.i]=m.s;
      if(got.filter(Boolean).length===m.n){delete parts[m.key];deliver(JSON.parse(got.join("")))}
      return;
    }
    if(m.t==="lobby")slot=m.you;
    else if(m.t==="start")slot=m.me;
    else if(m.t==="state"){
      const mine=m.priv&&m.priv[slot];
      if(!mine)return;
      m.view.players[slot]={...m.view.players[slot],...mine};
    }
    deliver(m);
  }

  async function join(m){
    name=m.name;wpm=m.wpm;
    const code=String(m.code||"").toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,8)||Math.random().toString(36).slice(2,6).toUpperCase();
    await loadLib();
    if(closed)return;
    client=supabase.createClient(config.url,config.key);
    chan=client.channel("keyfall-"+code,{config:{broadcast:{self:false,ack:false},presence:{key:id}}});
    let heard;const answer=new Promise(ok=>heard=ok);
    chan.on("broadcast",{event:"host"},({payload})=>{
      if(!hosting){hostId=payload.id;heard();return}
      if(payload.id!==id&&payload.id<id&&!hosting.game)fail("Two people opened the room at once. Try again.");
    });
    chan.on("broadcast",{event:"hello"},()=>{if(hosting)emit("host",{id})});
    chan.on("broadcast",{event:"up"},({payload})=>{if(hosting)try{upFrom(payload.from,payload.m)}catch(e){console.warn(e)}});
    chan.on("broadcast",{event:"down"},({payload})=>onDown(payload));
    chan.on("presence",{event:"leave"},({key})=>{
      if(hosting){const c=clients.get(key);if(c){clients.delete(key);hosting.leave(c)}}
      else if(key===hostId)fail("The host left the room.");
    });
    await new Promise((ok,no)=>chan.subscribe((status,err)=>{
      if(status==="SUBSCRIBED"){live=true;ok()}
      else if(status==="CHANNEL_ERROR"||status==="TIMED_OUT"){live?fail("Lost connection."):no(err||new Error(status))}
    }));
    if(closed)return;
    await chan.track({id});
    emit("hello",{id});
    const retry=setTimeout(()=>emit("hello",{id}),450);
    await Promise.race([answer,new Promise(r=>setTimeout(r,1000))]);
    clearTimeout(retry);
    if(closed)return;
    if(hostId)emit("up",{from:id,m:{t:"join",name,wpm}});
    else becomeHost(code);
  }

  sock.send=text=>{
    const m=JSON.parse(text);
    if(m.t==="join")join(m).catch(e=>fail("Could not connect: "+e.message));
    else if(hosting)hosting.handle(me,m);
    else if(chan&&hostId)emit("up",{from:id,m});
  };
  sock.close=()=>{
    if(closed)return;
    closed=true;sock.readyState=3;clearTimeout(timer);
    const c=chan,k=client;
    if(hosting){hosting.stop();emit("down",{to:null,m:{t:"closed"}})}
    const done=()=>{try{k&&c&&k.removeChannel(c)}catch{}};
    if(c)Promise.race([Promise.resolve(c.untrack()).catch(()=>{}),new Promise(r=>setTimeout(r,300))]).then(()=>setTimeout(done,150));
    queueMicrotask(()=>{if(sock.onclose)sock.onclose()});
  };
  queueMicrotask(()=>{if(!closed&&sock.onopen)sock.onopen()});
  return sock;
};
