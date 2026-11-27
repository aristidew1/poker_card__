import 'package:flutter/foundation.dart';

import '../models/game_state.dart';
import '../models/table_connection.dart';

class HostServer extends ChangeNotifier {
  HostServer._();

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
  }) => throw UnsupportedError(
    'Un navigateur ne peut pas héberger le serveur réseau local. Créez la table depuis l’application Android ou iOS.',
  );

  GameSnapshot get hostSnapshot =>
      throw UnsupportedError('Host Web indisponible');
  String get localAddress => '0.0.0.0';
  TableConnectionInfo get connectionInfo =>
      throw UnsupportedError('Host Web indisponible');

  void startGame() => throw UnsupportedError('Host Web indisponible');
  void revealFlop() => throw UnsupportedError('Host Web indisponible');
  void revealTurn() => throw UnsupportedError('Host Web indisponible');
  void revealRiver() => throw UnsupportedError('Host Web indisponible');
  void finishHand() => throw UnsupportedError('Host Web indisponible');
  void revealKitty() => throw UnsupportedError('Host Web indisponible');
  void finishTarotRound() => throw UnsupportedError('Host Web indisponible');
  void newHand() => throw UnsupportedError('Host Web indisponible');
  void revealOwnCards(int handId) =>
      throw UnsupportedError('Host Web indisponible');
  void revealAllCards() => throw UnsupportedError('Host Web indisponible');
  void changeDealer(String playerId) =>
      throw UnsupportedError('Host Web indisponible');
  void returnToLobby() => throw UnsupportedError('Host Web indisponible');
  void removePlayer(String playerId) =>
      throw UnsupportedError('Host Web indisponible');
  void performHostBetAction(BettingAction action, {int? raiseTo}) =>
      throw UnsupportedError('Host Web indisponible');
  void declareHostPotResult(int potId, {required bool wins}) =>
      throw UnsupportedError('Host Web indisponible');

  Future<void> stop() async {}
}
