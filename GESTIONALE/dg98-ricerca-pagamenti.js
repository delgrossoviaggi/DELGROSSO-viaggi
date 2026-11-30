/* DG98 · Barra di ricerca nella pagina Pagamenti della versione web.
   Cerca su tutto quello che si vede nella riga: cliente, numero di ricevuta, viaggio o noleggio,
   tipo, importo, modo, stato e chi ha incassato. Più parole = tutte devono comparire. */
(()=>{
  if(window.__dg98)return;window.__dg98=true;
  const fold=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
  const euro=n=>new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR'}).format(n||0);
  let q='';
  const css=document.createElement('style');
  css.textContent='.dg98-bar{display:flex;flex-direction:column;gap:6px;margin:12px 0 0}.dg98-bar input{width:100%;min-height:46px;font-size:15px;padding:10px 14px;border:1px solid #D7E0EA;border-radius:12px;background:#fff;color:#13212F;font-family:inherit}.dg98-bar input:focus{outline:none;border-color:#1D4A80;box-shadow:0 0 0 3px rgba(226,163,43,.35)}.dg98-info{font-size:13px;color:#5A6B7E;min-height:18px}';
  document.head.appendChild(css);
  function bar(){
    const page=document.getElementById('page-pagamenti');if(!page)return null;
    let b=document.getElementById('dg98PayBar');
    if(!b){
      const card=page.querySelector('.table-card');if(!card)return null;
      b=document.createElement('div');b.id='dg98PayBar';b.className='dg98-bar';
      b.innerHTML='<input id="dg98PayQ" type="search" placeholder="Cerca chi ha pagato: nome, n. ricevuta, viaggio, importo, chi ha incassato…" aria-label="Cerca nei pagamenti" autocomplete="off"><span id="dg98PayInfo" class="dg98-info" aria-live="polite"></span>';
      card.parentNode.insertBefore(b,card);
      const inp=b.querySelector('input');inp.value=q;
      inp.addEventListener('input',()=>{q=inp.value;apply()});
    }
    /* sempre subito sopra la tabella (altri moduli aggiungono riquadri nella stessa pagina) */
    const card=page.querySelector('.table-card');
    if(card&&b.nextElementSibling!==card)card.parentNode.insertBefore(b,card);
    return b;
  }
  const amountOf=tr=>{const td=tr.children[5];if(!td)return 0;const t=String(td.textContent||'').replace(/\s/g,'');const m=t.match(/-?[\d.]+(,\d+)?/);if(!m)return 0;const v=Number(m[0].replace(/\./g,'').replace(',','.'));return /^-|−/.test(t)?-Math.abs(v):v};
  function apply(){
    if(!bar())return;
    const body=document.getElementById('paymentsTable');if(!body)return;
    const terms=fold(q).trim().split(/\s+/).filter(Boolean);
    let shown=0,sum=0;
    for(const tr of body.querySelectorAll(':scope>tr')){
      if(tr.querySelector('td.empty'))continue;
      const ok=!terms.length||terms.every(t=>fold(tr.textContent).includes(t));
      tr.hidden=!ok;
      if(ok&&terms.length){shown++;sum+=amountOf(tr)}
    }
    const info=document.getElementById('dg98PayInfo');
    if(info)info.textContent=terms.length?(shown?shown+(shown===1?' pagamento trovato':' pagamenti trovati')+' · totale '+euro(Math.round(sum*100)/100):'Nessun pagamento trovato.'):'';
  }
  const old=window.renderPayments;
  if(typeof old==='function')window.renderPayments=function(){const r=old.apply(this,arguments);try{apply()}catch(_){}return r};
  const watch=()=>{const body=document.getElementById('paymentsTable');if(!body||body.__dg98)return;body.__dg98=true;new MutationObserver(()=>{if(q)apply()}).observe(body,{childList:true})};
  watch();apply();
  document.addEventListener('DOMContentLoaded',()=>{watch();apply()});
})();
