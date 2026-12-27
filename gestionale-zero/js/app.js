/* COMANDI. Collega tocchi e moduli alle operazioni di regole.js e ridisegna. */
import * as R from './regole.js';
import * as W from './viste.js';
import { $, aggiorna, cambiaPagina, apriFoglio, chiudiFoglio, avvisa, euro as eur } from './ui.js';
import { apri, salva, crea, OPERATORI } from './demo.js';
const { esc, ic } = W, oggi = R.giornoDi(new Date());
let S = apri(oggi), chi = OPERATORI[0], pagina = '', cresciuto = false;
const V = { oggi, gita: '', tab: 'posti', bus: '', lente: 'pagamenti', filtro: '', scelti: new Set(), cambia: '', acceso: '', cerca: '', op: '', attesa: '', dopo: [], sim: '', largo: false }, punti = new Map();
const cent = t => { const x = String(t).trim().replace(/\s|€/g, ''); return /^\d+([.,]\d{1,2})?$/.test(x) ? Math.round(parseFloat(x.replace(',', '.')) * 100) : NaN; };
const inCampo = c => (c / 100).toFixed(c % 100 ? 2 : 0).replace('.', ',');
const ctx = () => ({ id: crypto.randomUUID ? crypto.randomUUID() : 'i' + Date.now() + Math.random().toString(36).slice(2), chi, ora: new Date().toISOString() });
const sgombra = () => { V.scelti = new Set(); V.cambia = ''; V.attesa = ''; };
const G = () => R.gitaDi(S, V.gita), B = () => (G().bus.find(b => b.id === V.bus) || G().bus[0]).id;

const VOCI = [['strada', 'Strada'], ['crescita', 'Crescita'], ['clienti', 'Clienti'], ['soldi', 'Soldi']];
function disegna() {
  const r = V.gita || pagina === 'gite' ? 'strada' : pagina, voce = ([k, t]) => `<a href="#${k}" ${k === r ? 'aria-current="page"' : ''}>${ic(k)}<span>${t}</span></a>`;
  aggiorna($('#nav'), VOCI.slice(0, 2).map(voce).join('') + `<button data-a="veloce" aria-label="Nuova operazione">${ic('piu')}<span>Nuova operazione</span></button>` + VOCI.slice(2).map(voce).join(''));
  aggiorna($('#main'), (V.gita ? W.gita : { gite: W.gite, crescita: W.crescita, clienti: W.clienti, soldi: W.soldi }[pagina] || W.casa)(S, V) + `<footer>Prova con dati finti: persone, numeri e importi sono inventati. <button data-a="daCapo">Ricomincia da capo</button></footer>`);
  document.body.dataset.pagina = V.gita ? 'gita' : pagina; $('#chi').textContent = chi[0]; $('#chi').setAttribute('aria-label', 'Operatore: ' + chi);
}
function vai() {
  const r = location.hash.slice(1) || 'strada', nuova = r.startsWith('gita-') ? r.slice(5) : '', prima = pagina + V.gita;
  $('#avviso').className = ''; punti.set(prima, scrollY); const verso = nuova && !V.gita ? 'avanti' : V.gita && !nuova ? 'dietro' : 'piano';
  if (nuova !== V.gita) { const p = V.cambia && R.prenDi(S, V.cambia); if (!p || p.gita !== nuova) sgombra(); if (!p) { V.tab = 'posti'; V.bus = ''; } V.filtro = ''; V.acceso = ''; }
  const fn = () => { V.gita = nuova; pagina = nuova ? 'gita' : r === 'gite' || VOCI.some(v => v[0] === r) ? r : 'strada'; if (pagina + V.gita !== prima) $('#main').replaceChildren(); disegna(); mettiStrada(prima.startsWith('gita') && nuova); scrollTo({ top: verso === 'dietro' ? punti.get(pagina) || 0 : 0, behavior: 'instant' }); };
  if (!cresciuto) { cresciuto = true; fn(); } else cambiaPagina(fn, verso);
}
function fai(op, d, detto, c = ctx()) { S = op(S, d, c); salva(oggi, S); disegna(); if (detto) avvisa(detto); return c.id; }

