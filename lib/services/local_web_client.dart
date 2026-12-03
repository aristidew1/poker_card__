import 'dart:convert';

String buildLocalWebClientHtml(String tableId) {
  final safeTableId = const HtmlEscape().convert(tableId);
  return '''<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <title>Local Poker · Table $safeTableId</title>
  <style>
    *{box-sizing:border-box}
    body{margin:0;min-height:100dvh;background:#0a1410;color:#f4efe6;font:15px/1.45 system-ui,-apple-system,sans-serif;display:flex;justify-content:center;padding:max(16px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(16px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left))}
    .app{width:min(460px,100%);display:flex;flex-direction:column;gap:14px}
    .card{background:#14251d;border:1px solid #405a4d;border-radius:16px;padding:16px}
    h1{margin:0;font-size:1.35rem;letter-spacing:.08em;color:#a4d5b9;text-align:center}
    .status{text-align:center;font-size:.85rem;color:#a4d5b9;margin-top:4px}
    label{display:block;font-size:.85rem;color:#b8c7c1;margin-bottom:6px}
    input{width:100%;padding:12px 14px;border-radius:12px;border:1px solid rgba(255,255,255,.14);background:#0b1714;color:#fff;font-size:1rem}
    button{width:100%;min-height:46px;border:none;border-radius:12px;font-weight:700;font-size:.95rem;cursor:pointer}
    .btn-primary{background:#245c47;color:#f4efe6}
    .btn-fold{background:#592936;color:#eeafb8}
    :focus-visible{outline:2px solid #a4d5b9;outline-offset:3px}
    .btn-ghost{background:#1c312d;color:#eef6f2}
    .row{display:flex;gap:8px;flex-wrap:wrap}
    .row>button{flex:1 1 90px}
    .cards{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin:10px 0}
    .playing-card{width:68px;height:96px;border-radius:10px;background:#faf7f0;color:#141716;display:grid;place-items:center;font-weight:900;font-size:1.45rem;box-shadow:0 6px 18px rgba(0,0,0,.4)}
    #board{gap:6px;flex-wrap:nowrap}
    #board .playing-card{width:min(68px,calc((100% - 24px) / 5));height:auto;aspect-ratio:68/96;font-size:clamp(.875rem,5vw,1.45rem)}
    .playing-card.red{color:#a02e3e}
    .playing-card.back{background:#592936;color:#f4efe6;border:1px solid #c2a678}
    .players{display:flex;flex-direction:column;gap:6px}
    .player{display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border-radius:10px;background:#0d1917;font-size:.9rem}
    .err{color:#ff9b9b;font-size:.86rem;text-align:center;min-height:1.2em}
  </style>
</head>
<body>
  <div class="app">
    <div class="card">
      <h1>LOCAL POKER · $safeTableId</h1>
      <div class="status" id="status">Prêt à rejoindre en Wi-Fi local</div>
    </div>
    <div class="card" id="join-box">
      <label for="name">Votre pseudo</label>
      <input id="name" maxlength="24" placeholder="Ex. Camille" autocomplete="nickname">
      <div style="height:12px"></div>
      <button class="btn-primary" id="join-btn">REJOINDRE LA TABLE</button>
      <div class="err" id="err"></div>
    </div>
    <div class="card" id="table-box" hidden>
      <div id="phase-info" style="font-weight:700;color:#a4d5b9;text-align:center"></div>
      <div class="cards" id="board"></div>
      <div style="text-align:center;font-size:.8rem;color:#9eb5ad;margin-top:8px">VOS CARTES PRIVÉES</div>
      <div class="cards" id="hand"></div>
      <div class="row" style="margin-top:8px">
        <button class="btn-ghost" id="toggle-hide">Masquer / Voir</button>
        <button class="btn-primary" id="reveal-btn" hidden>Révéler mes cartes</button>
      </div>
      <div class="row" id="bet-bar" style="margin-top:10px" hidden></div>
      <div class="players" id="players" style="margin-top:14px"></div>
      <div class="err" id="table-err"></div>
    </div>
  </div>
  <script>
    const tableId = ${jsonEncode(tableId)};
    const keyId = 'lp.' + tableId + '.id';
    const keyTok = 'lp.' + tableId + '.tok';
    let ws = null, snap = null, hiddenCards = true, myId = localStorage.getItem(keyId);
    const \$ = (id) => document.getElementById(id);
    const suitSym = { S:'♠', H:'♥', D:'♦', C:'♣' };
    const redSuit = { H:true, D:true };
    const actionLabel = { CHECK:'Parole', CALL:'Suivre', RAISE:'Relancer', FOLD:'Se coucher', ALL_IN:'Tapis' };

    function renderCard(c, faceDown) {
      const el = document.createElement('div');
      if (faceDown) { el.className = 'playing-card back'; el.textContent = '♠'; return el; }
      if (c.kind === 'EXCUSE') { el.className = 'playing-card'; el.textContent = '★'; return el; }
      if (c.kind === 'TRUMP') { el.className = 'playing-card'; el.textContent = c.number + '★'; return el; }
      const isRed = c.suit && redSuit[c.suit];
      el.className = 'playing-card' + (isRed ? ' red' : '');
      el.textContent = (c.rank || '?') + (suitSym[c.suit] || '');
      return el;
    }

    function send(type, payload = {}) {
      if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type, payload }));
    }

    function renderSnapshot(s) {
      if (snap?.handId !== s.handId) hiddenCards = true;
      snap = s;
      \$('join-box').hidden = true;
      \$('table-box').hidden = false;
      \$('phase-info').textContent = (s.phase || '') + (s.potAmount ? ' · Pot ' + s.potAmount : '');
      const b = \$('board'); b.innerHTML = '';
      (s.board || []).forEach(c => b.appendChild(renderCard(c, false)));
      const h = \$('hand'); h.innerHTML = '';
      (s.privateCards || []).forEach(c => h.appendChild(renderCard(c, hiddenCards)));
      \$('reveal-btn').hidden = !((s.privateCards || []).length && s.phase === 'SHOWDOWN');
      const bb = \$('bet-bar'); bb.innerHTML = '';
      const actions = s.allowedActions || [];
      bb.hidden = !actions.length;
      actions.forEach(a => {
        const btn = document.createElement('button');
        btn.className = a === 'FOLD' ? 'btn-fold' : 'btn-primary';
        let lbl = actionLabel[a] || a;
        if (a === 'CALL' && s.callAmount) lbl += ' · ' + s.callAmount;
        if (a === 'RAISE' && s.minRaiseTo) lbl += ' à ' + s.minRaiseTo;
        btn.textContent = lbl;
        btn.onclick = () => send('BET_ACTION', a === 'RAISE' && s.minRaiseTo ? { action: a, raiseTo: s.minRaiseTo } : { action: a });
        bb.appendChild(btn);
      });
      const pl = \$('players'); pl.innerHTML = '';
      (s.players || []).forEach(p => {
        const d = document.createElement('div');
        d.className = 'player';
        const isD = p.id === s.dealerPlayerId;
        d.textContent = p.name + (isD ? ' (D)' : '') + (s.bettingEnabled && p.stack != null ? ' · ' + p.stack : '');
        pl.appendChild(d);
      });
    }

    function connect(name) {
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(proto + '//' + location.host + '/ws');
      \$('status').textContent = 'Connexion au Host...';
      ws.onopen = () => {
        const payload = { tableId, name };
        const id = localStorage.getItem(keyId), tok = localStorage.getItem(keyTok);
        if (id && tok) { payload.playerId = id; payload.sessionToken = tok; }
        send('JOIN_TABLE', payload);
      };
      ws.onmessage = (ev) => {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'JOIN_ACCEPTED') {
          myId = msg.payload.playerId;
          localStorage.setItem(keyId, msg.payload.playerId);
          localStorage.setItem(keyTok, msg.payload.sessionToken);
          \$('status').textContent = '● Connecté en Wi-Fi local';
        } else if (msg.type === 'GAME_STATE') {
          renderSnapshot(msg.payload);
        } else if (msg.type === 'PING') {
          send('PONG');
        } else if (msg.type === 'ERROR') {
          \$('err').textContent = msg.payload.message || 'Erreur';
          \$('table-err').textContent = msg.payload.message || 'Erreur';
        }
      };
      ws.onclose = () => { \$('status').textContent = '● Déconnecté'; };
    }

    \$('join-btn').onclick = () => {
      const n = \$('name').value.trim();
      if (!n) { \$('err').textContent = 'Saisissez un pseudo.'; return; }
      \$('err').textContent = '';
      connect(n);
    };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && snap) {
        hiddenCards = true;
        renderSnapshot(snap);
      }
    });
    \$('toggle-hide').onclick = () => { hiddenCards = !hiddenCards; if (snap) renderSnapshot(snap); };
    \$('reveal-btn').onclick = () => { if (snap) send('REVEAL_CARDS', { handId: snap.handId }); };
  </script>
</body>
</html>''';
}
