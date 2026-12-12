// Keyfall app: menu, match flow, typing input, settings and the frame loop.
(()=>{
"use strict";
const $=s=>document.querySelector(s),input=$("#in"),{el}=Board;
const store={get(k){try{return localStorage.getItem(k)}catch{return null}},set(k,v){try{localStorage.setItem(k,v)}catch{}}};
const load=(k,d)=>{try{const v=JSON.parse(store.get(k));return v==null?d:v}catch{return d}};
const TEAL=[77,242,196],CORAL=[255,106,128],SUN=[255,200,107],TIDE=[108,196,255],VIOLET=[187,156,255];
const KIND_COLOR={shield:TIDE,small:TEAL,big:SUN,dig:CORAL,steal:VIOLET};
const MODES=[["1v1","1v1","One opponent","g-1v1"],["2v2","2v2","You and a partner against two","g-2v2"],["royale","Battle royale","Last tank standing, 3 to 16 players","g-royale"]];
const PRESETS=[["Learner",25],["Casual",45],["Quick",70],["Pro",100],["Insane",160]];
const TEAMC=["var(--lagoon)","var(--coral)"],NAMES={"1v1":"1v1","2v2":"2v2",royale:"Battle royale"};
const fill=r=>r.style.setProperty("--fill",((r.value-r.min)/(r.max-r.min)*100)+"%");

/* ---------- settings ---------- */
const settings=Object.assign({sound:true,vol:70,amb:true,q:matchMedia("(pointer: coarse)").matches?2:3,fx:2,shake:true,calm:matchMedia("(prefers-reduced-motion: reduce)").matches},load("kf-settings",{}));
Sea.radius=20.5;Sea.init($("#sea"));FX.init($("#fx"));
let nogl=false;
function applySettings(){
  Sfx.set({on:settings.sound,vol:settings.vol/100,ambience:settings.amb});
  Sea.setQuality(settings.q);Sea.setCalm(settings.calm);FX.setLevel(settings.fx);
  nogl=!Sea.ok||settings.q===0;document.body.classList.toggle("nogl",nogl);
  $("#mute use").setAttribute("href",settings.sound?"#i-sound":"#i-mute");
  $("#mute").setAttribute("aria-label",settings.sound?"Mute sound":"Unmute sound");
}
const sc={sound:$("#set-sound"),vol:$("#set-vol"),amb:$("#set-amb"),q:$("#set-q"),fx:$("#set-fx"),shake:$("#set-shake"),calm:$("#set-calm")};
function reflect(){
  sc.sound.checked=settings.sound;sc.vol.value=settings.vol;fill(sc.vol);sc.amb.checked=settings.amb;
  sc.q.value=settings.q;sc.fx.value=settings.fx;sc.shake.checked=settings.shake;sc.calm.checked=settings.calm;
}
for(const [k,c] of Object.entries(sc))for(const ev of ["input","change"])c.addEventListener(ev,()=>{
  settings[k]=c.type==="checkbox"?c.checked:+c.value;if(c.type==="range")fill(c);
  store.set("kf-settings",JSON.stringify(settings));applySettings();
  if(k==="vol"||k==="sound")Sfx.click();
});
$("#mute").onpointerdown=e=>e.preventDefault();
$("#mute").onclick=()=>{settings.sound=!settings.sound;store.set("kf-settings",JSON.stringify(settings));applySettings();reflect()};
window.addEventListener("resize",()=>{Sea.resize();FX.resize()});

/* ---------- state ---------- */
let mode="1v1",wpms=Array(16).fill(45),local=null,view=null,me=0,count=0,playing=false,ws=null,room=null,online=false,resets=0,minis=[];
let saved=load("kf-ghost",null),ys=null,fs=null,juice=null,lv=[0,0],ag=[0,0];
let beat=0,tickAt=-1,shownCount=-1,lastTyped="",last=performance.now();
{const s=load("kf-setup",null);if(s&&NAMES[s.mode]&&Array.isArray(s.wpms)){mode=s.mode;wpms=Array.from({length:16},(_,i)=>+s.wpms[i]||45);$("#size").value=s.size;$("#all").value=s.all}}
$("#allr").value=$("#all").value;fill($("#allr"));
$("#nick").value=store.get("kf-nick")||"";$("#list").value=store.get("kf-words")||"";

const size=()=>KF.sizeOf(mode,+$("#size").value);
const send=m=>{if(ws&&ws.readyState===1)ws.send(JSON.stringify(m))};
const isHost=()=>!online||(room&&room.host);
const clampWpm=v=>Math.max(10,Math.min(250,v|0||45));
const note=s=>{$("#notice").textContent=s||""};
function changed(){
  store.set("kf-setup",JSON.stringify({mode,wpms,size:$("#size").value,all:$("#all").value}));
  if(online&&room&&room.host)send({t:"set",mode,size:+$("#size").value,wpms});
  lobby();
}

/* ---------- menu ---------- */
function lobby(){
  const inRoom=online&&room,host=isHost(),dis=!host;
  $("#where").hidden=!window.KF_SERVER&&!window.KF_SUPABASE_CONFIG;
  $("#solo").setAttribute("aria-pressed",!online);$("#online").setAttribute("aria-pressed",online);
  $("#join").hidden=!online||!!room;
  $("#room").textContent=inRoom?`Room ${room.code}. Friends join with this code.${host?"":" Waiting for the host to start."}`:"";
  $("#modes").replaceChildren(...MODES.map(([k,name,desc,glyph])=>{
    const b=el("button","mode");b.type="button";b.disabled=dis;b.setAttribute("aria-pressed",mode===k);
    b.append(Board.sym(glyph,"glyph"),el("b",undefined,name),el("span",undefined,desc));
    b.onclick=()=>{mode=k;changed()};return b;
  }));
  $("#sizebox").hidden=mode!=="royale";
  $("#size").disabled=$("#all").disabled=$("#allr").disabled=dis;
  $("#presets").replaceChildren(...PRESETS.map(([name,v])=>{
    const b=el("button");b.type="button";b.disabled=dis;b.append(name,el("i",undefined,String(v)));
    b.setAttribute("aria-pressed",wpms.slice(1,size()).every(w=>w===v));
    b.onclick=()=>{wpms=Array(16).fill(v);$("#all").value=v;$("#allr").value=v;fill($("#allr"));changed()};return b;
  }));
  $("#ghostbox").hidden=online||mode!=="1v1"||!saved;
  const ghost=!$("#ghostbox").hidden&&$("#ghost").checked;
  $("#slots").replaceChildren(...Array.from({length:size()},(_,i)=>{
    const row=el("div","slot"),dot=el("i","dot");
    const person=inRoom?room.slots[i]:null,mine=inRoom?i===room.you:!online&&i===0;
    dot.style.setProperty("--c",mode==="2v2"?TEAMC[KF.teamOf(mode,i)]:mine?"var(--lagoon)":"var(--mist)");
    row.append(dot);
    if(mine||person||ghost){
      row.classList.add("person");
      row.append(el("span",mine?"nm you":"nm",mine?(inRoom?person+" (you)":"You"):person||"Your ghost"));
      return row;
    }
    const rg=el("input"),out=el("output",undefined,wpms[i]+" wpm");
    rg.type="range";rg.min=10;rg.max=250;rg.step=5;rg.value=wpms[i];rg.disabled=dis;rg.setAttribute("aria-label",`Bot ${i+1} words per minute`);fill(rg);
    rg.oninput=()=>{wpms[i]=clampWpm(+rg.value);out.textContent=wpms[i]+" wpm";fill(rg)};
    rg.onchange=changed;
    row.append(el("span","nm","Bot "+(i+1)),rg,out);
    if(inRoom){const b=el("button","sit","Sit");b.type="button";b.onclick=()=>send({t:"sit",slot:i});row.append(b)}
    return row;
  }));
  $("#go").hidden=online&&!(room&&room.host);
  const n=KF.cleanList($("#list").value).length;
  $("#listnote").textContent=!n?"Using the built-in words.":n>=12?`Using your ${n} words.`:`${n} usable words. Add at least ${12-n} more.`;
}
function show(game){
  playing=game;$("#game").hidden=!game;$("#lobby").hidden=game;
  document.body.classList.toggle("menu",!game);document.body.classList.toggle("play",game);
  Sea.setMood(game?1:0);
  if(!game){$("#clock").textContent="";input.blur();Sea.tank(0,null);Sea.tank(1,null);Sea.setDanger(0);$("#count").textContent="";lobby()}
  scrollTo(0,0);
}

/* ---------- match flow ---------- */
const shownFoe=()=>{const p=view.players[me],t=view.players[p.target];return t&&!t.dead?t:view.players.find(o=>o.team!==p.team&&!o.dead)||view.players.find(o=>o.i!==me)};
const foeIdx=()=>view&&view.players.length>1?shownFoe().i:-1;
function rectOf(i){
  if(i===me)return ys.well.getBoundingClientRect();
  if(i===foeIdx())return fs.well.getBoundingClientRect();
  const m=minis.find(x=>x.i===i);return m?m.b.getBoundingClientRect():null;
}
function shake(pw){
  if(!settings.shake||settings.calm)return;
  const px=2+pw*8;
  $("#arena").animate([{transform:"none"},{transform:`translate(${-px}px,${px*.4}px)`},{transform:`translate(${px*.8}px,${-px*.3}px)`},{transform:`translate(${-px*.5}px,0)`},{transform:"none"}],{duration:260+pw*120,easing:"ease-out"});
}
function begin(){
  resets=0;lastTyped="";input.value="";input.disabled=false;minis=[];$("#minis").replaceChildren();
  ys=Board.buildSide($("#you"),"you");fs=Board.buildSide($("#foe"),"foe");
  lv=[0,0];ag=[0,0];beat=0;tickAt=-1;shownCount=-1;
  $("#result").hidden=true;note("");
  juice=Juice.create({
    me:()=>me,foe:foeIdx,ally:i=>view.players[i].team===view.players[me].team,rect:rectOf,shake,
    side:i=>i===me?ys:i===foeIdx()?fs:null,
    surface:i=>{const r=rectOf(i),k=i===me?0:1;return r.bottom-1.5-lv[k]*(r.height-3)},
    bump:(i,a)=>{const k=i===me?0:i===foeIdx()?1:-1;if(k>=0)ag[k]=Math.min(1.5,ag[k]+a)}
  });
  $("#modeline").textContent=NAMES[mode]+(mode==="royale"?` · ${size()} players`:"")+(online&&room?` · Room ${room.code}`:"");
  show(true);input.focus({preventScroll:true});
}
function startLocal(){
  const ghost=mode==="1v1"&&$("#ghost").checked&&saved;
  const roster=Array.from({length:size()},(_,i)=>({name:i?(ghost?"Ghost":"Bot "+(i+1)):"You",team:KF.teamOf(mode,i),wpm:i&&!ghost?wpms[i]:0,ghost:i&&ghost?saved.events:null}));
  local=KF.createGame(roster,$("#list").value);me=0;count=3;view=local.view(0);begin();sync();
}
function quit(){
  if(online&&ws){send({t:"quit"});ws.onclose=null;ws.close();ws=null;room=null}
  local=null;view=null;$("#result").hidden=true;show(false);note("Match ended.");
}
const clockText=t=>Math.floor(t/60)+":"+String(Math.floor(t%60)).padStart(2,"0");
function finish(){
  const p=view.players[me],mins=Math.max(view.time,1)/60,won=view.winner===p.team;
  const wpm=Math.round(p.chars/5/mins),acc=p.keys?Math.round(100*(1-p.errs/p.keys)):100;
  const title=won?(view.players.length===4&&mode==="2v2"?"Your team wins":"You win"):mode==="royale"&&p.place?`Out in place ${p.place}`:"You lose";
  juice.end(won);
  if(local&&mode==="1v1"&&view.time>=15){
    const log=local.players[0].log,score=p.sent/mins;
    if(log.some(e=>e.word)&&(!saved||score>saved.score)){saved={score,events:log};store.set("kf-ghost",JSON.stringify(saved))}
  }
  const r=$("#result");r.hidden=false;r.className="result "+(won?"win":"lose");
  $("#title").textContent=title;
  $("#sub").textContent=`${wpm} wpm, ${acc}% accuracy\n${p.sent} lines sent, best combo ${p.best}`;
  $("#stats").replaceChildren(...[["Speed",wpm+" wpm"],["Accuracy",acc+"%"],["Lines sent",p.sent],["Best combo",p.best],["Time",clockText(view.time)]].map(([k,v])=>{
    const d=el("div");d.append(el("dt",undefined,k),el("dd",undefined,String(v)));return d;
  }));
  $("#go").textContent="Play again";
  local=null;show(false);
}

/* ---------- drawing a frame of the match ---------- */
function sync(){
  if(!view)return;
  const p=view.players[me],foe=shownFoe();
  Board.updateSide(ys,p,{view,you:true,typed:input.value});
  Board.updateSide(fs,foe,{view,you:false});
  if(view.players.length>2){
    if(!minis.length)minis=Board.buildMinis($("#minis"),view.players,me,pickTarget);
    Board.updateMinis(minis,view,me,foe.i);
  }
  Board.deck($("#word"),view,me,input.value,count>0);
  const mb=$("#mode");
  if(mb._b!==p.banking){mb._b=p.banking;mb.setAttribute("aria-pressed",p.banking);mb.replaceChildren(p.banking?"Banking":"Sending",el("small",undefined,"Tab"));mb.title="Press Tab to switch between sending and banking"}
  const c=$("#clock"),sd=view.time>=120;
  c.classList.toggle("sd",sd);Board.txt(c,(sd?"Sudden death · ":"")+clockText(view.time));
  input.disabled=p.dead;
}
function countdown(){
  const c=$("#count"),n=Math.ceil(count);
  if(count>0&&n!==shownCount){shownCount=n;c.textContent=n;Board.restart(c,"pop");Sfx.count(n)}
  else if(count<=0&&shownCount>0){shownCount=0;c.textContent="Go";Board.restart(c,"pop");Sfx.count(0)}
}
function paint(dt){
  if(playing&&view&&ys){
    const p=view.players[me],pl=[p,shownFoe()],sides=[ys,fs];
    for(let i=0;i<2;i++){
      const q=pl[i],w=sides[i].well,r=w.getBoundingClientRect(),st=Board.stats(q);
      lv[i]+=(Math.min(1,q.stack.length/KF.MAX)-lv[i])*Math.min(1,dt*(settings.calm?3:5));
      ag[i]=Math.max(0,ag[i]-dt*.9);
      const inc=Math.min(1,st.inc/KF.MAX);
      Sea.tank(i,{rect:{left:r.left+1.5,top:r.top+1.5,right:r.right-1.5,bottom:r.bottom-1.5},level:lv[i],incoming:inc,danger:q.dead?0:Math.max(0,(lv[i]-.7)/.3),fog:Math.min(1,(q.fog||0)*2),ag:ag[i],color:(i?CORAL:TEAL).map(v=>v/255)});
      if(nogl){w.style.setProperty("--lvl",lv[i].toFixed(3));w.style.setProperty("--inc",inc.toFixed(3))}
    }
    Sea.setDanger(p.dead?0:Math.max(0,Math.min(1,(p.stack.length-8)/4)));
    if(!p.dead&&p.stack.length>=10&&count<=0&&(beat-=dt)<=0){beat=.85;Sfx.heart()}
    if(p.bomb){const s=Math.ceil(p.bomb.fuse);if(s!==tickAt){tickAt=s;Sfx.tick(s<=2)}}else tickAt=-1;
  }
  Sea.draw(dt);FX.update(dt);FX.draw();
}
function frame(now){
  const dt=Math.min((now-last)/1000||0,.25);last=now;
  if(local&&playing){
    if(count>0)count-=dt;
    else{
      local.tick(dt);
      if(input.value!==local.players[me].typed){input.value=local.players[me].typed;lastTyped=input.value}
    }
    view=local.view(me);sync();juice.run(local.fx.splice(0));
    if(local.over)finish();
  }
  if(playing)countdown();
  paint(dt);
  requestAnimationFrame(frame);
}

/* ---------- typing ---------- */
function pickTarget(j){
  if(local){local.target(me,j);view=local.view(me);sync()}else send({t:"target",j});
}
function wordRipple(kind){
  const r=input.getBoundingClientRect(),c=KIND_COLOR[kind]||TEAL,x=r.left+r.width/2,y=r.top+r.height/2;
  Sea.ripple(x,y,{amp:.45,color:c.map(v=>v/255)});FX.bubbles(x,y,5,{color:c,spread:r.width*.3});
}
input.addEventListener("input",()=>{
  const v=input.value.toLowerCase().replace(/[^a-z]/g,"");
  if(!view||count>0||view.players[me].dead){input.value="";lastTyped="";return}
  const list=KF.choices(view.players,me),live=KF.isCmd(v)||list.some(([,w])=>w.startsWith(v)),hit=list.find(([,w])=>w===v);
  if(v.length>lastTyped.length){if(live)Sfx.key(view.players[me].combo);else{Sfx.typo();Board.restart(input,"typo")}}
  if(hit){Sfx.word(hit[0]);wordRipple(hit[0])}
  if(local){
    local.input(me,v);input.value=local.players[me].typed;view=local.view(me);sync();juice.run(local.fx.splice(0));
    if(local.over)finish();
  }else{
    send({t:"type",v});
    input.value=KF.CMDS.includes(v)||hit?"":v;sync();
  }
  lastTyped=input.value;
});
const toggleBank=()=>{if(local){local.bank(me);view=local.view(me);sync()}else send({t:"bank"})};
for(const b of [$("#mode"),$("#quit")])b.onpointerdown=e=>e.preventDefault();
$("#mode").onclick=toggleBank;$("#quit").onclick=quit;
$("#game").addEventListener("pointerdown",e=>{if(!e.target.closest("button"))setTimeout(()=>input.focus({preventScroll:true}))});
addEventListener("keydown",e=>{
  Sfx.unlock();
  if(playing&&view){
    if(e.key==="Escape")quit();
    else if(e.key==="Tab"&&!e.shiftKey){e.preventDefault();toggleBank()}
    else if(e.key==="ArrowLeft"||e.key==="ArrowRight"){
      e.preventDefault();
      const p=view.players[me],list=view.players.filter(o=>o.team!==p.team&&!o.dead).map(o=>o.i);
      if(list.length)pickTarget(list[(list.indexOf(p.target)+(e.key==="ArrowRight"?1:list.length-1))%list.length]);
    }
  }else if(e.key==="Enter"&&!document.querySelector("dialog[open]")&&!["BUTTON","SUMMARY","TEXTAREA","INPUT","SELECT"].includes(e.target.tagName)&&!$("#go").hidden)$("#go").click();
});

/* ---------- online ---------- */
function connect(){
  if(ws){ws.onclose=null;ws.close()}
  note("Connecting…");
  ws=window.KF_SERVER?new WebSocket((location.protocol==="https:"?"wss://":"ws://")+location.host):KFNet(window.KF_SUPABASE_CONFIG);
  ws.onopen=()=>send({t:"join",name:$("#nick").value,code:$("#code").value});
  ws.onmessage=e=>{
    const m=JSON.parse(e.data);
    if(m.t==="err")note(m.msg);
    else if(m.t==="lobby"){if(!room)note("");room=m;mode=m.mode;$("#size").value=m.size;wpms=m.wpms;if(!playing)lobby()}
    else if(m.t==="start"){me=m.me;view=null;count=3;begin()}
    else if(m.t==="state"&&playing){
      view=m.view;count=m.count;
      const r=view.players[me].resets;if(r!==resets){resets=r;input.value="";lastTyped=""}
      sync();juice.run(view.fx);
      if(view.over)finish();
    }
  };
  ws.onclose=()=>{room=null;if(online){if(playing){view=null;show(false)}note(ws.reason&&typeof ws.reason==="string"?ws.reason:"Disconnected.");lobby()}};
}
$("#solo").onclick=()=>{online=false;if(ws){ws.onclose=null;ws.close()}room=null;note("");lobby()};
$("#online").onclick=()=>{online=true;note("");lobby()};
$("#joinbtn").onclick=()=>{store.set("kf-nick",$("#nick").value);connect()};

/* ---------- menu controls ---------- */
$("#size").onchange=()=>{$("#size").value=KF.sizeOf("royale",+$("#size").value);changed()};
const setAll=v=>{v=clampWpm(v);$("#all").value=v;$("#allr").value=v;fill($("#allr"));wpms=Array(16).fill(v)};
$("#allr").oninput=()=>{setAll(+$("#allr").value);lobby()};
$("#allr").onchange=changed;
$("#all").onchange=()=>{setAll(+$("#all").value);changed()};
$("#ghost").onchange=lobby;
$("#list").oninput=()=>{store.set("kf-words",$("#list").value);lobby()};
$("#go").onclick=()=>{if(online)send({t:"start",words:$("#list").value});else startLocal()};
for(const [b,d] of [["#open-rules","#dlg-rules"],["#open-words","#dlg-words"],["#open-settings","#dlg-settings"]])$(b).onclick=()=>{if(d==="#dlg-settings")reflect();$(d).showModal()};
for(const d of document.querySelectorAll("dialog"))d.addEventListener("click",e=>{
  if(e.target!==d)return;
  const r=d.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();
});

/* ---------- pointer: water answers every touch ---------- */
let rippleAt=0;
addEventListener("pointermove",e=>{
  const b=e.target.closest&&e.target.closest("button");
  if(b){const r=b.getBoundingClientRect();b.style.setProperty("--mx",(e.clientX-r.left)+"px");b.style.setProperty("--my",(e.clientY-r.top)+"px")}
  const now=performance.now();
  if(playing||now-rippleAt<110)return;
  rippleAt=now;Sea.ripple(e.clientX,e.clientY,{amp:.16,color:[.45,.95,.9]});
},{passive:true});
addEventListener("pointerdown",e=>{
  Sfx.unlock();
  Sea.ripple(e.clientX,e.clientY,{amp:playing?.3:.55,color:[.5,.95,.9]});
  if(!playing)FX.ring(e.clientX,e.clientY,[150,240,230],60,.7,true);
});
document.addEventListener("click",e=>{if(!playing&&e.target.closest&&e.target.closest("button"))Sfx.click()});

applySettings();lobby();requestAnimationFrame(frame);
})();
