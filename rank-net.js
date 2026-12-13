// Ranked queue over Supabase Realtime broadcast. Everyone searching announces themselves once a second.
// In each close pair the player with the lower id makes an offer; the other accepts; both then join a private room.
window.KFQueue=function(config,me,cb){
  const LIB="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js";
  const id=Math.random().toString(36).slice(2,10),t0=Date.now();
  const seen=new Map();
  let client=null,chan=null,timer=null,stopped=false,busy=null,offer=null;
  const emit=(event,payload)=>{if(chan)chan.send({type:"broadcast",event,payload})};
  const loadLib=()=>window.supabase?Promise.resolve():new Promise((ok,no)=>{
    const s=document.createElement("script");s.src=LIB;s.onload=ok;s.onerror=()=>no(new Error("Could not load Supabase."));document.head.append(s);
  });
  function stop(){
    if(stopped)return;stopped=true;clearInterval(timer);clearTimeout(busy&&busy.timer);
    const c=chan,k=client;chan=null;
    setTimeout(()=>{try{k&&c&&k.removeChannel(c)}catch{}},200);
  }
  function done(code,opp,first){stop();cb.match(code,opp,first)}

  function tick(){
    const now=Date.now();
    for(const [k,v] of seen)if(now-v.seen>3500)seen.delete(k);
    emit("here",{id,name:me.name,rating:me.rating,t0});
    cb.status(`Searching for an opponent. ${Math.floor((now-t0)/1000)}s, ${seen.size+1} in the queue`);
    if(busy||(offer&&now<offer.until))return;
    offer=null;
    // the search widens by 40 rating points every second spent waiting
    let best=null;
    for(const v of seen.values()){
      if(id>v.id)continue;
      const wait=Math.max(now-t0,now-v.t0)/1000,gap=Math.abs(v.rating-me.rating);
      if(gap<=100+40*wait&&(!best||gap<best.gap))best={v,gap};
    }
    if(best){
      const code="R"+Math.random().toString(36).slice(2,6).toUpperCase();
      offer={to:best.v.id,code,until:now+2500,opp:best.v};
      emit("offer",{from:id,to:best.v.id,code});
    }
  }

  (async()=>{
    try{
      await loadLib();if(stopped)return;
      client=supabase.createClient(config.url,config.key);
      chan=client.channel("keyfall-ranked",{config:{broadcast:{self:false,ack:false}}});
      chan.on("broadcast",{event:"here"},({payload:p})=>{if(p.id!==id)seen.set(p.id,{...p,seen:Date.now()})});
      chan.on("broadcast",{event:"offer"},({payload:p})=>{
        if(p.to!==id||busy||(offer&&Date.now()<offer.until))return;
        const opp=seen.get(p.from)||{id:p.from,name:"Opponent",rating:me.rating};
        busy={code:p.code,opp,timer:setTimeout(()=>{busy=null},4000)};
        emit("accept",{from:id,to:p.from,code:p.code});
      });
      chan.on("broadcast",{event:"accept"},({payload:p})=>{
        if(p.to!==id||busy||!offer||offer.code!==p.code)return;
        emit("go",{from:id,to:p.from,code:p.code});
        done(p.code,offer.opp,true);
      });
      chan.on("broadcast",{event:"go"},({payload:p})=>{
        if(p.to!==id||!busy||busy.code!==p.code)return;
        done(p.code,busy.opp,false);
      });
      await new Promise((ok,no)=>chan.subscribe((status,err)=>{
        if(status==="SUBSCRIBED")ok();else if(status==="CHANNEL_ERROR"||status==="TIMED_OUT")no(err||new Error(status));
      }));
      if(stopped)return;
      tick();timer=setInterval(tick,1000);
    }catch(e){if(!stopped){stop();cb.error("Could not reach the queue: "+e.message)}}
  })();
  return {stop};
};
