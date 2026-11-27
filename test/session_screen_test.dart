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
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.runAsync(host.stop);
      }
    },
  );
}
