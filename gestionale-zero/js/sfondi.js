/* SFONDI DELLE LOCANDINE: fotografie vere dei posti, con licenza CC BY 2.0 (uso anche commerciale, citando l'autore: il nome esce piccolo sulla locandina).
   `posto` riconosce le destinazioni che la foto mostra davvero; `tipo` serve solo come ripiego quando del posto non c'è ancora una foto. */
const f = 'https://www.flickr.com/photos/';
export const SFONDI = {
  roma: { nome: 'Roma', posto: /\broma\b|colosseo|vatican/i, bus: 'dx', autore: 'Alessio Maffeis', titolo: 'Colosseo', url: f + 'imaffo/8023744075' },
  napoli: { nome: 'Napoli', posto: /napoli|san gregorio|vesuvio/i, bus: 'dx', autore: 'Michele Landi', titolo: 'Napoli, il Vesuvio e il golfo', url: f + 'miclan/7899436376' },
  venezia: { nome: 'Venezia', posto: /venezia/i, bus: 'dx', autore: 'Luca Conti', titolo: 'Venezia', url: f + 'pandemia/537633' },
  assisi: { nome: 'Assisi', posto: /assisi/i, bus: 'dx', autore: 'Aaron Logan', titolo: 'Basilica of St. Francis in Assisi, Italy', url: f + 'lightmatter/95639159' },
  matera: { nome: 'Matera', posto: /matera/i, bus: 'sx', autore: 'Francesca Cappa', titolo: 'Matera', url: f + 'phalaenopsisaphrodite523/9667546078' },
  alberobello: { nome: 'Alberobello', posto: /alberobello|trulli/i, bus: 'sx', autore: 'pululante', titolo: 'Alberobello', url: f + 'pululante/15660039092' },
  costiera: { nome: 'Sorrento', posto: /sorrento|costiera/i, bus: 'dx', autore: 'PracticalHacks', titolo: 'View of the bay from Piazza Tasso, Sorrento', url: f + '29225844@N05/4696170956' },
  mare: { nome: 'Capri', posto: /\bcapri\b/i, tipo: 'mare', bus: 'dx', autore: 'Bob Familiar', titolo: 'Capri View', url: f + 'bobfamiliar/8010511452' },
  siena: { nome: 'Siena', posto: /siena/i, bus: 'dx', autore: 'Thomas Duesing', titolo: 'Siena', url: f + 'tfduesing/8340967934' },
  pisa: { nome: 'Pisa', posto: /\bpisa\b/i, bus: 'sx', notte: true, autore: 'Carlos Correa Loyola', titolo: 'Torre de Pisa', url: f + 'calu777/3673751294' },
  toscana: { nome: 'Colline', posto: /toscana|val d.orcia/i, tipo: 'colline', bus: 'dx', autore: 'Oishi Kuranosuke', titolo: "Toscana - Val d'Orcia - dalla Via della Foce", url: f + 'oishi/46602034' },
  neve: { nome: 'Montagna', posto: /cortina|dolomit/i, tipo: 'neve', bus: 'dx', autore: 'Graeme Churchard', titolo: 'The Dolomites near Cortina', url: f + 'graeme/4332628336' },
  natale: { nome: 'Mercatini', posto: /colmar/i, tipo: 'natale', bus: 'dx', notte: true, autore: 'Office de Tourisme de Colmar', titolo: 'Colmar - Christmas Markets 2010', url: f + 'otcolmar/5228031817' }
};
/* la foto scelta a mano vince; poi il posto vero; poi un paesaggio dello stesso tipo, segnalato con preciso: false */
export function sfondoDi(g, tema) {
  if (SFONDI[g.sfondo]) return { id: g.sfondo, preciso: true, ...SFONDI[g.sfondo] };
  const K = Object.keys(SFONDI), posto = K.find(k => SFONDI[k].posto.test(g.nome)), id = posto || K.find(k => SFONDI[k].tipo === tema) || 'toscana';
  return { id, preciso: !!posto, ...SFONDI[id] };
}
