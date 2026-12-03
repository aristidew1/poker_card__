import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';

import '../models/game_state.dart';
import '../models/table_connection.dart';
import 'game_service.dart';
import 'local_web_client.dart';
import 'table_room.dart';

class HostServer extends ChangeNotifier {
  HostServer._(this._room, this.heartbeatInterval);

  final TableRoom _room;
  final Duration heartbeatInterval;
  GameService get game => _room.game;
  String get hostPlayerId => _room.hostPlayerId;
  String get hostSessionToken => _room.hostSessionToken;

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
    final room = TableRoom.create(
      hostName: hostName,
      gameKind: gameKind,
      hostIsDealerOnly: hostIsDealerOnly,
      tableMode: tableMode,
      bettingEnabled: bettingEnabled,
      startingStack: startingStack,
      smallBlindAmount: smallBlindAmount,
      bigBlindAmount: bigBlindAmount,
    );
    final host = HostServer._(room, heartbeatInterval);
    try {
      await host._start(preferredPort);
      return host;
    } catch (_) {
      host.dispose();
      rethrow;
    }
  }

  Future<void> _start(int preferredPort) async {
    _localAddress = await _findLocalAddress();
    try {
      _server = await HttpServer.bind(InternetAddress.anyIPv4, preferredPort);
    } on SocketException {
      _server = await HttpServer.bind(InternetAddress.anyIPv4, 0);
    }
    game.addListener(notifyListeners);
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
    if (request.method == 'GET' &&
        (request.uri.path == '/' || request.uri.path == '/index.html')) {
      request.response
        ..headers.contentType = ContentType.html
        ..headers.set(HttpHeaders.cacheControlHeader, 'no-store')
        ..write(buildLocalWebClientHtml(tableId));
      await request.response.close();
      return;
    }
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
        (data) => _room.handleData(socket, data),
        onDone: () => _room.handleClosed(socket),
        onError: (_) => _room.handleClosed(socket),
        cancelOnError: true,
      );
    } on Object {
      await request.response.close();
    }
  }

  Future<void> stop() async {
    if (_stopped) return;
    _stopped = true;
    game.removeListener(notifyListeners);
    await _room.close();
    await _server?.close(force: true);
    _server = null;
  }

  @override
  void dispose() {
    unawaited(stop());
    super.dispose();
  }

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
