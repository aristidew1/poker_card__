import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:poker_card/core/network/protocol.dart';
import 'package:poker_card/models/game_state.dart';
import 'package:poker_card/models/table_connection.dart';
import 'package:poker_card/screens/session_screen.dart';
import 'package:poker_card/services/client_connection.dart';
import 'package:poker_card/services/game_service.dart';
import 'package:poker_card/services/host_server.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  testWidgets('affiche les erreurs du Host après le premier état', (
    tester,
  ) async {
    const actionError = 'Action refusée par le Host.';
    const reconnectError = 'Session de reconnexion invalide.';
    final game = GameService(tableId: 'TEST');
    game.addPlayer(id: 'host', sessionToken: 'host-token', name: 'Host');
    game.addPlayer(id: 'alice', sessionToken: 'alice-token', name: 'Alice');
    game.startGame();
    final snapshot = NetworkMessage(
      MessageType.gameState,
      game.snapshotFor('alice').toJson(),
    );
    SharedPreferences.setMockInitialValues(<String, Object>{});

    void send(WebSocket socket, NetworkMessage message) {
      socket.add(jsonEncode(message.toJson()));
    }

    NetworkMessage error(String message) =>
        NetworkMessage(MessageType.error, {'message': message});

    WebSocket? playerSocket;
    final server = (await tester.runAsync(() async {
      final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      server.transform(WebSocketTransformer()).listen((socket) {
        socket.listen((raw) {
          final message = NetworkMessage.fromJson(jsonDecode(raw as String));
          if (message.type != MessageType.joinTable) return;
          if (playerSocket == null) {
            playerSocket = socket;
            send(
              socket,
              const NetworkMessage(MessageType.joinAccepted, {
                'playerId': 'alice',
                'sessionToken': 'alice-token',
              }),
            );
            send(socket, snapshot);
          } else {
            send(socket, error(reconnectError));
            unawaited(socket.close(4003));
          }
        });
      });
      return server;
    }))!;
    final client = ClientConnection(
      info: TableConnectionInfo(
        host: '127.0.0.1',
        port: server.port,
        tableId: 'TEST',
      ),
      playerName: 'Alice',
    );

    try {
      await tester.runAsync(() async {
        await client.connect();
        await _waitForClient(client, () => client.snapshot != null);
      });
      await tester.pumpWidget(MaterialApp(home: SessionScreen.client(client)));
      await tester.pumpAndSettle();
      expect(find.text('PRÉFLOP'), findsOneWidget);

      await tester.runAsync(() async {
        final previousSnapshot = client.snapshot;
        final received = _waitForClient(
          client,
          () => client.snapshot != previousSnapshot,
        );
        final socket = playerSocket!;
        send(socket, error(actionError));
        send(socket, error(actionError));
        send(socket, snapshot);
        await received;
      });
      await tester.pumpAndSettle();
      expect(find.widgetWithText(SnackBar, actionError), findsOneWidget);

      final messenger = tester.state<ScaffoldMessengerState>(
        find.byType(ScaffoldMessenger),
      );
      messenger.hideCurrentSnackBar();
      await tester.pumpAndSettle();
      expect(find.widgetWithText(SnackBar, actionError), findsOneWidget);
      messenger.hideCurrentSnackBar();
      await tester.pumpAndSettle();
      expect(find.byType(SnackBar), findsNothing);

      await tester.runAsync(() async {
        await playerSocket!.close();
        await _waitForClient(
          client,
          () => client.status == ClientConnectionStatus.disconnected,
        );
      });
      await tester.pumpAndSettle();
      expect(find.widgetWithText(SnackBar, reconnectError), findsOneWidget);
      messenger.hideCurrentSnackBar();
      await tester.pumpAndSettle();
      expect(find.text('Reconnexion refusée\n$reconnectError'), findsOneWidget);
      expect(find.text('Déconnecté'), findsOneWidget);
    } finally {
      await tester.runAsync(() async {
        await client.leave();
        await server.close(force: true);
      });
      await tester.pumpWidget(const SizedBox.shrink());
      game.dispose();
    }
  });

  testWidgets(
    'le retour au salon exige une confirmation avant la remise à zéro',
    (tester) async {
      final host = (await tester.runAsync(
        () => HostServer.start(
          hostName: 'Host',
          bettingEnabled: true,
          startingStack: 100,
          preferredPort: 0,
        ),
      ))!;

      try {
        host.game.addPlayer(id: 'alice', sessionToken: 'token', name: 'Alice');
        host.startGame();
        final activeHand = host.hostSnapshot;
        expect(activeHand.potAmount, 15);
        await tester.pumpWidget(MaterialApp(home: SessionScreen.host(host)));

        Future<void> requestReturnToLobby() async {
          await tester.tap(find.byTooltip('Show menu'));
          await tester.pumpAndSettle();
          await tester.tap(find.text("Revenir à la salle d'attente"));
          await tester.pumpAndSettle();
        }

        await requestReturnToLobby();
        expect(host.hostSnapshot.toJson(), activeHand.toJson());
        expect(
          find.text(
            'La main en cours sera effacée, les pots seront vidés et tous les joueurs retrouveront leur tapis initial.',
          ),
          findsOneWidget,
        );

        await tester.tap(find.text('ANNULER'));
        await tester.pumpAndSettle();
        expect(find.byType(AlertDialog), findsNothing);
        expect(host.hostSnapshot.toJson(), activeHand.toJson());

        await requestReturnToLobby();
        await tester.tapAt(const Offset(10, 10));
        await tester.pumpAndSettle();
        expect(find.byType(AlertDialog), findsNothing);
        expect(host.hostSnapshot.toJson(), activeHand.toJson());

        await requestReturnToLobby();
        await tester.tap(find.text('REVENIR AU SALON'));
        await tester.pumpAndSettle();

        final lobby = host.hostSnapshot;
        expect(find.text("SALLE D'ATTENTE"), findsOneWidget);
        expect(lobby.phase, GamePhase.waiting);
        expect(lobby.handNumber, 0);
        expect(lobby.privateCards, isEmpty);
        expect(lobby.potAmount, 0);
        expect(lobby.players.map((player) => player.stack), [100, 100]);
      } finally {
        await tester.runAsync(host.stop);
        await tester.pumpWidget(const SizedBox.shrink());
      }
    },
  );

  testWidgets(
    'les cartes privées du joueur sont masquées après une relance depuis le salon',
    (tester) async {
      SharedPreferences.setMockInitialValues(<String, Object>{});
      final host = (await tester.runAsync(
        () => HostServer.start(hostName: 'Host', preferredPort: 0),
      ))!;
      final client = ClientConnection(
        info: TableConnectionInfo(
          host: '127.0.0.1',
          port: host.port,
          tableId: host.tableId,
        ),
        playerName: 'Alice',
      );

      try {
        await tester.runAsync(() async {
          await client.connect();
          await _waitForClient(client, () => client.snapshot != null);
          host.startGame();
          await _waitForClient(
            client,
            () => client.snapshot?.phase == GamePhase.preflop,
          );
        });
        await tester.pumpWidget(
          MaterialApp(home: SessionScreen.client(client)),
        );
        await tester.pumpAndSettle();
        expect(find.text('VOS CARTES · MASQUÉES'), findsOneWidget);

        final showCards = find.text('VOIR MES CARTES');
        await tester.ensureVisible(showCards);
        await tester.tap(showCards);
        await tester.pumpAndSettle();
        expect(find.text('VOS CARTES'), findsOneWidget);

        await tester.runAsync(() async {
          host.returnToLobby();
          await _waitForClient(
            client,
            () => client.snapshot?.phase == GamePhase.waiting,
          );
        });
        await tester.pumpAndSettle();
        expect(
          find.text('En attente du lancement de la partie'),
          findsOneWidget,
        );

        await tester.runAsync(() async {
          host.startGame();
          await _waitForClient(
            client,
            () => client.snapshot?.phase == GamePhase.preflop,
          );
        });
        await tester.pumpAndSettle();
        expect(find.text('VOS CARTES · MASQUÉES'), findsOneWidget);
      } finally {
        await tester.runAsync(() async {
          await client.leave();
          await host.stop();
        });
        await tester.pumpWidget(const SizedBox.shrink());
        host.dispose();
      }
    },
  );

  testWidgets('le retour système du Host exige la confirmation de fermeture', (
    tester,
  ) async {
    final host = (await tester.runAsync(
      () => HostServer.start(hostName: 'Host', preferredPort: 0),
    ))!;

    try {
      await _openSession(tester, SessionScreen.host(host));
      expect(find.text('TABLE ${host.tableId}'), findsOneWidget);

      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.text('Fermer la table ?'), findsOneWidget);
      expect(find.text('TABLE ${host.tableId}'), findsOneWidget);
      expect(host.isRunning, isTrue);

      await tester.tap(find.text('ANNULER'));
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsNothing);
      expect(find.text('TABLE ${host.tableId}'), findsOneWidget);
      expect(host.isRunning, isTrue);

      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      await tester.tap(find.text('CONFIRMER'));
      await _pumpUntil(
        tester,
        () => find.byType(SessionScreen).evaluate().isEmpty,
      );
      expect(host.isRunning, isFalse);
      expect(find.byType(SessionScreen), findsNothing);
    } finally {
      await tester.runAsync(host.stop);
      await tester.pumpWidget(const SizedBox.shrink());
    }
  });

  testWidgets(
    'le retour système du client libère sa place après confirmation',
    (tester) async {
      SharedPreferences.setMockInitialValues(<String, Object>{});
      final host = (await tester.runAsync(
        () => HostServer.start(hostName: 'Host', preferredPort: 0),
      ))!;
      final client = ClientConnection(
        info: TableConnectionInfo(
          host: '127.0.0.1',
          port: host.port,
          tableId: host.tableId,
        ),
        playerName: 'Alice',
      );

      try {
        await tester.runAsync(() async {
          await client.connect();
          await _waitForClient(client, () => client.snapshot != null);
        });
        expect(
          host.game.players.map((player) => player.name),
          contains('Alice'),
        );
        await _openSession(tester, SessionScreen.client(client));

        await tester.binding.handlePopRoute();
        await tester.pumpAndSettle();
        expect(find.text('Quitter la table ?'), findsOneWidget);
        await tester.tap(find.text('ANNULER'));
        await tester.pumpAndSettle();
        expect(find.byType(SessionScreen), findsOneWidget);
        expect(
          host.game.players.map((player) => player.name),
          contains('Alice'),
        );

        await tester.binding.handlePopRoute();
        await tester.pumpAndSettle();
        await tester.tap(find.text('CONFIRMER'));
        await _pumpUntil(
          tester,
          () => find.byType(SessionScreen).evaluate().isEmpty,
        );
        expect(find.byType(SessionScreen), findsNothing);
        await _pumpUntil(
          tester,
          () => !host.game.players.any((player) => player.name == 'Alice'),
        );
        final preferences = (await tester.runAsync(
          SharedPreferences.getInstance,
        ))!;
        expect(preferences.getString('${host.tableId}.playerId'), isNull);
        expect(preferences.getString('${host.tableId}.sessionToken'), isNull);
      } finally {
        await tester.runAsync(host.stop);
        await tester.pumpWidget(const SizedBox.shrink());
      }
    },
  );

  testWidgets('le retour système avant le premier état quitte proprement', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    final received = <MessageType>[];
    final server = (await tester.runAsync(() async {
      final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      server.transform(WebSocketTransformer()).listen((socket) {
        socket.listen((raw) {
          final message = NetworkMessage.fromJson(jsonDecode(raw as String));
          received.add(message.type);
          if (message.type != MessageType.joinTable) return;
          socket.add(
            jsonEncode(
              const NetworkMessage(MessageType.joinAccepted, {
                'playerId': 'alice',
                'sessionToken': 'alice-token',
              }).toJson(),
            ),
          );
        });
      });
      return server;
    }))!;
    final client = ClientConnection(
      info: TableConnectionInfo(
        host: '127.0.0.1',
        port: server.port,
        tableId: 'TEST',
      ),
      playerName: 'Alice',
    );

    try {
      await tester.runAsync(() async {
        await client.connect();
        final preferences = await SharedPreferences.getInstance();
        await _waitForClient(client, () => client.playerId == 'alice');
        while (preferences.getString('TEST.sessionToken') == null) {
          await Future<void>.delayed(const Duration(milliseconds: 10));
        }
      });
      expect(client.snapshot, isNull);
      await _openSession(tester, SessionScreen.client(client));
      expect(find.text('LOCAL POKER'), findsOneWidget);

      await tester.binding.handlePopRoute();
      await _pumpUntil(
        tester,
        () => find.byType(SessionScreen).evaluate().isEmpty,
      );
      expect(find.byType(SessionScreen), findsNothing);
      await _pumpUntil(tester, () => received.contains(MessageType.leaveTable));
      final preferences = (await tester.runAsync(
        SharedPreferences.getInstance,
      ))!;
      expect(preferences.getString('TEST.playerId'), isNull);
      expect(preferences.getString('TEST.sessionToken'), isNull);
    } finally {
      await tester.runAsync(() => server.close(force: true));
      await tester.pumpWidget(const SizedBox.shrink());
    }
  });

  testWidgets(
    'en mode jetons seuls, régler le premier pot garde le pot restant ouvert',
    (tester) async {
      final host = await tester.runAsync(
        () => HostServer.start(
          hostName: 'Bob',
          tableMode: TableMode.chipsOnly,
          startingStack: 200,
          smallBlindAmount: 5,
          bigBlindAmount: 10,
          preferredPort: 0,
        ),
      );
      if (host == null) {
        fail('Impossible de démarrer le serveur de test');
      }

      host.game.addPlayer(id: 'p_short', sessionToken: 't1', name: 'Alice');
      host.game.addPlayer(id: 'p_deep', sessionToken: 't2', name: 'Charlie');
      host.game.players[0].stack = 100;
      host.game.players[1].stack = 50;
      host.game.players[2].stack = 200;
      host.game.startGame();

      var guard = 0;
      while (!host.game.bettingRoundComplete) {
        if (guard++ > 30) fail('Le tour all-in ne se termine pas');
        final actor = host.game.players.firstWhere(
          (player) => player.id == host.game.actingPlayerId,
        );
        if (actor.id == host.hostPlayerId || actor.id == 'p_short') {
          host.game.performBetAction(actor.id, BettingAction.allIn);
        } else {
          final actions = host.game.allowedActionsFor(actor.id);
          host.game.performBetAction(
            actor.id,
            actions.contains(BettingAction.call)
                ? BettingAction.call
                : BettingAction.check,
          );
        }
      }

      host.game.revealFlop();
      host.game.revealTurn();
      host.game.revealRiver();
      host.game.finishHand();

      expect(host.game.pendingPots.map((pot) => pot.amount), <int>[150, 100]);
      final mainPot = host.game.pendingPots.first;
      final sidePot = host.game.pendingPots.last;

      try {
        await tester.pumpWidget(MaterialApp(home: SessionScreen.host(host)));
        await tester.pump();

        expect(find.text('JE GAGNE'), findsNWidgets(2));
        expect(find.text('JE NE GAGNE PAS'), findsNWidgets(2));
        expect(find.text('POT PRINCIPAL · 150'), findsOneWidget);
        expect(find.text('SIDE POT · 100'), findsOneWidget);
        expect(
          tester
              .widget<ElevatedButton>(
                find.widgetWithText(ElevatedButton, 'NOUVELLE MAIN'),
              )
              .onPressed,
          isNull,
        );

        host.game.declarePotResult('p_short', mainPot.id, wins: true);
        host.game.declarePotResult(host.hostPlayerId, mainPot.id, wins: false);
        host.game.declarePotResult('p_deep', mainPot.id, wins: false);
        await tester.pump();

        expect(find.text('RÉSULTAT DE LA MAIN'), findsOneWidget);
        expect(find.text('+150'), findsOneWidget);
        expect(
          find.descendant(
            of: find.widgetWithText(Card, 'RÉSULTAT DE LA MAIN'),
            matching: find.text('Alice'),
          ),
          findsOneWidget,
        );
        expect(find.text('POT PRINCIPAL · 150'), findsNothing);
        expect(find.text('POT PRINCIPAL · 100'), findsNothing);
        expect(find.text('SIDE POT · 100'), findsOneWidget);
        expect(find.text('0/2 joueurs ont confirmé'), findsOneWidget);
        expect(find.text('JE GAGNE'), findsOneWidget);
        expect(find.text('JE NE GAGNE PAS'), findsOneWidget);
        expect(
          tester
              .widget<ElevatedButton>(
                find.widgetWithText(ElevatedButton, 'NOUVELLE MAIN'),
              )
              .onPressed,
          isNull,
        );

        await tester.ensureVisible(find.text('JE GAGNE'));
        await tester.tap(find.text('JE GAGNE'));
        await tester.pump();

        expect(find.text('SIDE POT · 100'), findsOneWidget);
        expect(find.text('✓ Vous vous déclarez gagnant'), findsOneWidget);
        expect(find.text('1/2 joueurs ont confirmé'), findsOneWidget);

        host.game.declarePotResult('p_deep', sidePot.id, wins: false);
        await tester.pump();

        expect(find.text('+150'), findsOneWidget);
        expect(find.text('+100'), findsOneWidget);
        expect(find.text('SIDE POT · 100'), findsNothing);
        expect(find.text('POT PRINCIPAL · 150'), findsNothing);
        expect(find.text('JE GAGNE'), findsNothing);
        expect(
          tester
              .widget<ElevatedButton>(
                find.widgetWithText(ElevatedButton, 'NOUVELLE MAIN'),
              )
              .onPressed,
          isNotNull,
        );
        expect(tester.takeException(), isNull);
      } finally {
        await tester.runAsync(host.stop);
        await tester.pumpWidget(const SizedBox.shrink());
      }
    },
  );

  testWidgets(
    'une confirmation ouverte au showdown expire à la donne suivante',
    (tester) async {
      final host = (await tester.runAsync(
        () => HostServer.start(hostName: 'Host', preferredPort: 0),
      ))!;

      try {
        host.game.addPlayer(id: 'p1', sessionToken: 't1', name: 'Alice');
        host.startGame();
        host.revealFlop();
        host.revealTurn();
        host.revealRiver();
        host.finishHand();

        await tester.pumpWidget(MaterialApp(home: SessionScreen.host(host)));
        await tester.pumpAndSettle();

        final revealButton = find.text('MONTRER MES CARTES À LA TABLE');
        await tester.ensureVisible(revealButton);
        await tester.tap(revealButton);
        await tester.pumpAndSettle();
        expect(find.text('Montrer vos cartes ?'), findsOneWidget);

        host.newHand();
        await tester.pumpAndSettle();
        await tester.tap(find.text('MONTRER À LA TABLE'));
        await tester.pumpAndSettle();

        expect(host.hostSnapshot.handNumber, 2);
        expect(host.hostSnapshot.recipient!.revealedCards, isEmpty);

        await tester.ensureVisible(revealButton);
        await tester.tap(revealButton);
        await tester.pumpAndSettle();
        await tester.tap(find.text('MONTRER À LA TABLE'));
        await tester.pumpAndSettle();

        expect(host.hostSnapshot.recipient!.revealedCards, hasLength(2));
      } finally {
        await tester.runAsync(() => host.stop());
        await tester.pumpWidget(const SizedBox.shrink());
      }
    },
  );

  testWidgets(
    'maintient les confirmations du pot principal accessibles si la suppression règle le side pot',
    (tester) async {
      final host = await tester.runAsync(
        () => HostServer.start(
          hostName: 'Host',
          tableMode: TableMode.chipsOnly,
          startingStack: 200,
          smallBlindAmount: 5,
          bigBlindAmount: 10,
          preferredPort: 0,
        ),
      );
      expect(host, isNotNull);
      final server = host!;

      try {
        server.game.addPlayer(id: 'p1', sessionToken: 't1', name: 'Alice');
        server.game.addPlayer(id: 'p2', sessionToken: 't2', name: 'Bob');
        server.game.players[0].stack = 50;
        server.game.players[1].stack = 100;
        server.game.players[2].stack = 200;
        server.startGame();

        var guard = 0;
        while (!server.game.bettingRoundComplete) {
          if (guard++ > 30) fail('Le tour all-in ne se termine pas');
          final actorId = server.game.actingPlayerId!;
          if (actorId == server.hostPlayerId || actorId == 'p1') {
            server.game.performBetAction(actorId, BettingAction.allIn);
          } else {
            final actions = server.game.allowedActionsFor(actorId);
            server.game.performBetAction(
              actorId,
              actions.contains(BettingAction.call)
                  ? BettingAction.call
                  : BettingAction.check,
            );
          }
        }

        server.revealFlop();
        server.revealTurn();
        server.revealRiver();
        server.finishHand();

        expect(server.game.pendingPots.map((pot) => pot.amount), <int>[
          150,
          100,
        ]);
        final mainPotId = server.game.pendingPots.first.id;
        server.game.markDisconnected('p2');

        await tester.pumpWidget(MaterialApp(home: SessionScreen.host(server)));
        await tester.pumpAndSettle();

        final menuFinder = find.byWidgetPredicate(
          (widget) => widget is PopupMenuButton,
        );
        await tester.tap(menuFinder);
        await tester.pumpAndSettle();

        await tester.tap(find.text('Joueurs connectés'));
        await tester.pumpAndSettle();

        await tester.tap(find.text('SUPPRIMER'));
        await tester.pumpAndSettle();

        expect(find.text('RÉSULTAT DE LA MAIN'), findsOneWidget);
        expect(find.text('Alice · Dernier joueur en jeu'), findsOneWidget);
        expect(find.text('+100'), findsOneWidget);

        expect(find.text('POT PRINCIPAL · 150'), findsOneWidget);
        expect(find.text('0/2 joueurs ont confirmé'), findsOneWidget);
        expect(find.text('JE GAGNE'), findsOneWidget);
        expect(find.text('JE NE GAGNE PAS'), findsOneWidget);

        final nextHandButtonFinder = find.widgetWithText(
          ElevatedButton,
          'NOUVELLE MAIN',
        );
        expect(
          tester.widget<ElevatedButton>(nextHandButtonFinder).onPressed,
          isNull,
        );

        await tester.ensureVisible(find.text('JE GAGNE'));
        await tester.tap(find.text('JE GAGNE'));
        await tester.pumpAndSettle();

        expect(find.text('1/2 joueurs ont confirmé'), findsOneWidget);
        expect(find.text('✓ Vous vous déclarez gagnant'), findsOneWidget);
        expect(
          tester.widget<ElevatedButton>(nextHandButtonFinder).onPressed,
          isNull,
        );

        server.game.declarePotResult('p1', mainPotId, wins: false);
        await tester.pumpAndSettle();

        expect(find.text('POT PRINCIPAL · 150'), findsNothing);
        expect(find.text('+150'), findsOneWidget);
        expect(find.text('+100'), findsOneWidget);
        expect(
          tester.widget<ElevatedButton>(nextHandButtonFinder).onPressed,
          isNotNull,
        );

        await tester.ensureVisible(nextHandButtonFinder);
        await tester.tap(nextHandButtonFinder);
        await tester.pumpAndSettle();

        expect(find.text('PRÉFLOP'), findsOneWidget);
        expect(find.text('Main 2'), findsOneWidget);
        expect(tester.takeException(), isNull);
      } finally {
        await tester.runAsync(server.stop);
        await tester.pumpWidget(const SizedBox.shrink());
      }
    },
  );

  testWidgets(
    'un joueur éliminé en Hold’em voit une bannière au lieu de fausses cartes',
    (tester) async {
      final host = (await tester.runAsync(
        () => HostServer.start(
          hostName: 'Host',
          tableMode: TableMode.cardsAndChips,
          startingStack: 100,
          preferredPort: 0,
        ),
      ))!;

      try {
        host.game.addPlayer(id: 'p1', sessionToken: 't1', name: 'Alice');
        host.game.addPlayer(id: 'p2', sessionToken: 't2', name: 'Bob');
        host.game.players
                .firstWhere((player) => player.id == host.hostPlayerId)
                .stack =
            0;
        host.startGame();
        expect(host.hostSnapshot.privateCards, isEmpty);

        await tester.pumpWidget(MaterialApp(home: SessionScreen.host(host)));
        await tester.pumpAndSettle();

        expect(
          find.text('Éliminé · plus de jetons, aucune carte pour cette donne'),
          findsOneWidget,
        );
        expect(find.text('VOIR MES CARTES'), findsNothing);
        expect(find.text('VOS CARTES · MASQUÉES'), findsNothing);
        expect(find.text('MONTRER MES CARTES À LA TABLE'), findsNothing);
        expect(tester.takeException(), isNull);
      } finally {
        await tester.runAsync(host.stop);
        await tester.pumpWidget(const SizedBox.shrink());
      }
    },
  );

  testWidgets(
    'un joueur absent de la donne de Tarot voit une bannière au lieu d’un jeu vide',
    (tester) async {
      final host = (await tester.runAsync(
        () => HostServer.start(
          hostName: 'Host',
          gameKind: GameKind.tarot,
          preferredPort: 0,
        ),
      ))!;

      try {
        host.game.addPlayer(id: 'p1', sessionToken: 't1', name: 'Alice');
        host.game.addPlayer(id: 'p2', sessionToken: 't2', name: 'Bob');
        host.game.addPlayer(id: 'p3', sessionToken: 't3', name: 'Chloé');
        // Même instantané que celui reçu par un joueur absent à la distribution.
        host.game.players
                .firstWhere((player) => player.id == host.hostPlayerId)
                .connected =
            false;
        host.startGame();
        expect(host.hostSnapshot.privateCards, isEmpty);

        await tester.pumpWidget(MaterialApp(home: SessionScreen.host(host)));
        await tester.pumpAndSettle();

        expect(
          find.text('Absent de cette donne · aucune carte reçue'),
          findsOneWidget,
        );
        expect(find.text('VOIR MON JEU'), findsNothing);
        expect(find.text('VOTRE JEU · MASQUÉ'), findsNothing);
        expect(find.text('MONTRER MON JEU À LA TABLE'), findsNothing);
        expect(tester.takeException(), isNull);
      } finally {
        await tester.runAsync(host.stop);
        await tester.pumpWidget(const SizedBox.shrink());
      }
    },
  );

  testWidgets(
    'affiche la fermeture de la table quand le Host arrête le serveur',
    (tester) async {
      SharedPreferences.setMockInitialValues(<String, Object>{});
      final host = (await tester.runAsync(
        () => HostServer.start(hostName: 'Host', preferredPort: 0),
      ))!;
      final client = ClientConnection(
        info: TableConnectionInfo(
          host: '127.0.0.1',
          port: host.port,
          tableId: host.tableId,
        ),
        playerName: 'Alice',
      );

      try {
        await tester.runAsync(() async {
          await client.connect();
          await _waitForClient(
            client,
            () =>
                client.status == ClientConnectionStatus.connected &&
                client.snapshot != null,
          );
        });
        await tester.pumpWidget(MaterialApp(home: SessionScreen.client(client)));
        await tester.pumpAndSettle();
        expect(find.text('Connecté'), findsOneWidget);

        await tester.runAsync(() async {
          await host.stop();
          await _waitForClient(
            client,
            () => client.status == ClientConnectionStatus.disconnected,
          );
        });
        await tester.pumpAndSettle();

        expect(
          find.widgetWithText(SnackBar, 'Le Host a fermé la table.'),
          findsOneWidget,
        );

        final messenger = tester.state<ScaffoldMessengerState>(
          find.byType(ScaffoldMessenger),
        );
        messenger.hideCurrentSnackBar();
        await tester.pumpAndSettle();

        expect(find.text('Le Host a fermé la table.'), findsOneWidget);
        expect(find.text('Déconnecté'), findsOneWidget);
        expect(find.text('Reconnexion…'), findsNothing);
      } finally {
        await tester.runAsync(() async {
          await client.leave();
          await host.stop();
        });
        await tester.pumpWidget(const SizedBox.shrink());
      }
    },
  );

  testWidgets(
    'masque Changer le Dealer pendant une main à jetons et l’affiche au showdown',
    (tester) async {
      final host = (await tester.runAsync(
        () => HostServer.start(
          hostName: 'Host',
          tableMode: TableMode.cardsAndChips,
          startingStack: 100,
          preferredPort: 0,
        ),
      ))!;

      try {
        host.game.addPlayer(id: 'alice', sessionToken: 't1', name: 'Alice');
        host.startGame();

        await tester.pumpWidget(MaterialApp(home: SessionScreen.host(host)));
        await tester.pumpAndSettle();

        await tester.tap(find.byTooltip('Show menu'));
        await tester.pumpAndSettle();
        expect(find.text('Changer le Dealer'), findsNothing);

        await tester.tapAt(const Offset(10, 10));
        await tester.pumpAndSettle();

        host.game.performBetAction(
          host.game.actingPlayerId!,
          BettingAction.fold,
        );
        await tester.pumpAndSettle();
        expect(host.game.phase, GamePhase.showdown);

        await tester.tap(find.byTooltip('Show menu'));
        await tester.pumpAndSettle();
        expect(find.text('Changer le Dealer'), findsOneWidget);

        await tester.tap(find.text('Changer le Dealer'));
        await tester.pumpAndSettle();

        final targetPlayer = host.game.players.firstWhere(
          (player) => player.id != host.game.dealerPlayerId,
        );
        await tester.tap(
          find.descendant(
            of: find.byType(SimpleDialog),
            matching: find.text(targetPlayer.name),
          ),
        );
        await tester.pumpAndSettle();

        expect(host.game.dealerPlayerId, targetPlayer.id);
      } finally {
        await tester.runAsync(host.stop);
        await tester.pumpWidget(const SizedBox.shrink());
      }
    },
  );

  testWidgets(
    'masque Changer le Dealer en jetons seuls tant que des pots restent ouverts',
    (tester) async {
      final host = (await tester.runAsync(
        () => HostServer.start(
          hostName: 'Host',
          tableMode: TableMode.chipsOnly,
          startingStack: 100,
          preferredPort: 0,
        ),
      ))!;

      try {
        host.game.addPlayer(id: 'alice', sessionToken: 't1', name: 'Alice');
        host.startGame();

        void completeRound() {
          while (!host.game.bettingRoundComplete) {
            final actor = host.game.actingPlayerId!;
            final actions = host.game.allowedActionsFor(actor);
            host.game.performBetAction(
              actor,
              actions.contains(BettingAction.call)
                  ? BettingAction.call
                  : BettingAction.check,
            );
          }
        }

        completeRound();
        host.revealFlop();
        completeRound();
        host.revealTurn();
        completeRound();
        host.revealRiver();
        completeRound();
        host.finishHand();
        expect(host.game.phase, GamePhase.showdown);
        expect(host.game.pendingPots, hasLength(1));

        await tester.pumpWidget(MaterialApp(home: SessionScreen.host(host)));
        await tester.pumpAndSettle();

        await tester.tap(find.byTooltip('Show menu'));
        await tester.pumpAndSettle();
        expect(find.text('Changer le Dealer'), findsNothing);

        await tester.tapAt(const Offset(10, 10));
        await tester.pumpAndSettle();

        final pot = host.game.pendingPots.single;
        host.game.declarePotResult(
          pot.eligiblePlayerIds.first,
          pot.id,
          wins: true,
        );
        host.game.declarePotResult(
          pot.eligiblePlayerIds.last,
          pot.id,
          wins: false,
        );
        await tester.pumpAndSettle();
        expect(host.game.pendingPots, isEmpty);

        await tester.tap(find.byTooltip('Show menu'));
        await tester.pumpAndSettle();
        expect(find.text('Changer le Dealer'), findsOneWidget);
      } finally {
        await tester.runAsync(host.stop);
        await tester.pumpWidget(const SizedBox.shrink());
      }
    },
  );

  testWidgets(
    'affiche Changer le Dealer en pleine main en mode cartes uniquement',
    (tester) async {
      final host = (await tester.runAsync(
        () => HostServer.start(
          hostName: 'Host',
          tableMode: TableMode.cardsOnly,
          preferredPort: 0,
        ),
      ))!;

      try {
        host.game.addPlayer(id: 'alice', sessionToken: 't1', name: 'Alice');
        host.startGame();
        expect(host.game.phase, GamePhase.preflop);

        await tester.pumpWidget(MaterialApp(home: SessionScreen.host(host)));
        await tester.pumpAndSettle();

        await tester.tap(find.byTooltip('Show menu'));
        await tester.pumpAndSettle();
        expect(find.text('Changer le Dealer'), findsOneWidget);
      } finally {
        await tester.runAsync(host.stop);
        await tester.pumpWidget(const SizedBox.shrink());
      }
    },
  );
}

