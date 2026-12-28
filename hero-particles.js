// Interactive particle field behind the homepage hero.
// Dots drift gently around a home point, scatter away from the cursor (or a finger),
// and spring back. Nearby dots link up with faint lines around the cursor.
// A click or tap sends a ripple through the field.
// Plain canvas 2D, no libraries. Pauses when the hero is off screen or the tab is hidden,
// and draws a still field for visitors who prefer reduced motion.
(function(){
  var hero=document.querySelector('.hero');
  if(!hero) return;
  var cv=document.createElement('canvas');
  cv.className='hero-particles';
  cv.setAttribute('aria-hidden','true');
  hero.insertBefore(cv,hero.firstChild);
  var ctx=cv.getContext('2d');
  if(!ctx) return;

  var still=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  var GLOW=[157,216,228], LIME=[223,228,86];
  var W=0,H=0,DPR=1,P=[],ripples=[];
  var mouse={x:-9999,y:-9999,on:false};
  var running=false,visible=true,raf=0,t0=performance.now();

  function build(){
    var r=hero.getBoundingClientRect();
    W=r.width;H=r.height;DPR=Math.min(window.devicePixelRatio||1,2);
    cv.width=Math.round(W*DPR);cv.height=Math.round(H*DPR);
    ctx.setTransform(DPR,0,0,DPR,0,0);
    // density scales with area, capped for big screens and phones
    var gap=W<700?30:34, cols=Math.ceil(W/gap)+1, rows=Math.ceil(H/gap)+1;
    P=[];
    for(var j=0;j<rows;j++)for(var i=0;i<cols;i++){
      if(Math.random()<.35) continue;
      var hx=i*gap+(Math.random()-.5)*gap*.9, hy=j*gap+(Math.random()-.5)*gap*.9;
      P.push({hx:hx,hy:hy,x:hx,y:hy,vx:0,vy:0,
        r:Math.random()<.08?1.9:.6+Math.random()*1.1,
        c:Math.random()<.06?LIME:GLOW,
        a:.25+Math.random()*.55,
        ph:Math.random()*6.283,sp:.4+Math.random()*.8});
    }
  }

  function step(now){
    var t=(now-t0)/1000, R=W<700?110:160, R2=R*R;
    ctx.clearRect(0,0,W,H);
    for(var k=ripples.length-1;k>=0;k--){ripples[k].r+=9; if(ripples[k].r>Math.max(W,H)) ripples.splice(k,1);}
    var near=[];
    for(var n=0;n<P.length;n++){
      var p=P[n];
      // home point wanders a little so the field never sits dead still
      var tx=p.hx+Math.sin(t*p.sp+p.ph)*6, ty=p.hy+Math.cos(t*p.sp*.8+p.ph)*6;
      p.vx+=(tx-p.x)*.012; p.vy+=(ty-p.y)*.012;
      if(mouse.on){
        var dx=p.x-mouse.x, dy=p.y-mouse.y, d2=dx*dx+dy*dy;
        if(d2<R2){
          var d=Math.sqrt(d2)||1, f=(1-d/R); f*=f*2.4;
          p.vx+=dx/d*f; p.vy+=dy/d*f;
          near.push(p);
        }
      }
      for(var q=0;q<ripples.length;q++){
        var rp=ripples[q], rx=p.x-rp.x, ry=p.y-rp.y, rd=Math.sqrt(rx*rx+ry*ry)||1, band=Math.abs(rd-rp.r);
        if(band<40){var g=(1-band/40)*rp.s*(1-rp.r/Math.max(W,H)); p.vx+=rx/rd*g; p.vy+=ry/rd*g;}
      }
      p.vx*=.88; p.vy*=.88; p.x+=p.vx; p.y+=p.vy;
      var sp=Math.min(1,Math.sqrt(p.vx*p.vx+p.vy*p.vy)/4);
      var c=p.c, a=Math.min(1,p.a+sp*.6);
      ctx.fillStyle='rgba('+c[0]+','+c[1]+','+c[2]+','+a+')';
      ctx.beginPath(); ctx.arc(p.x,p.y,p.r+sp*1.2,0,6.283); ctx.fill();
    }
    // faint links between the dots around the cursor
    if(near.length>1){
      ctx.lineWidth=.7;
      var L=70, L2=L*L;
      for(var a1=0;a1<near.length;a1++)for(var b1=a1+1;b1<near.length;b1++){
        var A=near[a1],B=near[b1],lx=A.x-B.x,ly=A.y-B.y,l2=lx*lx+ly*ly;
        if(l2<L2){
          ctx.strokeStyle='rgba('+GLOW[0]+','+GLOW[1]+','+GLOW[2]+','+(.28*(1-l2/L2))+')';
          ctx.beginPath();ctx.moveTo(A.x,A.y);ctx.lineTo(B.x,B.y);ctx.stroke();
        }
      }
    }
    if(running) raf=requestAnimationFrame(step);
  }

  function start(){ if(still||running||!visible||document.hidden) return; running=true; raf=requestAnimationFrame(step); }
  function stop(){ running=false; cancelAnimationFrame(raf); }

  function pos(e){var r=hero.getBoundingClientRect(); mouse.x=e.clientX-r.left; mouse.y=e.clientY-r.top; mouse.on=true;}
  hero.addEventListener('pointermove',pos,{passive:true});
  hero.addEventListener('pointerdown',function(e){pos(e); ripples.push({x:mouse.x,y:mouse.y,r:0,s:3.2});},{passive:true});
  hero.addEventListener('pointerleave',function(){mouse.on=false;});
  hero.addEventListener('pointerup',function(e){ if(e.pointerType!=='mouse') mouse.on=false; });

  var rt;
  window.addEventListener('resize',function(){clearTimeout(rt);rt=setTimeout(function(){build(); if(still) step(t0);},150);});
  document.addEventListener('visibilitychange',function(){document.hidden?stop():start();});
  if('IntersectionObserver' in window){
    new IntersectionObserver(function(es){visible=es[0].isIntersecting; visible?start():stop();}).observe(hero);
  }

  build();
  if(still) step(t0); else start();
})();
