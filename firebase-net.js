// Online play through Firebase Realtime Database, shaped like a WebSocket.
// The first person in a room is the host: their browser runs the match for everyone.
window.KFNet=function(config){
  const SDK="https://www.gstatic.com/firebasejs/10.12.2/";
  const sock={readyState:1,onopen:null,onmessage:null,onclose:null,reason:""};
  const offs=[];
  let base=null,uid="",hosting=null,me=null,closed=false;
  const on=(ref,event,fn)=>{const cb=ref.on(event,fn,e=>fail(e.message));offs.push(()=>ref.off(event,cb))};
  const deliver=m=>{const data=JSON.stringify(m);queueMicrotask(()=>{if(!closed&&sock.onmessage)sock.onmessage({data})})};
  const fail=text=>{if(closed)return;sock.reason=text;sock.close()};

  async function firebaseReady(){
    if(!window.firebase)for(const name of ["app","auth","database"])await new Promise((ok,no)=>{
      const s=document.createElement("script");s.src=SDK+"firebase-"+name+"-compat.js";s.onload=ok;
      s.onerror=()=>no(new Error("Could not load Firebase."));document.head.append(s);
    });
    if(!firebase.apps.length)firebase.initializeApp(config);
    await firebase.auth().setPersistence("session"); // each tab is its own player
    const user=firebase.auth().currentUser||(await firebase.auth().signInAnonymously()).user;
    return {db:firebase.database(),id:user.uid};
  }

  // messages from the host to one guest; match state is sent at most 10 times a second
  function remote(id){
    let waiting=null,timer=null,sentAt=0;
    const flush=()=>{
      clearTimeout(timer);timer=null;
      if(!waiting||closed)return;
      sentAt=Date.now();base.child("state/"+id).set(JSON.stringify(waiting));waiting=null;
    };
    return {slot:-1,name:"",stop:()=>{clearTimeout(timer);waiting=null},send(m){
      if(m.t!=="state"){flush();base.child("down/"+id).push(JSON.stringify(m));return}
      const fx=(waiting?waiting.view.fx:[]).concat(m.view.fx);
      waiting={...m,view:{...m.view,fx}};
      const wait=100-(Date.now()-sentAt);
      if(m.view.over||wait<=0)flush();else if(!timer)timer=setTimeout(flush,wait);
    }};
  }

  async function host(code,name){
    await base.onDisconnect().remove();
    hosting=KFRoom(code,KF);me={send:deliver,slot:-1,name:""};
    hosting.join(me,name);
    const guests=new Map();
    on(base.child("players"),"child_added",snap=>{
      const id=snap.key,client=remote(id),inbox=base.child("up/"+id);
      const cb=inbox.on("child_added",msg=>{
        try{const m=JSON.parse(msg.val());if(m.t==="join")hosting.join(client,m.name);else hosting.handle(client,m)}catch(e){console.warn(e)}
        msg.ref.remove();
      });
      const off=()=>{inbox.off("child_added",cb);client.stop()};
      guests.set(id,{client,off});offs.push(off);
    });
    on(base.child("players"),"child_removed",snap=>{
      const g=guests.get(snap.key);if(!g)return;
      g.off();guests.delete(snap.key);hosting.leave(g.client);
      for(const k of ["up/","down/","state/"])base.child(k+snap.key).remove();
    });
  }

  async function guest(name){
    const seat=base.child("players/"+uid);
    await seat.onDisconnect().remove();
    on(base.child("down/"+uid),"child_added",s=>deliver(JSON.parse(s.val())));
    on(base.child("state/"+uid),"value",s=>{if(s.val())deliver(JSON.parse(s.val()))});
    on(base.child("host"),"value",s=>{if(!s.val())fail("The host left the room.")});
    await base.child("up/"+uid).push(JSON.stringify({t:"join",name}));
    await seat.set(true);
  }

  async function join(m){
    const code=String(m.code||"").toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,8)||Math.random().toString(36).slice(2,6).toUpperCase();
    const {db,id}=await firebaseReady();
    if(closed)return;
    uid=id;base=db.ref("rooms/"+code);
    const seat=base.child("host");
    let owner=(await seat.get()).val();
    if(!owner)try{await seat.set(uid);owner=uid}catch(e){owner=(await seat.get()).val();if(!owner)throw e}
    if(owner===uid)await host(code,m.name);else await guest(m.name);
  }

  sock.send=text=>{
    const m=JSON.parse(text);
    if(m.t==="join")join(m).catch(e=>fail("Could not connect: "+e.message));
    else if(hosting)hosting.handle(me,m);
    else if(base)base.child("up/"+uid).push(text);
  };
  sock.close=()=>{
    if(closed)return;
    closed=true;sock.readyState=3;
    offs.splice(0).forEach(off=>off());
    if(hosting){hosting.stop();base.remove()}
    else if(base)base.child("players/"+uid).remove();
    queueMicrotask(()=>{if(sock.onclose)sock.onclose()});
  };
  // the page sends "join" from onopen
  queueMicrotask(()=>{if(!closed&&sock.onopen)sock.onopen()});
  return sock;
};
