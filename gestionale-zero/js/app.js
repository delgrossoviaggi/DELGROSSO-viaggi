/* SCHERMATE. Disegnano lo stato e chiamano le operazioni di regole.js; nessun calcolo sui soldi viene fatto qui. */
import * as R from './regole.js';
import { apri, salva, crea, OPERATORI } from './demo.js';
const $ = q => document.querySelector(q), oggi = R.giornoDi(new Date());
let S = apri(oggi), scheda = 'posti', scelti = new Set(), cambia = '', cerca = '', timer;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eur = c => (c / 100).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' });
const cent = t => { const x = String(t).trim().replace(/\s|€/g, ''); return /^\d+([.,]\d{1,2})?$/.test(x) ? Math.round(parseFloat(x.replace(',', '.')) * 100) : NaN; };
const inCampo = c => (c / 100).toFixed(2).replace('.', ',');
const data = (g, o) => new Date(g + 'T12:00:00Z').toLocaleDateString('it-IT', { timeZone: 'UTC', ...o });
const lunga = g => data(g, { weekday: 'long', day: 'numeric', month: 'long' });
const tra = g => { const n = R.giorniTra(oggi, g); return n === 0 ? 'oggi' : n === 1 ? 'domani' : n > 1 ? `tra ${n} giorni` : n === -1 ? 'ieri' : `${-n} giorni fa`; };
const pers = n => n === 1 ? '1 persona' : n + ' persone', STATO = { pagato: 'Pagato', acconto: 'Acconto', dapagare: 'Da pagare' };
const chi = () => $('#operatore').value;
const ctx = () => ({ id: crypto.randomUUID ? crypto.randomUUID() : 'i' + Date.now() + Math.random(), chi: chi(), ora: new Date().toISOString() });
function avvisa(t) { $('#avviso').textContent = t; clearTimeout(timer); timer = setTimeout(() => $('#avviso').textContent = '', 3200); }
function fai(op, d, detto, c = ctx()) { S = op(S, d, c); salva(oggi, S); disegna(); avvisa(detto); return c.id; }

