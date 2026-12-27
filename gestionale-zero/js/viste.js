/* COSA SI VEDE. Funzioni che trasformano lo stato in schermate; i calcoli stanno tutti in regole.js. */
import * as R from './regole.js';
import { euro as eur } from './ui.js';
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const D = {
  oggi: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3 2', gite: 'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v11H4zM4 12h16M7 17v3M17 17v3', clienti: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M2 21a7 7 0 0 1 14 0M17 4a4 4 0 0 1 0 7M22 21a7 7 0 0 0-4-6', soldi: 'M3 7h18v12H3zM3 11h18M7 15h4',
  piu: 'M12 5v14M5 12h14', lente: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M16 16l5 5', via: 'M6 6l12 12M18 6L6 18', ok: 'M5 12.5l4.5 4.5L19 7', dietro: 'M15 5l-7 7 7 7', avanti: 'M9 5l7 7-7 7', no: 'M12 8v5M12 16.5v.1M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18', posto: 'M7 4v10h9l2 6M7 14l-1 6M10 10h5', sposta: 'M4 8h14l-4-4M20 16H6l4 4', rimb: 'M9 7L4 12l5 5M4 12h10a5 5 0 0 1 0 10', tel: 'M5 4h4l2 5-3 2a11 11 0 0 0 5 5l2-3 5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1', spesa: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', mani: 'M3 12h13M12 7l5 5-5 5M21 5v14'
};
export const ic = k => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${D[k]}"/></svg>`;
export const data = (g, o) => new Date(g + 'T12:00:00Z').toLocaleDateString('it-IT', { timeZone: 'UTC', ...o });
export const lunga = g => data(g, { weekday: 'long', day: 'numeric', month: 'long' }), corta = g => data(g, { weekday: 'short', day: 'numeric', month: 'short' });
export const pers = n => n === 1 ? '1 persona' : n + ' persone', nposti = n => n === 1 ? '1 posto' : n + ' posti';
export const tra = (oggi, g) => { const n = R.giorniTra(oggi, g); return n === 0 ? 'oggi' : n === 1 ? 'domani' : n > 1 ? `tra ${n} giorni` : n === -1 ? 'ieri' : `${-n} giorni fa`; };
export const sigla = n => n.split(/\s+/).map(x => x[0]).slice(0, 2).join('').toUpperCase();
const num = (n, f = '') => `<b data-n="${n}" data-f="${f}">${f === 'eur' ? eur(n) : n}</b>`;
const STATO = { pagato: 'Pagato', acconto: 'Acconto', dapagare: 'Da pagare' };
export const primaOra = g => g.fermate.map(f => f.ora).filter(Boolean).sort()[0] || '';
export const ordinate = s => [...s.gite].sort((a, b) => a.data.localeCompare(b.data));
export const colore = (g, f) => 'c' + (g.fermate.findIndex(x => x.nome === f) + 1);
export const livrea = (s, g) => R.mezzoDi(s, g.bus[0]).livrea;
export const vuoto = t => `<p class="vuoto">${t}</p>`;
/* quanto manca alla partenza, sull'ora italiana */
export function conto(g) {
  const ora = primaOra(g) || '06:00', adesso = Date.parse(new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Rome' }).replace(' ', 'T') + 'Z'), m = Math.floor((Date.parse(`${g.data}T${ora}:00Z`) - adesso) / 6e4);
  if (m <= 0) return 'In viaggio'; const gg = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60); return 'Parte tra ' + [gg && (gg === 1 ? '1 giorno' : gg + ' giorni'), h && h + ' h', !gg && m % 60 + ' min'].filter(Boolean).join(' e ');
}
const foto = (s, g, eager) => { const m = R.mezzoDi(s, g.bus[0]); return `<span class="foto" style="view-transition-name:foto-${esc(g.id).replace(/[^a-zA-Z0-9-]/g, '')}">${m.foto ? `<img src="${m.foto}" alt="${esc(m.nome)} DELGROSSO" ${eager ? '' : 'loading="lazy"'}>` : `<svg viewBox="0 0 320 120" aria-hidden="true"><path d="M14 92V44q0-14 14-14h244q22 0 30 24l6 26v12z" fill="#ffffff22"/><path d="M28 42h226v22H28zM264 42h14q8 0 12 12l4 14h-30z" fill="#ffffff44"/><circle cx="74" cy="92" r="13" fill="#0006"/><circle cx="244" cy="92" r="13" fill="#0006"/></svg>`}</span>`; };