/* dal computer la strada si apre su oggi, o sul bus della gita aperta; si trascina con il mouse */
let corsaX = 0;
function mettiStrada(resta) { const s = $('#strada'); if (!s) return; const t = s.querySelector('.scelta') || s.querySelector('.ora'); s.scrollLeft = resta ? corsaX : t.offsetLeft - (s.classList.contains('striscia') ? s.clientWidth / 2 - t.clientWidth / 2 : 24); if (resta) s.scrollTo({ left: t.offsetLeft - s.clientWidth / 2 + t.clientWidth / 2, behavior: 'smooth' }); }
let giu = null, tirato = false;
document.addEventListener('pointerdown', e => { tirato = false; const s = e.target.closest?.('#strada'), c = e.target.closest?.('[data-swipe]'); if (s && e.pointerType === 'mouse') giu = { s, x: e.clientX, l: s.scrollLeft }; else if (c && !e.target.closest('button')) giu = { c, x: e.clientX, y: e.clientY }; });
document.addEventListener('pointermove', e => { if (!giu) return; const d = e.clientX - giu.x; if (Math.abs(d) > 6) tirato = true; if (giu.s) giu.s.scrollLeft = giu.l - d; else if (tirato) { giu.d = d; giu.c.style.transition = 'none'; giu.c.style.transform = `translateX(${d}px) rotate(${d / 30}deg)`; } });
const molla = () => { const g = giu; giu = null; if (!g?.c) return; g.c.style.transition = ''; if (Math.abs(g.d || 0) > 90) { g.c.style.transform = `translateX(${g.d > 0 ? 120 : -120}%) rotate(${g.d / 20}deg)`; const id = g.c.dataset.key; setTimeout(() => { V.dopo = [...V.dopo.filter(x => x !== id), id]; if (W.codaRegia(S, V).length === 1) g.c.style.transform = ''; disegna(); }, 160); } else g.c.style.transform = ''; };
document.addEventListener('pointerup', molla); document.addEventListener('pointercancel', molla); document.addEventListener('dragstart', e => { if (e.target.closest('#strada')) e.preventDefault(); });
document.addEventListener('click', e => { if (tirato && e.target.closest('#strada')) { e.preventDefault(); e.stopPropagation(); } tirato = false; }, true);
document.addEventListener('scroll', e => { if (e.target.id === 'strada') corsaX = e.target.scrollLeft; }, true);
/* ---------- moduli ---------- */
/* il codice dell'operazione nasce quando si apre la finestra: un doppio tocco su «Salva» registra una volta sola */
let invia = null, codice = null;
function modulo(titolo, corpo, tasto, fn, sub = '') { invia = fn; codice = ctx(); apriFoglio(`<form id="modulo"><header><h2>${titolo}</h2>${sub ? `<p>${sub}</p>` : ''}</header>${corpo}<p class="errore" id="errore" role="alert"></p><div class="fondo"><button type="button" class="btn" data-a="via">Annulla</button><button class="btn pieno">${tasto}</button></div></form>`); }
document.addEventListener('submit', e => { e.preventDefault(); if (!invia) return; try { if (!invia(Object.fromEntries(new FormData(e.target)), { ...codice, chi, ora: new Date().toISOString() })) chiudiFoglio(); } catch (x) { $('#errore').textContent = x.message; $('#errore').animate?.([{ transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'none' }], 160); } });
const campo = (n, t, extra = '') => `<label class="campo"><span>${t}</span><input id="f-${n}" name="${n}" autocomplete="off" ${extra}></label>`;
const pillole = (n, t, xs, su) => `<fieldset class="pillole"><legend>${t}</legend>${xs.map(([v, a, b], i) => `<label><input type="radio" id="f-${n}-${i}" name="${n}" value="${esc(v)}" ${(su === undefined ? i === 0 : v === su) ? 'checked' : ''}><span>${esc(a)}${b ? `<small>${esc(b)}</small>` : ''}</span></label>`).join('')}</fieldset>`;
const metodi = () => pillole('metodo', 'Come', R.METODI.map(m => [m, m]));
const importo = c => campo('imp', 'Importo in euro', `class="grande" inputmode="decimal" required value="${c ? inCampo(c) : ''}"`);

