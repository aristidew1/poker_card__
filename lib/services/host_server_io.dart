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
    if (request.uri.path != '/ws' ||
        !WebSocketTransformer.isUpgradeRequest(request)) {
      request.response
        ..statusCode = HttpStatus.notFound
        ..write('Local Poker WebSocket')
        ..close();
      return;
    }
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
        (socket) => socket.close(WebSocketStatus.goingAway, 'Host fermé'),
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
}
