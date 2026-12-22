(() => {
  'use strict';
  const fog = () => window.__INKFRONT_FOG;
  function visible(p) {
    const f = fog();
    if (!f?.ctx || !f.canvas) return false;
    const x = Math.max(0, Math.min(f.canvas.width-1, Math.round(p.x*(f.scaleX ?? f.canvas.width/1600))));
    const y = Math.max(0, Math.min(f.canvas.height-1, Math.round(p.y*(f.scaleY ?? f.canvas.height/740))));
    try { return f.ctx.getImageData(x,y,1,1).data[3] <= 115; } catch (_) { return false; }
  }
  function ring(p, type, color, label = '') {
    if (!visible(p)) return;
    const canvas = document.getElementById('fog');
    if (!canvas?.parentElement) return;
    const el = document.createElement('div');
    el.className = 'if-combat-fx';
    el.style.cssText = 'position:absolute;pointer-events:none;z-index:7;left:'+p.x+'px;top:'+p.y+'px;width:32px;height:32px;border:3px '+(type==='ink'?'dashed':'solid')+' '+color+';border-radius:50%;box-shadow:0 0 3px #fff;display:grid;place-items:center;color:'+color+';font:bold 13px sans-serif;white-space:nowrap;text-shadow:0 0 3px white,0 0 3px white';
    el.textContent = label;
    canvas.parentElement.insertBefore(el, canvas);
    const anim = el.animate([{transform:'translate(-50%,-50%) scale(.65)',opacity:1},{transform:'translate(-50%,-50%) scale(1.65)',opacity:0}],{duration:type==='support'?850:500,easing:'ease-out'});
    anim.onfinish = () => el.remove();
    const check = () => { if (!el.isConnected) return; if (!visible(p)) { el.remove(); return; } requestAnimationFrame(check); };
    requestAnimationFrame(check);
  }
  function flash(unit) {
    if (!visible(unit) || !unit.element) return;
    const token = unit.element.querySelector('.unit-token') || unit.element;
    token.animate([{opacity:1},{opacity:.25},{opacity:1}],{duration:260});
  }
  function death(unit) {
    if (!visible(unit)) return;
    ring(unit,'death','#777','×');
  }
  window.InkfrontCombatFX = {
    contact(friendly,enemy,p) { ring(p,'hit','#e4a23b'); flash(friendly); flash(enemy); },
    support(unit,ink) { ring(unit,'support',ink==='red'?'#cf4d4d':'#17222d','耐'); },
    ink(p) { ring(p,'ink','#9b6746'); },
    death,
    reinforcement(p) { ring(p,'reinforcement','#775b91','増'); }
  };
  document.getElementById('devClearInk')?.addEventListener('click',()=>document.querySelectorAll('.if-combat-fx').forEach(e=>e.remove()));
})();