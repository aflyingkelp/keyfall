// Keyfall water: one full-screen WebGL pass. Caustics, light shafts, marine snow, refraction,
// ripples that the game fires on every event, and two tanks whose water rises with the stack.
window.Sea=(function(){
  const NMAX=12;
  const FRAG=`
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uRes;
uniform float uTime;
uniform float uMood;
uniform float uDanger;
uniform vec4 uRip[N];
uniform vec4 uRipC[N];
uniform vec4 uRA;
uniform vec4 uRB;
uniform vec4 uSA;
uniform vec4 uSB;
uniform vec2 uAg;
uniform vec3 uCA;
uniform vec3 uCB;
uniform float uRad;

float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+vec2(11.7,3.1);a*=.5;}return s;}

// bright net of light on the sea floor: warped ridges, jewel-bright where two cross
float caustics(vec2 p,float t){
  vec2 q=p*4.6;
  q+=vec2(vn(q*.7+vec2(t*.33,0.)),vn(q*.7+vec2(0.,-t*.29)))*1.8;
  float a=pow(1.-abs(vn(q+vec2(t*.22,t*.15))*2.-1.),8.);
  vec2 r=p*7.8+vec2(-t*.2,t*.27);
  r+=vec2(vn(r*.8+t*.4),vn(r*.8-t*.35))*2.;
  float b=pow(1.-abs(vn(r)*2.-1.),10.);
  vec2 s=p*2.2+vec2(t*.05,-t*.04);
  s+=vec2(vn(s+t*.1),vn(s-t*.09))*1.3;
  float c=pow(1.-abs(vn(s)*2.-1.),5.);
  return a*.55+b*.45+a*b*3.2+c*.14;
}

float snow(vec2 P,float t){
  float s=0.;
  for(int L=0;L<2;L++){
    float sc=16.+float(L)*11.;
    vec2 g=P*sc+vec2(sin(t*.2+float(L)*2.)*.6,t*(.35+.2*float(L)));
    vec2 id=floor(g),f=fract(g)-.5;
    float rnd=hash(id+float(L)*17.);
    vec2 off=(vec2(hash(id+3.1),hash(id+7.7))-.5)*.6;
    float tw=.5+.5*sin(t*(.8+rnd*2.)+rnd*40.);
    s+=smoothstep(.07+.03*rnd,.0,length(f-off))*step(.8,rnd)*(.35+.65*tw);
  }
  return s;
}

// water inside one tank. R = left,bottom,right,top in screen units. S = level,incoming,danger,fog.
vec4 tank(vec2 uv,vec2 P,vec4 R,vec4 S,float ag,vec3 tint,float t,float cau,vec2 grad){
  if(R.z<=R.x||uv.x<R.x||uv.x>R.z||uv.y<R.y||uv.y>R.w)return vec4(0.);
  // rounded glass: the water stops at the same corners as the tank
  vec2 hs=(R.zw-R.xy)*.5*uRes,cn=(R.xy+R.zw)*.5*uRes;
  vec2 dd=abs(gl_FragCoord.xy-cn)-hs+uRad;
  float mask=smoothstep(1.2,-1.2,length(max(dd,0.))+min(max(dd.x,dd.y),0.)-uRad);
  if(mask<=0.)return vec4(0.);
  float H=R.w-R.y,W=R.z-R.x;
  vec2 q=vec2((uv.x-R.x)/W,(uv.y-R.y)/H);
  float amp=.008+ag*.03;
  float wave=sin(q.x*13.+t*1.7)*.5+sin(q.x*29.-t*2.4+1.7)*.3+sin(q.x*5.+t*.9)*.45;
  wave+=grad.y*40.+grad.x*10.;
  float surf=S.x+wave*amp;
  float inside=smoothstep(surf+.003,surf-.003,q.y)*step(.004,S.x);
  float dpt=clamp((surf-q.y)/max(surf,.04),0.,1.);
  vec3 shallow=mix(tint,vec3(.12,.55,.65),.4);
  vec3 deep=mix(tint*.22,vec3(.01,.05,.11),.65);
  vec3 wc=mix(shallow*.85,deep,smoothstep(0.,.95,dpt));
  wc+=tint*cau*1.1*(1.-dpt*.6);
  wc+=vec3(.55,.9,.95)*pow(max(0.,1.-dpt*3.),2.)*.18;
  wc=mix(wc,vec3(.9,.14,.2)*(.35+.6*(1.-dpt)),S.z*.6);
  float px=1./uRes.y;
  float line=exp(-pow((q.y-surf)*H/(px*2.2),2.));
  float a=inside*(.62+.25*dpt);
  vec3 col=wc;
  col+=vec3(.85,1.,1.)*line*.95;
  a=max(a,line*.9);
  // water that is on its way: dashed line and a faint band
  float gy=min(S.x+S.y,1.);
  float inc=smoothstep(0.,.02,S.y);
  float dash=step(.5,fract(uv.x/(px*16.)));
  float gl=exp(-pow((q.y-gy)*H/(px*1.8),2.))*dash*inc;
  float hatch=step(.5,fract((uv.x*uRes.x/uRes.y+uv.y)*uRes.y/20.));
  float band=step(surf,q.y)*step(q.y,gy)*inc*(.35+.65*hatch);
  vec3 warn=mix(vec3(1.,.78,.32),vec3(1.,.28,.34),smoothstep(.8,1.,S.x+S.y));
  warn=mix(warn,vec3(1.,.28,.34),.5+.5*sin(t*9.)*step(1.,S.x+S.y-.001));
  col=mix(col,warn,max(gl*.95,band*.3));
  a=max(a,max(gl*.9,band*.2));
  float mist=fbm(vec2(q.x*3.2,q.y*4.2)+t*.16);
  col=mix(col,vec3(.72,.88,.92)*.8,S.w*(.4+.5*mist));
  a=max(a,S.w*.55*(.4+.6*mist));
  return vec4(col,a*mask);
}

void main(){
  vec2 uv=gl_FragCoord.xy/uRes;
  float asp=uRes.x/uRes.y;
  vec2 P=vec2(uv.x*asp,uv.y);
  float t=uTime;

  // wave field: a slow swell plus every live ripple
  vec2 grad=vec2(cos(P.x*5.+t*.35)*.5+cos(P.x*11.-t*.45+P.y*3.)*.25,cos(P.y*6.-t*.28)*.4+cos((P.x+P.y)*9.+t*.38)*.2)*.012;
  vec3 glow=vec3(0.);
  for(int i=0;i<N;i++){
    vec4 r=uRip[i];
    if(r.z<0.||r.z>3.4)continue;
    vec2 d2=P-r.xy;
    float d=length(d2)+1e-4;
    float x=d-r.z*.4;
    float fall=exp(-r.z*1.1)*r.w;
    float env=exp(-x*x*70.)*fall;
    float ph=x*64.;
    float dh=env*(64.*cos(ph)-140.*x*sin(ph));
    grad+=dh*(d2/d)*.0011;
    glow+=uRipC[i].rgb*(exp(-x*x*300.)*fall*.9+exp(-d*d*200.)*exp(-r.z*4.5)*r.w*.8);
  }
  vec2 Pd=P+grad*1.6;

  // water column, lit from above
  float depth=1.-uv.y;
  vec3 col=mix(vec3(.05,.34,.56),vec3(.02,.13,.30),smoothstep(0.,.55,depth));
  col=mix(col,vec3(.008,.03,.095),smoothstep(.42,1.,depth));
  vec2 rv=Pd-vec2(asp*.58,1.4);
  float ang=atan(rv.x,-rv.y);
  float rays=smoothstep(.38,.92,fbm(vec2(ang*9.+t*.06,t*.04)));
  col+=vec3(.16,.44,.6)*rays*pow(uv.y,1.5)*(.55-.22*uMood);
  col+=vec3(.08,.26,.3)*smoothstep(.82,1.,uv.y)*.6;
  float cau=caustics(Pd,t*.6);
  col+=vec3(.42,.86,.95)*cau*(.2+.6*uv.y)*(1.-.5*uMood);
  col+=vec3(.55,.8,.85)*snow(Pd,t)*(.22+.2*uv.y);

  // glints and colored rings from ripples
  vec3 n=normalize(vec3(-grad*16.,1.));
  vec3 hv=normalize(normalize(vec3(-.35,.55,.75))+vec3(0.,0.,1.));
  col+=vec3(.8,.97,1.)*pow(max(dot(n,hv),0.),70.)*.55;
  col+=glow;

  vec4 A=tank(uv,P,uRA,uSA,uAg.x,uCA,t,cau,grad);
  col=mix(col,A.rgb,A.a);
  vec4 B=tank(uv,P,uRB,uSB,uAg.y,uCB,t,cau,grad);
  col=mix(col,B.rgb,B.a);

  // danger: the whole scene turns murky red and the edges close in
  float pulse=.5+.5*sin(t*6.5);
  col=mix(col,col*vec3(1.45,.5,.55)+vec3(.05,0.,.01),uDanger*(.45+.2*pulse));
  float v=length((uv-.5)*vec2(1.,.85));
  col*=1.-(.5+.35*uDanger)*smoothstep(.35,.95,v);
  col+=(hash(gl_FragCoord.xy+fract(t)*91.)-.5)*.022;
  col=pow(clamp(col,0.,1.),vec3(.96));
  gl_FragColor=vec4(col,1.);
}`;
  const VERT="attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
  const api={ok:false,error:"",quality:2,calm:false,radius:22};
  let canvas,gl,prog,loc={},N=1;
  let scale=.55,maxScale=.55,minScale=.3,dprCap=1.5;
  let clock=0,real=0,frames=0,spent=0,fast=0,W=1,H=1,asp=1;
  const rips=[],tanks=[null,null];
  let mood=0,danger=0,dangerNow=0;
  const rA=new Float32Array(NMAX*4),rC=new Float32Array(NMAX*4);

  function compile(type,src){
    const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s)||"shader failed");
    return s;
  }
  api.init=function(el){
    canvas=el;
    try{
      gl=el.getContext("webgl",{alpha:false,antialias:false,depth:false,stencil:false,powerPreference:"high-performance"})||el.getContext("experimental-webgl");
      if(!gl)throw new Error("no webgl");
      const vec=gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS);
      N=Math.max(1,Math.min(NMAX,Math.floor((vec-26)/2)));
      prog=gl.createProgram();
      gl.attachShader(prog,compile(gl.VERTEX_SHADER,VERT));
      gl.attachShader(prog,compile(gl.FRAGMENT_SHADER,"#define N "+N+"\n"+FRAG));
      gl.bindAttribLocation(prog,0,"p");gl.linkProgram(prog);
      if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(prog)||"link failed");
      for(const n of ["uRes","uTime","uMood","uDanger","uRip","uRipC","uRA","uRB","uSA","uSB","uAg","uCA","uCB","uRad"])loc[n]=gl.getUniformLocation(prog,n);
      const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
      canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();api.ok=false;canvas.classList.add("off")});
      canvas.addEventListener("webglcontextrestored",()=>{canvas.classList.remove("off");api.init(canvas)});
      api.ok=true;api.error="";
    }catch(e){api.ok=false;api.error=String(e&&e.message||e)}
    api.resize();
    return api.ok;
  };
  api.resize=function(){
    if(!canvas)return;
    W=Math.max(1,innerWidth);H=Math.max(1,innerHeight);asp=W/H;
    const dpr=Math.min(devicePixelRatio||1,dprCap);
    const w=Math.max(2,Math.round(W*dpr*scale)),h=Math.max(2,Math.round(H*dpr*scale));
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  };
  api.setQuality=function(q){
    api.quality=q;
    maxScale=[0,.34,.55,.85][q]||.55;minScale=Math.min(maxScale,.28);scale=Math.min(scale,maxScale);if(q>0)scale=maxScale;
    if(canvas)canvas.classList.toggle("off",q===0||!api.ok);
    api.resize();
  };
  api.setCalm=b=>{api.calm=!!b};
  api.setMood=m=>{mood=m};
  api.setDanger=d=>{danger=Math.max(0,Math.min(1,d))};
  // x,y in CSS pixels
  api.ripple=function(x,y,o){
    if(!api.ok||api.quality===0)return;
    o=o||{};const c=o.color||[.5,.9,.95];
    rips.push({x:x/W*asp,y:1-y/H,t0:real,amp:(o.amp==null?.6:o.amp)*(api.calm?.6:1),c});
    if(rips.length>N)rips.shift();
  };
  // rect in CSS pixels, level and incoming 0..1
  api.tank=function(i,t){tanks[i]=t};

  function setTank(i,Rloc,Sloc,Cloc){
    const t=tanks[i];
    if(!t||!t.rect){gl.uniform4f(Rloc,2,2,2,2);gl.uniform4f(Sloc,0,0,0,0);return}
    const r=t.rect;
    gl.uniform4f(Rloc,r.left/W,1-r.bottom/H,r.right/W,1-r.top/H);
    gl.uniform4f(Sloc,t.level,t.incoming||0,t.danger||0,t.fog||0);
    gl.uniform3f(Cloc,t.color[0],t.color[1],t.color[2]);
  }
  api.draw=function(dt){
    if(!api.ok||api.quality===0||document.hidden)return;
    real+=dt;clock=(clock+dt*(api.calm?.3:1))%2400;
    // trade resolution for speed when frames run long
    frames++;spent+=dt;
    if(spent>1.5){
      const avg=spent/frames;frames=0;spent=0;
      if(avg>.026&&scale>minScale){scale=Math.max(minScale,scale*.85);fast=0;api.resize()}
      else if(avg<.0185&&scale<maxScale){if(++fast>=3){scale=Math.min(maxScale,scale*1.12);fast=0;api.resize()}}
      else fast=0;
    }
    dangerNow+=(danger-dangerNow)*Math.min(1,dt*3);
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.useProgram(prog);
    gl.uniform2f(loc.uRes,canvas.width,canvas.height);
    gl.uniform1f(loc.uTime,clock);
    gl.uniform1f(loc.uMood,mood);
    gl.uniform1f(loc.uDanger,dangerNow);
    gl.uniform1f(loc.uRad,api.radius*canvas.width/W);
    for(let i=0;i<N;i++){
      const r=rips[i];
      if(r&&real-r.t0<3.4){rA[i*4]=r.x;rA[i*4+1]=r.y;rA[i*4+2]=real-r.t0;rA[i*4+3]=r.amp;rC[i*4]=r.c[0];rC[i*4+1]=r.c[1];rC[i*4+2]=r.c[2];rC[i*4+3]=0}
      else{rA[i*4+2]=-1;rA[i*4+3]=0}
    }
    while(rips.length&&real-rips[0].t0>=3.4)rips.shift();
    gl.uniform4fv(loc.uRip,rA.subarray(0,N*4));gl.uniform4fv(loc.uRipC,rC.subarray(0,N*4));
    setTank(0,loc.uRA,loc.uSA,loc.uCA);setTank(1,loc.uRB,loc.uSB,loc.uCB);
    gl.uniform2f(loc.uAg,tanks[0]?tanks[0].ag||0:0,tanks[1]?tanks[1].ag||0:0);
    gl.drawArrays(gl.TRIANGLES,0,3);
  };
  return api;
})();