const _homeLabel = 'ACCUEIL';

Future<void> _openSession(WidgetTester tester, Widget session) async {
  await tester.pumpWidget(
    MaterialApp(
      home: Builder(
        builder: (context) => Scaffold(
          body: TextButton(
            onPressed: () => Navigator.of(
              context,
            ).push(MaterialPageRoute<void>(builder: (_) => session)),
            child: const Text(_homeLabel),
          ),
        ),
      ),
    ),
  );
  await tester.tap(find.text(_homeLabel));
  await tester.pump();
  await tester.pump(const Duration(seconds: 1));
  expect(find.byType(SessionScreen), findsOneWidget);
}

Future<void> _pumpUntil(WidgetTester tester, bool Function() condition) async {
  for (var i = 0; i < 100 && !condition(); i++) {
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 20)),
    );
    await tester.pump(const Duration(milliseconds: 100));
  }
  expect(condition(), isTrue);
}

Future<void> _waitForClient(
  ClientConnection client,
  bool Function() condition,
) async {
  final ready = Completer<void>();
  void check() {
    if (!ready.isCompleted && condition()) ready.complete();
  }

  client.addListener(check);
  try {
    check();
    await ready.future.timeout(const Duration(seconds: 5));
  } finally {
    client.removeListener(check);
  }
}
