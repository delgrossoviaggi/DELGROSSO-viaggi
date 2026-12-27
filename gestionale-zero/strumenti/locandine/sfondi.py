"""Sfondi delle locandine: fotografie vere (Open Images, licenza CC BY 2.0) portate in verticale, 1080x1510, con la strada a y=1300.
Uso: python3 sfondi.py <cartella foto id.jpg> <foto di un nostro bus con asfalto> <cartella di uscita>. Il cielo sopra la foto viene prolungato, l'asfalto viene da una foto dei nostri bus."""
import cv2, sys, json, numpy as np
IN, ASF, OUT = sys.argv[1:4]; W, H, Y = 1080, 1510, 1300
# nome: id foto, ritaglio utile (x0,y0,x1,y1 in frazioni), ingrandimento, centro x, linea di terra, terra propria, luce dell'asfalto, colore dell'asfalto BGR, contrasto, saturazione
S = dict(
 roma=('1d762a60b66e89a7', (0, 0, 1, 1), 1.12, 0.52, 0.8, 1, 0, None, 1.0, 1.0),
 napoli=('a98a3492e3f783bb', (.07, .06, .89, .92), 1.33, 0.5, 0.7, 0, .86, (1.0, 1, 1.03), .92, .62),
 venezia=('4e5062d99a2b209b', (0, 0, 1, 1), 1.08, 0.5, 0.665, 0, .95, (1, 1, 1), 1.06, 1.05),
 assisi=('ab9f23e90181e409', (0, .01, 1, 1), 1.08, 0.5, 0.8, 1, 0, None, 1.05, 1.05),
 matera=('c43692222af00803', (0, 0, 1, 1), 1.18, 0.75, 0.8, 0, .95, (1, 1, 1), 1.04, 1.05),
 alberobello=('3868e8a5d0094e22', (0, 0, 1, 1), 1.1, 0.5, 0.8, 0, .95, (1, 1, 1), 1.05, 1.1),
 neve=('27a2ff3f0ac15488', (0, 0, 1, .99), 1.2, 0.42, 0.84, 0, .9, (1.08, 1.02, .96), 1.08, 1.05),
 toscana=('81867293c5ad17f8', (0, .02, 1, .97), 1.08, 0.5, 0.84, 0, .95, (1, 1, 1), 1.0, .85),
 siena=('efbc8b70e619a6cb', (0, 0, 1, 1), 1.15, 0.4, 0.92, 0, .95, (1, 1, 1), 1.04, 1.05),
 pisa=('88f7db65159d569b', (0, 0, 1, .97), 1.12, 0.62, 0.84, 0, .55, (1.12, 1, .92), 1.05, 1.05),
 costiera=('cb812936e942ba61', (0, 0, 1, 1), 1.35, 0.6, 0.94, 0, .95, (1, 1, 1), 1.12, 1.15),
 mare=('078b25739e86a692', (0, 0, 1, 1), 1.25, 0.4, 0.92, 0, .95, (1, 1, 1), 1.04, 1.0),
 natale=('33c8b81b4f144c40', (0, 0, 1, 1), 1.2, 0.5, 0.84, 1, 0, None, 1.02, 1.0))
a = cv2.imread(ASF)[985:1265].astype('float32'); a = cv2.resize(a, (W, H - Y), interpolation=cv2.INTER_CUBIC); g = a.mean(2); g = g - cv2.GaussianBlur(g, (0, 0), 60); rn = np.random.default_rng(4)
def asfalto(luce, col):
    v = 116 * luce + g * 1.25 + np.linspace(-6, 10, H - Y)[:, None] * luce; t = np.dstack([v * c for c in col]); t += rn.normal(0, 3, v.shape)[..., None]
    for y, h, b in ((0, 13, 1.38), (13, 5, .42), (40, 7, 1.62)): t[y:y + h] = t[y:y + h] * b if y != 40 else t[y:y + h] * .35 + 205 * luce * .65 # cordolo, sua ombra, riga bianca
    return t
for nome, (i, r, k, cx, linea, propria, luce, col, con, sat) in S.items():
    im = cv2.imread(f'{IN}/{i}.jpg'); h, w = im.shape[:2]; x0, y0, x1, y1 = [int(v * q) for v, q in zip(r, (w, h, w, h))]; terra = int(h * linea) - y0; im = im[y0:y1, x0:x1]; k = max(k, W / im.shape[1] + .001)
    im = cv2.resize(im, None, fx=k, fy=k, interpolation=cv2.INTER_LANCZOS4); im = cv2.bilateralFilter(im, 5, 14, 3); im = np.clip(im + (im.astype('float32') - cv2.GaussianBlur(im, (0, 0), 1.6)) * .75, 0, 255).astype('float32')
    m = im.mean(2, keepdims=True); im = m + (im - m) * sat; im = np.clip((im - 118) * con + 118, 0, 255); xs = int(np.clip(cx * im.shape[1] - W / 2, 0, im.shape[1] - W)); im = im[:, xs:xs + W]; t = int(terra * k); su = min(t, Y); foto = im[t - su:]
    o = np.zeros((H, W, 3), 'float32'); top = Y - su; n = min(H - top, foto.shape[0]); o[top:top + n] = foto[:n]
    if top > 0: # cielo: specchio molto sfumato della parte alta, che scurisce salendo come il cielo vero
        alto = foto[:90]; riga = cv2.GaussianBlur(alto.mean(0, keepdims=True), (0, 0), 90, borderType=cv2.BORDER_REFLECT); riga = riga * .2 + np.median(alto.reshape(-1, 3), 0) * .8; cielo = np.repeat(riga, top + 90, 0); q = np.linspace(1, 0, top + 90)[:, None, None]; cielo = cielo * (1 - .30 * q * np.array([.7, 1, 1.15])) + cv2.GaussianBlur(rn.normal(0, 1, (top + 90, W, 1)).astype('float32'), (0, 0), .8).reshape(top + 90, W, 1) * 2.2
        f = np.clip((np.arange(top + 90) - top) / 90, 0, 1)[:, None, None]; f = f * f * (3 - 2 * f); o[:top + 90] = cielo * (1 - f) + o[:top + 90] * f
    if not propria: o[Y:] = asfalto(luce, col)
    elif top + n < H: o[top + n:] = o[top + n - (H - top - n):top + n][::-1]
    cv2.imwrite(f'{OUT}/{nome}.webp', np.clip(o, 0, 255).astype('uint8'), [cv2.IMWRITE_WEBP_QUALITY, 80]); print(nome, 'foto alta', su, 'sotto', n - su)
    cv2.imwrite(f'{OUT}/mini-{nome}.webp', cv2.resize(np.clip(o, 0, 255).astype('uint8')[330:1410], (150, 150), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_WEBP_QUALITY, 72])
