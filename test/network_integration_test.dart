import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:poker_card/core/network/protocol.dart';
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

  test(
    'un client muet qui ne répond plus aux pings est marqué déconnecté',
    () async {
      SharedPreferences.setMockInitialValues(<String, Object>{});
      final host = await HostServer.start(
        hostName: 'Host',
        preferredPort: 0,
        heartbeatInterval: const Duration(milliseconds: 200),
      );
      // Client WebSocket brut : il rejoint la table puis ne répond jamais aux
      // pings, comme un téléphone dont le réseau a disparu sans fermeture.
      final raw = await Socket.connect('127.0.0.1', host.port);
      raw.listen((_) {}, onError: (_) {}, cancelOnError: true);
      // Client sain : il répond aux pings et ne doit jamais être éjecté.
      final healthy = ClientConnection(
        info: TableConnectionInfo(
          host: '127.0.0.1',
          port: host.port,
          tableId: host.tableId,
        ),
        playerName: 'Alice',
      );
      var healthyEverDisconnected = false;
      void watchHealthy() {
        if (host.game.players.any(
          (player) => player.name == 'Alice' && !player.connected,
        )) {
          healthyEverDisconnected = true;
        }
      }

      host.game.addListener(watchHealthy);

      try {
        await healthy.connect();
        await _waitUntil(
          () => host.game.players.any(
            (player) => player.name == 'Alice' && player.connected,
          ),
        );
        raw.write(
          'GET /ws HTTP/1.1\r\n'
          'Host: 127.0.0.1:${host.port}\r\n'
          'Upgrade: websocket\r\n'
          'Connection: Upgrade\r\n'
          'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n'
          'Sec-WebSocket-Version: 13\r\n\r\n',
        );
        raw.add(
          _maskedTextFrame(
            jsonEncode(
              NetworkMessage(MessageType.joinTable, <String, Object?>{
                'tableId': host.tableId,
                'name': 'Muet',
              }).toJson(),
            ),
          ),
        );
        await _waitUntil(
          () => host.game.players.any(
            (player) => player.name == 'Muet' && player.connected,
          ),
        );

        await _waitUntil(
          () => host.game.players.any(
            (player) => player.name == 'Muet' && !player.connected,
          ),
        );
        // Plusieurs cycles de heartbeat pour le client sain.
        await Future<void>.delayed(const Duration(seconds: 1));
        expect(healthyEverDisconnected, isFalse);
        expect(healthy.status, ClientConnectionStatus.connected);
        final silent = host.game.players.firstWhere(
          (player) => player.name == 'Muet',
        );
        host.removePlayer(silent.id);
        expect(
          host.game.players.any((player) => player.name == 'Muet'),
          isFalse,
        );
      } finally {
        host.game.removeListener(watchHealthy);
        raw.destroy();
        // Fermer d'abord côté Host : une fois son socket terminé, le client ne
        // reçoit plus aucun message et peut être libéré sans course.
        await host.stop();
        host.dispose();
        await _waitUntil(
          () => healthy.status != ClientConnectionStatus.connected,
        );
        await healthy.leave();
        healthy.dispose();
      }
    },
  );

  test(
    'un joueur retiré en salle d\'attente peut revenir malgré un ancien jeton en cache',
    () async {
      SharedPreferences.setMockInitialValues(<String, Object>{});
      final host = await HostServer.start(hostName: 'Host', preferredPort: 0);
      final info = TableConnectionInfo(
        host: '127.0.0.1',
        port: host.port,
        tableId: host.tableId,
      );
      ({String playerId, Future<void> Function() drop})? rawAlice;
      ClientConnection? returningClient;

      try {
        rawAlice = await _connectRawClient(host, 'Alice');
        await _waitUntil(() => host.hostSnapshot.players.length == 2);
        final firstPlayerId = rawAlice.playerId;
        final prefs = await SharedPreferences.getInstance();
        expect(prefs.getString('${host.tableId}.playerId'), firstPlayerId);
        expect(prefs.getString('${host.tableId}.sessionToken'), isNotNull);

        await rawAlice.drop();
        await _waitUntil(
          () => host.hostSnapshot.playerById(firstPlayerId)?.connected == false,
        );
        host.removePlayer(firstPlayerId);
        expect(host.hostSnapshot.players, hasLength(1));
        expect(prefs.getString('${host.tableId}.playerId'), firstPlayerId);

        returningClient = ClientConnection(info: info, playerName: 'Alice');
        await returningClient.connect();
        await _waitUntil(
          () =>
              returningClient!.status == ClientConnectionStatus.connected &&
              returningClient.snapshot?.players.length == 2,
        );

        expect(returningClient.joinRejected, isFalse);
        expect(returningClient.playerId, isNotNull);
        expect(returningClient.playerId, isNot(firstPlayerId));
        await _waitUntil(
          () =>
              prefs.getString('${host.tableId}.playerId') ==
              returningClient!.playerId,
        );
      } finally {
        await rawAlice?.drop();
        if (returningClient != null) {
          await returningClient.leave();
          returningClient.dispose();
        }
        await host.stop();
        host.dispose();
      }
    },
  );

  test(
    'un rejet de reconnexion efface le jeton expiré et permet de rejoindre au retour au salon',
    () async {
      SharedPreferences.setMockInitialValues(<String, Object>{});
      final host = await HostServer.start(hostName: 'Host', preferredPort: 0);
      host.game.addPlayer(
        id: 'bob',
        sessionToken: 'bob-token',
        name: 'Bob',
      );
      final info = TableConnectionInfo(
        host: '127.0.0.1',
        port: host.port,
        tableId: host.tableId,
      );
      ({String playerId, Future<void> Function() drop})? rawAlice;
      ClientConnection? rejectedClient;
      ClientConnection? returningClient;

      try {
        rawAlice = await _connectRawClient(host, 'Alice');
        await _waitUntil(() => host.hostSnapshot.players.length == 3);
        final firstPlayerId = rawAlice.playerId;
        final prefs = await SharedPreferences.getInstance();
        expect(prefs.getString('${host.tableId}.playerId'), firstPlayerId);
        expect(prefs.getString('${host.tableId}.sessionToken'), isNotNull);

        host.startGame();
        expect(host.hostSnapshot.phase, GamePhase.preflop);

        await rawAlice.drop();
        await _waitUntil(
          () => host.hostSnapshot.playerById(firstPlayerId)?.connected == false,
        );
        host.removePlayer(firstPlayerId);

        rejectedClient = ClientConnection(info: info, playerName: 'Alice');
        await rejectedClient.connect();
        await _waitUntil(
          () =>
              rejectedClient!.joinRejected &&
              rejectedClient.status == ClientConnectionStatus.disconnected,
        );
        await _waitUntil(
          () =>
              prefs.getString('${host.tableId}.playerId') == null &&
              prefs.getString('${host.tableId}.sessionToken') == null,
        );

        expect(rejectedClient.joinRejected, isTrue);
        expect(rejectedClient.playerId, isNull);
        expect(prefs.getString('${host.tableId}.playerId'), isNull);
        expect(prefs.getString('${host.tableId}.sessionToken'), isNull);

        host.returnToLobby();
        returningClient = ClientConnection(info: info, playerName: 'Alice');
        await returningClient.connect();
        await _waitUntil(
          () =>
              returningClient!.status == ClientConnectionStatus.connected &&
              returningClient.snapshot?.phase == GamePhase.waiting &&
              returningClient.snapshot?.players.length == 3,
        );

        expect(returningClient.joinRejected, isFalse);
        expect(returningClient.playerId, isNotNull);
        expect(returningClient.playerId, isNot(firstPlayerId));
      } finally {
        await rawAlice?.drop();
        if (rejectedClient != null) {
          await rejectedClient.leave();
          rejectedClient.dispose();
        }
        if (returningClient != null) {
          await returningClient.leave();
          returningClient.dispose();
        }
        await host.stop();
        host.dispose();
      }
    },
  );

  test(
    'la fermeture de la table par le Host déconnecte le client sans reconnexion',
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
      final statuses = <ClientConnectionStatus>[];
      ClientConnectionStatus? lastRecorded;
      void recordStatus() {
        if (client.status != lastRecorded) {
          lastRecorded = client.status;
          statuses.add(client.status);
        }
      }

      try {
        await client.connect();
        await _waitUntil(
          () =>
              client.status == ClientConnectionStatus.connected &&
              client.snapshot != null,
        );
        lastRecorded = client.status;
        client.addListener(recordStatus);

        await host.stop();
        await _waitUntil(
          () => client.status == ClientConnectionStatus.disconnected,
        );

        expect(client.status, ClientConnectionStatus.disconnected);
        expect(client.errorMessage, 'Le Host a fermé la table.');
        expect(client.errorVersion, 1);
        expect(client.joinRejected, isFalse);
        expect(client.hostClosed, isTrue);
        expect(statuses, <ClientConnectionStatus>[
          ClientConnectionStatus.disconnected,
        ]);

        await Future<void>.delayed(const Duration(milliseconds: 1200));
        expect(client.status, ClientConnectionStatus.disconnected);
        expect(statuses, <ClientConnectionStatus>[
          ClientConnectionStatus.disconnected,
        ]);
        expect(client.errorVersion, 1);

        final prefs = await SharedPreferences.getInstance();
        expect(prefs.getString('${host.tableId}.playerId'), isNull);
        expect(prefs.getString('${host.tableId}.sessionToken'), isNull);
      } finally {
        client.removeListener(recordStatus);
        await client.leave();
        client.dispose();
        await host.stop();
        host.dispose();
      }
    },
  );
}

