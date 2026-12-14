// Keyfall app: menu, match flow, typing input, settings and the frame loop.
(()=>{
"use strict";
const $=s=>document.querySelector(s),input=$("#in"),{el}=Board;
const store={get(k){try{return localStorage.getItem(k)}catch{return null}},set(k,v){try{localStorage.setItem(k,v)}catch{}}};
const load=(k,d)=>{try{const v=JSON.parse(store.get(k));return v==null?d:v}catch{return d}};
const TEAL=[77,242,196],CORAL=[255,106,128],SUN=[255,200,107],TIDE=[108,196,255],VIOLET=[187,156,255];
const KIND_COLOR={shield:TIDE,small:TEAL,big:SUN,dig:CORAL,steal:VIOLET};
const MODES=[["1v1","1v1","Head to head","g-1v1"],["2v2","2v2","Two against two","g-2v2"],["royale","Battle royale","3 to 16 players, one survives","g-royale"],["custom","Custom","Pick both team sizes","g-2v2"],["boss","Boss","Your team against one huge bot","g-royale"],["survival","Survival","Endless waves, last as long as you can","g-royale"],["daily","Daily","The same match for everyone today","g-1v1"],["ranked","Ranked","Queue against real players","g-1v1"]];
const TIERS=[["Shell",0],["Reef",900],["Tide",1100],["Current",1300],["Abyss",1550],["Leviathan",1800]];
const tierOf=r=>TIERS.filter(t=>r>=t[1]).pop()[0];
const PRESETS=[["Easy",25],["Normal",45],["Hard",70],["Expert",100],["Insane",160]];
const TEAMC=["var(--lagoon)","var(--coral)"],NAMES=Object.fromEntries(MODES.map(m=>[m[0],m[1]]));
const fill=r=>r.style.setProperty("--fill",((r.value-r.min)/(r.max-r.min)*100)+"%");

/* ---------- settings ---------- */
const settings=Object.assign({sound:true,vol:70,amb:true,q:matchMedia("(pointer: coarse)").matches?2:3,fx:2,shake:true,calm:matchMedia("(prefers-reduced-motion: reduce)").matches},load("kf-settings",{}));
Sea.radius=6.5;Sea.init($("#sea"));FX.init($("#fx"));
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
let ta=3,tb=3,shared=false,letters=false,handicap=false,avgWpm=+load("kf-wpm",45)||45,mods={rise:false,dark:false,decay:false},daily=null,ranked=null,queue=null,rankedOnline=false,startSent=false,gmode="water",gdata=null,elo=Object.assign({r:800,games:0},load("kf-elo",{}));
let saved=load("kf-ghost",null),ys=null,fs=null,juice=null,lv=[0,0],ag=[0,0];
let beat=0,tickAt=-1,shownCount=-1,lastTyped="",last=performance.now();
{const s=load("kf-setup",null);if(s&&NAMES[s.mode]&&Array.isArray(s.wpms)){mode=s.mode;wpms=Array.from({length:16},(_,i)=>+s.wpms[i]||45);$("#size").value=s.size;$("#all").value=s.all;ta=s.ta||3;tb=s.tb||3;shared=!!s.shared;letters=!!s.letters;handicap=!!s.handicap;Object.assign(mods,s.mods)}}
$("#allr").value=$("#all").value;fill($("#allr"));
$("#nick").value=store.get("kf-nick")||"";$("#list").value=store.get("kf-words")||"";

const bossy=()=>mode==="boss"||mode==="survival";
const code=()=>mode==="custom"?ta*100+tb:bossy()?ta:+$("#size").value;
const size=()=>KF.sizeOf(mode,code());
const send=m=>{if(ws&&ws.readyState===1)ws.send(JSON.stringify(m))};
const isHost=()=>!online||(room&&room.host);
const clampWpm=v=>Math.max(10,Math.min(250,v|0||45));
const note=s=>{$("#notice").textContent=s||""};
function changed(){
  store.set("kf-setup",JSON.stringify({mode,wpms,size:$("#size").value,all:$("#all").value,ta,tb,shared,letters,handicap,mods}));
  if(online&&room&&room.host)send({t:"set",mode,size:code(),wpms,shared,letters,handicap,mods});
  lobby();
}

/* ---------- menu ---------- */
function lobby(){
  const inRoom=online&&room,host=isHost(),dis=inRoom&&!host;
  $("#where").hidden=!window.KF_SERVER&&!window.KF_SUPABASE_CONFIG;
  $("#solo").setAttribute("aria-pressed",!online);$("#online").setAttribute("aria-pressed",online);
  const queueOk=!!window.KF_SUPABASE_CONFIG&&!window.KF_SERVER;
  if(mode==="ranked"&&!(online&&queueOk)||mode==="daily"&&online)mode="1v1";
  $("#join").hidden=!online||!!room;
  $("#room").textContent=inRoom?`Room ${room.code}. Friends join with this code.${host?"":" Waiting for the host to start."}`:"";
  $("#modes").replaceChildren(...MODES.filter(m=>(m[0]!=="ranked"||(online&&queueOk))&&(m[0]!=="daily"||!online)).map(([k,name,desc,glyph])=>{
    const b=el("button","mode");b.type="button";b.disabled=dis;b.setAttribute("aria-pressed",mode===k);
    b.append(Board.sym(glyph,"glyph"),el("b",undefined,name),el("span",undefined,desc));
    b.onclick=()=>{mode=k;changed()};return b;
  }));
  const rk=mode==="ranked";
  $("#code").parentElement.hidden=$("#joinbtn").hidden=rk;
  const teamy=mode==="2v2"||mode==="custom"||bossy(),dl=mode==="daily";
  $("#sizebox").hidden=mode!=="royale";$("#teambox").hidden=mode!=="custom"&&mode!=="boss";
  $("#vs").hidden=$("#tbl").hidden=bossy();
  $("#sharebox").hidden=!(mode==="2v2"||mode==="custom"&&(ta>1||tb>1)||bossy()&&ta>1);
  $("#dailybox").hidden=!dl;$("#modsbox").hidden=rk||dl;
  if(dl){const d=dailyInfo();$("#dailyrules").textContent=d.text;$("#dnick").value=store.get("kf-nick")||$("#dnick").value}
  for(const k of ["rise","dark","decay"]){$("#m-"+k).checked=mods[k];$("#m-"+k).disabled=dis}
  $("#handicapbox").hidden=rk||dl||bossy();$("#handicap").checked=handicap;$("#handicap").disabled=dis;
  $("#handinote").textContent=`Your speed counts as ${avgWpm} wpm, from your recent matches.`;
  document.querySelector(".speed").hidden=$("#presets").hidden=rk||dl;
  $("#rankbox").replaceChildren();
  if(rk)$("#rankbox").append(el("span",undefined,`${tierOf(elo.r)}, rating ${elo.r}`),el("small",undefined,`${elo.games} ranked ${elo.games===1?"game":"games"}. You are matched with the closest rating in the queue, and the search widens the longer you wait.`));
  $("#ta").value=ta;$("#tb").value=tb;$("#shared").checked=shared;$("#letters").checked=letters;
  $("#letters").disabled=$("#ta").disabled=$("#tb").disabled=$("#shared").disabled=$("#size").disabled=$("#all").disabled=$("#allr").disabled=dis;
  $("#presets").replaceChildren(...PRESETS.map(([name,v])=>{
    const b=el("button");b.type="button";b.disabled=dis;b.append(name,el("i",undefined,String(v)));
    b.setAttribute("aria-pressed",wpms.slice(1,size()).every(w=>w===v));
    b.onclick=()=>{wpms=Array(16).fill(v);$("#all").value=v;$("#allr").value=v;fill($("#allr"));changed()};return b;
  }));
  $("#ghostbox").hidden=online||mode!=="1v1"||!saved;
  const ghost=!$("#ghostbox").hidden&&$("#ghost").checked;
  const edges=handicap&&!rk&&!dl&&!bossy()&&!ghost?(inRoom?room.edges:KF.edgesFor(Array.from({length:size()},(_,i)=>({team:KF.teamOf(mode,i,code()),speed:i===0&&!online?avgWpm:wpms[i]})))):null;
  const edgeTag=i=>edges&&edges[i]>1?el("small","edge",`Edge x${edges[i].toFixed(1)}`):el("span");
  $("#slots").replaceChildren(...Array.from({length:rk||dl?0:size()},(_,i)=>{
    const row=el("div","slot"),dot=el("i","dot");
    const person=inRoom?room.slots[i]:null,mine=inRoom?i===room.you:!online&&i===0;
    dot.style.setProperty("--c",teamy?TEAMC[KF.teamOf(mode,i,code())]:mine?"var(--lagoon)":"var(--mist)");
    row.append(dot);
    if(mine||person||ghost){
      row.classList.add("person");
      row.append(el("span",mine?"nm you":"nm",mine?(inRoom?person+" (you)":"You"):person||"Your ghost"),edgeTag(i));
      return row;
    }
    const rg=el("input"),out=el("output",undefined,wpms[i]+" wpm");
    rg.type="range";rg.min=10;rg.max=250;rg.step=5;rg.value=wpms[i];rg.disabled=dis;rg.setAttribute("aria-label",`${bossy()&&i===size()-1?(mode==="survival"?"Waves":"Boss"):"Bot "+(i+1)} words per minute`);fill(rg);
    rg.oninput=()=>{wpms[i]=clampWpm(+rg.value);out.textContent=wpms[i]+" wpm";fill(rg)};
    rg.onchange=changed;
    row.append(el("span","nm",bossy()&&i===size()-1?(mode==="survival"?"Waves":"Boss"):"Bot "+(i+1)),rg,out,edgeTag(i));
    if(inRoom){const b=el("button","sit","Sit");b.type="button";b.onclick=()=>send({t:"sit",slot:i});row.append(b)}
    return row;
  }));
  $("#go").hidden=online&&!rk&&!(room&&room.host);
  $("#go").textContent=rk?(queue?"Cancel search":"Find match"):"Play";
  $("#lettersbox").hidden=rk||dl;
  const n=KF.cleanList($("#list").value).length;
  $("#listnote").textContent=letters?"Letters only is on, so your word list is not used.":!n?"Using the built-in words.":n>=12?`Using your ${n} words.`:`${n} usable words. Add at least ${12-n} more.`;
}
function show(game,end){
  playing=game;$("#game").hidden=!game;$("#lobby").hidden=game||!!end;$("#end").hidden=!end;
  document.body.classList.toggle("menu",!game);document.body.classList.toggle("play",game);
  Sea.setMood(game?1:0);
  if(!game){$("#clock").textContent="";input.blur();Sea.tank(0,null);Sea.tank(1,null);Sea.setDanger(0);$("#count").textContent="";if(!end)lobby()}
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
  note("");
  juice=Juice.create({
    me:()=>me,foe:foeIdx,ally:i=>view.players[i].team===view.players[me].team,rect:rectOf,shake,
    side:i=>i===me?ys:i===foeIdx()?fs:null,
    surface:i=>{const r=rectOf(i),k=i===me?0:1;return r.bottom-1.5-lv[k]*(r.height-3)},
    bump:(i,a)=>{const k=i===me?0:i===foeIdx()?1:-1;if(k>=0)ag[k]=Math.min(1.5,ag[k]+a)}
  });
  $("#modeline").textContent=daily?`Daily challenge, ${daily.label}`:rankedOnline&&ranked?`Ranked, against ${ranked.name} (${ranked.opp})`:NAMES[mode]+(mode==="royale"?` · ${size()} players`:mode==="custom"?` · ${ta} v ${tb}`:"")+(mode==="boss"?` · ${ta} vs the boss`:mode==="survival"?` · ${ta} on the team`:"")+(handicap&&!bossy()&&!daily?" · Handicap":"")+(letters&&!rankedOnline?" · Letters":"")+(online&&room?` · Room ${room.code}`:"");
  show(true);input.focus({preventScroll:true});
}
function startLocal(){
  if(playing)return;
  const ghost=mode==="1v1"&&$("#ghost").checked&&saved,info=mode==="daily"?dailyInfo():null,last=size()-1;
  const ed=handicap&&!bossy()&&!info&&!ghost?KF.edgesFor(Array.from({length:size()},(_,i)=>({team:KF.teamOf(mode,i,code()),speed:i?wpms[i]:avgWpm}))):null;
  const roster=Array.from({length:size()},(_,i)=>({edge:ed?ed[i]:1,name:i?(ghost?"Ghost":bossy()&&i===last?(mode==="survival"?"Wave 1":"Boss"):"Bot "+(i+1)):"You",team:KF.teamOf(mode,i,code()),wpm:i&&!ghost?(info?info.wpm:wpms[i]):0,ghost:i&&ghost?saved.events:null,boss:bossy()&&i===last}));
  ranked=null;daily=info;
  local=KF.createGame(roster,info?"":$("#list").value,info?{seed:info.seed,mods:info.mods,letters:info.letters}:{sharedBank:shared,letters,mods,waves:mode==="survival"});me=0;count=3;view=local.view(0);begin();sync();
}
function rate(won){
  const exp=1/(1+Math.pow(10,(ranked.opp-elo.r)/400)),k=elo.games<10?48:28,before=elo.r;
  elo.r=Math.max(100,elo.r+Math.round(k*((won?1:0)-exp)));elo.games++;store.set("kf-elo",JSON.stringify(elo));ranked=null;
  reportRating();
  return {d:elo.r-before,r:elo.r,tier:tierOf(elo.r),from:tierOf(before)};
}
function quit(){
  if(replay){stopReplay();return}
  let lost="";
  if(ranked&&rankedOnline){const r=rate(false);lost=` Ranked loss: ${r.d} rating, now ${r.r}.`}
  if(online&&ws){send({t:"quit"});ws.onclose=null;ws.close();ws=null;room=null}
  rankedOnline=false;local=null;view=null;show(false);note("You left the match."+lost);
}
const clockText=t=>Math.floor(t/60)+":"+String(Math.floor(t%60)).padStart(2,"0");
function finish(){
  const p=view.players[me],mins=Math.max(view.time,1)/60,won=view.winner===p.team;
  const wpm=Math.round(p.chars/5/mins),acc=p.keys?Math.round(100*(1-p.errs/p.keys)):100;
  const title=mode==="survival"?`Wave ${view.wave}`:won?(bossy()?"Boss defeated":view.players.length===4&&mode==="2v2"?"Your team wins":"You win"):bossy()?"The boss wins":mode==="royale"&&p.place?`Out in place ${p.place}`:"You lose";
  juice.end(won);
  lastMeta={at:Date.now(),mode:rankedOnline?"Ranked":NAMES[mode],won,time:view.time,note:mode==="survival"?`wave ${view.wave}`:undefined};
  const dinfo=daily;daily=null;
  lastReplay=null;$("#watch").hidden=true;$("#share").hidden=true;
  if(local)keepReplay(local.replay());
  const rk=ranked?rate(won):null;
  gdata=view.hist&&view.hist.length>1?{hist:view.hist,n:view.players.length,teams:view.players.map(q=>q.team),me,foe:foeIdx()}:null;
  gmode="water";document.querySelector(".graph").hidden=!gdata;graph();
  const rl=$("#rankline");rl.hidden=!rk;
  if(mode==="survival"){
    const b=load("kf-survival",null),better=!b||view.wave>b.wave||(view.wave===b.wave&&view.time>b.time);
    if(better)store.set("kf-survival",JSON.stringify({wave:view.wave,time:view.time}));
    rl.hidden=false;rl.textContent=!b?`Wave ${view.wave}, your first run`:better?`New best: wave ${view.wave}, up from wave ${b.wave}`:`Your best is wave ${b.wave}`;
  }
  if(!dinfo&&!letters&&view.time>=20&&p.keys>=40){avgWpm=Math.round(avgWpm*.7+wpm*.3);store.set("kf-wpm",String(avgWpm))}
  if(rk)rl.replaceChildren("Rating ",el("b",undefined,String(rk.r))," ",el("span",rk.d>=0?"up":"down",(rk.d>=0?"+":"")+rk.d),` · ${rk.tier}`+(rk.tier!==rk.from?(rk.d>0?", promoted":", demoted"):""));
  if(local&&mode==="1v1"&&view.time>=15){
    const log=local.players[0].log,score=p.sent/mins;
    if(log.some(e=>e.word)&&(!saved||score>saved.score)){saved={score,events:log};store.set("kf-ghost",JSON.stringify(saved))}
  }
  const t=$("#title");t.textContent=title;t.className="end-title "+(mode==="survival"?"":won?"win":"lose");
  $("#end-mode").textContent=(rankedOnline?"Ranked":dinfo?"Daily, "+dinfo.label:NAMES[mode])+" · "+clockText(view.time);
  $("#sub").textContent=`${wpm} wpm, ${acc}% accuracy, ${p.sent} lines sent, best combo ${p.best}`;
  $("#stats").replaceChildren(...[["Speed",wpm+" wpm"],["Accuracy",acc+"%"],["Lines sent",p.sent],["Best combo",p.best],["Time",clockText(view.time)]].map(([k,v])=>{
    const d=el("div");d.append(el("dt",undefined,k),el("dd",undefined,String(v)));return d;
  }));
  const order=view.players.slice().sort((x,y)=>(x.place||0)-(y.place||0));
  $("#board").replaceChildren(...order.map((q,i)=>{
    const li=el("li",q.i===me?"me":"");
    li.append(el("span","rk",String(i+1)),el("span","nm",q.i===me?"You":q.name),el("span","sp",Math.round(q.chars/5/mins)+" wpm"),el("span","st",q.boss?(mode==="survival"?"Wave "+view.wave:q.dead?"Defeated":"Boss"):q.team===p.team&&view.players.length>2&&q.i!==me?"Ally":q.dead?"Knocked out":"Survived"));
    return li;
  }));
  $("#board").hidden=view.players.length<=2&&!dinfo;
  if(dinfo)doDaily(dinfo,won,view.time);
  const fresh=online&&!rankedOnline;
  $("#again").hidden=online&&(rankedOnline||!(room&&room.host));
  if(rankedOnline){
    // stay connected a moment longer so the replay the host sends after the result can arrive
    const w=ws;rankedOnline=false;
    setTimeout(()=>{if(w&&ws===w&&!playing){w.onclose=null;w.close();ws=null;room=null}},2500);
  }
  local=null;show(false,true);
}

/* ---------- daily challenge ---------- */
const dayNum=()=>Math.floor(Date.now()/864e5);
function dailyInfo(){
  const day=dayNum(),h=Math.imul(day^0x9e3779b9,2654435761)>>>0;
  const d={day,seed:h,wpm:45+(h%7)*10,mods:{rise:!!(h>>>3&1),dark:!!(h>>>4&1),decay:!!(h>>>5&1)},letters:(h>>>6&3)===0};
  const bits=[d.letters&&"letters only",d.mods.rise&&"rising tide",d.mods.dark&&"blackouts",d.mods.decay&&"leaky banks"].filter(Boolean);
  d.text=`Today: a ${d.wpm} wpm bot${bits.length?", "+bits.join(", "):", no modifiers"}. Win faster to rank higher, or last longer if you lose.`;
  d.label=new Date(day*864e5).toLocaleDateString([],{month:"short",day:"numeric",timeZone:"UTC"});
  return d;
}
const sbHeaders=()=>({apikey:window.KF_SUPABASE_CONFIG.key});
async function dailyRows(day){
  const c=window.KF_SUPABASE_CONFIG,r=await fetch(`${c.url}/rest/v1/daily_scores?day=eq.${day}&select=name,won,time,score&order=score.desc&limit=300`,{headers:sbHeaders()});
  if(!r.ok)throw new Error("board");return r.json();
}
async function postDaily(row){
  const c=window.KF_SUPABASE_CONFIG,r=await fetch(`${c.url}/rest/v1/daily_scores`,{method:"POST",headers:{...sbHeaders(),"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify(row)});
  if(!r.ok)throw new Error("post");
}
function fillBoard(ul,rows,name){
  const seen=new Set(),best=[];
  for(const r of rows){const k=String(r.name).toLowerCase();if(!seen.has(k)){seen.add(k);best.push(r)}}
  ul.replaceChildren(...(best.length?best.slice(0,12).map((r,i)=>{
    const li=el("li",r.name===name?"me":"");
    li.append(el("span","rk",String(i+1)),el("span","nm",String(r.name)),el("span","sp",clockText(r.time)),el("span","st",r.won?"Won":"Lost"));
    return li;
  }):[el("li","empty","No scores yet today.")]));
  return best;
}
async function doDaily(info,won,time){
  const name=tagged((($("#dnick").value||"").trim()||"Player").slice(0,14)).slice(0,24),score=won?Math.max(1,10000-time):Math.min(time,3600);
  store.set("kf-nick",$("#dnick").value);
  const old=load("kf-daily",null);
  if(!old||old.day!==info.day||score>old.score)store.set("kf-daily",JSON.stringify({day:info.day,score,won,time}));
  const rl=$("#rankline"),bd=$("#board"),line=won?`Daily won in ${clockText(time)}`:`Daily lost after ${clockText(time)}`;
  rl.hidden=false;rl.textContent=line;
  if(!window.KF_SUPABASE_CONFIG){bd.hidden=true;return}
  bd.replaceChildren(el("li","empty","Sending your score…"));
  try{
    await postDaily({day:info.day,name,won,time:+time.toFixed(1),score:+score.toFixed(1)});
    const best=fillBoard(bd,await dailyRows(info.day),name),at=best.findIndex(r=>r.name===name);
    if(at>=0)rl.textContent=`${line}, rank ${at+1} of ${best.length} today`;
  }catch{bd.replaceChildren(el("li","empty","Could not reach the leaderboard. Your result is saved on this device."))}
}
$("#dnick").oninput=()=>store.set("kf-nick",$("#dnick").value);
$("#dboard").onclick=async()=>{
  const d=dailyInfo(),ul=$("#dlist");
  $("#dlg-dailyrules").textContent=d.text;$("#dnote").textContent="";ul.replaceChildren(el("li","empty","Loading…"));$("#dlg-daily").showModal();
  if(!window.KF_SUPABASE_CONFIG){ul.replaceChildren();$("#dnote").textContent="The leaderboard needs the online connection.";return}
  try{fillBoard(ul,await dailyRows(d.day),($("#dnick").value||"").trim())}catch{ul.replaceChildren();$("#dnote").textContent="Could not reach the leaderboard."}
};

/* ---------- replay links ---------- */
async function pipe(stream,bytes,cap){
  const w=stream.writable.getWriter();w.write(bytes).catch(()=>{});w.close().catch(()=>{});
  const rd=stream.readable.getReader(),parts=[];let n=0;
  for(;;){const {done,value}=await rd.read();if(done)break;n+=value.length;if(cap&&n>cap){rd.cancel();throw new Error("too big")}parts.push(value)}
  const out=new Uint8Array(n);let o=0;for(const x of parts){out.set(x,o);o+=x.length}return out;
}
const toB64=u=>{let s="";for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192));return btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"")};
const fromB64=t=>Uint8Array.from(atob(t.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
async function replayLink(d){
  const z=await pipe(new CompressionStream("gzip"),new TextEncoder().encode(JSON.stringify(d)));
  return location.href.split("#")[0]+"#r="+toB64(z);
}
async function openLink(hash){
  try{
    if(hash.length>120000)throw 0;
    const d=JSON.parse(new TextDecoder().decode(await pipe(new DecompressionStream("gzip"),fromB64(hash),3e6)));
    if(!validReplay(d))throw 0;
    history.replaceState(null,"",location.pathname+location.search);
    watchReplay(d,"link");
  }catch{note("That replay link is damaged or incomplete.")}
}
async function copyLink(d,btn){
  const old=btn.textContent;
  const say=t=>{btn.textContent=t;setTimeout(()=>{btn.textContent=old},2200)};
  try{
    const url=await replayLink(d);
    if(url.length>30000)return say("Too long, save the file");
    await navigator.clipboard.writeText(url);say("Link copied");
  }catch{say("Could not copy")}
}

/* ---------- crews and the ladder ---------- */
const crewOf=()=>{const c=(store.get("kf-crew")||"").toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,4);return c.length>=2?c:""};
const tagged=n=>{const c=crewOf();return c?`[${c}] ${n}`:n};
for(const id of ["#crew","#dcrew"]){
  $(id).value=store.get("kf-crew")||"";
  $(id).oninput=()=>{const v=$(id).value.toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,4);$(id).value=v;store.set("kf-crew",v);for(const o of ["#crew","#dcrew"])if(o!==id)$(o).value=v};
}
// the player is known to the ladder only by a hash of a secret kept in this browser
const pid=(()=>{let v=store.get("kf-pid");if(!v||v.length<16){v=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("");store.set("kf-pid",v)}return v})();
const ladderKey=async()=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(pid))),b=>b.toString(16).padStart(2,"0")).join("");
const ladderName=()=>((store.get("kf-nick")||"").trim()||"Player").slice(0,16);
const ladderOn=()=>!!window.KF_SUPABASE_CONFIG&&!window.KF_SERVER&&!!(window.crypto&&crypto.subtle);
async function reportRating(){
  if(!ladderOn()||!elo.games)return;
  try{
    const c=window.KF_SUPABASE_CONFIG;
    await fetch(`${c.url}/rest/v1/rpc/report_rating`,{method:"POST",headers:{...sbHeaders(),"Content-Type":"application/json"},body:JSON.stringify({p_key:await ladderKey(),p_name:ladderName(),p_crew:crewOf(),p_rating:elo.r,p_games:elo.games})});
  }catch{}
}
let ladderRows=[],lmode="players";
function drawLadder(){
  const ul=$("#llist"),myCrew=crewOf(),me=ladderName();
  $("#lp").setAttribute("aria-pressed",lmode==="players");$("#lc").setAttribute("aria-pressed",lmode==="crews");
  const row=(i,name,val,tag,mine)=>{const li=el("li",mine?"me":"");li.append(el("span","rk",String(i+1)),el("span","nm",name),el("span","sp",String(val)),el("span","st",tag));return li};
  if(lmode==="players"){
    ul.replaceChildren(...(ladderRows.length?ladderRows.slice(0,25).map((r,i)=>row(i,(r.crew?`[${r.crew}] `:"")+r.name,r.rating,tierOf(r.rating),r.name===me&&r.crew===myCrew)):[el("li","empty","Nobody is on the ladder yet. Win a ranked match to get on it.")]));
    return;
  }
  const crews=new Map();
  for(const r of ladderRows)if(r.crew){if(!crews.has(r.crew))crews.set(r.crew,[]);crews.get(r.crew).push(r.rating)}
  const list=[...crews].map(([tag,rs])=>({tag,n:rs.length,total:rs.sort((a,b)=>b-a).slice(0,5).reduce((a,b)=>a+b,0)})).sort((a,b)=>b.total-a.total);
  ul.replaceChildren(...(list.length?list.slice(0,25).map((c,i)=>row(i,`[${c.tag}]`,c.total,`${c.n} ${c.n===1?"player":"players"}`,c.tag===myCrew)):[el("li","empty","No crews yet. Add a crew tag next to your name and play ranked.")]));
}
async function showLadder(){
  $("#lnote").textContent="";$("#llist").replaceChildren(el("li","empty","Loading…"));$("#dlg-ladder").showModal();
  await reportRating();
  try{
    const c=window.KF_SUPABASE_CONFIG,r=await fetch(`${c.url}/rest/v1/ladder?select=name,crew,rating,games&games=gt.0&order=rating.desc&limit=300`,{headers:sbHeaders()});
    if(!r.ok)throw 0;ladderRows=await r.json();drawLadder();
  }catch{$("#llist").replaceChildren();$("#lnote").textContent="Could not reach the ladder."}
}
$("#open-ladder").hidden=!ladderOn();
$("#open-ladder").onclick=showLadder;
$("#lp").onclick=()=>{lmode="players";drawLadder()};$("#lc").onclick=()=>{lmode="crews";drawLadder()};

