import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import '../core/network/protocol.dart';
import '../models/game_state.dart';
import '../models/player.dart';
import 'game_service.dart';

class TableRoom {
  TableRoom._({
    required this.game,
    required this.hostPlayerId,
    required this.hostSessionToken,
    required this.online,
  }) {
    game.addListener(_gameChanged);
  }

  final GameService game;
  final String hostPlayerId;
  final String hostSessionToken;
  final bool online;
  final _socketPlayers = <WebSocket, String>{};
  final _playerSockets = <String, WebSocket>{};
  bool _stopped = false;
  Timer? _streetTimer;
  void Function()? onClosed;
  DateTime? emptySince = DateTime.now();

  String get tableId => game.tableId;
  static String newTableId(int length) =>
      _randomCode(Random.secure(), length, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789');

  static TableRoom create({
    required String hostName,
    GameKind gameKind = GameKind.holdem,
    bool hostIsDealerOnly = false,
    TableMode? tableMode,
    bool bettingEnabled = false,
    int startingStack = 1000,
    int smallBlindAmount = 5,
    int bigBlindAmount = 10,
    String? tableId,
    bool online = false,
  }) {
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
    tableId ??= newTableId(4);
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
    return TableRoom._(
      game: game,
      hostPlayerId: hostId,
      hostSessionToken: token,
      online: online,
    );
  }

  void attachCreator(WebSocket socket) => _handleJoin(socket, {
    'tableId': tableId,
    'playerId': hostPlayerId,
    'sessionToken': hostSessionToken,
  });

  void performHostCommand(Map<String, Object?> payload) {
    final command = TableCommand.values.asNameMap()[payload['command']];
    final target = payload['playerId'];
    switch (command) {
      case TableCommand.startGame:
        game.startGame();
      case TableCommand.revealFlop ||
          TableCommand.revealTurn ||
          TableCommand.revealRiver ||
          TableCommand.finishHand:
        throw const GameException(
          'Le serveur avance automatiquement la donne.',
        );
      case TableCommand.newHand:
        game.newHand();
      case TableCommand.revealAllCards:
        throw const GameException(
          'Chaque joueur choisit de montrer ses cartes.',
        );
      case TableCommand.returnToLobby:
        game.returnToLobby();
      case TableCommand.revealKitty:
        game.revealKitty();
      case TableCommand.finishTarotRound:
        game.finishTarotRound();
      case TableCommand.changeDealer:
        if (target is! String) throw const FormatException('Joueur invalide');
        game.changeDealer(target);
      case TableCommand.removePlayer:
        if (target is! String) throw const FormatException('Joueur invalide');
        game.removeDisconnectedPlayer(target);
      case null:
        throw const FormatException('Action inconnue');
    }
  }

  void handleData(WebSocket socket, Object? raw) {
    if (_stopped || socket.readyState != WebSocket.open) return;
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
          if (online &&
              (message.payload['handId'] != game.handId ||
                  message.payload['phase'] != game.phase.wireName)) {
            throw const GameException('Le tour de mise a changé.');
          }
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
        case MessageType.hostAction:
          if (!online || playerId != hostPlayerId) {
            throw const GameException('Action réservée à l’hôte.');
          }
          performHostCommand(message.payload);
        case MessageType.leaveTable:
          if (online && playerId == hostPlayerId) {
            unawaited(close());
            return;
          }
          game.markDisconnected(playerId);
          game.removeDisconnectedPlayer(playerId);
          unawaited(socket.close(WebSocketStatus.normalClosure, 'Départ'));
        case MessageType.ping:
          _send(socket, const NetworkMessage(MessageType.pong));
        case MessageType.createTable ||
            MessageType.joinTable ||
            MessageType.joinAccepted ||
            MessageType.gameState ||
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
          if (!online && game.phase == GamePhase.waiting && hasValidName) {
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
            unawaited(
              previous.close(sessionReplacedCloseCode, 'Session remplacée'),
            );
          }
        }
      } else {
        player = addFreshPlayer();
      }
      _socketPlayers[socket] = player.id;
      emptySince = null;
      _playerSockets[player.id] = socket;
      _send(
        socket,
        NetworkMessage(MessageType.joinAccepted, <String, Object?>{
          'playerId': player.id,
          'sessionToken': player.sessionToken,
          'tableId': tableId,
        }),
      );
      _broadcastSnapshots();
    } on GameException catch (error) {
      _sendError(socket, error.message, close: true);
    }
  }

  void handleClosed(WebSocket socket) {
    final playerId = _socketPlayers.remove(socket);
    if (playerId == null || _playerSockets[playerId] != socket) return;
    _playerSockets.remove(playerId);
    game.markDisconnected(playerId, includeHost: online);
    if (_playerSockets.isEmpty) emptySince = DateTime.now();
  }

  void _gameChanged() {
    _broadcastSnapshots();
    if (!online) return;
    if (!game.bettingRoundComplete ||
        game.phase == GamePhase.waiting ||
        game.phase == GamePhase.showdown) {
      _streetTimer?.cancel();
      _streetTimer = null;
      return;
    }
    final advance = switch (game.phase) {
      GamePhase.preflop => game.revealFlop,
      GamePhase.flop => game.revealTurn,
      GamePhase.turn => game.revealRiver,
      GamePhase.river => game.finishHand,
      _ => null,
    };
    if (advance != null) {
      _streetTimer ??= Timer(const Duration(milliseconds: 850), () {
        _streetTimer = null;
        advance();
      });
    }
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

  Future<void> close() async {
    if (_stopped) return;
    _stopped = true;
    _streetTimer?.cancel();
    game.removeListener(_gameChanged);
    onClosed?.call();
    final sockets = _socketPlayers.keys.toList();
    _socketPlayers.clear();
    _playerSockets.clear();
    game.dispose();
    await Future.wait(
      sockets.map(
        (socket) => socket.close(hostClosedCloseCode, 'Table fermée'),
      ),
    );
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
}