/* ---------- pezzi riusati ---------- */
const riempi = (a, b) => `<span class="barra"><i style="--v:${b ? Math.min(1, a / b) : 0}"></i></span>`;
export const scheda = (s, g, oggi) => { const c = R.contoGita(s, g.id), cap = R.capienza(s, g), lib = cap - c.persone;
  return `<a class="scheda" data-key="${esc(g.id)}" data-livrea="${livrea(s, g)}" href="#gita-${esc(g.id)}">${foto(s, g)}<span class="sotto"><span class="quando">${corta(g.data)}, ${g.chiusa ? 'chiusa' : tra(oggi, g.data)}</span><strong>${esc(g.nome)}</strong>${riempi(c.persone, cap)}<span class="tra"><span>${c.persone} su ${cap}</span><span>${lib ? nposti(lib) + ' liberi'.slice(0, lib === 1 ? 7 : 8).replace('liberi', lib === 1 ? 'libero' : 'liberi') : 'Tutto esaurito'}</span></span></span></a>`; };
export const rigaPren = (s, p, sotto) => { const r = R.residuo(s, p), k = p.annullata ? 'ann' : R.statoPag(s, p); return `<li data-key="${esc(p.id)}"><button class="riga" data-a="pren" data-id="${esc(p.id)}"><span class="tondo ${k}">${esc(sigla(p.nome))}</span><span class="corpo"><strong>${esc(p.nome)}</strong><small>${sotto || `Posti ${p.posti.join(', ')}, ${esc(p.fermata)}`}</small></span><span class="fine ${k}">${p.annullata ? 'Annullata' : r ? '−' + eur(r) : 'Pagato'}</span></button></li>`; };
const cifre = xs => `<div class="cifre">${xs.map(([n, t, f]) => `<div>${typeof n === 'number' ? num(n, f) : `<b>${n}</b>`}<span>${t}</span></div>`).join('')}</div>`;
export { cifre };