/* ---------- rule presets ---------- */
let presets=load("kf-presets",[]);if(!Array.isArray(presets))presets=[];
const RULE_MODES=["1v1","2v2","royale","custom","boss","survival"];
const rulesNow=name=>({n:name,mode,ta,tb,size:+$("#size").value||8,shared,letters,handicap,mods:{...mods},wpms:wpms.slice(0,16),words:$("#list").value.slice(0,3000)});
function cleanRules(r){
  if(!r||typeof r!=="object"||!RULE_MODES.includes(r.mode))return null;
  const n=(v,lo,hi,d)=>{v=+v;return Number.isFinite(v)?Math.max(lo,Math.min(hi,Math.round(v))):d},m=r.mods&&typeof r.mods==="object"?r.mods:{};
  return {n:String(r.n||"Shared rules").slice(0,30),mode:r.mode,ta:n(r.ta,1,8,3),tb:n(r.tb,1,8,3),size:n(r.size,3,16,8),shared:!!r.shared,letters:!!r.letters,handicap:!!r.handicap,
    mods:{rise:!!m.rise,dark:!!m.dark,decay:!!m.decay},wpms:Array.from({length:16},(_,i)=>n(Array.isArray(r.wpms)?r.wpms[i]:45,10,250,45)),words:typeof r.words==="string"?r.words.slice(0,3000):""};
}
function applyRules(r){
  mode=r.mode;ta=r.ta;tb=r.tb;$("#size").value=r.size;shared=r.shared;letters=r.letters;handicap=r.handicap;Object.assign(mods,r.mods);wpms=r.wpms.slice();
  $("#list").value=r.words;store.set("kf-words",r.words);
  $("#all").value=$("#allr").value=wpms[1];fill($("#allr"));changed();
}
function listPresets(){
  const b=(t,f)=>{const x=el("button",undefined,t);x.type="button";x.onclick=f;return x};
  $("#plist").replaceChildren(...(presets.length?presets.map((r,i)=>{
    const li=el("li","rep"),extra=[r.letters&&"letters",r.handicap&&"handicap",Object.values(r.mods).some(Boolean)&&"modifiers"].filter(Boolean);
    li.append(el("span","rn",r.n),el("span","rd",[NAMES[r.mode],...extra].join(", ")),
      b("Use",()=>{if(!isHost()){$("#pnote").textContent="Only the host can change the rules in a room.";return}$("#dlg-presets").close();applyRules(r);note(`Loaded "${r.n}". Press Play.`)}),
      b("Copy link",e=>copyRules(r,e.currentTarget)),
      b("Delete",()=>{presets.splice(i,1);store.set("kf-presets",JSON.stringify(presets));listPresets()}));
    return li;
  }):[el("li","empty","No saved rules yet. Set up a match, then save it here.")]));
}
$("#psave").onclick=()=>{
  if(!RULE_MODES.includes(mode)){$("#pnote").textContent="Pick one of the regular modes first. Ranked and Daily have fixed rules.";return}
  $("#pnote").textContent="";
  presets.unshift(rulesNow($("#pname").value.trim().slice(0,30)||`${NAMES[mode]} rules`));presets=presets.slice(0,12);
  store.set("kf-presets",JSON.stringify(presets));$("#pname").value="";listPresets();
};
$("#open-presets").onclick=()=>{$("#pnote").textContent="";listPresets();$("#dlg-presets").showModal()};
async function copyRules(r,btn){
  const old=btn.textContent,say=t=>{btn.textContent=t;setTimeout(()=>{btn.textContent=old},2200)};
  try{
    const z=await pipe(new CompressionStream("gzip"),new TextEncoder().encode(JSON.stringify(r)));
    await navigator.clipboard.writeText(location.href.split("#")[0]+"#p="+toB64(z));say("Link copied");
  }catch{say("Could not copy")}
}
async function openRules(hash){
  try{
    const r=cleanRules(JSON.parse(new TextDecoder().decode(await pipe(new DecompressionStream("gzip"),fromB64(hash),2e5))));
    if(!r)throw 0;
    history.replaceState(null,"",location.pathname+location.search);
    online=false;applyRules(r);note(`Loaded "${r.n}" from the link. Press Play.`);
  }catch{note("That rules link is damaged or incomplete.")}
}

