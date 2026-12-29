/* FOGLIO: gruppo WhatsApp della gita. Le regole stanno in gruppi-wa.js. */
import * as R from './regole.js';
import * as G from './gruppi-wa.js';
export function gruppiWaPagine(K) {
  const { A, st, bott, foglio, chiudi, scarica, campo, piede, esc, pl, breve, T } = K, s = () => A.s, gita = id => R.gitaDi(s(), id), maiusc = t => t[0].toUpperCase() + t.slice(1);
  Object.assign(st, { gwBus: '' });
  const scelti = id => G.rubrica(s(), id, st.gwBus).persone;
  function foglioGruppo(id) {
    const g = gita(id); if (!g.bus.some(b => b.id === st.gwBus)) st.gwBus = ''; const X = G.rubrica(s(), id, st.gwBus), P = X.persone, piu = g.bus.length > 1, fatti = P.filter(x => x.stato === 'fatto').length, con = g.bus.filter(b => b.invito), tutti = con.length === g.bus.length, viste = st.gwBus ? g.bus.filter(b => b.id === st.gwBus) : g.bus;
    const riga = x => `<div><span><b>${esc(x.nomi.join(' / '))}</b><small>${[piu && x.corse.map(b => maiusc(G.nomeCorsa(g, b.id))).join(' e '), pl(x.posti, 'posto', 'posti')].filter(Boolean).join(', ')}${x.stato === 'fatto' ? '. <em class="ok">Invito aperto</em>' : x.stato === 'vecchio' ? '. <em class="att">Ha il link di prima</em>' : ''}</small></span>${x.link.length ? bott('gwInvita', x.stato === 'fatto' ? 'Di nuovo' : 'Invita', x.stato === 'fatto' ? '' : 'acc', `data-id="${id}" data-n="${x.n}"`) : '<span class="att">manca il link</span>'}</div>`;
    foglio(`<h2>Gruppo WhatsApp</h2><p>${esc(g.nome)}, ${breve(g.data)}. Da qui non parte niente da solo: si apre WhatsApp col testo pronto e invii tu.</p>
    ${piu ? `<div class="fila seg">${[['', 'Tutti'], ...g.bus.map((b, i) => [b.id, `Bus ${i + 1}`])].map(([k, t]) => bott('gwBus', t, '', `data-id="${id}" data-bus="${k}" aria-pressed="${k === st.gwBus}"`)).join('')}</div>` : ''}
    <details style="margin-top:16px"${tutti ? '' : ' open'}><summary><b>${tutti ? (piu ? 'Link dei gruppi salvati' : 'Link del gruppo salvato') : 'Prima cosa: il link del gruppo'}</b></summary><p class="nota">1. Crea il gruppo in WhatsApp${piu ? ', uno per ogni bus' : ''}.<br>2. Tocca il nome del gruppo, poi «Invita tramite link» e «Copia link».<br>3. Incollalo qui e salva.</p>
    ${g.chiusa ? '' : `<form data-form="gwLink"><input type="hidden" name="gita" value="${id}">${viste.map(b => campo('l-' + b.id, piu ? `Link del ${G.nomeCorsa(g, b.id)}` : 'Link del gruppo', b.invito?.link || '', 'text', 'inputmode="url" autocomplete="off" autocapitalize="off" placeholder="https://chat.whatsapp.com/…"')).join('')}${piu ? '<p class="nota">Un gruppo solo per tutta la gita? Incolla lo stesso link in ogni bus.</p>' : ''}<p class="err" role="alert"></p><div class="fila"><button class="bt si">Salva il link</button></div></form>`}</details>
    <div class="dati"><div><b>${fatti}</b><span>inviti aperti</span></div><div><b>${P.length - fatti}</b><span>da invitare</span></div>${X.senza.length ? `<div><b>${X.senza.length}</b><span>senza numero</span></div>` : ''}</div>
    <div class="el">${P.map(riga).join('') || '<p class="vuoto">Nessuno con un numero valido.</p>'}</div>
    ${X.senza.length ? `<p class="nota">Numero mancante o incompleto: ${X.senza.map(p => esc(p.nome)).join(', ')}.</p>` : ''}
    ${P.length ? `<p class="nota">Preferisci aggiungerli tu al gruppo? Copia i numeri o mettili in rubrica${st.gwBus ? ` (solo ${G.nomeCorsa(g, st.gwBus)})` : ''}.</p><div class="fila">${bott('gwCopia', 'Copia i numeri', '', `data-id="${id}"`)}${bott('gwVcf', 'Metti in rubrica', '', `data-id="${id}"`)}</div>` : ''}<div class="fila">${bott('chiudi', 'Chiudi', 'si')}</div>`);
  }
  const invita = ({ id, n }) => {
    const g = gita(id), x = G.rubrica(s(), id).persone.find(x => x.n === n); if (!x) return A.avviso('Persona non trovata: aggiorna.'); const t = G.testo(s(), id, n, A.chi);
    foglio(`<h2>${esc(x.nomi.join(' / '))} vuole entrare nel gruppo?</h2><p>Il link si manda solo a chi ha detto sì. Toccando «Ha detto sì» lo segno e si apre WhatsApp: l’invio lo fai tu.</p><div class="testo" style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(t)}</div>${x.manca.length ? `<p class="notap">Manca ancora il link del ${x.manca.map(b => G.nomeCorsa(g, b.id)).join(' e del ')}.</p>` : ''}<div class="fila"><a class="bt acc" target="_blank" rel="noopener" href="https://wa.me/${n}?text=${encodeURIComponent(t)}" data-gwinvito="${n}" data-id="${id}">Ha detto sì, apri WhatsApp</a>${bott('gruppoWa', 'Non ancora', '', `data-id="${id}"`)}</div>`);
  };
  document.addEventListener('click', e => { const a = e.target.closest('a[data-gwinvito]'); if (a) A.fai([G.segnaInvito, { gita: a.dataset.id, n: a.dataset.gwinvito }], 'Segnato: invito aperto', () => { if (document.querySelector('#foglio[open] [data-gwinvito]')) foglioGruppo(a.dataset.id); }); });
  const AZ = {
    gruppoWa: d => { const id = d.id || K.gitaOra().id; if (st.gwGita !== id) st.gwBus = ''; st.gwGita = id; foglioGruppo(id); }, gwBus: d => { st.gwBus = d.bus; foglioGruppo(d.id); }, gwInvita: invita,
    gwCopia: async d => { const v = scelti(d.id).map(x => '+' + x.n); try { await navigator.clipboard.writeText(v.join('\n')); A.avviso(pl(v.length, 'numero copiato', 'numeri copiati')); } catch { foglio(`<h2>Numeri</h2><p class="nota">Tieni premuto sul testo e scegli Copia.</p><div class="testo">${v.join('<br>')}</div><div class="fila">${bott('gruppoWa', 'Indietro', 'si', `data-id="${d.id}"`)}</div>`); } },
    gwVcf: async d => {
      const g = gita(d.id), f = new File([G.vcf(s(), d.id, scelti(d.id))], `DELGROSSO_${g.nome.replace(/[^\p{L}\d-]+/gu, '_').slice(0, 40)}_${g.data}.vcf`, { type: 'text/vcard' });
      if (navigator.canShare?.({ files: [f] })) try { return await navigator.share({ files: [f] }); } catch (e) { if (e.name === 'AbortError') return; } scarica(f.name, f);
    }
  };
  const FORM = { gwLink: d => { const id = T(d, 'gita'); return [[G.salvaLink, { gita: id, link: Object.fromEntries(gita(id).bus.map(b => [b.id, T(d, 'l-' + b.id)])) }], 'Link salvato', () => foglioGruppo(id)]; } };
  return { AZ, FORM };
}
