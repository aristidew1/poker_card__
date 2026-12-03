import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:flutter/foundation.dart';

import '../core/network/protocol.dart';
import '../models/game_state.dart';
import '../models/player.dart';
import '../models/table_connection.dart';
import 'game_service.dart';

class HostServer extends ChangeNotifier {
  HostServer._({
    required this.game,
    required this.hostPlayerId,
    required this.hostSessionToken,
    required this.heartbeatInterval,
  });

  final GameService game;
  final String hostPlayerId;
  final String hostSessionToken;

  /// Intervalle des pings WebSocket : un client qui ne répond pas avec un pong
  /// avant le ping suivant est fermé, puis marqué déconnecté.
  final Duration heartbeatInterval;
  final Map<WebSocket, String> _socketPlayers = <WebSocket, String>{};
  final Map<String, WebSocket> _playerSockets = <String, WebSocket>{};

  HttpServer? _server;
  String _localAddress = '0.0.0.0';
  bool _stopped = false;

  String get tableId => game.tableId;
  String get localAddress => _localAddress;
  int get port => _server?.port ?? 0;
  bool get isRunning => _server != null && !_stopped;
  TableConnectionInfo get connectionInfo =>
      TableConnectionInfo(host: localAddress, port: port, tableId: tableId);
  GameSnapshot get hostSnapshot => game.snapshotFor(hostPlayerId);

