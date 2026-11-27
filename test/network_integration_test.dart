import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:poker_card/models/game_state.dart';
import 'package:poker_card/models/table_connection.dart';
import 'package:poker_card/services/client_connection.dart';
import 'package:poker_card/services/host_server.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test(
    'un client rejoint le vrai serveur WebSocket et reçoit son état privé',
    () async {
      SharedPreferences.setMockInitialValues(<String, Object>{});
      final host = await HostServer.start(hostName: 'Host', preferredPort: 0);
      final client = ClientConnection(
        info: TableConnectionInfo(
          host: '127.0.0.1',
          port: host.port,
          tableId: host.tableId,
        ),
        playerName: 'Alice',
      );

      try {
        await client.connect();
        await _waitUntil(() => client.snapshot?.players.length == 2);

        expect(client.status, ClientConnectionStatus.connected);
        expect(client.snapshot!.phase, GamePhase.waiting);

        host.startGame();
        await _waitUntil(() => client.snapshot?.phase == GamePhase.preflop);

        expect(client.snapshot!.privateCards, hasLength(2));
        expect(
          client.snapshot!.players.expand((player) => player.revealedCards),
          isEmpty,
        );
        expect(host.hostSnapshot.privateCards, hasLength(2));
        expect(
          client.snapshot!.privateCards.toSet().intersection(
            host.hostSnapshot.privateCards.toSet(),
          ),
          isEmpty,
        );
      } finally {
        await client.leave();
        client.dispose();
        await host.stop();
        host.dispose();
      }
    },
  );

  test('le Host refuse de révéler les cartes pour une donne périmée', () async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    final host = await HostServer.start(hostName: 'Host', preferredPort: 0);
    final client = ClientConnection(
      info: TableConnectionInfo(
        host: '127.0.0.1',
        port: host.port,
        tableId: host.tableId,
      ),
      playerName: 'Alice',
    );

    try {
      await client.connect();
      await _waitUntil(() => client.snapshot?.players.length == 2);
      host.startGame();
      await _waitUntil(() => client.snapshot?.phase == GamePhase.preflop);
      final firstHand = client.snapshot!;

      host.returnToLobby();
      await _waitUntil(() => client.snapshot?.phase == GamePhase.waiting);
      host.startGame();
      await _waitUntil(() => client.snapshot?.phase == GamePhase.preflop);
      final currentHand = client.snapshot!;
      expect(currentHand.handNumber, firstHand.handNumber);
      expect(currentHand.handId, isNot(firstHand.handId));

      client.revealCards(firstHand.handId!);
      await _waitUntil(() => client.errorMessage != null);
      expect(client.errorMessage, 'La donne a changé.');
      expect(
        host.hostSnapshot.playerById(client.playerId)!.revealedCards,
        isEmpty,
      );

      client.revealCards(currentHand.handId!);
      await _waitUntil(
        () => client.snapshot!.recipient!.revealedCards.isNotEmpty,
      );
      expect(
        host.hostSnapshot.playerById(client.playerId)!.revealedCards,
        currentHand.privateCards,
      );
    } finally {
      await client.leave();
      client.dispose();
      await host.stop();
      host.dispose();
    }
  });

  test('le Tarot et le Host croupier seul traversent le protocole', () async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    final host = await HostServer.start(
      hostName: 'Croupier',
      gameKind: GameKind.tarot,
      hostIsDealerOnly: true,
      preferredPort: 0,
    );
    final clients = <ClientConnection>[
      for (var index = 0; index < 3; index += 1)
        ClientConnection(
          info: TableConnectionInfo(
            host: '127.0.0.1',
            port: host.port,
            tableId: host.tableId,
          ),
          playerName: 'Tarot $index',
        ),
    ];

    try {
      await Future.wait(clients.map((client) => client.connect()));
      await _waitUntil(() => host.hostSnapshot.players.length == 4);
      host.startGame();
      await _waitUntil(
        () => clients.every(
          (client) => client.snapshot?.phase == GamePhase.tarotPlay,
        ),
      );

      expect(host.hostSnapshot.gameKind, GameKind.tarot);
      expect(host.hostSnapshot.recipient!.isDealerOnly, isTrue);
      expect(host.hostSnapshot.privateCards, isEmpty);
      for (final client in clients) {
        expect(client.snapshot!.privateCards, hasLength(24));
        expect(client.snapshot!.kitty, isEmpty);
      }

      host.revealKitty();
      await _waitUntil(
        () => clients.every((client) => client.snapshot?.kitty.length == 6),
      );
    } finally {
      for (final client in clients) {
        await client.leave();
        client.dispose();
      }
      await host.stop();
      host.dispose();
    }
  });

  test('les actions de mise client sont validées par le Host', () async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    final host = await HostServer.start(
      hostName: 'Croupier',
      hostIsDealerOnly: true,
      bettingEnabled: true,
      startingStack: 100,
      smallBlindAmount: 5,
      bigBlindAmount: 10,
      preferredPort: 0,
    );
    final clients = <ClientConnection>[
      for (var index = 0; index < 2; index += 1)
        ClientConnection(
          info: TableConnectionInfo(
            host: '127.0.0.1',
            port: host.port,
            tableId: host.tableId,
          ),
          playerName: 'Miseur $index',
        ),
    ];

    try {
      await Future.wait(clients.map((client) => client.connect()));
      await _waitUntil(() => host.hostSnapshot.players.length == 3);
      host.startGame();
      await _waitUntil(
        () => clients.every(
          (client) =>
              client.snapshot?.bettingEnabled == true &&
              client.snapshot?.phase == GamePhase.preflop,
        ),
      );

      var guard = 0;
      while (!host.game.bettingRoundComplete) {
        if (guard++ > 10) throw StateError('Tour réseau bloqué');
        final actorId = host.game.actingPlayerId!;
        final client = clients.firstWhere(
          (candidate) => candidate.playerId == actorId,
        );
        await _waitUntil(
          () =>
              client.snapshot?.actingPlayerId == actorId &&
              client.snapshot!.allowedActions.isNotEmpty,
        );
        final actions = client.snapshot!.allowedActions;
        client.performBetAction(
          actions.contains(BettingAction.call)
              ? BettingAction.call
              : BettingAction.check,
        );
        await _waitUntil(
          () =>
              host.game.bettingRoundComplete ||
              host.game.actingPlayerId != actorId,
        );
      }

      expect(host.game.potAmount, 20);
      host.revealFlop();
      await _waitUntil(
        () =>
            clients.every((client) => client.snapshot?.phase == GamePhase.flop),
      );
      expect(clients.first.snapshot!.board, hasLength(3));
    } finally {
      for (final client in clients) {
        await client.leave();
        client.dispose();
      }
      await host.stop();
      host.dispose();
    }
  });
}

Future<void> _waitUntil(bool Function() condition) async {
  final timeout = DateTime.now().add(const Duration(seconds: 5));
  while (!condition()) {
    if (DateTime.now().isAfter(timeout)) {
      throw TimeoutException('Condition réseau non atteinte');
    }
    await Future<void>.delayed(const Duration(milliseconds: 20));
  }
}