/* ---------- oggi ---------- */
const FARE = { rimborso: ['Ha annullato: restituisci i soldi', 'Rimborsa', 'rimborsa'], scaduta: ['Nessun acconto nei termini', 'Libera i posti', 'annulla'], saldo: ['Deve ancora pagare', 'Incassa', 'incassa'], chiudi: ['È finita: controlla i conti', 'Chiudi', 'chiudi'] };
export function oggi(s, V) {
  const g = ordinate(s).find(x => x.data >= V.oggi && !x.chiusa), cose = R.daFare(s, V.oggi), pro = ordinate(s).filter(x => x.data >= V.oggi && x !== g);
  const da = R.piuGiorni(V.oggi, -13), inc = R.incassiPerGiorno(s, da, V.oggi), max = Math.max(1, ...inc.map(x => x.cent)), tot = inc.reduce((a, x) => a + x.cent, 0);
  let testa = '<h1>Nessuna gita in programma</h1>';
  if (g) { const c = R.contoGita(s, g.id), cap = R.capienza(s, g), pr = R.pronta(s, g.id), fatti = pr.filter(x => x.ok).length;
    testa = `<section class="eroe" data-livrea="${livrea(s, g)}"><a href="#gita-${esc(g.id)}">${foto(s, g, 1)}<span class="velo"><span class="conto" data-conto="${esc(g.id)}">${conto(g)}</span><h1>${esc(g.nome)}</h1><span>${lunga(g.data)}, ${g.bus.map(b => esc(R.mezzoDi(s, b).nome)).join(' e ')}</span></span></a>
    <div class="plancia">${cifre([[c.persone, `passeggeri su ${cap}`], [c.incassato, 'incassati', 'eur'], [c.daIncassare, 'da incassare', 'eur']])}
      <div class="pronta"><div class="tra"><strong>${fatti === 4 ? 'Pronta a partire' : `Quasi pronta, ${fatti} controlli su 4`}</strong></div><ul>${pr.map(x => `<li class="${x.ok ? 'si' : 'nope'}">${ic(x.ok ? 'ok' : 'no')}${x.t}</li>`).join('')}</ul></div></div></section>`; }
  return `${testa}<div class="colonne"><section><h2>Da fare adesso <em>${cose.length || ''}</em></h2>${cose.length ? `<ul class="elenco">${cose.map(x => { const [t, b, a] = FARE[x.tipo]; return `<li class="fare" data-key="${x.tipo + esc((x.p || x.g).id)}">${x.p ? `<button class="riga" data-a="pren" data-id="${esc(x.p.id)}"><span class="corpo"><strong>${esc(x.p.nome)}</strong><small>${t}<br>${esc(x.g.nome)}, ${tra(V.oggi, x.g.data)}</small></span><span class="fine">${eur(x.cent)}</span></button>` : `<a class="riga" href="#gita-${esc(x.g.id)}"><span class="corpo"><strong>${esc(x.g.nome)}</strong><small>${t}</small></span></a>`}<button class="btn mini" data-a="${a}" data-id="${esc(x.p ? x.p.id : x.g.id)}">${b}</button></li>`; }).join('')}</ul>` : vuoto('Tutto a posto: niente in sospeso.')}</section>
  <section><h2>Prossime gite</h2><div class="nastro">${pro.map(x => scheda(s, x, V.oggi)).join('')}</div>
  <div class="grafico"><div class="tra"><h2>Incassi, ultimi 14 giorni</h2>${num(tot, 'eur')}</div><p class="lettura">Tocca una barra per vedere il giorno</p><div class="barre" data-serie='${JSON.stringify(inc.map(x => [`${corta(x.giorno)}: ${eur(x.cent)}`, 0]))}'>${inc.map(x => `<i title="${corta(x.giorno)}: ${eur(x.cent)}"><b style="--v:${Math.max(0, x.cent / max)}"></b></i>`).join('')}</div><div class="tra piccolo"><span>${data(da, { day: 'numeric', month: 'short' })}</span><span>oggi</span></div></div></section></div>`;
}
/* ---------- gite ---------- */
export function gite(s, V) {
  const o = ordinate(s), f = o.filter(g => g.data >= V.oggi && !g.chiusa), v = o.filter(g => !f.includes(g)).reverse(), per = new Map(); for (const g of f) { const m = data(g.data, { month: 'long', year: 'numeric' }); per.set(m, [...(per.get(m) || []), g]); }
  return `<div class="tra testa"><h1>Gite</h1><button class="btn pieno" data-a="nuovaGita">${ic('piu')}Nuova gita</button></div>${[...per].map(([m, xs]) => `<h2 class="mese">${m}</h2><div class="griglia">${xs.map(g => scheda(s, g, V.oggi)).join('')}</div>`).join('')}${v.length ? `<h2 class="mese">Passate</h2><div class="griglia">${v.map(g => scheda(s, g, V.oggi)).join('')}</div>` : ''}`;
}
/* ---------- una gita ---------- */
function coach(s, g, b, V) {
  const m = R.mezzoDi(s, b), pc = V.cambia && R.prenDi(s, V.cambia);
  const posto = n => { const p = R.occupante(s, g.id, b.id, n), mio = pc && p && p.id === pc.id, sc = V.scelti.has(n), k = sc ? 'scelto' : !p || mio ? 'libero' : V.lente === 'fermate' ? colore(g, p.fermata) : R.statoPag(s, p);
    const spento = V.filtro && !sc && (!p || (V.lente === 'fermate' ? p.fermata : R.statoPag(s, p)) !== V.filtro);
    return `<button class="posto ${k} ${spento ? 'spento' : ''} ${p && p.id === V.acceso ? 'acceso' : ''}" data-a="posto" data-n="${n}" aria-pressed="${sc}" aria-label="Posto ${n}, ${sc ? 'scelto' : p ? `${esc(p.nome)}, ${STATO[R.statoPag(s, p)]}, ${esc(p.fermata)}` : 'libero'}"><b>${n}</b>${p && !sc && !mio ? `<small>${esc(sigla(p.nome))}</small>` : ''}</button>`; };
  return `<div class="coach" data-livrea="${m.livrea}"><div class="muso"><svg viewBox="0 0 300 62" aria-hidden="true"><path d="M22 56Q26 10 74 8h152q48 2 52 48z" class="vetro"/><path d="M60 14l-22 40M250 14l-14 40" class="riflesso"/><circle cx="82" cy="44" r="11" class="volante"/><path d="M71 44h22M82 44v11" class="volante"/></svg><span>Autista</span><span>Porta</span></div>
  <div class="file">${m.file.map((f, r) => f.map((c, i) => Number.isInteger(c) ? posto(c) : c === 'door' ? '<span class="porta">Porta</span>' : c === 'aisle' && r === 0 ? '<span class="corsia"></span>' : '<span></span>').join('')).join('')}</div></div>`;
}
function posti(s, g, V) {
  const b = g.bus.find(x => x.id === V.bus) || g.bus[0], ps = R.sulBus(s, g.id, b.id), n = V.scelti.size, pc = V.cambia && R.prenDi(s, V.cambia), attesa = s.attesa.filter(a => a.gita === g.id), libB = R.postiLiberi(s, g.id, b.id).length;
  const voci = V.lente === 'fermate' ? g.fermate.map(f => [f.nome, f.nome, colore(g, f.nome)]) : Object.entries(STATO).map(([k, t]) => [k, t, k]);
  const quanti = k => ps.filter(p => (V.lente === 'fermate' ? p.fermata : R.statoPag(s, p)) === k).reduce((a, p) => a + p.posti.length, 0);
  return `<div class="posti"><div class="lato"><div class="tra scelte"><div class="seg">${g.bus.map((x, i) => { const m = R.mezzoDi(s, x), lib = R.postiLiberi(s, g.id, x.id).length; return `<button data-a="bus" data-k="${x.id}" aria-pressed="${x === b}">${g.bus.length > 1 ? `Bus ${i + 1}, ` : ''}${esc(m.breve)}<small>${lib ? lib + ' liberi' : 'pieno'}</small></button>`; }).join('')}</div>${g.chiusa ? '' : `<button class="btn mini" data-a="aggiungiBus">${ic('piu')}Bus</button>`}</div>
    <div class="seg largo">${[['pagamenti', 'Pagamenti'], ['fermate', 'Fermate']].map(([k, t]) => `<button data-a="lente" data-k="${k}" aria-pressed="${V.lente === k}">${t}</button>`).join('')}</div>
    <div class="legenda">${voci.map(([k, t, c]) => `<button data-a="filtro" data-k="${esc(k)}" aria-pressed="${V.filtro === k}"><i class="${c}"></i>${esc(t)} <b>${quanti(k)}</b></button>`).join('')}</div>${coach(s, g, b, V)}
    ${g.bus.length > 1 && !ps.length && !g.chiusa ? `<button class="btn no" data-a="togliBus" data-id="${b.id}">Togli questo bus</button>` : ''}</div>
  <div class="lato">${g.chiusa ? '' : `<div class="proponi"><strong>${libB ? 'Quante persone?' : 'Bus pieno'}</strong><small>${libB ? 'Scelgo io i posti più vicini tra loro' : 'Aggiungi un bus o segna il cliente in attesa'}</small>${libB ? `<div>${[1, 2, 3, 4, 5, 6].map(k => `<button data-a="proponi" data-n="${k}" aria-pressed="${!pc && n === k}" ${pc || k > libB ? 'disabled' : ''}>${k}</button>`).join('')}</div>` : ''}</div>`}
    <h2>Prenotazioni <em>${ps.length || ''}</em></h2>${ps.length ? `<ul class="elenco">${[...ps].sort((a, c) => a.nome.localeCompare(c.nome, 'it')).map(p => rigaPren(s, p)).join('')}</ul>` : vuoto('Ancora nessuno: tocca un posto libero per iniziare.')}
    <div class="tra"><h2>In attesa <em>${attesa.length || ''}</em></h2>${g.chiusa ? '' : '<button class="btn mini" data-a="attesa">Aggiungi</button>'}</div>${attesa.length ? `<ul class="elenco">${attesa.map(a => `<li class="fare" data-key="${esc(a.id)}"><span class="riga"><span class="corpo"><strong>${esc(a.nome)}</strong><small>${pers(a.quanti)}, ${esc(a.tel)}</small></span></span><button class="btn mini" data-a="daAttesa" data-id="${esc(a.id)}">Trova i posti</button></li>`).join('')}</ul>` : vuoto('Nessuno in lista.')}</div></div>
  <div class="azione ${n || pc ? 'su' : ''}" data-livrea="${livrea(s, { bus: [b] })}"><span><strong>${pc ? esc(pc.nome) : n ? 'Posti ' + [...V.scelti].sort((a, c) => a - c).join(', ') : ''}</strong><small>${pc ? `Scelti ${n} di ${pc.posti.length}` : n ? `${pers(n)}, da ${eur(g.prezzo * n)}` : ''}</small></span><button class="tondino" data-a="lascia" aria-label="Lascia stare">${ic('via')}</button><button class="btn" data-a="${pc ? 'postiOk' : 'prenota'}" ${pc && n !== pc.posti.length ? 'disabled' : ''}>${pc ? 'Salva' : 'Prenota'}</button></div>`;
}
function partenza(s, g) {
  const f = R.perFermata(s, g.id).sort((a, b) => (a.ora || '99').localeCompare(b.ora || '99')), tot = f.flatMap(x => x.lista), su = tot.filter(p => p.salito).reduce((a, p) => a + p.posti.length, 0), n = tot.reduce((a, p) => a + p.posti.length, 0);
  return `<div class="imbarco"><div class="tra"><span><b data-n="${su}">${su}</b> a bordo su ${n}</span><span>${n && su === n ? 'Ci sono tutti' : `ne mancano ${n - su}`}</span></div>${riempi(su, n)}</div>
  <ol class="percorso">${f.map(x => { const q = x.lista.reduce((a, p) => a + p.posti.length, 0), sx = x.lista.filter(p => p.salito).reduce((a, p) => a + p.posti.length, 0); return `<li class="${q && sx === q ? 'fatta' : ''}" data-key="${esc(x.nome)}"><time>${x.ora || '--:--'}</time><div><div class="tra"><h2>${esc(x.nome)}</h2><span>${sx} di ${q}</span></div><small>${esc(x.luogo || '')}</small><ul class="elenco">${x.lista.map(p => `<li class="fare" data-key="${esc(p.id)}"><label class="riga sale"><input type="checkbox" data-a="salito" data-id="${esc(p.id)}" ${p.salito ? 'checked' : ''} ${g.chiusa ? 'disabled' : ''}><i>${ic('ok')}</i><span class="corpo"><strong>${esc(p.nome)}</strong><small>${g.bus.length > 1 ? esc(R.mezzoDi(s, R.busDi(g, p.bus)).breve) + ', ' : ''}posti ${p.posti.join(', ')}</small></span></label>${R.residuo(s, p) ? `<button class="btn mini" data-a="incassa" data-id="${esc(p.id)}">${eur(R.residuo(s, p))}</button>` : ''}${p.tel ? `<a class="tondino" href="tel:${esc(p.tel.replace(/\s/g, ''))}" aria-label="Chiama ${esc(p.nome)}, ${esc(p.tel)}">${ic('tel')}</a>` : ''}</li>`).join('') || '<li class="vuoto">Non sale nessuno qui.</li>'}</ul></div></li>`; }).join('')}<li class="arrivo"><time></time><div><h2>${esc(g.nome)}</h2></div></li></ol>`;
}
function conti(s, g, V) {
  const c = R.contoGita(s, g.id), cap = R.capienza(s, g), pa = R.pareggio(s, g.id), a = R.andamento(s, g.id, V.oggi), sp = s.movimenti.filter(m => m.tipo === 'spesa' && m.gita === g.id), cat = R.CATEGORIE.map(k => [k, sp.filter(m => m.categoria === k).reduce((t, m) => t + m.cent, 0)]).filter(x => x[1]).sort((x, y) => y[1] - x[1]), mx = cat[0]?.[1] || 1;
  const pt = a.map((x, i) => [a.length < 2 ? 100 : i / (a.length - 1) * 100, 100 - x.tot / cap * 100]), segna = (v, t) => v && v <= cap ? `<span class="segno" style="left:${v / cap * 100}%" title="${t}"></span>` : '';
  const dif = c.persone - pa;
  return `<div class="colonne"><section>${cifre([[c.incassato, 'incassati', 'eur'], [c.spese, 'spese registrate', 'eur'], [c.margine, 'margine di oggi', 'eur'], [c.daIncassare, 'da incassare', 'eur']])}
    ${pa ? `<div class="quota"><h2>${dif >= 0 ? `Costi coperti, ${dif ? pers(dif) + ' oltre il pareggio' : 'giusto al pareggio'}` : `Mancano ${pers(-dif)} al pareggio`}</h2><div class="metro">${riempi(c.persone, cap)}${segna(pa, 'Pareggio')}${segna(g.minimo, 'Minimo')}</div><p class="piccolo">${pers(c.persone)} su ${cap} posti. Pareggio a ${pa}${g.minimo ? `, minimo per partire ${g.minimo}` : ''}. Costi ${c.spese > g.costi ? 'registrati' : 'previsti'} ${eur(Math.max(g.costi, c.spese))}.</p></div>` : ''}
    <div class="grafico"><h2>Come si è riempito il bus</h2>${a.length ? `<p class="lettura">${c.persone} posti venduti su ${cap}</p><div class="curva" style="--x:100%;--y:${100 - c.persone / cap * 100}%" data-serie='${JSON.stringify(a.map((x, i) => [`${corta(x.giorno)}: ${nposti(x.tot)}`, pt[i][1]]))}'><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="area" d="M${pt[0][0]} 100${pt.map(p => `L${p[0]} ${p[1]}`).join('')}V100z"/><path class="linea" d="M${pt.map(p => p.join(' ')).join('L')}"/></svg></div><div class="tra piccolo"><span>${data(a[0].giorno, { day: 'numeric', month: 'short' })}</span><span>${data(a[a.length - 1].giorno, { day: 'numeric', month: 'short' })}</span></div>` : vuoto('Il grafico parte con la prima prenotazione.')}</div></section>
  <section><div class="tra"><h2>Spese</h2>${g.chiusa ? '' : `<button class="btn mini" data-a="spesa">${ic('piu')}Spesa</button>`}</div>${cat.length ? `<div class="categorie">${cat.map(([k, v]) => `<div data-key="${esc(k)}"><span>${esc(k)}</span><span>${eur(v)}</span>${riempi(v, mx)}</div>`).join('')}</div>` : vuoto('Nessuna spesa registrata.')}
    <h2>${g.chiusa ? 'Gita chiusa' : 'Fine della gita'}</h2><p class="piccolo">${g.chiusa ? 'Posti e spese sono bloccati. Se serve correggere, riaprila: resta scritto il motivo.' : 'Chiudendo si bloccano posti e spese. Si può sempre riaprire da qui.'}</p><button class="btn ${g.chiusa ? 'pieno' : ''}" data-a="${g.chiusa ? 'riapri' : 'chiudi'}" data-id="${esc(g.id)}">${g.chiusa ? 'Riapri la gita' : 'Chiudi la gita'}</button></section></div>`;
}
export function gita(s, V) {
  const g = s.gite.find(x => x.id === V.gita); if (!g) return `<h1>Gita non trovata</h1><p><a href="#gite">Torna alle gite</a></p>`;
  const T = [['posti', 'Posti'], ['partenza', 'Partenza'], ['conti', 'Conti']], i = T.findIndex(t => t[0] === V.tab);
  return `<section class="eroe basso" data-livrea="${livrea(s, g)}"><div>${foto(s, g, 1)}<span class="velo"><span class="conto" ${g.chiusa || g.data < V.oggi ? '' : `data-conto="${esc(g.id)}"`}>${g.chiusa ? 'Chiusa' : g.data < V.oggi ? tra(V.oggi, g.data) : conto(g)}</span><h1>${esc(g.nome)}</h1><span>${lunga(g.data)}, ${eur(g.prezzo)} a persona</span></span></div><button class="tondino torna" data-a="torna" aria-label="Indietro">${ic('dietro')}</button></section>
  <div class="tabs" role="tablist" data-livrea="${livrea(s, g)}" style="--i:${i}">${T.map(([k, t]) => `<button role="tab" aria-selected="${V.tab === k}" data-a="tab" data-k="${k}">${t}</button>`).join('')}<i></i></div>
  <div class="tela" data-key="t-${V.tab}" data-livrea="${livrea(s, g)}">${{ posti, partenza, conti }[V.tab](s, g, V)}</div>`;
}
/* ---------- clienti ---------- */
export function clientiLista(s, V) {
  const q = V.cerca.toLowerCase().trim(), xs = R.clienti(s).filter(c => !q || (c.nome + ' ' + c.tel).toLowerCase().includes(q)); let l = '';
  return xs.map(c => { const i = c.nome[0].toUpperCase(), t = i !== l ? `<li class="lettera" data-key="l${i}">${esc(l = i)}</li>` : ''; return `${t}<li data-key="${esc(c.k)}"><button class="riga" data-a="cliente" data-k="${esc(c.k)}"><span class="tondo">${esc(sigla(c.nome))}</span><span class="corpo"><strong>${esc(c.nome)}</strong><small>${c.gite === 1 ? '1 gita' : c.gite + ' gite'}${c.tel ? ', ' + esc(c.tel) : ', senza telefono'}</small></span><span class="fine ${c.residuo ? 'dapagare' : ''}">${c.residuo ? '−' + eur(c.residuo) : eur(c.speso)}</span></button></li>`; }).join('') || `<li class="vuoto">Nessuno con «${esc(V.cerca)}».</li>`;
}
export const clienti = (s, V) => `<div class="tra testa"><h1>Clienti</h1><span class="piccolo">${R.clienti(s).length} in rubrica</span></div><label class="cerca">${ic('lente')}<input id="cerca" type="search" placeholder="Nome o telefono" aria-label="Cerca cliente" value="${esc(V.cerca)}" autocomplete="off"></label><ul class="elenco due" id="lista">${clientiLista(s, V)}</ul>`;
/* ---------- soldi ---------- */
export function soldi(s, V) {
  const N = { incasso: 'Incasso', rimborso: 'Rimborso', spesa: 'Spesa', consegna: 'Consegna' }, ms = s.movimenti.filter(m => !V.op || m.chi === V.op || m.a === V.op).sort((a, b) => b.ora.localeCompare(a.ora)).slice(0, 60); let g0 = '';
  const tot = s.operatori.reduce((a, o) => a + R.cassa(s, o), 0), met = R.METODI.map(k => [k, s.movimenti.reduce((a, m) => a + (m.metodo !== k ? 0 : m.tipo === 'incasso' ? m.cent : m.tipo === 'rimborso' ? -m.cent : 0), 0)]), mx = Math.max(1, ...met.map(x => x[1]));
  return `<div class="tra testa"><h1>Soldi</h1><button class="btn pieno" data-a="consegna">${ic('mani')}Consegna contanti</button></div>
  <section class="casse"><div class="tot"><span>Contanti in mano</span>${num(tot, 'eur')}</div>${s.operatori.map(o => `<button data-a="op" data-k="${esc(o)}" aria-pressed="${V.op === o}"><span class="tondo">${esc(o[0])}</span><span>${esc(o)}</span>${num(R.cassa(s, o), 'eur')}</button>`).join('')}</section>
  <div class="colonne"><section><h2>${V.op ? 'Movimenti di ' + esc(V.op) : 'Movimenti'}</h2><ul class="elenco">${ms.map(m => { const g = R.giornoDi(m.ora), t = g !== g0 ? `<li class="lettera" data-key="g${g}">${g === V.oggi ? 'Oggi' : lunga(g)}</li>` : ''; g0 = g; const meno = m.tipo === 'spesa' || m.tipo === 'rimborso'; return `${t}<li data-key="${esc(m.id)}"><span class="riga"><span class="corpo"><strong>${m.pren ? esc(R.prenDi(s, m.pren).nome) : m.categoria ? esc(m.categoria) : 'A ' + esc(m.a)}</strong><small>${N[m.tipo]}, ${esc(m.metodo)}, ${esc(m.chi)}</small></span><span class="fine ${meno ? 'dapagare' : ''}">${meno ? '−' : m.tipo === 'incasso' ? '+' : ''}${eur(m.cent)}</span></span></li>`; }).join('')}</ul></section>
  <section><h2>Come pagano i clienti</h2><div class="categorie">${met.map(([k, v]) => `<div><span>${k}</span><span>${eur(v)}</span>${riempi(v, mx)}</div>`).join('')}</div><h2>Chi ha fatto cosa</h2><ul class="diario">${s.registro.slice(0, 12).map(r => `<li data-key="${esc(r.id)}"><strong>${esc(r.testo)}</strong><small>${esc(r.chi)}, ${tra(V.oggi, R.giornoDi(r.ora))}</small></li>`).join('')}</ul></section></div>`;
}
/* ---------- ricerca in tutto ---------- */
export function trova(s, q, oggi) {
  q = q.toLowerCase().trim(); if (!q) return '<p class="vuoto">Scrivi un nome, un telefono o una destinazione.</p>';
  const gs = s.gite.filter(g => g.nome.toLowerCase().includes(q)).slice(0, 4), cs = R.clienti(s).filter(c => (c.nome + ' ' + c.tel).toLowerCase().includes(q)).slice(0, 8);
  return `<ul class="elenco">${gs.map(g => `<li><a class="riga" href="#gita-${esc(g.id)}" data-a="viaLink"><span class="tondo">${ic('gite')}</span><span class="corpo"><strong>${esc(g.nome)}</strong><small>${lunga(g.data)}</small></span></a></li>`).join('')}${cs.map(c => `<li><button class="riga" data-a="cliente" data-k="${esc(c.k)}"><span class="tondo">${esc(sigla(c.nome))}</span><span class="corpo"><strong>${esc(c.nome)}</strong><small>${esc(c.tel)}</small></span></button></li>`).join('') || (gs.length ? '' : '<li class="vuoto">Nessun risultato.</li>')}</ul>`;
}
