// Keyfall juice: turns match events into flying water, splashes, ripples, flashes, shakes and sound.
window.Juice=(function(){
  const TEAL=[77,242,196],CORAL=[255,106,128],SUN=[255,200,107],TIDE=[108,196,255],VIOLET=[187,156,255],WHITE=[236,250,255],EMBER=[255,150,96];
  const f01=c=>c.map(v=>v/255);

  // ctx: me(), foe(), ally(i), rect(i), surface(i), side(i), bump(i,a), shake(p)
  function create(ctx){
    const tone=i=>i===ctx.me()||ctx.ally(i)?TEAL:CORAL;
    const loud=(a,b)=>{const m=ctx.me(),f=ctx.foe();return a===m||b===m||a===f||b===f};
    const at=i=>{
      const r=ctx.rect(i);if(!r)return null;
      const mini=!ctx.side(i);
      return {x:r.left+r.width/2,y:mini?r.top+r.height/2:ctx.surface(i),r,mini};
    };
    const flash=(i,c,a)=>{
      const s=ctx.side(i);if(!s)return;
      s.flash.style.background=`radial-gradient(circle at 50% 62%,rgba(${c[0]},${c[1]},${c[2]},${a}),transparent 72%)`;
      s.flash.animate([{opacity:1},{opacity:0}],{duration:520,easing:"ease-out"});
    };
    // damage numbers float up from the tank that made them
    let live=0;
    const pop=(i,text,sub,c,n)=>{
      const r=ctx.rect(i);if(!r||!ctx.side(i)||live>=10)return;
      live++;const d=document.createElement("div");d.className="dmg";
      d.style.setProperty("--k",c.join(","));d.style.setProperty("--sz",(26+Math.min(n,10)*4)+"px");
      d.style.left=(r.left+r.width/2+(Math.random()-.5)*40)+"px";d.style.top=(r.top+r.height*.3)+"px";
      d.append(text);
      if(sub){const s=document.createElement("small");s.textContent=sub;d.append(s)}
      document.body.append(d);
      d.animate([{opacity:0,transform:"translate(-50%,-30%) scale(.5)"},{opacity:1,transform:"translate(-50%,-50%) scale(1.15)",offset:.15},{opacity:1,transform:"translate(-50%,-70%) scale(1)",offset:.6},{opacity:0,transform:"translate(-50%,-140%) scale(.95)"}],{duration:1000,easing:"ease-out"}).onfinish=()=>{d.remove();live--};
    };
    const ripple=(p,amp,c)=>{if(p)Sea.ripple(p.x,p.y,{amp,color:f01(c)})};

    function fly(e,banked){
      const a=at(e.from),b=at(e.to);if(!a||!b)return;
      const c=banked?SUN:tone(e.from),n=e.n;
      FX.bubbles(a.x,a.y,3+n,{color:c,spread:a.r.width*.25});
      pop(e.from,"+"+n,banked?"Fire":null,c,n);
      if(loud(e.from,e.to)&&!banked)Sfx.launch(n);
      FX.orb({x0:a.x,y0:a.mini?a.y:a.r.top+a.r.height*.3,x1:b.x,y1:b.y,color:c,size:5+Math.min(n,8)*(banked?1.8:1.2),dur:banked?.72:.55,arc:60+Math.abs(b.x-a.x)*.12,
        onHit(){
          const t=at(e.to);if(!t)return;
          ripple(t,Math.min(1.3,.35+n*.12),c);
          FX.splash(t.x,t.y,{color:c,n:8+n*3,power:.7+Math.min(n,8)*.1});
          flash(e.to,c,.38);ctx.bump(e.to,.3+n*.08);
          if(loud(e.from,e.to))Sfx.hit(n);
        }});
    }
    const burst=(i,c,n,amp,r)=>{const p=at(i);if(!p)return null;FX.sparks(p.x,p.y,c,n);FX.ring(p.x,p.y,c,r||90,.7);ripple(p,amp,c);return p};

    const on={
      hit:e=>fly(e,false),
      fire:e=>fly(e,true),
      launch(e){
        const a=at(e.from);if(!a)return;
        FX.bubbles(a.x,a.y+14,8+e.n*2,{color:SUN,spread:a.r.width*.3});
        if(loud(e.from,e.to))Sfx.fire(e.n);
      },
      reflect(e){
        const a=at(e.from),b=at(e.to);if(!a||!b)return;
        flash(e.from,WHITE,.55);
        FX.orb({x0:a.x,y0:a.y,x1:b.x,y1:b.y,color:WHITE,size:5+Math.min(e.n,8),dur:.6,arc:90,onHit(){const t=at(e.to);if(!t)return;ripple(t,.8,WHITE);FX.splash(t.x,t.y,{color:WHITE,n:14,power:1});flash(e.to,WHITE,.4)}});
        if(loud(e.from,e.to))Sfx.mirror();
      },
      cancel(e){pop(e.from,"-"+e.n,"Cancelled",TEAL,e.n);const p=at(e.from);if(!p)return;FX.ring(p.x,p.y,TEAL,60,.5,true);ripple(p,.35,TEAL);if(loud(e.from,e.from))Sfx.cancel()},
      soak(e){const p=at(e.from);if(!p)return;FX.ring(p.x,p.y,TIDE,70,.5,true);flash(e.from,TIDE,.3);if(loud(e.from,e.from))Sfx.cancel()},
      block(e){
        burst(e.from,TEAL,18+e.n*8,.9,100);flash(e.from,WHITE,.5);pop(e.from,"Blocked",e.n>=2?"x3 next words":"x2 next words",TEAL,6);
        if(loud(e.from,e.from))Sfx.block(e.n>=2);
      },
      wall(e){burst(e.from,TEAL,10,.6,80);flash(e.from,TEAL,.5);if(loud(e.from,e.from))Sfx.wall()},
      mirror(e){burst(e.from,WHITE,10,.6,80);flash(e.from,WHITE,.5);if(loud(e.from,e.from))Sfx.mirror()},
      shield(e){
        const p=at(e.from);if(!p)return;
        FX.bubbles(p.x,p.y+16,8,{color:TIDE,spread:p.r.width*.3});FX.ring(p.x,p.y,TIDE,90,.7);ripple(p,.55,TIDE);flash(e.from,TIDE,.4);
        if(loud(e.from,e.from))Sfx.shield();
      },
      dig(e){const p=at(e.from);if(!p)return;FX.bubbles(p.x,p.y,7,{color:TEAL,spread:p.r.width*.3});ripple(p,.3,TEAL)},
      defuse(e){burst(e.from,TEAL,16,.6,80);if(loud(e.from,e.from))Sfx.block(false)},
      bomb(e){
        const a=at(e.from),b=at(e.to);if(!a||!b)return;
        FX.orb({x0:a.x,y0:a.mini?a.y:a.r.top+a.r.height*.3,x1:b.x,y1:b.mini?b.y:b.r.top+b.r.height*.12,color:EMBER,size:9,dur:.6,arc:120,
          onHit(){const t=at(e.to);if(!t)return;FX.sparks(t.x,t.r.top+30,EMBER,16);ripple(t,.7,EMBER);flash(e.to,EMBER,.5);if(loud(e.from,e.to))Sfx.bomb()}});
      },
      boom(e){
        const p=at(e.from);if(!p)return;
        FX.splash(p.x,p.y,{color:CORAL,n:40,power:1.9});FX.sparks(p.x,p.y,EMBER,30);FX.ring(p.x,p.y,CORAL,160,.9);ripple(p,1.4,CORAL);
        flash(e.from,CORAL,.8);ctx.bump(e.from,1.2);
        if(e.from===ctx.me())ctx.shake(1);
        if(loud(e.from,e.from))Sfx.boom();
      },
      swap(e){
        for(const i of [e.from,e.to]){const p=at(i);if(!p)continue;FX.ring(p.x,p.y,VIOLET,120,.9);FX.sparks(p.x,p.y,VIOLET,16);ripple(p,.9,VIOLET);flash(i,VIOLET,.55);ctx.bump(i,.9)}
        if(e.from===ctx.me()||e.to===ctx.me())ctx.shake(.5);
        if(loud(e.from,e.to))Sfx.swap();
      },
      fog(e){const p=at(e.from);if(!p)return;FX.bubbles(p.x,p.y,10,{color:[200,225,232],spread:p.r.width*.35});if(loud(e.from,e.from))Sfx.fog()},
      overheat(e){
        burst(e.from,CORAL,22,.8,90);flash(e.from,CORAL,.7);ctx.bump(e.from,.6);
        if(e.from===ctx.me())ctx.shake(.6);
        if(loud(e.from,e.from))Sfx.overheat();
      },
      steal(e){
        const a=at(e.from),b=at(e.to);if(!a||!b)return;
        FX.orb({x0:b.x,y0:b.y,x1:a.x,y1:a.y,color:VIOLET,size:8,dur:.5,arc:80,onHit(){const t=at(e.from);if(t){FX.ring(t.x,t.y,VIOLET,90,.6);ripple(t,.6,VIOLET);flash(e.from,VIOLET,.45)}}});
        if(loud(e.from,e.to))Sfx.steal();
      },
      land(e){
        const p=at(e.to);if(!p)return;const c=tone(e.to),n=e.n;
        ripple(p,.5+Math.min(n,6)*.12,c);
        FX.splash(p.x,p.y,{color:c,n:10+n*4,power:.8+Math.min(n,6)*.15});FX.bubbles(p.x,p.y+24,6+n*2,{color:c,spread:p.r.width*.3});
        ctx.bump(e.to,.5+n*.15);
        if(e.to===ctx.me()&&n>=3)ctx.shake(Math.min(1,.25+n*.12));
        if(loud(e.to,e.to))Sfx.land(n);
      },
      ko(e){
        const p=at(e.from);if(!p)return;
        FX.splash(p.x,p.y,{color:CORAL,n:30,power:1.5});FX.sparks(p.x,p.y,CORAL,24);FX.ring(p.x,p.y,CORAL,140,.9);ripple(p,1.2,CORAL);flash(e.from,CORAL,.7);
        if(e.from===ctx.me())ctx.shake(1);
        if(loud(e.from,e.from))Sfx.ko();
      }
    };
    return {
      run(list){for(const e of list){const f=on[e.kind];if(f)try{f(e)}catch(err){console.error(err)}}},
      end(won){
        for(const i of [ctx.me(),ctx.foe()]){const p=at(i);if(!p)continue;const c=i===ctx.me()?TEAL:CORAL;FX.bubbles(p.x,p.y+30,16,{color:c,spread:p.r.width*.4});ripple(p,.8,c)}
        won?Sfx.win():Sfx.lose();
      }
    };
  }
  return {create};
})();
