// Keyfall effects on a 2D canvas above the page: water orbs for attacks, splashes, bubbles, sparks, rings.
window.FX=(function(){
  const api={level:2};
  let cv,ctx,W=1,H=1,dpr=1,idle=true;
  const parts=[],orbs=[],rings=[];
  const MAXP=520;
  const rnd=(a,b)=>a+Math.random()*(b-a);
  const k=()=>[0,.35,1,1.6][api.level]||0;

  api.init=function(el){cv=el;ctx=el.getContext("2d");api.resize()};
  api.resize=function(){
    if(!cv)return;
    dpr=Math.min(devicePixelRatio||1,2);W=innerWidth;H=innerHeight;
    cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
  };
  api.setLevel=l=>{api.level=l;if(!l){parts.length=0;rings.length=0}};
  const add=p=>{if(parts.length<MAXP)parts.push(p)};

  // droplets thrown up from a surface, falling back under gravity
  api.splash=function(x,y,o){
    o=o||{};const c=o.color||[170,235,255],n=Math.round((o.n||14)*k()),pw=o.power||1;
    for(let i=0;i<n;i++){
      const a=-Math.PI/2+rnd(-.9,.9),v=rnd(120,340)*pw;
      add({t:"drop",x:x+rnd(-8,8),y,vx:Math.cos(a)*v*.7,vy:Math.sin(a)*v,g:900,life:0,max:rnd(.5,.95),size:rnd(1.4,3.6)*Math.min(1.6,.7+pw*.4),c});
    }
    if(api.level)api.ring(x,y,c,24+pw*30,.5,true);
  };
  api.bubbles=function(x,y,n,o){
    o=o||{};const c=o.color||[190,240,255],sp=o.spread||24;n=Math.round(n*k());
    for(let i=0;i<n;i++)add({t:"bub",x:x+rnd(-sp,sp),y:y+rnd(-4,4),vx:0,vy:-rnd(40,110),g:-30,life:0,max:rnd(.8,1.7),size:rnd(2,6.5),ph:rnd(0,6.28),c});
  };
  api.sparks=function(x,y,c,n){
    n=Math.round((n||10)*k());
    for(let i=0;i<n;i++){const a=rnd(0,6.28),v=rnd(60,260);add({t:"spark",x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,g:260,life:0,max:rnd(.35,.8),size:rnd(1.2,2.6),c})}
  };
  api.ring=function(x,y,c,r,dur,soft){if(api.level&&rings.length<40)rings.push({x,y,c,r,life:0,max:dur||.6,soft})};
  // a glowing drop that arcs from one tank to another
  api.orb=function(o){
    if(!api.level||orbs.length>=30){o.onHit&&o.onHit();return}
    orbs.push({x0:o.x0,y0:o.y0,x1:o.x1,y1:o.y1,c:o.color||[120,255,230],size:o.size||7,dur:o.dur||.55,arc:o.arc==null?90:o.arc,onHit:o.onHit,life:0,trail:[]});
  };
  api.busy=()=>parts.length+orbs.length+rings.length>0;

  api.update=function(dt){
    for(let i=parts.length-1;i>=0;i--){
      const p=parts[i];p.life+=dt;
      if(p.life>=p.max){parts.splice(i,1);continue}
      p.vy+=p.g*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;
      if(p.t==="bub")p.x+=Math.sin(p.life*5+p.ph)*14*dt;
      if(p.t==="drop"&&p.vy>0&&p.life>.2&&Math.random()<.02)p.life=p.max;
    }
    for(let i=rings.length-1;i>=0;i--){rings[i].life+=dt;if(rings[i].life>=rings[i].max)rings.splice(i,1)}
    for(let i=orbs.length-1;i>=0;i--){
      const o=orbs[i];o.life+=dt;
      const u=Math.min(1,o.life/o.dur),e=Math.pow(u,1.7);
      const cx=(o.x0+o.x1)/2,cy=Math.min(o.y0,o.y1)-o.arc;
      const x=(1-e)*(1-e)*o.x0+2*(1-e)*e*cx+e*e*o.x1,y=(1-e)*(1-e)*o.y0+2*(1-e)*e*cy+e*e*o.y1;
      o.x=x;o.y=y;o.trail.push([x,y]);if(o.trail.length>16)o.trail.shift();
      if(Math.random()<.5*k())add({t:"drop",x,y,vx:rnd(-30,30),vy:rnd(-20,40),g:500,life:0,max:rnd(.25,.5),size:rnd(1,2.2),c:o.c});
      if(u>=1){orbs.splice(i,1);o.onHit&&o.onHit()}
    }
  };
  api.draw=function(){
    const live=api.busy();
    if(!live){if(!idle){ctx.clearRect(0,0,W,H);idle=true}return}
    idle=false;ctx.clearRect(0,0,W,H);
    ctx.globalCompositeOperation="lighter";
    for(const r of rings){
      const u=r.life/r.max,rad=r.r*(.25+u*.95),a=(1-u)*(r.soft?.5:.8);
      ctx.strokeStyle=`rgba(${r.c[0]},${r.c[1]},${r.c[2]},${a})`;ctx.lineWidth=(r.soft?1.4:2.4)*(1-u)+.6;
      ctx.beginPath();ctx.ellipse(r.x,r.y,rad,rad*(r.soft?.32:1),0,0,6.283);ctx.stroke();
    }
    for(const o of orbs){
      const n=o.trail.length;
      for(let i=1;i<n;i++){
        const a=i/n;ctx.strokeStyle=`rgba(${o.c[0]},${o.c[1]},${o.c[2]},${a*.55})`;ctx.lineWidth=o.size*2*a;ctx.lineCap="round";
        ctx.beginPath();ctx.moveTo(o.trail[i-1][0],o.trail[i-1][1]);ctx.lineTo(o.trail[i][0],o.trail[i][1]);ctx.stroke();
      }
      const g=ctx.createRadialGradient(o.x,o.y,0,o.x,o.y,o.size*3.2);
      g.addColorStop(0,"rgba(255,255,255,.95)");g.addColorStop(.25,`rgba(${o.c[0]},${o.c[1]},${o.c[2]},.8)`);g.addColorStop(1,`rgba(${o.c[0]},${o.c[1]},${o.c[2]},0)`);
      ctx.fillStyle=g;ctx.beginPath();ctx.arc(o.x,o.y,o.size*3.2,0,6.283);ctx.fill();
    }
    for(const p of parts){
      const u=p.life/p.max,a=1-u;
      if(p.t==="bub"){
        ctx.strokeStyle=`rgba(${p.c[0]},${p.c[1]},${p.c[2]},${a*.75})`;ctx.lineWidth=1.2;
        ctx.beginPath();ctx.arc(p.x,p.y,p.size,0,6.283);ctx.stroke();
        ctx.fillStyle=`rgba(255,255,255,${a*.6})`;ctx.beginPath();ctx.arc(p.x-p.size*.35,p.y-p.size*.35,Math.max(.7,p.size*.22),0,6.283);ctx.fill();
      }else{
        ctx.fillStyle=`rgba(${p.c[0]},${p.c[1]},${p.c[2]},${a*(p.t==="spark"?1:.85)})`;
        ctx.beginPath();ctx.arc(p.x,p.y,p.size*(p.t==="spark"?a+.3:1),0,6.283);ctx.fill();
      }
    }
    ctx.globalCompositeOperation="source-over";
  };
  return api;
})();
