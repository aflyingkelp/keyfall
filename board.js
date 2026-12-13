// Keyfall board: builds the tanks, chips, word choices and small boards, and updates only what changed.
window.Board=(function(){
  const NS="http://www.w3.org/2000/svg";
  const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
  // cached writers: the match runs at 60 frames a second, so the DOM is only touched when a value changes
  const txt=(e,s)=>{if(e._t!==s){e._t=s;e.textContent=s}};
  const cls=(e,c,on)=>{on=!!on;const m=e._c||(e._c={});if(m[c]!==on){m[c]=on;e.classList.toggle(c,on)}};
  const sty=(e,k,v)=>{const m=e._s||(e._s={});if(m[k]!==v){m[k]=v;e.style.setProperty(k,v)}};
  const attr=(e,k,v)=>{const m=e._a||(e._a={});if(m[k]!==String(v)){m[k]=String(v);e.setAttribute(k,v)}};
  const restart=(e,c)=>{e.classList.remove(c);void e.offsetWidth;e.classList.add(c)};
  const sym=(id,c)=>{const s=document.createElementNS(NS,"svg"),u=document.createElementNS(NS,"use");s.setAttribute("class",c||"ico");u.setAttribute("href","#"+id);s.append(u);return s};
  const icon=id=>sym("i-"+id);
  const nice=m=>{const s=String(m).replace(/\b[A-Z]{2,}\b/g,w=>w==="B2B"?w:w.toLowerCase());return s.charAt(0).toUpperCase()+s.slice(1)};
  const R1=x=>Math.round(x*100)/100;

  const LABEL={shield:"Shield",small:"Small",big:"Big",dig:"Dig",steal:"Steal",command:"Command"};
  const WATCH={shield:"Typing a shield",small:"Typing a small attack",big:"Typing a Big. Type it first to steal it",dig:"Digging",cmd:"Typing a command"};
  const ABIL=[["wall","cool"],["mirror","mirCool"],["bomb","bombCool"],["fog","fogCool"]];

  function chip(k,label){const c=el("div","chip"),a=el("span","k",label),v=el("span","v");c.dataset.k=k;c.append(a,v);return {c,a,v}}

  function buildSide(sec,who){
    const r={sec,who,chips:{},pips:[],pi:-1,sig:null,old:[]};
    r.name=el("b","nm");r.combo=el("span","combo");r.combo.hidden=true;r.wpm=el("span","wpm");
    const head=el("header","who");head.append(r.name,r.combo,r.wpm);
    r.gauge=el("div","gauge");r.gauge.setAttribute("aria-hidden","true");
    for(let i=0;i<12;i++){const p=el("i");r.pips.push(p);r.gauge.append(p)}
    r.well=el("div","well");r.fill=el("div","fillcss");r.inc=el("div","incss");r.rows=el("div","rows");
    r.dome=el("div","dome");r.flash=el("div","flash");r.callout=el("div","callout");r.callout.setAttribute("role","status");
    r.ko=el("div","ko");r.ko.append(el("span",undefined,"Knocked out"));
    r.mark=el("div","lastmark");r.mark.append(el("span",undefined,"Last stand"));
    r.well.append(r.fill,r.inc,r.rows,r.mark,r.dome,r.flash,r.callout,r.ko);
    const box=el("div","tankbox");box.append(r.gauge,r.well);
    r.bank=chip("bank","Bank");
    const abil=el("div","abil");
    for(const [k] of ABIL)abil.append((r.chips[k]=chip(k,k)).c);
    abil.append((r.chips.swap=chip("swap","swap")).c);
    r.tags=el("div","tags");
    r.tIn=el("span","tag in");r.tArmor=el("span","tag armor");r.tHeat=el("span","tag heat");r.tBoost=el("span","tag boost");
    for(const t of [r.tIn,r.tArmor,r.tHeat,r.tBoost]){t.hidden=true;r.tags.append(t)}
    const chips=el("div","chips");chips.append(r.bank.c,abil);
    sec.replaceChildren(head,box,chips,r.tags);
    r.watch=el("div","watch "+who);r.watch.setAttribute("aria-label",who==="foe"?"What your target is typing":"What you are typing");
    r.wk=el("span","wk");r.ww=el("span","ww");r.watch.append(r.wk,r.ww);sec.append(r.watch);r.who=who;
    return r;
  }

  const stats=p=>({inc:p.pending.reduce((n,g)=>n+g.n,0),eta:p.pending.length?Math.max(0,p.pending[0].t):0});

  function rows(r,p){
    const sig=p.stack.join(",")+"|"+(p.bomb?p.bomb.word:"");
    if(sig===r.sig)return;
    const old=r.old,now=p.stack,same=r.sig!==null&&r.pi===r._pi;
    r.sig=sig;r.old=now.slice();r._pi=r.pi;
    r.bombRow=null;
    r.rows.replaceChildren(...now.map((w,i)=>{
      const e=el("div","row"),bomb=p.bomb&&p.bomb.word===w&&i===0;
      e.append(document.createTextNode(w));
      if(i===0&&!bomb)e.classList.add("top");
      if(bomb){e.classList.add("bomb");e.append(el("i"),el("u"));r.bombRow=e}
      return e;
    }));
    const h=r.rows.firstElementChild?r.rows.firstElementChild.getBoundingClientRect().height+1:0;
    if(!same||!h||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    const grew=now.length-old.length,shrank=old.length-now.length;
    if(grew>0&&old.every((w,i)=>w===now[i])){
      r.rows.animate([{transform:`translateY(${grew*h}px)`},{transform:"none"}],{duration:430,easing:"cubic-bezier(.2,.8,.25,1)"});
    }else if(grew>0&&now.slice(grew).every((w,i)=>w===old[i])){
      // a bomb word drops in at the top
      for(let i=0;i<grew;i++)r.rows.children[i].animate([{transform:"translateY(-46px) scale(1.1)",opacity:0},{transform:"none",opacity:1}],{duration:380,easing:"cubic-bezier(.2,.9,.3,1.2)"});
    }else if(shrank>0&&old.slice(shrank).every((w,i)=>w===now[i])){
      const H=r.well.clientHeight;
      for(let i=0;i<shrank;i++){
        const g=el("div","row gone",old[i]);g.style.top=(H-(old.length-i)*h+1)+"px";g.style.height=(h-1)+"px";r.well.append(g);
        g.animate([{opacity:1,transform:"none",filter:"none"},{opacity:0,transform:"translateY(-20px) scale(1.07)",filter:"blur(3px)"}],{duration:420,easing:"ease-out"}).onfinish=()=>g.remove();
      }
    }
  }

  // ctx: {view, you (bool), typed}
  function updateSide(r,p,ctx){
    if(r.pi!==p.i){r.pi=p.i;r.sig=null;r.old=[];r.seen=false;r._cmb=undefined}
    const v=ctx.view,mins=Math.max(v.time,1)/60,st=stats(p);
    txt(r.name,r.who==="you"?"You":p.name);
    txt(r.wpm,Math.round(p.chars/5/mins)+" wpm");
    if(p.combo!==r._cmb){
      r._cmb=p.combo;
      if(p.combo>1){r.combo.textContent=p.combo+" combo";r.combo.hidden=false;restart(r.combo,"pop")}else r.combo.hidden=true;
    }
    rows(r,p);cls(r.mark,"on",!p.dead&&p.stack.length>=KF.LAST);
    if(p.bomb&&r.bombRow){sty(r.bombRow,"--fuse",R1(Math.max(0,p.bomb.fuse)/6));txt(r.bombRow.lastChild,Math.ceil(Math.max(0,p.bomb.fuse)))}
    let k=0;const state=[];
    for(const g of p.pending)for(let i=0;i<g.n;i++){if(k<12)state[k]=g.t<1?2:1;k++}
    for(let i=0;i<12;i++){cls(r.pips[i],"on",state[i]>=1);cls(r.pips[i],"hot",state[i]===2)}
    cls(r.well,"danger",!p.dead&&p.stack.length>=9);cls(r.well,"dead",p.dead);
    attr(r.dome,"data-armor",p.armor);cls(r.dome,"wall",p.wall>0);cls(r.dome,"mir",p.mir>0);

    const h=KF.heat(p),n=Math.floor(p.bank*h),typed=ctx.you?ctx.typed:"",hit=typed?KF.CMDS.filter(c=>c.startsWith(typed)):[];
    txt(r.bank.a,p.banking?"Banking":"Bank");
    txt(r.bank.v,p.bank>0?`${n} line${n===1?"":"s"} · x${h.toFixed(1)}`:"empty");
    sty(r.bank.c,"--p",R1(Math.min(1,p.bank/KF.BANKMAX)));
    cls(r.bank.c,"on",p.banking);cls(r.bank.c,"hot",p.bank>=1);cls(r.bank.c,"typing",hit.includes("fire"));
    for(const [kk,key] of ABIL){
      const c=r.chips[kk],t=p[key],ready=t<=0;
      sty(c.c,"--p",ready?1:R1(1-t/KF.COOLS[kk]));cls(c.c,"ready",ready);txt(c.v,ready?"ready":Math.ceil(t)+"s");cls(c.c,"typing",hit.includes(kk));
    }
    const s=r.chips.swap;
    sty(s.c,"--p",p.swapped?0:1);cls(s.c,"ready",!p.swapped);cls(s.c,"used",p.swapped);txt(s.v,p.swapped?"used":"ready");cls(s.c,"typing",hit.includes("swap"));

    r.tIn.hidden=!st.inc;if(st.inc)txt(r.tIn,`${st.inc} incoming · ${st.eta.toFixed(1)}s`);
    r.tArmor.hidden=!p.armor;if(p.armor)txt(r.tArmor,`Armor ${p.armor}`);
    r.tHeat.hidden=!p.hot;if(p.hot)txt(r.tHeat,`Heat ${p.hot}`);
    r.tBoost.hidden=!p.boost;if(p.boost)txt(r.tBoost,`x${p.mult} for ${p.boost} more`);

    if(!r.seen){r.seen=true;r._msgn=p.msgn}
    else if(p.msgn!==r._msgn){
      r._msgn=p.msgn;
      if(p.msg){r.callout.textContent=nice(p.msg);restart(r.callout,"show")}
    }
    if(r.watch)watch(r,p);
  }

  function watch(r,p){
    const w=p.watch,fog=p.fog>0;
    const sig=p.dead+"|"+fog+"|"+(w?w.kind+w.word+w.n:"");
    if(sig===r._w)return;r._w=sig;
    const mine=r.who!=="foe";
    cls(r.watch,"alert",!mine&&!!w&&!fog&&w.word==="fire");cls(r.watch,"fog",fog);
    if(p.dead){txt(r.wk,"Knocked out");r.ww.replaceChildren();return}
    if(fog){txt(r.wk,mine?"Fog is on. They can't see your typing":"Fog. Their typing is hidden");r.ww.textContent="········";return}
    if(!w){txt(r.wk,mine?"You":"Not typing");r.ww.replaceChildren();return}
    txt(r.wk,mine?(WATCH[w.kind]||"").replace(/^They/,"You"):w.word==="fire"?"Firing the bank. Type wall now":WATCH[w.kind]||"");
    const b=el("b",undefined,w.word.slice(0,w.n));r.ww.replaceChildren(b,w.word.slice(w.n));
  }

  function hintFor(kind,word,p){
    if(kind==="shield")return "blocks 3";
    if(kind==="small")return "sends 1";
    if(kind==="big")return "sends "+(4+p.hot);
    if(kind==="dig")return "clears the top word";
    if(kind==="steal")return "takes their attack";
    return {fire:p.bank>=1?`fires ${Math.floor(p.bank*KF.heat(p))}`:"bank is empty",wall:"blocks an attack",mirror:"bounces it back",bomb:"plants a bomb",fog:"hides your typing",swap:"trades tanks"}[word]||"";
  }
  // the words on offer, with what has been typed lit up
  function deck(box,view,me,typed,wait){
    const p=view.players[me];
    let list=KF.choices(view.players,me);
    if(KF.isCmd(typed)&&!list.some(([,x])=>x.startsWith(typed)))list=[["command",KF.CMDS.find(c=>c.startsWith(typed))]];
    const live=list.some(([,x])=>x.startsWith(typed));
    const sig=list.map(l=>l.join(":")).join("|")+"#"+typed+"#"+live+"#"+p.hot+"#"+p.dead+"#"+wait+"#"+Math.floor(p.bank);
    if(sig===box._sig)return;box._sig=sig;
    cls(box,"wait",wait);
    if(p.dead){box.replaceChildren(el("p","note","You're out. You can watch the rest of the match."));return}
    box.replaceChildren(...list.map(([kind,word])=>{
      const row=el("div","opt"),wd=el("span","wd");row.dataset.kind=kind;
      let ok=0;while(ok<typed.length&&typed[ok]===word[ok])ok++;
      const on=!live||word.startsWith(typed);
      wd.append(el("b",undefined,on?word.slice(0,ok):""),el("em",undefined,on?word.slice(ok,typed.length):""),word.slice(on?Math.max(ok,typed.length):0));
      row.append(icon(kind==="command"?"command":kind),el("span","lbl",LABEL[kind]),wd,el("span","hint",hintFor(kind,word,p)));
      if(!on)row.classList.add("dim");else if(typed&&live)row.classList.add("on");
      return row;
    }));
  }

  function buildMinis(box,players,me,pick){
    box.replaceChildren();
    return players.filter(o=>o.i!==me).map(o=>{
      const b=el("button","mini"),mn=el("span","mn"),aim=el("i","aim"),nm=el("span"),mt=el("span","mt");
      b.type="button";mn.append(aim,nm);b.append(mn,mt);
      b.onpointerdown=e=>{e.preventDefault();pick(o.i)};b.onclick=()=>pick(o.i);
      box.append(b);return {i:o.i,b,nm,mt};
    });
  }
  function updateMinis(minis,view,me,foe){
    const p=view.players[me];
    for(const m of minis){
      const o=view.players[m.i],ally=o.team===p.team;
      cls(m.b,"ally",ally);cls(m.b,"dead",o.dead);cls(m.b,"aims",!o.dead&&!ally&&o.target===me);
      attr(m.b,"aria-pressed",foe===m.i);
      txt(m.nm,(ally?"Ally: ":"")+o.name);
      sty(m.b,"--lvl",String(Math.round(Math.min(100,o.stack.length/KF.MAX*100))));
      txt(m.mt,o.dead?"Out":o.watch?(o.watch.word.slice(0,o.watch.n)||"…"):" ");
    }
  }
  return {buildSide,updateSide,deck,buildMinis,updateMinis,stats,nice,el,restart,sty,cls,txt,sym};
})();
