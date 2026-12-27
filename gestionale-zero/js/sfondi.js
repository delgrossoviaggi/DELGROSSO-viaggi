/* SFONDI DELLE LOCANDINE: fotografie vere dei posti, con licenza CC BY 2.0 (uso anche commerciale, citando l'autore: il nome esce piccolo sulla locandina).
   `posto` riconosce le destinazioni che la foto mostra davvero; `luce` è il colore della luce del posto, dato anche al bus. `tipo` serve solo come ripiego quando del posto non c'è ancora una foto. */
const f = 'https://www.flickr.com/photos/';
export const SFONDI = {
  roma: { luce: '#fff1dc', nome: 'Roma', posto: /\broma\b|colosseo|vatican/i, autore: 'Alessio Maffeis', titolo: 'Colosseo', url: f + 'imaffo/8023744075' },
  napoli: { nome: 'Napoli', posto: /napoli|san gregorio|vesuvio/i, autore: 'Michele Landi', titolo: 'Napoli, il Vesuvio e il golfo', url: f + 'miclan/7899436376' },
  venezia: { nome: 'Venezia', posto: /venezia/i, autore: 'Luca Conti', titolo: 'Venezia', url: f + 'pandemia/537633' },
  assisi: { luce: '#f6e6cc', nome: 'Assisi', posto: /assisi/i, autore: 'Aaron Logan', titolo: 'Basilica of St. Francis in Assisi, Italy', url: f + 'lightmatter/95639159' },
  matera: { luce: '#fff6e6', nome: 'Matera', posto: /matera/i, autore: 'Francesca Cappa', titolo: 'Matera', url: f + 'phalaenopsisaphrodite523/9667546078' },
  alberobello: { luce: '#e9eef4', nome: 'Alberobello', posto: /alberobello|trulli/i, autore: 'pululante', titolo: 'Alberobello', url: f + 'pululante/15660039092' },
  costiera: { luce: '#f4f5f4', nome: 'Sorrento', posto: /sorrento|costiera/i, autore: 'PracticalHacks', titolo: 'View of the bay from Piazza Tasso, Sorrento', url: f + '29225844@N05/4696170956' },
  mare: { nome: 'Capri', posto: /\bcapri\b/i, tipo: 'mare', autore: 'Bob Familiar', titolo: 'Capri View', url: f + 'bobfamiliar/8010511452' },
  siena: { luce: '#fdf0dc', nome: 'Siena', posto: /siena/i, autore: 'Thomas Duesing', titolo: 'Siena', url: f + 'tfduesing/8340967934' },
  pisa: { luce: '#d5dcf6', nome: 'Pisa', posto: /\bpisa\b/i, notte: true, autore: 'Carlos Correa Loyola', titolo: 'Torre de Pisa', url: f + 'calu777/3673751294' },
  toscana: { nome: 'Colline', posto: /toscana|val d.orcia/i, tipo: 'colline', autore: 'Oishi Kuranosuke', titolo: "Toscana - Val d'Orcia - dalla Via della Foce", url: f + 'oishi/46602034' },
  neve: { luce: '#dce8fb', nome: 'Montagna', posto: /cortina|dolomit/i, tipo: 'neve', autore: 'Graeme Churchard', titolo: 'The Dolomites near Cortina', url: f + 'graeme/4332628336' },
  natale: { luce: '#f6dcd6', nome: 'Mercatini', posto: /colmar/i, tipo: 'natale', notte: true, autore: 'Office de Tourisme de Colmar', titolo: 'Colmar - Christmas Markets 2010', url: f + 'otcolmar/5228031817' }
};
/* la foto scelta a mano vince; poi il posto vero; poi un paesaggio dello stesso tipo, segnalato con preciso: false */
export function sfondoDi(g, tema) {
  if (SFONDI[g.sfondo]) return { id: g.sfondo, preciso: true, ...SFONDI[g.sfondo] };
  const K = Object.keys(SFONDI), posto = K.find(k => SFONDI[k].posto.test(g.nome)), id = posto || K.find(k => SFONDI[k].tipo === tema) || 'toscana';
  return { id, preciso: !!posto, ...SFONDI[id] };
}
