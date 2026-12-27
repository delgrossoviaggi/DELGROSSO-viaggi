Dalle foto ai bus in 3D. `ba.py` e `ba2.py` ricavano posizione della macchina fotografica e punti del bus; `gt53.py` e `pb.py` sono le forme;
`sovra.py` disegna la forma sopra le foto per controllo; `fa_gt.py` e `fa_pb.py` riportano le foto sulla forma e scrivono `modelli/`.
Servono numpy, scipy, opencv e le foto originali (non sono nel repository: contengono persone), con i nomi usati negli script.
Limousine Bus: `ba3.py` e `posaN.py` (posizioni), `limo.py` (forma), `fa_limo.py` (tele). Il salotto è disegnato in `js/bus3d.js`, misure stimate dal video.
GT 63 bianco: `ba4.py` (posizioni), `pbb.py` (forma accorciata), `fa_bianco.py` (tele e `gt63.js`, forma comune ai due GT 63).
GT 63 rosso: `ba5.py` (posizioni), `fa_rosso.py` (tele; il retro parte da quello del bianco, quindi prima va lanciato `fa_bianco.py`). `fa_pb.py` è superato: non rilanciarlo.