/* ---------- pagine ---------- */
const ordinate = () => [...S.gite].sort((a, b) => a.data.localeCompare(b.data));
function pullman(g) {
  let h = ''; const f = Math.ceil(g.posti / 4);
  for (let r = 0; r < f; r++) for (let c = 0; c < 5; c++) { if (c === 2) { h += '<b></b>'; continue; } const n = r * 4 + (c > 2 ? c : c + 1); const p = n <= g.posti && R.occupante(S, g.id, n); h += n > g.posti ? '<b></b>' : `<i class="${p ? R.statoPag(S, p) : ''}"></i>`; }
  return `<div class="pullman" aria-hidden="true">${h}</div>`;
}
const cifre = xs => `<div class="cifre">${xs.map(([b, t]) => `<div><b>${b}</b><span>${t}</span></div>`).join('')}</div>`;
const rigaGita = g => { const c = R.contoGita(S, g.id); return `<li><a class="voce" href="#gita-${esc(g.id)}"><span class="data">${data(g.data, { day: 'numeric' })}<small>${data(g.data, { month: 'short' })}</small></span><span class="corpo"><b>${esc(g.nome)}</b><small>${g.chiusa ? 'Chiusa' : tra(g.data)}, ${c.persone} su ${g.posti} posti</small><span class="barra" style="display:block"><i style="width:${c.persone / g.posti * 100}%"></i></span></span><span class="num">${eur(c.incassato)}</span></a></li>`; };
const rigaPren = (p, sotto) => `<li><button class="voce" data-a="pren" data-id="${esc(p.id)}"><span class="corpo"><b>${esc(p.nome)}</b><small>${sotto || `${pers(p.posti.length)}, posti ${p.posti.join(', ')}`}</small></span><span class="num ${R.statoPag(S, p) === 'dapagare' ? 'err' : ''}">${p.annullata ? 'Annullata' : R.residuo(S, p) ? 'mancano ' + eur(R.residuo(S, p)) : 'Pagato'}</span></button></li>`;
function pOggi() {
  const g = ordinate().find(x => x.data >= oggi && !x.chiusa), cose = R.daFare(S, oggi), T = { scaduta: 'Nessun acconto nei termini: posti da liberare', saldo: 'Saldo da incassare prima della partenza', rimborso: 'Prenotazione annullata: soldi da restituire', chiudi: 'Gita passata: controlla i conti e chiudila' };
  const c = g && R.contoGita(S, g.id);
  return `${g ? `<a class="prossima" href="#gita-${esc(g.id)}"><span class="sub">Prossima partenza, ${tra(g.data)}</span><h1>${esc(g.nome)}</h1><span class="sub">${lunga(g.data)}</span>${pullman(g)}${cifre([[`${c.persone} su ${g.posti}`, 'posti venduti'], [eur(c.incassato), 'incassati'], [eur(c.daIncassare), 'da incassare']])}</a>` : '<h1>Nessuna gita in programma</h1>'}
  <div class="due"><section><h2>Da fare adesso${cose.length ? ` (${cose.length})` : ''}</h2>${cose.length ? `<ul class="lista">${cose.map(x => x.p ? `<li><button class="voce" data-a="pren" data-id="${esc(x.p.id)}"><span class="corpo"><b>${esc(x.p.nome)}</b><small>${T[x.tipo]}<br>${esc(x.g.nome)}</small></span><span class="num">${eur(x.cent)}</span></button></li>` : `<li><a class="voce" href="#gita-${esc(x.g.id)}"><span class="corpo"><b>${esc(x.g.nome)}</b><small>${T.chiudi}</small></span></a></li>`).join('')}</ul>` : '<p class="sub">Tutto a posto.</p>'}</section>
  <section><h2>Prossime gite</h2><ul class="lista">${ordinate().filter(x => x.data >= oggi && x !== g).map(rigaGita).join('')}</ul><h2>Ultime operazioni</h2><ul class="lista">${S.registro.slice(0, 6).map(r => `<li class="voce"><span class="corpo">${esc(r.testo)}<small>${esc(r.chi)}, ${tra(R.giornoDi(r.ora))}</small></span></li>`).join('')}</ul></section></div>`;
}
function pGite() {
  const o = ordinate(), f = o.filter(g => g.data >= oggi), v = o.filter(g => g.data < oggi).reverse();
  return `<div class="fila tra"><h1>Gite</h1><button class="btn pri" data-a="nuovaGita">Nuova gita</button></div><h2>In programma</h2><ul class="lista">${f.map(rigaGita).join('')}</ul>${v.length ? `<h2>Passate</h2><ul class="lista">${v.map(rigaGita).join('')}</ul>` : ''}`;
}
function pGita(id) {
  const g = S.gite.find(x => x.id === id); if (!g) return '<h1>Gita non trovata</h1><p><a href="#gite">Torna alle gite</a></p>';
  const c = R.contoGita(S, id), pc = cambia && S.prenotazioni.find(p => p.id === cambia);
  let corpo;
  if (scheda === 'posti') {
    let m = ''; for (let r = 0; r < Math.ceil(g.posti / 4); r++) for (let k = 0; k < 5; k++) { const n = r * 4 + (k > 2 ? k : k + 1); if (k === 2 || n > g.posti) { m += '<span></span>'; continue; } const p = R.occupante(S, id, n), sc = scelti.has(n); m += `<button class="posto ${sc ? 'scelto' : p && !(pc && p.id === pc.id) ? R.statoPag(S, p) : ''}" data-a="posto" data-n="${n}" aria-label="Posto ${n}, ${sc ? 'scelto' : p ? esc(p.nome) + ', ' + STATO[R.statoPag(S, p)] : 'libero'}">${n}</button>`; }
    const n = scelti.size, da = pc ? pc.posti.length : 0;
    corpo = `<div class="piante"><div><div class="bus"><p>Fronte del bus</p><div>${m}</div></div><p class="spiega">Blu pieno: pagato. Blu chiaro: acconto. Bordo rosso: da pagare. Grigio: libero.</p>
      ${n || pc ? `<div class="azione fila tra"><b>${pc ? `${esc(pc.nome)}: scelti ${n} di ${da}` : n === 1 ? 'Posto ' + [...scelti][0] : n + ' posti scelti'}</b><span class="fila">${pc ? `<button class="btn" data-a="posLascia">Lascia</button><button class="btn" data-a="posOk" ${n === da ? '' : 'disabled'}>Salva</button>` : '<button class="btn" data-a="posLascia">Lascia</button><button class="btn" data-a="prenota">Prenota</button>'}</span></div>` : ''}</div>
      <section><h2>Prenotazioni</h2><p class="sub">Tocca i posti liberi per prenotare, o un nome per aprirlo.</p><ul class="lista">${R.attive(S, id).map(p => rigaPren(p)).join('') || '<li class="sub">Ancora nessuna.</li>'}</ul></section></div>`;
  } else if (scheda === 'partenza') corpo = R.perFermata(S, id).map(f => `<h2>${esc(f.nome)}, ${pers(f.lista.reduce((a, p) => a + p.posti.length, 0))}</h2><ul class="lista">${f.lista.map(p => `<li class="voce"><label class="spunta corpo"><input type="checkbox" data-a="salito" data-id="${esc(p.id)}" ${p.salito ? 'checked' : ''} ${g.chiusa ? 'disabled' : ''}><span><b>${esc(p.nome)}</b><small>${pers(p.posti.length)}, posti ${p.posti.join(', ')}</small></span></label>${R.residuo(S, p) ? `<button class="btn" data-a="pren" data-id="${esc(p.id)}">Mancano ${eur(R.residuo(S, p))}</button>` : ''}</li>`).join('') || '<li class="sub">Nessuno.</li>'}</ul>`).join('');
  else { const sp = S.movimenti.filter(m => m.tipo === 'spesa' && m.gita === id);
    corpo = `${cifre([[eur(c.incassato), 'incassati'], [eur(c.spese), 'spese'], [eur(c.margine), 'margine'], [eur(c.daIncassare), 'da incassare']])}<h2>Spese</h2><ul class="lista">${sp.map(m => `<li class="voce"><span class="corpo"><b>${esc(m.categoria)}</b><small>${esc(m.chi)}, ${esc(m.metodo)}</small></span><span class="num">${eur(m.cent)}</span></li>`).join('') || '<li class="sub">Nessuna spesa.</li>'}</ul><p class="fila" style="margin-top:18px">${g.chiusa ? '<button class="btn pri" data-a="riapri">Riapri la gita</button>' : '<button class="btn pri" data-a="spesa">Aggiungi spesa</button><button class="btn" data-a="chiudi">Chiudi la gita</button>'}</p>`; }
  return `<p><a href="#gite" style="color:var(--blu2)">Tutte le gite</a></p><h1>${esc(g.nome)}</h1><p class="sub">${lunga(g.data)}, ${eur(g.prezzo)} a persona, ${c.persone} su ${g.posti} posti${g.chiusa ? '. <b>Gita chiusa</b>' : ''}</p>
  <div class="schede" role="tablist">${[['posti', 'Posti'], ['partenza', 'Partenza'], ['conti', 'Conti']].map(([k, t]) => `<button role="tab" aria-selected="${scheda === k}" data-a="scheda" data-k="${k}">${t}</button>`).join('')}</div>${corpo}`;
}
function clientiLista() {
  const q = cerca.toLowerCase().trim(), ps = S.prenotazioni.filter(p => !q || (p.nome + ' ' + p.tel).toLowerCase().includes(q));
  return ps.map(p => rigaPren(p, `${esc(R.gitaDi(S, p.gita).nome)}, ${pers(p.posti.length)}${p.tel ? ', ' + esc(p.tel) : ''}`)).join('') || '<li class="sub">Nessun risultato.</li>';
}
const pClienti = () => `<h1>Clienti</h1><label class="campo">Cerca per nome o telefono<input id="cerca" type="search" value="${esc(cerca)}" autocomplete="off"></label><ul class="lista" id="clienti">${clientiLista()}</ul>`;
function pSoldi() {
  const N = { incasso: 'Incasso', rimborso: 'Rimborso', spesa: 'Spesa', consegna: 'Consegna' };
  return `<div class="fila tra"><h1>Contanti in cassa</h1><button class="btn pri" data-a="consegna">Consegna contanti</button></div><div style="margin:18px 0">${cifre(OPERATORI.map(o => [eur(R.cassa(S, o)), esc(o)]))}</div><p class="sub">POS e bonifici sono nei conti delle gite, non qui.</p>
  <h2>Ultimi movimenti</h2><ul class="lista">${[...S.movimenti].sort((a, b) => b.ora.localeCompare(a.ora)).slice(0, 40).map(m => `<li class="voce"><span class="corpo"><b>${N[m.tipo]}${m.pren ? ', ' + esc(R.prenDi(S, m.pren).nome) : m.categoria ? ', ' + esc(m.categoria) : ' a ' + esc(m.a)}</b><small>${esc(m.chi)}, ${esc(m.metodo)}, ${tra(R.giornoDi(m.ora))}</small></span><span class="num">${m.tipo === 'incasso' ? '+' : m.tipo === 'consegna' ? '' : '−'}${eur(m.cent)}</span></li>`).join('')}</ul>`;
}
const rotta = () => (location.hash.slice(1) || 'oggi'), gitaOra = () => rotta().startsWith('gita-') ? rotta().slice(5) : '';
function disegna() {
  const r = rotta(), id = gitaOra(), sez = id ? 'gite' : r;
  $('#nav').innerHTML = [['oggi', 'Oggi'], ['gite', 'Gite'], ['clienti', 'Clienti'], ['soldi', 'Soldi']].map(([k, t]) => `<a href="#${k}" ${k === sez ? 'aria-current="page"' : ''}>${t}</a>`).join('');
  $('#main').innerHTML = (id ? pGita(id) : ({ gite: pGite, clienti: pClienti, soldi: pSoldi }[r] || pOggi)()) + '<p class="demo">Prova con dati finti: niente qui tocca il gestionale vero. <button class="btn" data-a="daCapo">Ricomincia da capo</button></p>';
}

