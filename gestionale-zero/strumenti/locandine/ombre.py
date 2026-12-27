"""Ombre a terra dei bus per le locandine: dalla sagoma del ritaglio, riempie lo spazio fra ruote e carrozzeria e sfuma a terra.
Uso: python3 ombre.py <cartella img>. Scrive ombra-<bus>.webp, stessa larghezza del bus più 60 px di margine per lato e sotto."""
import cv2, sys, numpy as np
for n in ('rosso', 'bianco', 'grigio', 'limo'):
    a = cv2.imread(f'{sys.argv[1]}/bus-{n}.webp', -1)[..., 3]; h, w = a.shape; P = 60; m = cv2.copyMakeBorder(a, 0, P, P, P, cv2.BORDER_CONSTANT) > 128
    H, L = m.shape; col = np.where(m.any(0))[0]; giu = np.array([H - 1 - np.argmax(m[::-1, x]) for x in col]); ok = giu > h * .66 # via gli specchi, che non toccano terra
    hull = cv2.convexHull(np.stack([col[ok], giu[ok]], 1).astype('int32'))[:, 0]; sotto = np.zeros((H, L), 'uint8'); cv2.fillPoly(sotto, [hull], 255)
    M = np.float32([[1, 0, 0], [0, 1, 14]]); s = cv2.max(sotto, cv2.warpAffine(sotto, M, (L, H))).astype('float32') / 255
    o = np.maximum(cv2.GaussianBlur(sotto.astype('float32') / 255, (0, 0), 5) * .9, cv2.GaussianBlur(s, (0, 0), 20) * .75); o[:int(h * .5)] = 0
    cv2.imwrite(f'{sys.argv[1]}/ombra-{n}.webp', np.dstack([np.zeros((H, L, 3)), o * 255]).astype('uint8'), [cv2.IMWRITE_WEBP_QUALITY, 60]); print(n, o.shape)
