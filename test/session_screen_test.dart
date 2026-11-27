import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:poker_card/models/game_state.dart';
import 'package:poker_card/screens/session_screen.dart';
import 'package:poker_card/services/host_server.dart';

void main() {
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
}