/* ---------- replays ---------- */
let replay=null,lastReplay=null,lastMeta=null,replays=load("kf-replays",[]);
if(!Array.isArray(replays))replays=[];
const when=t=>new Date(t).toLocaleString([],{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
function saveReplays(){
  // storage is small, so the oldest replays are dropped until the rest fit
  const list=replays.slice();
  for(;;){
    try{localStorage.setItem("kf-replays",JSON.stringify(list));return}catch{if(list.length<=1)return;list.pop()}
  }
}
function keepReplay(data){
  data.me=me;data.meta=lastMeta;lastReplay=data;
  replays.unshift(data);replays=replays.slice(0,8);saveReplays();
  $("#watch").hidden=false;$("#share").hidden=!navigator.clipboard;
}
function validReplay(d){
  const ok=n=>Number.isInteger(n);
  return d&&d.v===1&&ok(d.seed)&&ok(d.steps)&&d.steps>=0&&d.steps<=60000&&ok(d.me)&&Array.isArray(d.roster)&&d.roster.length>=2&&d.roster.length<=16&&d.me>=0&&d.me<d.roster.length
    &&d.roster.every(r=>r&&typeof r.name==="string"&&ok(r.team)&&typeof r.wpm==="number"&&(r.ghost==null||Array.isArray(r.ghost)))
    &&typeof d.words==="string"&&(d.meta==null||(typeof d.meta==="object"&&(d.meta.mode==null||typeof d.meta.mode==="string")))&&d.opts&&typeof d.opts==="object"&&Array.isArray(d.events)&&d.events.length<=60000
    &&d.events.every(e=>Array.isArray(e)&&ok(e[0])&&e[1]>=0&&e[1]<=3&&ok(e[1])&&ok(e[2])&&e[2]>=0&&e[2]<d.roster.length);
}
function listReplays(){
  $("#rlist").replaceChildren(...(replays.length?replays.map((d,idx)=>{
    const m=d.meta||{},li=el("li","rep"),b=(label,fn)=>{const x=el("button",undefined,label);x.type="button";x.onclick=fn;return x};
    li.append(el("span","rn",`${m.mode||"Match"}${d.opts&&d.opts.letters?", letters":""}, ${m.note||(m.won?"win":"loss")}`),el("span","rd",`${clockText(d.time)}${m.at?" · "+when(m.at):""}`),
      b("Watch",()=>{$("#dlg-replays").close();watchReplay(d,"menu")}),b("Copy link",e=>copyLink(d,e.currentTarget)),b("Save file",()=>download(d)),
      b("Delete",()=>{replays.splice(idx,1);saveReplays();listReplays()}));
    return li;
  }):[el("li","empty","No replays yet. Finish a match and it will show up here.")]));
}
function download(d){
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(d)],{type:"application/json"}));
  a.download=`keyfall-replay-${(d.meta&&d.meta.at)||Date.now()}.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
$("#rimport").onchange=async e=>{
  const f=e.target.files[0];e.target.value="";if(!f)return;
  try{
    const d=JSON.parse(await f.text());
    if(!validReplay(d))throw 0;
    replays.unshift(d);replays=replays.slice(0,8);saveReplays();listReplays();$("#rnote").textContent="Replay added.";
  }catch{$("#rnote").textContent="That file is not a Keyfall replay."}
};
function watchReplay(data,from){
  if(playing)return;
  replay={data,speed:1,paused:false,acc:0,from,done:false};
  local=KF.replayOf(data);me=data.me;count=0;view=local.view(me);
  begin();
  input.blur();input.disabled=true;input.hidden=true;
  $("#rbar").hidden=false;$("#mode").hidden=true;$("#quit").textContent="Exit replay";
  $("#modeline").textContent="Replay, "+((data.meta&&data.meta.mode)||"match")+(data.opts&&data.opts.letters?", letters":"");
  $("#rseek").max=data.steps;$("#rseek").value=0;$("#rp").textContent="Pause";$("#rs").textContent="1x";
  sync();
}
function stopReplay(){
  const from=replay.from;replay=null;local=null;view=null;
  input.hidden=false;input.disabled=false;$("#rbar").hidden=true;$("#mode").hidden=false;$("#quit").textContent="Leave";
  show(false,from==="end");
}
function seekReplay(n){
  const r=replay;if(!r)return;
  if(n<local.steps)local=KF.replayOf(r.data);
  local.seek(n);local.fx.length=0;r.acc=0;r.done=false;
  $("#rp").textContent=r.paused?"Play":"Pause";
  input.value=local.players[me].typed;view=local.view(me);sync();
}
function stepReplay(dt){
  const r=replay,total=r.data.steps;
  if(!r.paused&&!local.over){
    r.acc+=dt*r.speed;const n=Math.floor(r.acc/KF.STEP);
    if(n>0){r.acc-=n*KF.STEP;local.seek(Math.min(total,local.steps+n))}
  }
  input.value=local.players[me].typed;
  view=local.view(me);sync();juice.run(local.fx.splice(0));
  $("#rseek").value=local.steps;$("#rt").textContent=clockText(local.time)+" / "+clockText(r.data.time);
  if((local.over||local.steps>=total)&&!r.done){r.done=true;r.paused=true;$("#rp").textContent="Replay from start";juice.end(view.winner===view.players[me].team)}
}
$("#rp").onclick=()=>{
  const r=replay;if(!r)return;
  if(r.done){seekReplay(0);r.paused=false;$("#rp").textContent="Pause";return}
  r.paused=!r.paused;$("#rp").textContent=r.paused?"Play":"Pause";
};
$("#rs").onclick=()=>{const r=replay;if(!r)return;const S=[.5,1,2,4];r.speed=S[(S.indexOf(r.speed)+1)%S.length];$("#rs").textContent=r.speed+"x"};
$("#rseek").oninput=()=>seekReplay(+$("#rseek").value);
$("#share").onclick=e=>{if(lastReplay)copyLink(lastReplay,e.currentTarget)};
$("#watch").onclick=()=>{if(lastReplay){$("#end").hidden=true;watchReplay(lastReplay,"end")}};
$("#open-replays").onclick=()=>{$("#rnote").textContent="";listReplays();$("#dlg-replays").showModal()};

/* ---------- results graph ---------- */
function graph(){
  const svg=$("#graph");if(!gdata){svg.replaceChildren();return}
  const {hist,n,teams,me:m,foe}=gdata,W=440,H=170,L=30,R=10,T=10,B=20,len=hist.length,NS="http://www.w3.org/2000/svg";
  const val=(t,i)=>gmode==="water"?hist[t][i][0]:gmode==="sent"?hist[t][i][1]:hist[t][i][2]/5/((t+1)/60);
  let max=12;
  if(gmode!=="water"){max=1;for(let t=0;t<len;t++)for(let i=0;i<n;i++)max=Math.max(max,val(t,i));max=Math.ceil(max*1.05)}
  const X=t=>L+(W-L-R)*t/(len-1),Y=v=>T+(H-T-B)*(1-Math.min(v,max)/max);
  const mk=(tag,at,text)=>{const e=document.createElementNS(NS,tag);for(const k in at)e.setAttribute(k,at[k]);if(text!==undefined)e.textContent=text;return e};
  const out=[];
  for(const f of [0,.5,1]){const y=T+(H-T-B)*(1-f);out.push(mk("line",{class:"grid",x1:L,x2:W-R,y1:y,y2:y}),mk("text",{x:L-4,y:y+3,"text-anchor":"end"},String(Math.round(max*f))))}
  out.push(mk("text",{x:L,y:H-5},"0:00"),mk("text",{x:W-R,y:H-5,"text-anchor":"end"},clockText(len)));
  const order=[...Array(n).keys()].sort((a,b)=>(a===m)-(b===m)||(a===foe)-(b===foe));
  for(const i of order){
    const pts=[];for(let t=0;t<len;t++)pts.push(X(t).toFixed(1)+","+Y(val(t,i)).toFixed(1));
    out.push(mk("polyline",{class:i===m?"me":teams[i]===teams[m]?"ally":"foe"+(i===foe?" main":""),points:pts.join(" ")}));
  }
  svg.replaceChildren(...out);
}
for(const b of document.querySelectorAll(".graph .gtabs button"))b.onclick=()=>{
  gmode=b.dataset.g;for(const x of document.querySelectorAll(".graph .gtabs button"))x.setAttribute("aria-pressed",x===b);graph();
};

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
  const c=$("#clock"),sd=view.time>=120&&!view.wave;
  c.classList.toggle("sd",sd);Board.txt(c,(view.wave?`Wave ${view.wave} · `:sd?"Sudden death · ":"")+clockText(view.time));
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
  if(local&&playing&&replay)stepReplay(dt);
  else if(local&&playing){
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
  if(replay)return;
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
const toggleBank=()=>{if(replay)return;if(local){local.bank(me);view=local.view(me);sync()}else send({t:"bank"})};
for(const b of [$("#mode"),$("#quit")])b.onpointerdown=e=>e.preventDefault();
$("#mode").onclick=toggleBank;$("#quit").onclick=quit;
$("#game").addEventListener("pointerdown",e=>{if(!e.target.closest("button"))setTimeout(()=>input.focus({preventScroll:true}))});
addEventListener("keydown",e=>{
  Sfx.unlock();
  if(replay){
    if(e.key==="Escape")stopReplay();
    else if(e.key===" "&&e.target.tagName!=="BUTTON"){e.preventDefault();$("#rp").click()}
    else if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();seekReplay(Math.max(0,Math.min(replay.data.steps,local.steps+(e.key==="ArrowLeft"?-100:100))))}
    return;
  }
  if(playing&&view){
    if(e.key==="Escape")quit();
    else if(e.key==="Tab"&&!e.shiftKey){e.preventDefault();toggleBank()}
    else if(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","[","]"].includes(e.key)){
      e.preventDefault();
      const p=view.players[me],list=view.players.filter(o=>o.team!==p.team&&!o.dead).map(o=>o.i),fwd=["ArrowRight","ArrowDown","]"].includes(e.key);
      if(list.length)pickTarget(list[(list.indexOf(p.target)+(fwd?1:list.length-1))%list.length]);
    }else if(/^[1-9]$/.test(e.key)){
      // number keys pick the nth enemy, left to right
      e.preventDefault();
      const p=view.players[me],list=view.players.filter(o=>o.team!==p.team&&!o.dead).map(o=>o.i);
      if(list[+e.key-1]!==undefined)pickTarget(list[+e.key-1]);
    }
  }else if(e.key==="Enter"&&!document.querySelector("dialog[open]")&&!["BUTTON","SUMMARY","TEXTAREA","INPUT","SELECT"].includes(e.target.tagName)&&!$("#go").hidden)$("#go").click();
});

/* ---------- online ---------- */
function connect(){
  if(ws){ws.onclose=null;ws.close()}
  note("Connecting…");
  ws=window.KF_SERVER?new WebSocket((location.protocol==="https:"?"wss://":"ws://")+location.host):KFNet(window.KF_SUPABASE_CONFIG);
  ws.onopen=()=>send({t:"join",name:crewOf()?tagged(($("#nick").value||"").trim()||"Player"):$("#nick").value,code:$("#code").value,wpm:avgWpm});
  ws.onmessage=e=>{
    const m=JSON.parse(e.data);
    if(m.t==="err")note(m.msg);
    else if(m.t==="lobby"){if(!room&&!rankedOnline)note("");room=m;
      if(rankedOnline&&m.host&&!startSent&&m.slots.filter(Boolean).length>=2){startSent=true;send({t:"start",words:"",forfeit:true})}mode=m.mode;if(mode==="custom")[ta,tb]=KF.split(m.size);else if(mode!=="boss")$("#size").value=m.size;if(bossy())ta=m.size;shared=!!m.shared;letters=!!m.letters;handicap=!!m.handicap;Object.assign(mods,m.mods);wpms=m.wpms;if(!playing)lobby()}
    else if(m.t==="replay"){if(lastMeta&&!replay)keepReplay(m.data)}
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
function findMatch(){
  if(queue){queue.stop();queue=null;note("Search cancelled.");lobby();return}
  const name=tagged(($("#nick").value||"").trim()||"Player");store.set("kf-nick",$("#nick").value);
  note("Connecting to the queue…");
  queue=KFQueue(window.KF_SUPABASE_CONFIG,{name,rating:elo.r},{
    status:note,
    error:m=>{queue=null;note(m);lobby()},
    match(code,opp,first){
      queue=null;ranked={opp:opp.rating,name:opp.name};rankedOnline=true;startSent=false;
      note(`Found ${opp.name}, rating ${opp.rating}. Joining…`);$("#code").value=code;online=true;lobby();
      // the first to join a room hosts it, so the two players join a moment apart
      setTimeout(connect,first?0:1500);
      setTimeout(()=>{if(rankedOnline&&!playing){note("Your opponent didn't join. Try again.");rankedOnline=false;ranked=null;if(ws){ws.onclose=null;ws.close();ws=null}room=null;lobby()}},15000);
    }
  });
  lobby();
}
$("#solo").onclick=()=>{if(queue){queue.stop();queue=null}online=false;if(ws){ws.onclose=null;ws.close()}room=null;note("");lobby()};
$("#online").onclick=()=>{online=true;note("");lobby()};
$("#joinbtn").onclick=()=>{store.set("kf-nick",$("#nick").value);connect()};

/* ---------- menu controls ---------- */
$("#size").onchange=()=>{$("#size").value=KF.sizeOf("royale",+$("#size").value);changed()};
const setAll=v=>{v=clampWpm(v);$("#all").value=v;$("#allr").value=v;fill($("#allr"));wpms=Array(16).fill(v)};
$("#allr").oninput=()=>{setAll(+$("#allr").value);lobby()};
$("#allr").onchange=changed;
$("#all").onchange=()=>{setAll(+$("#all").value);changed()};
$("#ta").onchange=()=>{ta=Math.max(1,Math.min(8,+$("#ta").value|0||1));changed()};
$("#tb").onchange=()=>{tb=Math.max(1,Math.min(8,+$("#tb").value|0||1));changed()};
$("#shared").onchange=()=>{shared=$("#shared").checked;changed()};
$("#letters").onchange=()=>{letters=$("#letters").checked;changed()};
$("#ghost").onchange=lobby;
$("#handicap").onchange=()=>{handicap=$("#handicap").checked;changed()};
for(const k of ["rise","dark","decay"])$("#m-"+k).onchange=()=>{mods[k]=$("#m-"+k).checked;changed()};
$("#list").oninput=()=>{store.set("kf-words",$("#list").value);lobby()};
$("#go").onclick=()=>{if(mode==="ranked")findMatch();else if(online)send({t:"start",words:$("#list").value});else startLocal()};
$("#again").onclick=()=>{if(online)send({t:"start",words:$("#list").value});else{$("#end").hidden=true;startLocal()}};
$("#tomenu").onclick=()=>{$("#end").hidden=true;$("#lobby").hidden=false;Sea.setMood(0);lobby();scrollTo(0,0)};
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
let downAt=0;
addEventListener("pointerdown",e=>{
  Sfx.unlock();
  const now=performance.now();if(now-downAt<80)return;downAt=now; // an autoclicker must not flood the effects
  Sea.ripple(e.clientX,e.clientY,{amp:playing?.3:.55,color:[.5,.95,.9]});
  if(!playing)FX.ring(e.clientX,e.clientY,[150,240,230],60,.7,true);
});
document.addEventListener("click",e=>{if(!playing&&e.target.closest&&e.target.closest("button"))Sfx.click()});

applySettings();lobby();requestAnimationFrame(frame);
if(location.hash.startsWith("#r="))openLink(location.hash.slice(3));
else if(location.hash.startsWith("#p="))openRules(location.hash.slice(3));
})();
