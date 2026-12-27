/* BUS NELLE LOCANDINE: ogni scena è la foto originale del bus con la sua strada, la sua ombra e i suoi riflessi (strumenti/locandine/scene.py).
   giu = dove toccano terra le ruote davanti, linea = dove finisce la strada e comincia il posto, oriz = altezza dell'occhio, su = cima del bus. In pixel, su 1080 di larghezza. */
export const SCENE = {'rosso-g': {'giu': 576, 'linea': 396, 'oriz': 330, 'su': 35},
  'bianco-g': {'giu': 591, 'linea': 424, 'oriz': 400, 'su': 35},
  'grigio-g': {'giu': 492, 'linea': 320, 'oriz': 291, 'su': 33},
  'limo-g': {'giu': 324, 'linea': 235, 'oriz': 197, 'su': 34},
  'rosso-n': {'giu': 621, 'linea': 475, 'oriz': 434, 'su': 46},
  'bianco-n': {'giu': 506, 'linea': 379, 'oriz': 357, 'su': 42},
  'grigio-n': {'giu': 542, 'linea': 368, 'oriz': 347, 'su': 33},
  'rosso-g2': {'giu': 424, 'linea': 295, 'oriz': 248, 'su': 37},
  'grigio-g2': {'giu': 401, 'linea': 263, 'oriz': 240, 'su': 32},
  'bianco-n2': {'giu': 402, 'linea': 290, 'oriz': 286, 'su': 40}};
const NOME = { rossa: 'rosso', bianca: 'bianco', grigia: 'grigio' };
/* di giorno o di notte si usa la foto scattata con quella luce; con due bus il secondo sta dietro, alla stessa altezza d'occhio */
export function scenaDi(livree, notte) {
  const v = notte ? '-n' : '-g', n = [...new Set(livree)].map(l => NOME[l]).filter(Boolean); if (!n.length) return livree.includes('limo') ? { a: 'limo-g', b: null } : null;
  const largo = n.length > 1 && (notte ? ['bianco'] : ['rosso', 'grigio']).find(x => n.includes(x)); if (!largo) return { a: n[0] + v, b: null };
  return { a: largo + v + '2', b: n.find(x => x !== largo) + v };
}
