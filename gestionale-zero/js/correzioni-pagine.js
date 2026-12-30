/* FOGLI: un incasso da correggere, un rimborso anche di una parte, un gruppo che cambia bus. Le regole stanno in correzioni.js. */
import * as R from './regole.js';
import * as C from './correzioni.js';
export function correzioniPagine(K) {
  const { A, bott, foglio, campo, soldi, scelta, piede, metodi, esc, eur, pl, breve, cent, T } = K, s = () => A.s, trova = id => s().movimenti.find(m => m.id === id), giornoMov = m => m.giorno || R.giornoDi(m.ora);
  const nomeBus = (g, id) => { const i = g.bus.findIndex(b => b.id === id); return `Bus ${i + 1}, ${R.mezzoDi(s(), g.bus[i]).breve}`; };

  /* ---------- incassi ---------- */
  const elenco = id => { const L = C.pagamenti(s(), id); return L.length ? `<div class="el">${L.map(m => `<button data-az="pagamento" data-id="${m.id}"><span><b>${m.tipo === 'rimborso' ? 'Restituiti' : 'Incassati'}</b><small>${breve(giornoMov(m))}, ${esc(m.metodo)}${m.chi && m.chi !== m.metodo ? `, ${esc(m.chi)}` : ''}</small></span><span class="q">${m.tipo === 'rimborso' ? '−' : ''}${eur(m.cent)}</span></button>`).join('')}</div>` : ''; };
  function pagamento(id) {
    const m = trova(id); if (!m) return A.avviso('Registrazione non trovata: aggiorna.'); if (m.tx) return K.AZ.ppTx({ id: m.tx });
    const no = C.fermo(s(), m), p = m.pren && R.prenDi(s(), m.pren), nome = p ? p.nome : m.nota || 'Noleggio', reso = m.tipo === 'rimborso' || m.tipo === 'spesa';
    foglio(`<h2>${reso ? 'Rimborso a' : 'Incasso di'} ${esc(nome)}</h2><p>${breve(giornoMov(m))}, ${esc(m.metodo)}, ${m.chi ? `preso da ${esc(m.chi)}` : 'non si sa chi l’ha preso'}${m.num ? `. Ricevuta ${esc(m.num)}` : ''}</p><div class="utile"><b style="font-size:52px">${reso ? '−' : '+'}${eur(m.cent)}</b></div>${no ? `<p class="notap">${no}</p>` : ''}
    <div class="fila">${no ? '' : bott('correggiPag', p ? 'Correggi' : 'Cambia chi l’ha preso', 'acc', `data-id="${id}"`)}${bott('ricevutaPag', 'Ricevuta PDF', '', `data-id="${id}"`)}${p ? bott('passeggero', 'Apri la prenotazione', '', `data-id="${p.id}"`) : ''}${no || !p ? '' : bott('cancellaPag', 'Cancella', 'via', `data-id="${id}"`)}${bott('chiudi', 'Chiudi', 'si')}</div>`);
  }
  const avvisoConta = m => m.metodo === 'Contanti' && C.contataDopo(s(), m) ? `<p class="notap">Dopo questa registrazione ${esc(m.chi)} ha contato la cassa e c’era una differenza. Se era per questo errore, dopo la correzione va ricontata.</p>` : '';
  function modulo(id) {
    const m = trova(id), p = m.pren && R.prenDi(s(), m.pren), M = R.METODI.includes(m.metodo) ? R.METODI : [m.metodo, ...R.METODI], O = s().operatori.includes(m.chi) ? s().operatori : [['', 'Scegli'], ...s().operatori];
    foglio(`<h2>${p ? 'Correggi' : 'Chi ha preso i soldi'}</h2><p>${esc(p ? p.nome : m.nota || 'Noleggio')}. Resta traccia nel registro${p ? ' e la ricevuta tiene il suo numero' : ''}.</p><form data-form="correggiPag"><input type="hidden" name="id" value="${id}">${p ? `${soldi('cent', 'Importo giusto', m.cent, 'required')}<fieldset class="tocchi"><legend>Come</legend>${M.map(x => `<label><input type="radio" name="metodo" value="${esc(x)}"${x === m.metodo ? ' checked' : ''}><span>${esc(x)}</span></label>`).join('')}</fieldset>${campo('giorno', 'Giorno', giornoMov(m), 'date', 'required')}` : ''}${scelta('chi', 'Chi ha preso i soldi', O, m.chi)}${avvisoConta(m)}${piede('Salva la correzione')}</form>`);
  }

  /* ---------- rimborso, anche di una parte ---------- */
  function rimborsa(id) {
    const p = R.prenDi(s(), id), g = R.gitaDi(s(), p.gita), max = R.pagatoAltrove(s(), id), uno = Math.min(max, R.prezzoDi(g, p.fermata)), giu = !p.annullata && !p.gruppo && !g.chiusa;
    foglio(`<h2>Restituisci soldi</h2><p>${esc(p.nome)}. Puoi restituire fino a ${eur(max)}${R.pagato(s(), id) > max ? ', il resto è passato da PayPal' : ''}.</p><form data-form="rimborsa"><input type="hidden" name="id" value="${id}">${soldi('cent', 'Quanto restituisci', p.annullata ? max : 0, 'required')}<div class="svelti">${[['Tutto', max], ...(p.posti.length > 1 && uno < max ? [['Una persona', uno]] : [])].map(([t, v]) => `<button type="button" data-az="rimbQuota" data-v="${v}">${t}</button>`).join('')}</div>${metodi().replace('Come paga', 'Come li restituisci')}${giu ? '<label class="spunta"><input type="checkbox" name="giu" checked>Abbassa anche il totale da pagare</label><p class="nota">Se togli la spunta, la cifra restituita risulta di nuovo da pagare.</p>' : ''}${piede('Registra rimborso')}</form>`);
  }

  /* ---------- gruppi tra i bus ---------- */
  function scegliChi(id, da, scelti = []) {
    const g = R.gitaDi(s(), id); if (g.bus.length < 2) return foglio(`<h2>Sposta tra i bus</h2><p>Questa gita ha un bus solo.</p><div class="fila">${bott('chiudi', 'Chiudi', 'si')}</div>`);
    const b = da || g.bus[0].id, P = R.sulBus(s(), id, b).sort((x, y) => x.nome.localeCompare(y.nome, 'it')), altri = g.bus.filter(x => x.id !== b);
    foglio(`<h2>Sposta tra i bus</h2><p>${esc(g.nome)}, ${breve(g.data)}. Da quale bus partono?</p><div class="fila seg">${g.bus.map(x => bott('gruppoDa', nomeBus(g, x.id), '', `data-id="${id}" data-bus="${x.id}" aria-pressed="${x.id === b}"`)).join('')}</div>
    ${P.length ? `<form data-form="gruppoChi"><input type="hidden" name="gita" value="${id}"><fieldset class="tocchi"><legend>Chi si sposta</legend>${P.map(p => `<label><input type="checkbox" name="pren" value="${p.id}"${scelti.includes(p.id) ? ' checked' : ''}><span>${esc(p.nome)}<small>${pl(p.posti.length, 'posto', 'posti')}: ${p.posti.join(', ')}</small></span></label>`).join('')}</fieldset>${altri.length > 1 ? scelta('a', 'Su quale bus', altri.map(x => [x.id, `${nomeBus(g, x.id)}, ${R.postiLiberi(s(), id, x.id).length} liberi`])) : `<input type="hidden" name="a" value="${altri[0].id}"><p class="nota">Vanno su ${nomeBus(g, altri[0].id)}: ${R.postiLiberi(s(), id, altri[0].id).length} posti liberi.</p>`}${piede('Scegli i posti')}</form>` : '<p class="vuoto">Su questo bus non c’è nessuno.</p>'}`);
  }
  function scegliDove(gita, pren, a) {
    const g = R.gitaDi(s(), gita), P = pren.map(id => R.prenDi(s(), id)), n = P.reduce((k, p) => k + p.posti.length, 0), proposti = R.vicini(s(), gita, a, n), X = C.postiArrivo(s(), gita, a);
    foglio(`<h2>Posti su ${nomeBus(g, a)}</h2><p>${esc(P.map(p => p.nome).join(', '))}: ${pl(n, 'persona', 'persone')}. ${proposti.length ? 'Ti propongo i posti più vicini tra loro.' : 'Non ci sono abbastanza posti liberi: tocca anche chi fa cambio.'}</p><form data-form="gruppoVa" data-n="${n}"><input type="hidden" name="gita" value="${gita}"><input type="hidden" name="a" value="${a}">${pren.map(id => `<input type="hidden" name="pren" value="${id}">`).join('')}
    <fieldset class="tocchi"><legend>Tocca un nome per fare cambio</legend>${X.map(x => `<label><input type="checkbox" name="posto" value="${x.n}" data-di="${x.di?.id || ''}"${proposti.includes(x.n) ? ' checked' : ''}><span>${x.n}${x.di ? `<small>${esc(x.di.nome)}</small>` : ''}</span></label>`).join('')}</fieldset><div id="gruppoEsito" role="status"></div>${piede('Sposta')}</form>`); racconta();
  }
  const letto = f => { const d = new FormData(f); return { gita: T(d, 'gita'), a: T(d, 'a'), pren: d.getAll('pren'), posti: d.getAll('posto').map(Number) }; };
  /* dice subito come finisce, prima di salvare */
  function racconta() {
    const f = document.querySelector('form[data-form=gruppoVa]'), box = f?.querySelector('#gruppoEsito'); if (!box) return; const d = letto(f);
    try { const x = C.pianoGruppo(s(), d), riga = (p, b) => `<div><span><b>${esc(p.nome)}</b><small>${nomeBus(x.g, b)}</small></span><span class="q">${x.nuovi.get(p.id).join(', ')}</span></div>`; box.innerHTML = `<h3 style="margin:16px 0 6px">Come si siedono</h3><div class="el">${x.vanno.map(p => riga(p, x.a)).join('')}${x.vengono.map(p => riga(p, x.da)).join('')}</div>`; }
    catch (e) { box.innerHTML = `<p class="nota no">${esc(e.message)}</p>`; }
  }
  document.addEventListener('change', e => { const f = e.target.closest?.('form[data-form=gruppoVa]'); if (!f || e.target.name !== 'posto') return; if (e.target.dataset.di) for (const x of f.querySelectorAll('[name=posto]')) if (x.dataset.di === e.target.dataset.di) x.checked = e.target.checked; racconta(); });

  const AZ = {
    pagamento: d => pagamento(d.id), correggiPag: d => modulo(d.id), rimborsa: d => rimborsa(d.id), rimbQuota: d => { document.querySelector('#f-cent').value = String(+d.v / 100).replace('.', ','); },
    cancellaPag: d => { const m = trova(d.id), p = R.prenDi(s(), m.pren); foglio(`<h2>Cancellare questa registrazione?</h2><p>${esc(p.nome)}, ${eur(m.cent)}, ${esc(m.metodo)}. Serve solo se è stata scritta per sbaglio: per ridare i soldi usa «Restituisci soldi».</p><form data-form="cancellaPag"><input type="hidden" name="id" value="${d.id}">${campo('motivo', 'Motivo', '', 'text', 'required minlength="3"')}${avvisoConta(m)}${piede('Cancella', 'via')}</form>`); },
    traBus: d => { const p = d.pren && R.prenDi(s(), d.pren); scegliChi(p ? p.gita : d.id || K.gitaOra().id, p?.bus, p ? [p.id] : []); }, gruppoDa: d => scegliChi(d.id, d.bus)
  };
  const FORM = {
    correggiPag: d => { const m = trova(T(d, 'id')); return [[C.correggi, { mov: m.id, chi: T(d, 'chi'), ...(m.pren ? { cent: cent(T(d, 'cent')), metodo: T(d, 'metodo'), giorno: T(d, 'giorno') } : {}) }], 'Correzione salvata', () => m.pren && K.AZ.passeggero({ id: m.pren })]; },
    cancellaPag: d => { const m = trova(T(d, 'id')); return [[C.cancella, { mov: m.id, motivo: T(d, 'motivo') }], 'Registrazione cancellata', () => K.AZ.passeggero({ id: m.pren })]; },
    rimborsa: d => {
      const p = R.prenDi(s(), T(d, 'id')), c = cent(T(d, 'cent')), giu = !!d.get('giu') && Math.min(c, p.totale);
      return [[R.rimborsa, { pren: p.id, cent: c, metodo: T(d, 'metodo') }, '', ...(giu ? [R.modifica, { pren: p.id, nome: p.nome, tel: p.tel, fermata: p.fermata, posti: p.posti, totale: p.totale - giu }, ''] : [])], 'Rimborso registrato', () => K.AZ.passeggero({ id: p.id })];
    },
    gruppoChi: d => { const pren = d.getAll('pren'); if (!pren.length) throw new Error('Scegli chi spostare.'); scegliDove(T(d, 'gita'), pren, T(d, 'a')); return null; },
    gruppoVa: (d, f) => [[C.spostaGruppo, letto(f)], 'Spostati']
  };
  return { AZ, FORM, elenco };
}