List<int> _maskedTextFrame(String text) {
  final payload = utf8.encode(text);
  const mask = <int>[0x12, 0x34, 0x56, 0x78];
  final header = <int>[0x81];
  if (payload.length < 126) {
    header.add(0x80 | payload.length);
  } else {
    header
      ..add(0x80 | 126)
      ..add(payload.length >> 8)
      ..add(payload.length & 0xff);
  }
  return <int>[
    ...header,
    ...mask,
    for (var i = 0; i < payload.length; i++) payload[i] ^ mask[i % 4],
  ];
}

Future<({String playerId, Future<void> Function() drop})> _connectRawClient(
  HostServer host,
  String playerName,
) async {
  final socket = await WebSocket.connect('ws://127.0.0.1:${host.port}/ws');
  final accepted = Completer<Map<String, Object?>>();
  final subscription = socket.listen((raw) {
    if (raw is! String || accepted.isCompleted) return;
    final message = NetworkMessage.fromJson(jsonDecode(raw));
    if (message.type == MessageType.joinAccepted) {
      accepted.complete(message.payload);
    }
  });
  socket.add(
    jsonEncode(
      NetworkMessage(MessageType.joinTable, <String, Object?>{
        'tableId': host.tableId,
        'name': playerName,
      }).toJson(),
    ),
  );
  final payload = await accepted.future.timeout(const Duration(seconds: 5));
  final playerId = payload['playerId'] as String;
  final sessionToken = payload['sessionToken'] as String;
  final prefs = await SharedPreferences.getInstance();
  await prefs.setString('${host.tableId}.playerId', playerId);
  await prefs.setString('${host.tableId}.sessionToken', sessionToken);
  var dropped = false;
  return (
    playerId: playerId,
    drop: () async {
      if (dropped) return;
      dropped = true;
      await subscription.cancel();
      await socket.close();
    },
  );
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
