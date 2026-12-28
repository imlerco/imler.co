(function(){
  var b=document.querySelector('.menu-btn'), m=document.getElementById('mnav');
  if(!b||!m) return;
  function set(o){b.setAttribute('aria-expanded',o);b.setAttribute('aria-label',o?'Close menu':'Open menu');m.classList.toggle('open',o)}
  b.addEventListener('click',function(){set(b.getAttribute('aria-expanded')!=='true')});
  m.addEventListener('click',function(e){if(e.target.closest('a'))set(false)});
  document.addEventListener('keydown',function(e){if(e.key==='Escape')set(false)});
  document.addEventListener('click',function(e){if(!e.target.closest('.nav'))set(false)});
  window.addEventListener('resize',function(){if(window.innerWidth>860)set(false)});
})();

// "Back to UX work": visitors who came from the UX site (/ux) get a button
// back to it on the pages /ux links to. Visiting the main homepage turns it off.
(function(){
  var K='imler-from-ux', p=location.pathname.replace(/index\.html$/,''), s;
  try{s=window.sessionStorage}catch(e){return}
  if(p==='/'){s.removeItem(K);return}
  if(/^\/ux\/?$/.test(p)){s.setItem(K,'1');return}
  if(/[?&]from=ux(&|$)/.test(location.search)) s.setItem(K,'1');
  if(s.getItem(K)!=='1') return;
  var a=document.createElement('a');
  a.className='btn btn-light back-ux';
  a.href='/ux/#work';
  a.innerHTML='<svg viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M13 7H1M6 2L1 7l5 5" stroke="currentColor" stroke-width="1.6"/></svg> Back to UX work';
  document.body.appendChild(a);
})();