  static Future<HostServer> start({
    required String hostName,
    GameKind gameKind = GameKind.holdem,
    bool hostIsDealerOnly = false,
    TableMode? tableMode,
    bool bettingEnabled = false,
    int startingStack = 1000,
    int smallBlindAmount = 5,
    int bigBlindAmount = 10,
    int preferredPort = 8765,
    @visibleForTesting Duration heartbeatInterval = const Duration(seconds: 10),
  }) async {
    final resolvedMode = gameKind == GameKind.tarot
        ? TableMode.cardsOnly
        : tableMode ??
              (bettingEnabled ? TableMode.cardsAndChips : TableMode.cardsOnly);
    if (resolvedMode.bettingEnabled && gameKind != GameKind.holdem) {
      throw const GameException(
        'La gestion des mises est réservée au Texas Hold’em.',
      );
    }
    if (resolvedMode.bettingEnabled &&
        (startingStack <= 0 ||
            startingStack > GameService.maxStartingStack ||
            smallBlindAmount <= 0 ||
            bigBlindAmount < smallBlindAmount ||
            bigBlindAmount > startingStack)) {
      throw const GameException('Configuration des jetons invalide.');
    }
    final random = Random.secure();
    final tableId = _randomCode(random, 4, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
    final hostId = _randomCode(random, 24);
    final token = _randomCode(random, 48);
    final game = GameService(
      tableId: tableId,
      gameKind: gameKind,
      tableMode: resolvedMode,
      startingStack: startingStack,
      smallBlindAmount: smallBlindAmount,
      bigBlindAmount: bigBlindAmount,
    );
    game.addPlayer(
      id: hostId,
      sessionToken: token,
      name: hostName,
      isHost: true,
      isDealerOnly: hostIsDealerOnly,
    );
    final result = HostServer._(
      game: game,
      hostPlayerId: hostId,
      hostSessionToken: token,
      heartbeatInterval: heartbeatInterval,
    );
    await result._start(preferredPort);
    return result;
  }

  Future<void> _start(int preferredPort) async {
    _localAddress = await _findLocalAddress();
    try {
      _server = await HttpServer.bind(InternetAddress.anyIPv4, preferredPort);
    } on SocketException {
      _server = await HttpServer.bind(InternetAddress.anyIPv4, 0);
    }
    game.addListener(_gameChanged);
    _server!.listen(_handleHttpRequest, onError: (_) {});
  }

  void startGame() => game.startGame();
  void revealFlop() => game.revealFlop();
  void revealTurn() => game.revealTurn();
  void revealRiver() => game.revealRiver();
  void finishHand() => game.finishHand();
  void revealKitty() => game.revealKitty();
  void finishTarotRound() => game.finishTarotRound();
  void newHand() => game.newHand();
  void revealOwnCards(int handId) => game.revealOwnCards(hostPlayerId, handId);
  void revealAllCards() => game.revealAllCards();
  void changeDealer(String playerId) => game.changeDealer(playerId);
  void returnToLobby() => game.returnToLobby();
  void removePlayer(String playerId) => game.removeDisconnectedPlayer(playerId);
  void performHostBetAction(BettingAction action, {int? raiseTo}) =>
      game.performBetAction(hostPlayerId, action, raiseTo: raiseTo);
  void declareHostPotResult(int potId, {required bool wins}) =>
      game.declarePotResult(hostPlayerId, potId, wins: wins);

  Future<void> _handleHttpRequest(HttpRequest request) async {
    if (request.uri.path == '/ws' &&
        WebSocketTransformer.isUpgradeRequest(request)) {
      try {
        final socket = await WebSocketTransformer.upgrade(request);
        // Sans pong, dart:io ferme le socket et onDone marque le joueur
        // déconnecté, même si le réseau a disparu sans fermeture propre.
        socket.pingInterval = heartbeatInterval;
        socket.listen(
          (data) => _handleSocketData(socket, data),
          onDone: () => _handleSocketClosed(socket),
          onError: (_) => _handleSocketClosed(socket),
          cancelOnError: true,
        );
      } on Object {
        await request.response.close();
      }
      return;
    }

    // Sert directement le client Web léger en HTTP local (zéro blocage HTTPS/wss://,
    // 100 % hors-ligne sur Wi-Fi local ou hotspot).
    if (request.method == 'GET' &&
        (request.uri.path == '/' || request.uri.path == '/index.html')) {
      request.response
        ..statusCode = HttpStatus.ok
        ..headers.contentType = ContentType.html
        ..headers.set(HttpHeaders.cacheControlHeader, 'no-store')
        ..write(_buildLocalWebClientHtml(tableId));
      await request.response.close();
      return;
    }

    request.response
      ..statusCode = HttpStatus.notFound
      ..write('Local Poker WebSocket')
      ..close();
  }

  void _handleSocketData(WebSocket socket, Object? raw) {
    try {
      if (raw is! String || raw.length > 65536) {
        throw const FormatException('Charge utile invalide');
      }
      final message = NetworkMessage.fromJson(jsonDecode(raw));
      final playerId = _socketPlayers[socket];
      if (playerId == null) {
        if (message.type != MessageType.joinTable) {
          _sendError(socket, 'Vous devez rejoindre la table.', close: true);
          return;
        }
        _handleJoin(socket, message.payload);
        return;
      }

      switch (message.type) {
        case MessageType.revealCards:
          final handId = message.payload['handId'];
          if (handId is! int) {
            throw const FormatException('Identifiant de donne invalide');
          }
          game.revealOwnCards(playerId, handId);
        case MessageType.betAction:
          final action = BettingAction.fromWire(message.payload['action']);
          final raiseTo = message.payload['raiseTo'];
          if (raiseTo != null && raiseTo is! int) {
            throw const FormatException('Montant de relance invalide');
          }
          game.performBetAction(playerId, action, raiseTo: raiseTo as int?);
        case MessageType.declarePotResult:
          final potId = message.payload['potId'];
          final wins = message.payload['wins'];
          if (potId is! int || wins is! bool) {
            throw const FormatException('Déclaration de résultat invalide');
          }
          game.declarePotResult(playerId, potId, wins: wins);
        case MessageType.leaveTable:
          game.markDisconnected(playerId);
          game.removeDisconnectedPlayer(playerId);
          unawaited(socket.close(WebSocketStatus.normalClosure, 'Départ'));
        case MessageType.ping:
          _send(socket, const NetworkMessage(MessageType.pong));
        case MessageType.joinTable ||
            MessageType.joinAccepted ||
            MessageType.gameState ||
            MessageType.declarePotResult ||
            MessageType.pong ||
            MessageType.error:
          _sendError(socket, 'Action client interdite.');
      }
    } on GameException catch (error) {
      _sendError(socket, error.message);
    } on Object {
      _sendError(socket, 'Message invalide.');
    }
  }

  void _handleJoin(WebSocket socket, Map<String, Object?> payload) {
    try {
      if (payload['tableId'] != tableId) {
        throw const GameException('Identifiant de table incorrect.');
      }
      final requestedId = payload['playerId'];
      final requestedToken = payload['sessionToken'];
      PlayerRecord addFreshPlayer() {
        final name = payload['name'];
        if (name is! String) {
          throw const GameException('Pseudo invalide.');
        }
        final random = Random.secure();
        return game.addPlayer(
          id: _randomCode(random, 24),
          sessionToken: _randomCode(random, 48),
          name: name,
        );
      }

      late final PlayerRecord player;
      if (requestedId is String &&
          requestedId.isNotEmpty &&
          requestedToken is String &&
          requestedToken.isNotEmpty) {
        PlayerRecord? reconnected;
        try {
          reconnected = game.reconnect(
            id: requestedId,
            sessionToken: requestedToken,
          );
        } on GameException {
          final name = payload['name'];
          final hasValidName =
              name is String &&
              name.trim().isNotEmpty &&
              name.trim().length <= 24;
          if (game.phase == GamePhase.waiting && hasValidName) {
            player = addFreshPlayer();
          } else {
            rethrow;
          }
        }
        if (reconnected != null) {
          player = reconnected;
          final previous = _playerSockets[player.id];
          if (previous != null && previous != socket) {
            _socketPlayers.remove(previous);
            unawaited(previous.close(4001, 'Session remplacée'));
          }
        }
      } else {
        player = addFreshPlayer();
      }
      _socketPlayers[socket] = player.id;
      _playerSockets[player.id] = socket;
      _send(
        socket,
        NetworkMessage(MessageType.joinAccepted, <String, Object?>{
          'playerId': player.id,
          'sessionToken': player.sessionToken,
          'tableId': tableId,
        }),
      );
      _sendSnapshot(socket, player.id);
      _broadcastSnapshots();
    } on GameException catch (error) {
      _sendError(socket, error.message, close: true);
    }
  }

  void _handleSocketClosed(WebSocket socket) {
    final playerId = _socketPlayers.remove(socket);
    if (playerId == null || _playerSockets[playerId] != socket) return;
    _playerSockets.remove(playerId);
    game.markDisconnected(playerId);
  }

  void _gameChanged() {
    _broadcastSnapshots();
    notifyListeners();
  }

  void _broadcastSnapshots() {
    if (_stopped) return;
    for (final entry in _playerSockets.entries.toList(growable: false)) {
      _sendSnapshot(entry.value, entry.key);
    }
  }

  void _sendSnapshot(WebSocket socket, String playerId) {
    try {
      _send(
        socket,
        NetworkMessage(
          MessageType.gameState,
          game.snapshotFor(playerId).toJson(),
        ),
      );
    } on Object {
      // The connection close handler will update presence.
    }
  }

  void _sendError(WebSocket socket, String message, {bool close = false}) {
    _send(
      socket,
      NetworkMessage(MessageType.error, <String, Object?>{'message': message}),
    );
    if (close) unawaited(socket.close(4003, message));
  }

  void _send(WebSocket socket, NetworkMessage message) {
    try {
      if (socket.readyState == WebSocket.open) {
        socket.add(jsonEncode(message.toJson()));
      }
    } on StateError {
      // The peer closed between readyState and add; onDone updates presence.
    }
  }

  Future<void> stop() async {
    if (_stopped) return;
    _stopped = true;
    game.removeListener(_gameChanged);
    final sockets = _socketPlayers.keys.toList(growable: false);
    _socketPlayers.clear();
    _playerSockets.clear();
    await Future.wait(
      sockets.map(
        (socket) => socket.close(hostClosedCloseCode, 'Host fermé'),
      ),
    );
    await _server?.close(force: true);
    _server = null;
    notifyListeners();
  }

  @override
  void dispose() {
    unawaited(stop());
    game.dispose();
    super.dispose();
  }

  static String _randomCode(
    Random random,
    int length, [
    String alphabet =
        'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_',
  ]) => String.fromCharCodes(
    List<int>.generate(
      length,
      (_) => alphabet.codeUnitAt(random.nextInt(alphabet.length)),
    ),
  );

  static Future<String> _findLocalAddress() async {
    final interfaces = await NetworkInterface.list(
      type: InternetAddressType.IPv4,
      includeLoopback: false,
    );
    final addresses = <InternetAddress>[
      for (final interface in interfaces) ...interface.addresses,
    ];
    bool isPrivate(String address) =>
        address.startsWith('192.168.') ||
        address.startsWith('10.') ||
        RegExp(r'^172\.(1[6-9]|2\d|3[01])\.').hasMatch(address);
    for (final address in addresses) {
      if (isPrivate(address.address)) return address.address;
    }
    return addresses.isEmpty ? '0.0.0.0' : addresses.first.address;
  }

  static String _buildLocalWebClientHtml(String tableId) {
    final safeTableId = const HtmlEscape().convert(tableId);
    return '''<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
  <title>Local Poker · Table $safeTableId</title>
  <style>
    *{box-sizing:border-box}
    body{margin:0;min-height:100dvh;background:#091311;color:#f5f0e6;font:15px/1.45 system-ui,-apple-system,sans-serif;display:flex;justify-content:center;padding:16px}
    .app{width:min(460px,100%);display:flex;flex-direction:column;gap:14px}
    .card{background:#13221f;border:1px solid rgba(226,185,59,.24);border-radius:16px;padding:16px}
    h1{margin:0;font-size:1.35rem;letter-spacing:.08em;color:#e2b93b;text-align:center}
    .status{text-align:center;font-size:.85rem;color:#8ee0b0;margin-top:4px}
    label{display:block;font-size:.85rem;color:#b8c7c1;margin-bottom:6px}
    input{width:100%;padding:12px 14px;border-radius:12px;border:1px solid rgba(255,255,255,.14);background:#0b1714;color:#fff;font-size:1rem}
    button{width:100%;min-height:46px;border:none;border-radius:12px;font-weight:700;font-size:.95rem;cursor:pointer}
    .btn-primary{background:#20c997;color:#072018}
    .btn-gold{background:#e2b93b;color:#1d1407}
    .btn-ghost{background:#1c312d;color:#eef6f2}
    .row{display:flex;gap:8px;flex-wrap:wrap}
    .row>button{flex:1 1 90px}
    .cards{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin:10px 0}
    .playing-card{width:68px;height:96px;border-radius:10px;background:#faf7f0;color:#141716;display:grid;place-items:center;font-weight:900;font-size:1.45rem;box-shadow:0 6px 18px rgba(0,0,0,.4)}
    .playing-card.red{color:#c92434}
    .playing-card.back{background:#0b3d33;color:#8ee0b0;border:2px solid #20c997}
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
      <div id="phase-info" style="font-weight:700;color:#e2b93b;text-align:center"></div>
      <div class="cards" id="board"></div>
      <div style="text-align:center;font-size:.8rem;color:#9eb5ad;margin-top:8px">VOS CARTES PRIVÉES</div>
      <div class="cards" id="hand"></div>
      <div class="row" style="margin-top:8px">
        <button class="btn-ghost" id="toggle-hide">Masquer / Voir</button>
        <button class="btn-gold" id="reveal-btn" hidden>Révéler mes cartes</button>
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
        btn.className = a === 'FOLD' ? 'btn-ghost' : 'btn-gold';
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
    \$('toggle-hide').onclick = () => { hiddenCards = !hiddenCards; if (snap) renderSnapshot(snap); };
    \$('reveal-btn').onclick = () => { if (snap) send('REVEAL_CARDS', { handId: snap.handId }); };
  </script>
</body>
</html>''';
  }
}