/* ---------- finestre di lettura ---------- */
function vediPren(id) {
  const p = R.prenDi(S, id), g = R.gitaDi(S, p.gita), pg = R.pagato(S, id), res = R.residuo(S, p), f = g.fermate.find(x => x.nome === p.fermata) || {}, att = !p.annullata && !g.chiusa, ms = S.movimenti.filter(m => m.pren === id);
  const b = (a, i, t, k = '') => `<button class="mossa ${k}" data-a="${a}" data-id="${esc(id)}">${ic(i)}<span>${t}</span></button>`;
  V.acceso = V.gita === p.gita ? id : ''; disegna();
  apriFoglio(`<article class="biglietto" data-livrea="${R.mezzoDi(S, R.busDi(g, p.bus)).livrea}"><header><h2>${esc(p.nome)}</h2><p>${p.tel ? `<a href="tel:${esc(p.tel.replace(/\s/g, ''))}">${esc(p.tel)}</a>` : 'Telefono mancante'}${p.annullata ? ', prenotazione annullata' : ''}</p></header>
  <div class="tratta"><div><time>${f.ora || '--:--'}</time><span>${esc(p.fermata)}</span><small>${esc(f.luogo || '')}</small></div><i></i><div><time>${W.data(g.data, { day: 'numeric', month: 'short' })}</time><span>${esc(g.nome)}</span><small>${esc(R.mezzoDi(S, R.busDi(g, p.bus)).nome)}</small></div></div>
  <div class="numeri">${p.posti.map(n => `<b>${n}</b>`).join('')}<span>${W.pers(p.posti.length)}</span></div>
  <div class="paga"><div class="tra"><span>Pagati ${eur(pg)} di ${eur(p.totale)}</span><strong>${res ? 'Mancano ' + eur(res) : p.annullata ? '' : 'Saldato'}</strong></div><span class="barra"><i style="--v:${p.totale ? Math.min(1, pg / p.totale) : 1}"></i></span></div></article>
  ${res ? `<button class="btn pieno intero" data-a="incassa" data-id="${esc(id)}">Incassa ${eur(res)}</button>` : ''}<div class="mosse">${att ? b('cambia', 'posto', 'Cambia posti') + b('sposta', 'sposta', 'Altra gita') : ''}${pg > 0 ? b('rimborsa', 'rimb', 'Rimborsa') : ''}${att ? b('annulla', 'via', 'Annulla', 'no') : ''}</div>
  ${ms.length ? `<h3>Pagamenti</h3><ul class="diario">${ms.map(m => `<li><strong>${m.tipo === 'rimborso' ? '−' : '+'}${eur(m.cent)}</strong><small>${esc(m.metodo)}, ${esc(m.chi)}, ${W.corta(R.giornoDi(m.ora))}</small></li>`).join('')}</ul>` : ''}`);
}
function vediCliente(k) {
  const c = R.clienti(S).find(x => x.k === k); if (!c) return;
  apriFoglio(`<header><h2>${esc(c.nome)}</h2><p>${c.tel ? `<a href="tel:${esc(c.tel.replace(/\s/g, ''))}">${esc(c.tel)}</a>` : 'Telefono mancante'}</p></header>${W.cifre([[c.gite, c.gite === 1 ? 'gita' : 'gite'], [c.speso, 'pagati', 'eur'], [c.residuo, 'da pagare', 'eur']])}<label class="spunta"><input type="checkbox" id="c-consenso" data-a="consenso" data-k="${esc(k)}" ${c.consenso ? 'checked' : ''}><i>${ic('ok')}</i><span>Vuole ricevere le prossime gite</span></label><h3>Le sue gite</h3><ul class="elenco">${c.lista.map(p => { const g = R.gitaDi(S, p.gita); return W.rigaPren(S, { ...p, nome: g.nome }, `${W.lunga(g.data)}, ${W.nposti(p.posti.length)}`); }).join('')}</ul>`);
}
/* ---------- prenotare: posti, cliente e pagamento in una finestra sola ---------- */
function prenota() {
  const g = G(), bus = B(), posti = [...V.scelti].sort((a, b) => a - b), n = posti.length, w = S.attesa.find(a => a.id === V.attesa), acc = 1000 * n;
  const quote = f => { const t = R.prezzoDi(g, f) * n; return { niente: 0, acconto: Math.min(acc, t), tutto: t }; };
  modulo(n === 1 ? 'Posto ' + posti[0] : 'Posti ' + posti.join(', '), `${campo('nome', 'Nome e cognome', `required value="${esc(w?.nome || '')}"`)}${campo('tel', 'Telefono', `type="tel" inputmode="tel" value="${esc(w?.tel || '')}"`)}
    ${pillole('fermata', 'Dove sale', g.fermate.map(f => [f.nome, f.nome, [f.ora, eur(R.prezzoDi(g, f.nome))].filter(Boolean).join(', ')]))}
    ${pillole('quota', 'Paga adesso', [...(g.pagamentoIntero ? [] : [['acconto', 'Acconto', eur(acc)]]), ['tutto', 'Tutto'], ['niente', 'Dopo']], 'tutto')}${metodi()}<label class="spunta"><input type="checkbox" id="f-consenso" name="consenso"><i>${ic('ok')}</i><span>Vuole ricevere le prossime gite</span></label><p class="totale"><span>Totale</span><b id="tot">${eur(R.prezzoDi(g, g.fermate[0].nome) * n)}</b></p>`, 'Prenota', (v, c) => {
    const q = quote(v.fermata)[v.quota] || 0; let s = R.prenota(S, { gita: g.id, bus, posti, nome: v.nome, tel: v.tel, fermata: v.fermata, consenso: !!v.consenso }, c);
    if (q) s = R.incassa(s, { pren: c.id, cent: q, metodo: v.metodo }, { ...c, id: c.id + '-i' }); if (w) s = R.togliAttesa(s, { id: w.id }, { ...c, id: c.id + '-a' });
    S = s; salva(oggi, S); sgombra(); disegna(); fatto(c.id, q); return true;
  }, `${esc(g.nome)}, ${W.corta(g.data)}`);
  $('#modulo').oninput = e => { const v = new FormData(e.currentTarget); $('#tot').textContent = eur(quote(v.get('fermata')).tutto); };
}
const fatto = (id, q) => { const p = R.prenDi(S, id); apriFoglio(`<div class="fatto">${ic('ok')}<h2>Prenotazione fatta</h2><p><strong>${esc(p.nome)}</strong><br>${p.posti.length === 1 ? 'Posto' : 'Posti'} ${p.posti.join(', ')}, da ${esc(p.fermata)}.<br>${q ? eur(q) + ' incassati' : 'Nessun incasso'}${R.residuo(S, p) ? `, restano ${eur(R.residuo(S, p))}` : ''}.</p><div class="fondo"><button class="btn" data-a="pren" data-id="${esc(id)}">Apri</button><button class="btn pieno" data-a="via">Fatto</button></div></div>`); };
const scegliGita = (titolo, n) => apriFoglio(`<header><h2>${titolo}</h2></header><ul class="elenco">${W.ordinate(S).filter(g => !g.chiusa && g.data >= oggi).map(g => `<li><button class="riga" data-a="${n}" data-id="${esc(g.id)}"><span class="tondo pieno" data-livrea="${W.livrea(S, g)}">${W.data(g.data, { day: 'numeric' })}</span><span class="corpo"><strong>${esc(g.nome)}</strong><small>${W.lunga(g.data)}, ${R.capienza(S, g) - R.contoGita(S, g.id).persone} liberi</small></span>${ic('avanti')}</button></li>`).join('')}</ul>`);
const porta = (id, tab) => { chiudiFoglio(); if (V.gita !== id) { sgombra(); location.hash = 'gita-' + id; } setTimeout(() => { V.tab = tab; disegna(); if (tab === 'conti') A.spesa(); }, 60); };

