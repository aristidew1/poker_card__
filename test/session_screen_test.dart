import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:poker_card/models/game_state.dart';
import 'package:poker_card/screens/session_screen.dart';
import 'package:poker_card/services/host_server.dart';

void main() {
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
}
