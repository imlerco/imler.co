// Interactive particle field behind the homepage hero.
// Dots drift gently around a home point. Near the cursor (or a finger) they light up,
// lean in slightly and join into constellations: each lit star links to its nearest
// lit neighbours as a tree, so the lines read as star-chart shapes, not a mesh.
// The shapes draw in as the cursor arrives and fade as it leaves.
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
        a:.25+Math.random()*.55,lit:0,
        ph:Math.random()*6.283,sp:.4+Math.random()*.8});
    }
  }

  function step(now){
    var t=(now-t0)/1000, R=W<700?130:190, R2=R*R, M=Math.max(W,H);
    ctx.clearRect(0,0,W,H);
    for(var k=ripples.length-1;k>=0;k--){ripples[k].r+=9; if(ripples[k].r>M) ripples.splice(k,1);}
    var lit=[];
    for(var n=0;n<P.length;n++){
      var p=P[n];
      // home point wanders a little so the field never sits dead still
      var tx=p.hx+Math.sin(t*p.sp+p.ph)*6, ty=p.hy+Math.cos(t*p.sp*.8+p.ph)*6, on=0;
      if(mouse.on){
        var dx=mouse.x-p.hx, dy=mouse.y-p.hy, d2=dx*dx+dy*dy;
        if(d2<R2){ on=1-Math.sqrt(d2)/R; tx+=dx*on*.12; ty+=dy*on*.12; }  // lean in toward the cursor
      }
      p.lit+=((on>0?Math.min(1,on*1.6):0)-p.lit)*(on>0?.12:.05);
      p.vx+=(tx-p.x)*.012; p.vy+=(ty-p.y)*.012;
      for(var q=0;q<ripples.length;q++){
        var rp=ripples[q], rx=p.x-rp.x, ry=p.y-rp.y, rd=Math.sqrt(rx*rx+ry*ry)||1, band=Math.abs(rd-rp.r);
        if(band<40){var g=(1-band/40)*rp.s*(1-rp.r/M); p.vx+=rx/rd*g; p.vy+=ry/rd*g;}
      }
      p.vx*=.88; p.vy*=.88; p.x+=p.vx; p.y+=p.vy;
      if(p.lit>.02) lit.push(p);
    }
    // constellations: a minimum spanning tree over the lit stars, skipping long links,
    // so each cluster becomes a branching star-chart figure
    if(lit.length>1){
      var L=W<700?80:95, L2=L*L, inT=[], best=[], from=[], i, j;
      for(i=0;i<lit.length;i++){inT[i]=false;best[i]=Infinity;from[i]=-1;}
      ctx.lineWidth=1; ctx.lineCap='round';
      for(var c=0;c<lit.length;c++){
        // start a new figure from any star not yet placed
        var u=-1;
        for(i=0;i<lit.length;i++) if(!inT[i]&&(u<0||best[i]<best[u])) u=i;
        inT[u]=true;
        if(from[u]>=0&&best[u]<L2){
          var A=lit[u],B=lit[from[u]], a=Math.min(A.lit,B.lit)*(1-best[u]/L2*.5);
          ctx.strokeStyle='rgba('+GLOW[0]+','+GLOW[1]+','+GLOW[2]+','+(.55*a)+')';
          ctx.beginPath();ctx.moveTo(A.x,A.y);ctx.lineTo(B.x,B.y);ctx.stroke();
        }
        for(j=0;j<lit.length;j++) if(!inT[j]){
          var ex=lit[u].x-lit[j].x, ey=lit[u].y-lit[j].y, e2=ex*ex+ey*ey;
          if(e2<best[j]){best[j]=e2;from[j]=u;}
        }
      }
    }
    for(n=0;n<P.length;n++){
      p=P[n];
      var c2=p.c, al=Math.min(1,p.a+p.lit*.6), rr=p.r+p.lit*1.1;
      if(p.lit>.3){ // soft halo on the brightest stars
        ctx.fillStyle='rgba('+c2[0]+','+c2[1]+','+c2[2]+','+(p.lit*.12)+')';
        ctx.beginPath(); ctx.arc(p.x,p.y,rr*3.2,0,6.283); ctx.fill();
      }
      ctx.fillStyle='rgba('+c2[0]+','+c2[1]+','+c2[2]+','+al+')';
      ctx.beginPath(); ctx.arc(p.x,p.y,rr,0,6.283); ctx.fill();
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