/* ---------- finestre ---------- */
/* il codice dell'operazione nasce quando si apre la finestra: un doppio tocco su «Salva» registra una volta sola */
function foglio(titolo, corpo, tasto, invia) {
  const d = $('#foglio'), c = ctx();
  d.innerHTML = `<form><h2 style="margin-top:0">${titolo}</h2>${corpo}<p class="err" id="errore" role="alert"></p><p class="fila">${tasto ? `<button class="btn pri">${tasto}</button>` : ''}<button type="button" class="btn" data-a="via">Chiudi</button></p></form>`;
  d.querySelector('form').onsubmit = e => { e.preventDefault(); if (!invia) return; const v = Object.fromEntries(new FormData(e.target)); try { const dopo = invia(v, { ...c, chi: chi(), ora: new Date().toISOString() }); if (!dopo) d.close(); } catch (x) { $('#errore').textContent = x.message; } };
  if (!d.open) d.showModal();
}
const campo = (n, t, extra = '') => `<label class="campo">${t}<input id="f-${n}" name="${n}" autocomplete="off" ${extra}></label>`;
const scegli = (n, t, xs) => `<label class="campo">${t}<select id="f-${n}" name="${n}">${xs.map(x => Array.isArray(x) ? `<option value="${esc(x[0])}">${esc(x[1])}</option>` : `<option>${esc(x)}</option>`).join('')}</select></label>`;
const soldi = (c = 0) => campo('imp', 'Importo in euro', `inputmode="decimal" required value="${c ? inCampo(c) : ''}"`) + scegli('metodo', 'Come', R.METODI);
function apriPren(id) {
  const p = R.prenDi(S, id), g = R.gitaDi(S, p.gita), pg = R.pagato(S, id), res = R.residuo(S, p), b = (a, t, k = '') => `<button type="button" class="btn ${k}" data-a="${a}" data-id="${esc(id)}">${t}</button>`;
  foglio(esc(p.nome), `<p>${esc(g.nome)}, ${lunga(g.data)}<br>${pers(p.posti.length)}, posti ${p.posti.join(', ')}, da ${esc(p.fermata)}${p.tel ? `<br>Telefono ${esc(p.tel)}` : ''}</p>${p.annullata ? '<p class="err">Prenotazione annullata</p>' : ''}${cifre([[eur(p.totale), 'totale'], [eur(pg), 'pagati'], [eur(res), 'da pagare']])}
  <p class="fila" style="margin-top:18px">${res ? b('incassa', 'Incassa', 'pri') : ''}${pg > 0 ? b('rimborsa', 'Rimborsa') : ''}${!p.annullata && !g.chiusa ? b('cambia', 'Cambia posti') + b('sposta', 'Sposta gita') + b('annulla', 'Annulla prenotazione', 'no') : ''}</p>`);
}
const A = {
  via: () => $('#foglio').close(), pren: e => apriPren(e.dataset.id),
  scheda: e => { scheda = e.dataset.k; scelti.clear(); cambia = ''; disegna(); },
  posto: e => { const n = +e.dataset.n, g = R.gitaDi(S, gitaOra()), p = R.occupante(S, g.id, n);
    if (p && p.id !== cambia) return cambia ? avvisa('Posto già occupato') : apriPren(p.id);
    if (g.chiusa) return avvisa('La gita è chiusa');
    if (scelti.has(n)) scelti.delete(n); else { if (cambia && scelti.size >= R.prenDi(S, cambia).posti.length) return avvisa('Prima togli un posto già scelto'); scelti.add(n); } disegna(); },
  posLascia: () => { scelti.clear(); cambia = ''; disegna(); },
  posOk: () => { const x = { pren: cambia, posti: [...scelti] }; cambia = ''; scelti.clear(); fai(R.cambiaPosti, x, 'Posti cambiati'); },
  cambia: e => { const p = R.prenDi(S, e.dataset.id); cambia = p.id; scelti = new Set(p.posti); scheda = 'posti'; $('#foglio').close(); if (gitaOra() === p.gita) disegna(); else location.hash = 'gita-' + p.gita; },
  prenota: () => { const g = R.gitaDi(S, gitaOra()), posti = [...scelti].sort((a, b) => a - b);
    foglio('Nuova prenotazione', `<p>${esc(g.nome)}, posti ${posti.join(', ')}</p>${campo('nome', 'Nome e cognome', 'required')}${campo('tel', 'Telefono', 'type="tel"')}${scegli('fermata', 'Fermata', g.fermate.map(f => [f.nome, `${f.nome}, ${eur(R.prezzoDi(g, f.nome))}`]))}`, 'Salva e incassa', (v, c) => { fai(R.prenota, { ...v, gita: g.id, posti }, 'Prenotazione salvata', c); scelti.clear(); disegna(); A.incassa({ dataset: { id: c.id } }); return true; }); },
  incassa: e => { const p = R.prenDi(S, e.dataset.id); foglio('Incassa da ' + esc(p.nome), `<p>Restano ${eur(R.residuo(S, p))}. Entra nella cassa di <b>${esc(chi())}</b> se in contanti.</p>` + soldi(R.residuo(S, p)), 'Registra', (v, c) => { fai(R.incassa, { pren: p.id, cent: cent(v.imp), metodo: v.metodo }, 'Incasso registrato', c); }); },
  rimborsa: e => { const p = R.prenDi(S, e.dataset.id); foglio('Rimborsa ' + esc(p.nome), soldi(R.pagato(S, p.id)), 'Registra il rimborso', (v, c) => { fai(R.rimborsa, { pren: p.id, cent: cent(v.imp), metodo: v.metodo }, 'Rimborso registrato', c); }); },
  annulla: e => { const p = R.prenDi(S, e.dataset.id), pg = R.pagato(S, p.id); foglio('Annullare ' + esc(p.nome) + '?', `<p>I posti ${p.posti.join(', ')} tornano liberi.</p>${pg ? `<p>Ha pagato ${eur(pg)}.</p><label class="spunta"><input type="checkbox" id="f-trattieni" name="trattieni"> La quota resta a noi, nessun rimborso</label>` : ''}`, 'Sì, annulla', (v, c) => { fai(R.annulla, { pren: p.id, trattieni: !!v.trattieni }, 'Prenotazione annullata', c); }); },
  sposta: e => { const p = R.prenDi(S, e.dataset.id), xs = ordinate().filter(g => g.id !== p.gita && !g.chiusa && g.data >= oggi && R.postiLiberi(S, g.id).length >= p.posti.length); if (!xs.length) return avvisa('Nessun’altra gita ha abbastanza posti');
    const voci = xs.flatMap(g => g.fermate.map(f => [g.id + '|' + f.nome, `${data(g.data, { day: 'numeric', month: 'short' })}, ${g.nome}, da ${f.nome}, ${eur(R.prezzoDi(g, f.nome))}`])); foglio('Sposta ' + esc(p.nome), scegli('dove', 'Gita e fermata', voci) + '<p class="sub">I pagamenti restano collegati. Il totale segue il prezzo della nuova gita.</p>', 'Sposta', (v, c) => { const i = v.dove.indexOf('|'); fai(R.sposta, { pren: p.id, gita: v.dove.slice(0, i), fermata: v.dove.slice(i + 1) }, 'Prenotazione spostata', c); }); },
  salito: e => fai(R.segnaSalito, { pren: e.dataset.id }, 'Aggiornato'),
  spesa: () => foglio('Nuova spesa', scegli('categoria', 'Tipo', R.CATEGORIE) + soldi(), 'Registra', (v, c) => { fai(R.spesa, { gita: gitaOra(), categoria: v.categoria, cent: cent(v.imp), metodo: v.metodo }, 'Spesa registrata', c); }),
  chiudi: () => { const c0 = R.contoGita(S, gitaOra()); foglio('Chiudere la gita?', cifre([[eur(c0.margine), 'margine'], [eur(c0.daIncassare), 'ancora da incassare']]) + '<p>Posti e spese si bloccano. Potrai riaprirla da qui.</p>', 'Chiudi la gita', (v, c) => { fai(R.chiudiGita, { gita: gitaOra() }, 'Gita chiusa', c); }); },
  riapri: () => foglio('Riapri la gita', campo('motivo', 'Motivo', 'required'), 'Riapri', (v, c) => { fai(R.riapriGita, { gita: gitaOra(), motivo: v.motivo }, 'Gita riaperta', c); }),
  consegna: () => { const o = OPERATORI.filter(x => x !== chi()); foglio('Consegna contanti', `<p>${esc(chi())} ha ${eur(R.cassa(S, chi()))}.</p>` + scegli('a', 'A chi', o) + campo('imp', 'Importo in euro', 'inputmode="decimal" required'), 'Registra', (v, c) => { fai(R.consegna, { a: v.a, cent: cent(v.imp) }, 'Consegna registrata', c); }); },
  nuovaGita: () => foglio('Nuova gita', campo('nome', 'Destinazione', 'required') + campo('data', 'Data', `type="date" required min="${oggi}"`) + campo('prezzo', 'Prezzo a persona', 'inputmode="decimal" required') + campo('posti', 'Posti del bus', 'inputmode="numeric" required value="53"') + campo('fermate', 'Fermate, separate da virgola', 'required') + '<label class="spunta"><input type="checkbox" id="f-intero" name="intero"> Pagamento intero alla prenotazione</label>', 'Crea', (v, c) => { fai(R.nuovaGita, { nome: v.nome, data: v.data, prezzo: cent(v.prezzo), posti: Number(v.posti), fermate: v.fermate.split(','), pagamentoIntero: !!v.intero }, 'Gita creata', c); location.hash = 'gita-' + c.id; }),
  daCapo: () => foglio('Ricominciare da capo?', '<p>Le prove fatte in questo browser si cancellano e tornano i dati finti iniziali.</p>', 'Ricomincia', () => { S = crea(oggi); salva(oggi, S); scelti.clear(); cambia = ''; disegna(); })
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || !A[b.dataset.a]) return; try { A[b.dataset.a](b); } catch (x) { avvisa(x.message); disegna(); } });
document.addEventListener('input', e => { if (e.target.id === 'cerca') { cerca = e.target.value; $('#clienti').innerHTML = clientiLista(); } });
addEventListener('hashchange', () => { if (!cambia) { scelti.clear(); scheda = 'posti'; } else if (R.prenDi(S, cambia).gita !== gitaOra()) { cambia = ''; scelti.clear(); } disegna(); scrollTo(0, 0); });
$('#operatore').innerHTML = OPERATORI.map(o => `<option>${esc(o)}</option>`).join('');
disegna();
