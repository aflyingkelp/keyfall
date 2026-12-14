// Keyfall rules. The same file runs in the browser (bot games) and on the server (online games).
(function(root){
const W = typeof module!=="undefined" ? require("./words.js") : {WORDS:KF_WORDS,HARD:KF_HARD};
const MAX=12, DELAY=3, BANKMAX=6, WINDOW=.8, COOL=8, LAST=8, STEP=.05;
// letters mode: no letter that starts a command (f w m b s), and digging letters never start a hand word
const DIG="aeioulnrt".split(""), HAND="cdghjkpqvxyz".split(""), ALPHA="abcdefghijklmnopqrstuvwxyz".split("");
const CMDS=["fire","wall","fog","mirror","bomb","swap"];
const KINDS=["shield","small","big"];
const sample=l=>l[Math.random()*l.length|0];
const isCmd=v=>v!==""&&CMDS.some(c=>c.startsWith(v));
const heat=p=>1+Math.min(p.age,20)/20;
const usable=w=>!CMDS.some(c=>w.startsWith(c));

function cleanList(text){
  return [...new Set(String(text||"").toLowerCase().split(/[^a-z]+/))].filter(w=>w.length>=2&&w.length<=20&&usable(w));
}
function makePools(text){
  const words=cleanList(text);
  if(words.length<12){
    const all=W.WORDS.filter(usable);
    return {all,small:all.filter(w=>w.length<=4),shield:all.filter(w=>w.length>=5&&w.length<=7),big:W.HARD.filter(usable)};
  }
  const by=[...words].sort((a,b)=>a.length-b.length),n=Math.floor(by.length/3);
  return {all:words,small:by.slice(0,n),shield:by.slice(n,-n),big:by.slice(-n)};
}

// What a player is visibly typing. Works on the live game and on the copy the server sends.
function watchOf(p){
  if(p.watch!==undefined)return p.watch;
  const v=p.typed;
  if(!v||p.fog>0)return null;
  const list=[];
  if(p.stack.length)list.push(["dig",p.stack[0]]);
  for(const k of KINDS)list.push([k,p.hand[k]]);
  const hit=list.find(([,w])=>w.startsWith(v));
  if(hit)return {kind:hit[0],word:hit[1],n:v.length};
  const cmd=CMDS.find(c=>c.startsWith(v));
  return cmd?{kind:"cmd",word:cmd,n:v.length}:null;
}
function choices(players,i){
  const p=players[i],list=[];
  if(p.stack.length)list.push(["dig",p.stack[0]]);
  for(const k of KINDS)list.push([k,p.hand[k]]);
  const t=players[p.target];
  if(t&&!t.dead){const w=watchOf(t);if(w&&w.kind==="big"&&w.n>=2)list.push(["steal",w.word])}
  return list;
}

// roster: [{name, team, wpm}] where wpm is set for bots only; ghost: recorded events
function createGame(roster,customText,opts){
  opts=opts||{};
  // every random choice comes from one seeded stream, so a match can be replayed from its inputs
  const seed=(opts.seed!=null?opts.seed:Math.random()*4294967296)>>>0;
  let rs=seed;
  const rnd=()=>{rs=(rs+0x6D2B79F5)|0;let t=Math.imul(rs^(rs>>>15),1|rs);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296};
  const sample=l=>l[rnd()*l.length|0];
  const L=!!opts.letters;
  const pools=makePools(L?"":customText);
  const pick=()=>L?sample(DIG):sample(pools.all);
  const roster0=roster.map(r=>({name:r.name,team:r.team,wpm:r.wpm||0,ghost:r.ghost||null,boss:!!r.boss,edge:Math.max(1,Math.min(3,+r.edge||1))}));
  // match modifiers: rise = a new row for everyone every 12s, dark = a blackout every 20s, decay = old banks leak
  const M=Object.assign({rise:false,dark:false,decay:false},opts.mods);
  const rec=[];
  function deal(hot=0){
    if(L){
      const first=[],one=()=>{let c;do{c=sample(HAND)}while(first.includes(c));first.push(c);return c};
      return {shield:one(),small:one(),big:one()+sample(ALPHA)};
    }
    const used=[];
    const take=(list,test=()=>true)=>{
      const fresh=w=>!used.includes(w[0]);
      let c=list.filter(w=>fresh(w)&&test(w));if(!c.length)c=list.filter(fresh);
      const w=sample(c.length?c:list);used.push(w[0]);return w;
    };
    return {shield:take(pools.shield),small:take(pools.small),big:take(pools.big,w=>w.length>=Math.min(14,8+hot*2))};
  }
  const players=roster.map((r,i)=>({i,name:r.name,team:r.team,wpm:r.wpm||0,ghost:r.ghost||null,bot:!!(r.wpm||r.ghost),boss:!!r.boss,edge:Math.max(1,Math.min(3,+r.edge||1)),
    stack:[],pending:[],hand:deal(),typed:"",live:false,dirty:false,resets:0,target:-1,msg:"",
    charge:0,bank:0,age:0,banking:false,armor:0,combo:0,best:0,b2b:0,hot:0,sent:0,chars:0,keys:0,errs:0,
    wall:0,cool:0,mir:0,mirCool:0,bomb:null,bombCool:0,fog:0,fogCool:0,swapped:false,boost:0,mult:1,
    dead:false,place:0,log:[],ai:{plan:null,acc:0,goal:4,seen:"",gi:0,gprev:0,retarget:0}}));
  const g={players,time:0,steps:0,wave:1,over:false,winner:null,fx:[],hist:[]};
  let histT=0;
  // teammates can share one bank
  if(opts.sharedBank){
    const pool={};
    for(const p of players){
      const t=pool[p.team]||(pool[p.team]={bank:0,age:0});
      for(const k of ["bank","age"])Object.defineProperty(p,k,{get:()=>t[k],set:v=>{t[k]=v},enumerable:true,configurable:true});
    }
  }

  const skill=p=>Math.max(0,Math.min(1,((p.wpm||45)-20)/100));
  const enemies=p=>players.filter(o=>o.team!==p.team&&!o.dead);
  const say=(p,m)=>{p.msg=m;p.msgn=(p.msgn||0)+1};
  const fx=(kind,from,to,n,extra)=>g.fx.push(Object.assign({kind,from,to,n:n||0},extra));
  const retarget=p=>{const e=enemies(p);p.target=e.length?sample(e).i:-1};
  players.forEach(p=>{const e=enemies(p);p.target=e.length?e[p.i%e.length].i:-1});

  const clearTyped=p=>{p.typed="";p.live=false;p.dirty=false;p.resets++;p.ai.plan=null};
  // if the word someone was typing disappears, reset them without counting a typo
  function dropOrphans(){
    for(const p of players)if(p.live&&!isCmd(p.typed)&&!choices(players,p.i).some(([,w])=>w.startsWith(p.typed)))clearTyped(p);
  }
  function cancel(p,lines){
    while(lines&&p.pending.length){const n=Math.min(lines,p.pending[0].n);p.pending[0].n-=n;lines-=n;if(!p.pending[0].n)p.pending.shift()}
    return lines;
  }
  function bounce(p,o,n,banked){
    if(!o||o.dead)return;
    o.pending.push({n,t:DELAY,banked,from:p.i});p.sent+=n;fx("reflect",p.i,o.i,n,{banked});say(p,"REFLECTED "+n);
  }
  function reward(p,banked){p.boost=banked?4:2;p.mult=banked?3:2;fx("block",p.i,p.i,banked?2:1,{banked});say(p,`BLOCKED! x${p.mult} for ${p.boost}`)}
  function attack(p,o,lines,banked){
    const asked=lines;
    lines=cancel(p,lines);
    if(lines<asked)fx("cancel",p.i,p.i,asked-lines);
    if(!lines||!o||o.dead)return 0;
    p.sent+=lines;fx(banked?"fire":"hit",p.i,o.i,lines);
    if(o.bot&&!o.ghost&&banked&&!p.fog){
      // a bot that sees "fire" being typed can start a wall or mirror early
      if(!o.mirCool&&rnd()<.05+.25*skill(o))mirror(o);
      else if(!o.cool&&rnd()<.15+.6*skill(o))wall(o);
    }
    const sent=lines;
    if(o.mir>0){o.mir=0;bounce(o,p,lines,banked)}
    else if(o.wall>0){o.wall=0;reward(o,banked)}
    else{
      // a boss soaks up most of what is thrown at it, and more of it the more people are on the other side
      if(o.boss){const n=players.filter(x=>!x.boss).length;o.take=(o.take||0)+lines*.5/Math.sqrt(n);lines=Math.floor(o.take);o.take-=lines}
      // a handicapped player also takes less of what comes in
      if(o.edge>1){o.eacc=(o.eacc||0)+lines/o.edge;lines=Math.floor(o.eacc);o.eacc-=lines}
      const soak=Math.min(o.armor,lines);o.armor-=soak;lines-=soak;if(soak)fx("soak",o.i,o.i,soak);
      if(lines)o.pending.push({n:lines,t:DELAY,banked,from:p.i});
    }
    return sent;
  }
  function wall(p){
    if(p.cool>0)return say(p,"wall recharging");
    p.cool=COOL;
    const fresh=p.pending.filter(x=>DELAY-x.t<=WINDOW);
    if(fresh.length){p.pending=p.pending.filter(x=>!fresh.includes(x));reward(p,fresh.some(x=>x.banked))}
    else{p.wall=WINDOW;fx("wall",p.i,p.i,1);say(p,"WALL up")}
  }
  function mirror(p){
    if(p.mirCool>0)return say(p,"mirror recharging");
    p.mirCool=12;
    const fresh=p.pending.filter(x=>DELAY-x.t<=WINDOW/2);
    p.pending=p.pending.filter(x=>!fresh.includes(x));
    if(fresh.length)for(const x of fresh)bounce(p,players[x.from],x.n,x.banked);
    else{p.mir=WINDOW/2;fx("mirror",p.i,p.i,1);say(p,"MIRROR up")}
  }
  function release(p){
    if(p.bank<1)return say(p,"bank is empty");
    const n=Math.floor(p.bank*heat(p));p.bank=0;p.age=0;
    say(p,"FIRE "+n);fx("launch",p.i,p.target,n);attack(p,players[p.target],n,true);
  }
  function bomb(p){
    const o=players[p.target];
    if(p.bombCool>0)return say(p,"bomb recharging");
    if(!o||o.dead||o.bomb)return say(p,"they already have a bomb");
    p.bombCool=15;
    let c=pools.all.filter(w=>w.length>=6&&w.length<=8&&!o.stack.includes(w));
    const w=sample(c.length?c:pools.all);
    o.stack.unshift(w);o.bomb={word:w,fuse:6};fx("bomb",p.i,o.i,1);say(p,"BOMB planted");
  }
  function swap(p){
    const o=players[p.target];
    if(p.swapped)return say(p,"swap already used");
    if(!o||o.dead)return;
    p.swapped=true;
    [p.stack,o.stack]=[o.stack,p.stack];[p.bomb,o.bomb]=[o.bomb,p.bomb];
    fx("swap",p.i,o.i,1);say(p,"SWAPPED BOARDS");say(o,"BOARDS SWAPPED");
  }
  function fog(p){
    if(p.fogCool>0)return say(p,"fog recharging");
    p.fog=2;p.fogCool=10;fx("fog",p.i,p.i,1);say(p,"FOG");
  }
  function dig(p){const w=p.stack.shift();if(p.bomb&&p.bomb.word===w){p.bomb=null;fx("defuse",p.i,p.i,1)}fx("dig",p.i,p.i,1)}
  function overheat(p){
    p.pending.push({n:p.hot+1,t:1,banked:false,from:p.i});p.hot=0;p.combo=0;p.b2b=0;fx("overheat",p.i,p.i,1);say(p,"OVERHEAT!");
  }
  function complete(p,o,word,clean,kind,victimHot){
    p.chars+=word.length+1;
    if(clean){p.combo++;p.best=Math.max(p.best,p.combo)}else p.combo=0;
    if(kind==="shield"){
      p.hot=0;
      const amt=clean?3:2,left=cancel(p,amt);p.armor=Math.min(4,p.armor+left);fx("shield",p.i,p.i,amt-left,{armor:p.armor});return say(p,"SHIELD");
    }
    let power=kind==="big"?4+p.hot:kind==="steal"?4+victimHot:kind==="small"?1:word.length>=7?1.5:.5;
    const tags=[];
    if(kind==="big")p.hot=clean?Math.min(3,p.hot+1):0;else if(kind==="steal")tags.push("STOLE");else p.hot=0;
    if(clean){
      power*=1+Math.min(p.combo-1,12)*.1;
      if(kind==="big"){if(p.b2b){power+=1;tags.push("B2B x"+p.b2b)}p.b2b++}
    }else{p.b2b=0;power*=.5}
    power*=1+Math.max(0,g.time-60)/90;
    if(p.boss)power*=1.5*(p.waveMul||1);
    power*=p.edge;
    if(p.stack.length>=LAST){power*=1.5;tags.push("LAST STAND")}
    if(p.boost){power*=p.mult;p.boost--;tags.push("x"+p.mult)}
    if(p.banking){
      if(!p.bank)p.age=0;
      p.bank=Math.min(BANKMAX,p.bank+power);tags.push("banked");
    }else{
      p.charge+=power;const lines=Math.floor(p.charge);p.charge-=lines;
      const out=attack(p,o,lines,false);if(out)tags.push("+"+out);
    }
    if(p.combo>1)tags.unshift(p.combo+" combo");
    say(p,tags.join(" "));
  }

  function input(i,text){
    const p=players[i];
    if(!p||p.dead||g.over)return;
    const v=String(text).toLowerCase().replace(/[^a-z]/g,"").slice(0,24),prev=p.typed;
    const list=choices(players,i),live=list.some(([,w])=>w.startsWith(v));
    if(v.length>prev.length){
      p.keys++;
      if(!live&&!isCmd(v)){
        p.errs++;p.dirty=true;
        if(g.time>=120&&!opts.waves)p.stack.push(pick());
        if(p.bank&&prev.startsWith("fir")&&"fire".startsWith(prev)){p.bank/=2;say(p,"fumbled! half lost")}
        if(p.hot&&prev&&p.hand.big.startsWith(prev)){overheat(p);p.hand=deal();clearTyped(p);return dropOrphans()}
      }
    }
    p.typed=v;p.live=v!==""&&live;
    const hit=list.find(([,w])=>w===v);
    if(hit){
      const [kind,w]=hit,clean=!p.dirty,o=players[p.target];
      let victimHot=0;
      p.typed="";p.live=false;p.dirty=false;
      if(kind==="dig")dig(p);
      p.log.push({t:g.time,kind:kind==="steal"?"big":kind,word:w,clean,bank:p.banking});
      if(kind==="steal"&&o){fx("steal",p.i,o.i,1);victimHot=o.hot;o.hot=0;o.hand=deal();clearTyped(o)}
      complete(p,o,w,clean,kind,victimHot);
      if(kind!=="dig"&&kind!=="steal")p.hand=deal(p.hot);
    }else if(CMDS.includes(v)){
      p.typed="";p.live=false;p.log.push({t:g.time,cmd:v});
      ({fire:release,wall,mirror,bomb,swap,fog})[v](p);
    }
    dropOrphans();
  }

  // ---- bots: they press keys through the same input() as people ----
  function plan(p){
    const a=p.ai,s=skill(p);
    if(p.ghost){
      if(a.gi>=p.ghost.length){a.gi=0;a.gprev=0}
      const e=p.ghost[a.gi++],gap=Math.max(.05,e.t-a.gprev);a.gprev=e.t;
      let word=e.cmd;
      if(!e.cmd){
        p.banking=e.bank;
        if(e.kind==="dig"&&p.stack.length)word=p.stack[0];
        else{const k=e.kind==="dig"?"small":e.kind;p.hand[k]=word=e.word}
      }
      return {word,cps:word.length/gap,typo:-1};
    }
    const o=players[p.target];
    const incoming=p.pending.reduce((n,x)=>n+x.n,0);
    let word,kind;
    if(p.bank>=1&&(p.bank>=a.goal||p.stack.length>8)){
      word="fire";a.goal=3+rnd()*3;
      if(!p.fogCool&&p.bank>=3&&rnd()<.6*s)fog(p); // hide the fire from the target
    }
    else if(!p.swapped&&o&&(p.stack.length>=10||(p.stack.length>=7&&p.stack.length-o.stack.length>=3))&&rnd()<.25+.6*s)word="swap";
    else if(!p.bombCool&&o&&!o.bomb&&rnd()<(o.stack.length>=7?.25:.03)+.12*s)word="bomb";
    else{
      kind=p.bomb&&p.stack.length?"dig":incoming>=3&&rnd()<.7?"shield":p.stack.length&&(p.stack.length>=5||rnd()<.5)?"dig":rnd()<.15+.45*s?"big":"small";
      word=kind==="dig"?p.stack[0]:p.hand[kind];
      if(!p.fogCool&&kind==="big"&&rnd()<.05+.3*s)fog(p);
    }
    const typo=kind&&rnd()<.18-.14*s?1+(rnd()*(word.length-1)|0):-1;
    return {word,kind,typo,cps:p.wpm/12/(kind==="big"?1.35:1)*(.85+rnd()*.3)};
  }
  // bots react to a hit that just arrived, with a reaction time that shrinks as they get faster
  function react(p,dt){
    const s=skill(p),fresh=p.pending.filter(x=>DELAY-x.t<=WINDOW),n=fresh.reduce((a,x)=>a+x.n,0);
    if(n<2||rnd()>1-Math.exp(-(.8+3*s*s)*dt))return;
    const early=fresh.some(x=>DELAY-x.t<=WINDOW/2);
    if(n>=4&&early&&!p.mirCool&&rnd()<.15+.35*s)mirror(p);
    else if(!p.cool)wall(p);
  }
  function bot(p,dt){
    const a=p.ai,t=players[p.target];
    if(!p.ghost)react(p,dt);
    if(!p.ghost){
      if((a.retarget-=dt)<=0){a.retarget=6+rnd()*8;retarget(p)}
      const w=t&&!t.dead&&watchOf(t);
      if(w&&w.kind==="big"&&w.n>=3&&a.seen!==w.word){
        a.seen=w.word;
        if(rnd()<.08+.42*skill(p)){p.typed="";p.live=false;a.plan={word:w.word,kind:"steal",typo:-1,cps:p.wpm/12}}
      }
    }
    if(!a.plan)a.plan=plan(p);
    a.acc+=dt*a.plan.cps;
    while(a.acc>=1&&a.plan&&!p.dead&&!g.over){
      a.acc-=1;
      const q=a.plan,w=q.word;
      if(!CMDS.includes(w)&&!choices(players,p.i).some(([,x])=>x===w)){a.plan=null;p.typed="";p.live=false;break}
      if(!w.startsWith(p.typed)){input(p.i,p.typed.slice(0,-1));continue}
      if(p.typed.length===q.typo){q.typo=-1;input(p.i,p.typed+(w[p.typed.length]==="q"?"z":"q"));continue}
      const next=w.slice(0,p.typed.length+1);
      input(p.i,next);
      if(next===w){a.plan=null;a.acc-=1;if(w==="fire")p.banking=rnd()<.6}
    }
  }

  function knockOut(){
    for(const p of players)if(!p.dead&&p.stack.length>MAX){
      if(opts.waves&&p.boss){
        // survival: a beaten wave is replaced by a faster, harder one, and the team gets two rows back
        g.wave++;p.stack=[];p.pending=[];p.bomb=null;p.armor=0;p.take=0;p.typed="";p.live=false;p.ai.plan=null;
        p.wpm=Math.round(p.wpm*1.08);p.waveMul=1+.12*(g.wave-1);p.name="Wave "+g.wave;
        fx("ko",p.i,p.i,1);say(p,"WAVE CLEARED");
        for(const h of players)if(!h.dead&&h.team!==p.team)for(let k=0;k<2&&h.stack.length;k++)h.stack.shift();
        continue;
      }
      p.place=players.filter(o=>!o.dead).length;p.dead=true;p.typed="";p.live=false;p.pending=[];fx("ko",p.i,p.i,1);say(p,"KNOCKED OUT");
    }
    for(const p of players)if(!p.dead&&(p.target<0||players[p.target].dead))retarget(p);
    const teams=new Set(players.filter(p=>!p.dead).map(p=>p.team));
    if(teams.size<=1){g.over=true;g.winner=teams.size?[...teams][0]:null}
  }
  // the match always advances in fixed steps, so it plays out the same however the frames fall
  let acc=0;
  function tick(dt){acc+=dt;while(acc>=STEP-1e-9&&!g.over){acc-=STEP;step(STEP);g.steps++}}
  function step(dt){
    if(g.over)return;
    g.time+=dt;
    const before=g.time-dt;
    if(M.rise&&g.time>=12&&Math.floor(g.time/12)>Math.floor(before/12))for(const p of players)if(!p.dead){p.stack.push(pick());fx("land",p.i,p.i,1)}
    if(M.dark&&g.time>=20&&Math.floor(g.time/20)>Math.floor(before/20))for(const p of players)if(!p.dead){p.fog=Math.max(p.fog,3);say(p,"BLACKOUT")}
    const seen=new Set();
    if((histT+=dt)>=1){histT-=1;g.hist.push(players.map(p=>[p.stack.length,p.sent,p.chars,p.pending.reduce((a,x)=>a+x.n,0)]))}
    for(const p of players){
      if(p.dead)continue;
      for(const k of ["wall","cool","mir","mirCool","bombCool","fog","fogCool"])p[k]=Math.max(0,p[k]-dt);
      if(p.bank&&!(opts.sharedBank&&seen.has(p.team))){p.age+=dt;seen.add(p.team);if(M.decay&&p.age>5)p.bank=Math.max(0,p.bank-dt*.4)}
      if(p.bomb&&(p.bomb.fuse-=dt)<=0){p.bomb=null;for(let i=0;i<3;i++)p.stack.push(pick());fx("boom",p.i,p.i,3);say(p,"BOOM +3")}
      for(const x of p.pending)x.t-=dt;
      while(p.pending.length&&p.pending[0].t<=0){const n=p.pending.shift().n;for(let k=n;k>0;k--)p.stack.push(pick());fx("land",p.i,p.i,n)}
    }
    for(const p of players)if(p.bot&&!p.dead)bot(p,dt);
    knockOut();dropOrphans();
  }
  return Object.assign(g,{
    input(i,v){if(!g.over)rec.push([g.steps,0,i,String(v)]);input(i,v)},
    tick,
    target(i,j){rec.push([g.steps,1,i,j|0]);const p=players[i],o=players[j];if(p&&o&&!o.dead&&o.team!==p.team){p.target=j;dropOrphans()}},
    bank(i){rec.push([g.steps,2,i]);const p=players[i];if(p)p.banking=!p.banking},
    leave(i){rec.push([g.steps,3,i]);const p=players[i];if(p&&opts.forfeit&&!p.dead){p.place=players.filter(o=>!o.dead).length;p.dead=true;p.typed="";p.live=false;p.pending=[];knockOut();return}
      if(p){p.bot=true;p.wpm=p.wpm||40;p.typed="";p.live=false;p.name+=" (bot)"}},
    // everything needed to play this match again: the seed, the roster and what people pressed
    replay:()=>({v:1,seed,roster:roster0,words:customText||"",opts:{sharedBank:!!opts.sharedBank,letters:L,forfeit:!!opts.forfeit,mods:M,waves:!!opts.waves},events:rec,steps:g.steps,time:g.time,winner:g.winner}),
    // what one person is allowed to see
    view(me){
      return {time:g.time,wave:opts.waves?g.wave:0,over:g.over,winner:g.winner,fx:g.fx,hist:g.over?g.hist:undefined,players:players.map(p=>{
        const o={i:p.i,name:p.name,team:p.team,boss:p.boss,wave:opts.waves?g.wave:0,watch:watchOf(p),stack:p.stack,bomb:p.bomb,pending:p.pending,dead:p.dead,place:p.place,target:p.target,
          msg:p.msg,bank:p.bank,age:p.age,banking:p.banking,armor:p.armor,hot:p.hot,cool:p.cool,mirCool:p.mirCool,bombCool:p.bombCool,fog:p.fog,fogCool:p.fogCool,
          swapped:p.swapped,boost:p.boost,mult:p.mult,chars:p.chars,combo:p.combo,wall:p.wall,mir:p.mir,msgn:p.msgn|0};
        if(p.i===me)Object.assign(o,{hand:p.hand,typed:p.typed,resets:p.resets,keys:p.keys,errs:p.errs,sent:p.sent,best:p.best});
        return o;
      })};
    }
  });
}

// roster slots for a mode; people and bots are filled in by whoever calls this
// custom "A v B" is stored as one number: A*100+B, each side 1 to 8
const split=s=>[Math.max(1,Math.min(8,(s/100)|0||3)),Math.max(1,Math.min(8,(s|0)%100||3))];
const bossN=n=>Math.max(1,Math.min(4,n|0||1));
function teamOf(mode,i,size){return mode==="boss"||mode==="survival"?(i<bossN(size)?0:1):mode==="custom"?(i<split(size)[0]?0:1):mode==="2v2"?(i<2?0:1):i}
function sizeOf(mode,size){return mode==="boss"||mode==="survival"?bossN(size)+1:mode==="custom"?split(size).reduce((a,b)=>a+b):mode==="1v1"||mode==="ranked"||mode==="daily"?2:mode==="2v2"?4:Math.max(3,Math.min(16,size|0||8))}

const COOLS={wall:COOL,mirror:12,bomb:15,fog:10};
function replayOf(data){
  const g=createGame(data.roster,data.words,Object.assign({},data.opts,{seed:data.seed})),ev=data.events;let k=0;
  const feed=()=>{while(k<ev.length&&ev[k][0]<=g.steps){const [,t,i,v]=ev[k++];if(t===0)g.input(i,v);else if(t===1)g.target(i,v);else if(t===2)g.bank(i);else g.leave(i)}};
  g.seek=n=>{feed();while(g.steps<n&&!g.over){g.tick(STEP);feed()}};
  return g;
}
// handicap: a slower player gets an edge against a faster one (more damage out, less in), growing with the square of the speed gap
function edgesFor(list){
  return list.map(a=>{
    const top=Math.max(0,...list.filter(b=>b.team!==a.team).map(b=>b.speed||0));
    return a.speed>0&&top>a.speed?Math.min(3,Math.round(Math.pow(top/a.speed,2)*100)/100):1;
  });
}
const KF={split,createGame,replayOf,edgesFor,LAST,STEP,choices,watchOf,cleanList,teamOf,sizeOf,isCmd,heat,CMDS,MAX,BANKMAX,COOLS,DELAY,WINDOW};
if(typeof module!=="undefined")module.exports=KF;else root.KF=KF;
})(this);