const A = {
  consenso: e => fai(R.consenso, { k: e.dataset.k, si: e.checked }, 'Scelta salvata'),
  spingi: e => { const g = R.gitaDi(S, e.dataset.id), xs = R.pubblico(S, g.id), p = R.previsione(S, g.id, oggi); if (p.stato === 'piena') return avvisa('Questo bus è già pieno');
    apriFoglio(`<header><h2>Riempi ${esc(g.nome)}</h2><p>${xs.length ? `${xs.length === 1 ? 'Un cliente ha' : xs.length + ' clienti hanno'} detto sì alle novità e non ${xs.length === 1 ? 'è' : 'sono'} già a bordo.` : 'Nessun cliente da invitare ha detto sì alle novità.'}</p></header><label class="campo"><span>Messaggio da copiare e incollare in WhatsApp</span><textarea id="invito" rows="7">${esc(W.invito(g, S))}</textarea></label><button class="btn verde intero" data-a="copia">Copia il messaggio</button>${xs.length ? `<h3>Chi invitare</h3><ul class="elenco">${xs.map(c => `<li><button class="riga" data-a="cliente" data-k="${esc(c.k)}"><span class="tondo">${esc(W.sigla(c.nome))}</span><span class="corpo"><strong>${esc(c.nome)}</strong><small>${c.gite === 1 ? '1 gita' : c.gite + ' gite'}, ${esc(c.tel)}</small></span></button></li>`).join('')}</ul>` : ''}`); },
  copia: async () => { const t = $('#invito'); try { await navigator.clipboard.writeText(t.value); avvisa('Messaggio copiato'); } catch { t.focus(); t.select(); avvisa('Tieni premuto sul testo e copia'); } },
  via: () => chiudiFoglio(), viaLink: () => chiudiFoglio(), torna: () => { if (punti.size > 1 && history.length > 1) history.back(); else location.hash = 'strada'; },
  dopo: e => { V.dopo = [...V.dopo.filter(x => x !== e.dataset.id), e.dataset.id]; disegna(); },
  tab: e => { V.tab = e.dataset.k; sgombra(); V.acceso = ''; disegna(); }, bus: e => { V.bus = e.dataset.k; V.scelti = new Set(); V.acceso = ''; disegna(); },
  lente: e => { V.lente = e.dataset.k; V.filtro = ''; disegna(); }, filtro: e => { V.filtro = V.filtro === e.dataset.k ? '' : e.dataset.k; disegna(); }, op: e => { V.op = V.op === e.dataset.k ? '' : e.dataset.k; disegna(); },
  pren: e => vediPren(e.dataset.id), cliente: e => vediCliente(e.dataset.k),
  posto: e => { const n = +e.dataset.n, p = R.occupante(S, V.gita, B(), n); if (p && p.id !== V.cambia) return V.cambia ? avvisa('Posto già occupato', 1) : vediPren(p.id); if (G().chiusa) return avvisa('La gita è chiusa', 1);
    if (V.scelti.has(n)) V.scelti.delete(n); else { if (V.cambia && V.scelti.size >= R.prenDi(S, V.cambia).posti.length) return avvisa('Prima togli un posto già scelto', 1); V.scelti.add(n); } V.acceso = ''; disegna(); },
  proponi: e => { const n = +e.dataset.n; V.scelti = new Set(V.scelti.size === n ? [] : R.vicini(S, V.gita, B(), n)); disegna(); if (V.scelti.size) $('.posto.scelto')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); },
  daAttesa: e => { const a = S.attesa.find(x => x.id === e.dataset.id), b = G().bus.find(x => R.postiLiberi(S, V.gita, x.id).length >= a.quanti); if (!b) return avvisa('Non ci sono ancora posti per ' + W.pers(a.quanti), 1); V.bus = b.id; V.attesa = a.id; V.scelti = new Set(R.vicini(S, V.gita, b.id, a.quanti)); disegna(); prenota(); },
  attesa: () => modulo('Lista d’attesa', campo('nome', 'Nome e cognome', 'required') + campo('tel', 'Telefono', 'type="tel" required') + campo('quanti', 'Quante persone', 'inputmode="numeric" required value="2"'), 'Aggiungi', (v, c) => { fai(R.inAttesa, { gita: V.gita, nome: v.nome, tel: v.tel, quanti: Number(v.quanti) }, 'Aggiunto alla lista', c); }),
  lascia: () => { sgombra(); disegna(); }, prenota,
  postiOk: () => { fai(R.cambiaPosti, { pren: V.cambia, bus: B(), posti: [...V.scelti] }); sgombra(); disegna(); avvisa('Posti cambiati'); },
  cambia: e => { const p = R.prenDi(S, e.dataset.id); V.cambia = p.id; V.scelti = new Set(p.posti); V.bus = p.bus; V.tab = 'posti'; V.filtro = ''; V.acceso = ''; chiudiFoglio(); if (V.gita === p.gita) { disegna(); $('.posto.scelto')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); } else location.hash = 'gita-' + p.gita; },
  incassa: e => { const p = R.prenDi(S, e.dataset.id), r = R.residuo(S, p); modulo('Incassa', importo(r) + metodi(), 'Registra', (v, c) => { fai(R.incassa, { pren: p.id, cent: cent(v.imp), metodo: v.metodo }, 'Incasso registrato', c); }, `${esc(p.nome)} deve ${eur(r)}. Lo registra ${esc(chi)}.`); },
  rimborsa: e => { const p = R.prenDi(S, e.dataset.id), r = R.pagato(S, p.id); modulo('Rimborsa', importo(r) + metodi(), 'Registra il rimborso', (v, c) => { fai(R.rimborsa, { pren: p.id, cent: cent(v.imp), metodo: v.metodo }, 'Rimborso registrato', c); }, `${esc(p.nome)} ha pagato ${eur(r)}.`); },
  annulla: e => { const p = R.prenDi(S, e.dataset.id), r = R.pagato(S, p.id); modulo('Annullare la prenotazione?', r ? pillole('soldi', `Ha pagato ${eur(r)}`, [['rendi', 'Da restituire', 'Resta tra le cose da fare'], ['tieni', 'Restano a noi', 'Nessun rimborso']]) : '', 'Sì, annulla', (v, c) => { fai(R.annulla, { pren: p.id, trattieni: v.soldi === 'tieni' }, 'Posti liberati', c); }, `${esc(p.nome)}, i posti ${p.posti.join(', ')} tornano liberi.`); },
  sposta: e => { const p = R.prenDi(S, e.dataset.id), k = p.posti.length, xs = W.ordinate(S).filter(g => g.id !== p.gita && !g.chiusa && g.data >= oggi && g.bus.some(b => R.postiLiberi(S, g.id, b.id).length >= k)); if (!xs.length) return avvisa('Nessun’altra gita ha abbastanza posti', 1);
    const f = g => g.fermate.some(x => x.nome === p.fermata) ? p.fermata : g.fermate[0].nome; modulo('Sposta su un’altra gita', pillole('gita', 'Dove', xs.map(g => [g.id, g.nome, `${W.corta(g.data)}, da ${f(g)}, ${eur(R.prezzoDi(g, f(g)) * k)}`])), 'Sposta', (v, c) => { fai(R.sposta, { pren: p.id, gita: v.gita, fermata: f(R.gitaDi(S, v.gita)) }, 'Prenotazione spostata', c); }, `${esc(p.nome)}, ${W.pers(k)}. I pagamenti lo seguono.`); },
  salito: e => fai(R.segnaSalito, { pren: e.dataset.id }),
  spesa: () => modulo('Nuova spesa', importo() + pillole('categoria', 'Per cosa', R.CATEGORIE.map(x => [x, x])) + metodi(), 'Registra', (v, c) => { fai(R.spesa, { gita: V.gita, categoria: v.categoria, cent: cent(v.imp), metodo: v.metodo }, 'Spesa registrata', c); }, esc(G().nome)),
  chiudi: e => { const g = R.gitaDi(S, e.dataset.id), k = R.contoGita(S, g.id); modulo('Chiudere la gita?', W.cifre([[k.persone, 'passeggeri'], [k.margine, 'margine', 'eur'], [k.daIncassare, 'da incassare', 'eur']]), 'Chiudi la gita', (v, c) => { fai(R.chiudiGita, { gita: g.id }, 'Gita chiusa', c); }, `${esc(g.nome)}, ${W.lunga(g.data)}`); },
  riapri: e => modulo('Riapri la gita', campo('motivo', 'Perché la riapri', 'required'), 'Riapri', (v, c) => { fai(R.riapriGita, { gita: e.dataset.id, motivo: v.motivo }, 'Gita riaperta', c); }),
  aggiungiBus: () => { const g = G(), xs = S.mezzi.filter(m => !g.bus.some(b => b.mezzo === m.id)); if (!xs.length) return avvisa('Tutti i bus sono già su questa gita', 1); modulo('Aggiungi un bus', pillole('mezzo', 'Quale', xs.map(m => [m.id, m.nome, R.postiMezzo(m).length + ' posti'])), 'Aggiungi', (v, c) => { fai(R.aggiungiBus, { gita: g.id, mezzo: v.mezzo }, 'Bus aggiunto', c); V.bus = G().bus.at(-1).id; V.scelti = new Set(); disegna(); }, esc(g.nome)); },
  togliBus: e => { fai(R.togliBus, { gita: V.gita, bus: e.dataset.id }, 'Bus tolto'); V.bus = ''; V.scelti = new Set(); disegna(); },
  consegna: () => { const a = OPERATORI.filter(o => o !== chi); modulo('Consegna contanti', importo() + pillole('a', 'A chi', a.map(o => [o, o])), 'Registra', (v, c) => { fai(R.consegna, { a: v.a, cent: cent(v.imp) }, 'Consegna registrata', c); }, `${esc(chi)} ha ${eur(R.cassa(S, chi))} in mano.`); },
  nuovaGita: e => modulo('Nuova gita', campo('nome', 'Destinazione', 'required') + `<div class="due2">${campo('data', 'Data', `type="date" required min="${oggi}" value="${esc(e?.dataset?.g || '')}"`)}${campo('prezzo', 'Prezzo a persona', 'inputmode="decimal" required')}</div><div class="due2">${campo('costi', 'Costi previsti', 'inputmode="decimal"')}${campo('minimo', 'Minimo persone', 'inputmode="numeric" value="40"')}</div>` + pillole('mezzo', 'Bus', S.mezzi.map(m => [m.id, m.nome, R.postiMezzo(m).length + ' posti'])) + `<label class="campo"><span>Fermate, una per riga: ora e nome</span><textarea id="f-fermate" name="fermate" rows="4" required>05:30 San Severo\n05:50 Apricena</textarea></label>` + pillole('intero', 'Pagamento', [['', 'Anche in acconto'], ['1', 'Intero subito']]), 'Crea la gita', (v, c) => {
    const fermate = v.fermate.split('\n').map(x => x.trim()).filter(Boolean).map(x => { const m = x.match(/^(\d{1,2})[:.](\d\d)\s+(.+)$/); return m ? { ora: m[1].padStart(2, '0') + ':' + m[2], nome: m[3] } : { nome: x }; }), costi = v.costi.trim() ? cent(v.costi) : 0, minimo = Number(v.minimo || 0);
    if (Number.isNaN(costi)) throw new Error('Costi previsti non validi.'); if (!Number.isInteger(minimo) || minimo < 0) throw new Error('Minimo persone non valido.'); fai(R.nuovaGita, { nome: v.nome, data: v.data, prezzo: cent(v.prezzo), costi, minimo, mezzo: v.mezzo, fermate, pagamentoIntero: !!v.intero }, 'Gita creata', c); location.hash = 'gita-' + c.id; }),
  veloce: () => apriFoglio(`<header><h2>Cosa registri?</h2></header><div class="mosse grandi">${[['vPrenota', 'posto', 'Prenotazione'], ['vIncassa', 'soldi', 'Incasso'], ['vSpesa', 'spesa', 'Spesa'], ['consegna', 'mani', 'Consegna contanti'], ['nuovaGita', 'gite', 'Nuova gita'], ['trova', 'lente', 'Cerca']].map(([a, i, t]) => `<button class="mossa" data-a="${a}">${ic(i)}<span>${t}</span></button>`).join('')}</div>`),
  vPrenota: () => scegliGita('Per quale gita?', 'andPosti'), vSpesa: () => scegliGita('Spesa per quale gita?', 'andSpesa'), andPosti: e => porta(e.dataset.id, 'posti'), andSpesa: e => porta(e.dataset.id, 'conti'),
  vIncassa: () => { const xs = S.prenotazioni.filter(p => R.residuo(S, p) > 0).sort((a, b) => a.nome.localeCompare(b.nome, 'it')); apriFoglio(`<header><h2>Chi deve pagare</h2><p>${eur(xs.reduce((a, p) => a + R.residuo(S, p), 0))} in tutto</p></header><ul class="elenco">${xs.map(p => W.rigaPren(S, p, esc(R.gitaDi(S, p.gita).nome)).replace('data-a="pren"', 'data-a="incassa"')).join('') || '<li class="vuoto">Hanno pagato tutti.</li>'}</ul>`); },
  trova: () => { apriFoglio(`<label class="cerca">${ic('lente')}<input id="trova" type="search" placeholder="Cerca clienti e gite" aria-label="Cerca" autocomplete="off"></label><div id="trovati">${W.trova(S, '', oggi)}</div>`); $('#trova').focus(); },
  operatore: () => { chi = OPERATORI[(OPERATORI.indexOf(chi) + 1) % OPERATORI.length]; disegna(); avvisa('Ora registra ' + chi); },
  daCapo: () => modulo('Ricominciare da capo?', '', 'Ricomincia', () => { S = crea(oggi); salva(oggi, S); sgombra(); if (V.gita && !S.gite.some(g => g.id === V.gita)) location.hash = 'strada'; V.dopo = []; disegna(); }, 'Le prove fatte in questo browser si cancellano.')
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || !A[b.dataset.a] || b.disabled || (b.type === 'checkbox' && e.target !== b)) return; try { A[b.dataset.a](b); } catch (x) { avvisa(x.message, 1); disegna(); } });
document.addEventListener('input', e => { if (e.target.id === 'cerca') { V.cerca = e.target.value; aggiorna($('#lista'), W.clientiLista(S, V)); } if (e.target.type === 'range') { const v = k => +$('#s-' + k).value, d = { prezzo: v('prezzo'), persone: v('persone'), fissi: v('fissi'), cap: +$('#simula').dataset.cap }; $('#o-prezzo').textContent = eur(d.prezzo); $('#o-persone').textContent = d.persone; $('#o-fissi').textContent = eur(d.fissi); $('#esito').innerHTML = W.esito(d); } if (e.target.id === 'trova') aggiorna($('#trovati'), W.trova(S, e.target.value, oggi)); });
document.addEventListener('keydown', e => { if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !/INPUT|TEXTAREA/.test(e.target.tagName))) { e.preventDefault(); A.trova(); } });
document.addEventListener('change', e => { if (e.target.id === 'simGita') { V.sim = e.target.value; disegna(); } });
/* dalla tastiera: frecce per passare da una gita all'altra, N per una nuova gita */
document.addEventListener('keydown', e => { if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || $('#foglio').open || e.metaKey || e.ctrlKey || e.altKey) return; if (e.key === 'n') { e.preventDefault(); return A.nuovaGita(); } if (!V.gita || !/^Arrow(Left|Right)$/.test(e.key)) return; const o = W.ordinate(S), i = o.findIndex(g => g.id === V.gita) + (e.key === 'ArrowRight' ? 1 : -1); if (o[i]) location.hash = 'gita-' + o[i].id; });
$('#foglio').addEventListener('close', () => { if (V.acceso) { V.acceso = ''; disegna(); } });
setInterval(() => document.querySelectorAll('[data-conto]').forEach(x => { const g = S.gite.find(y => y.id === x.dataset.conto); if (g) x.textContent = W.conto(g); }), 30000);
const largo = matchMedia('(min-width:900px)'); V.largo = largo.matches; largo.addEventListener('change', () => { V.largo = largo.matches; disegna(); mettiStrada(); });
addEventListener('hashchange', vai); history.scrollRestoration = 'manual'; vai();
