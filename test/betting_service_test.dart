import 'dart:math';

import 'package:flutter_test/flutter_test.dart';
import 'package:poker_card/models/game_state.dart';
import 'package:poker_card/services/game_service.dart';

void main() {
  GameService makeGame(
    int playerCount, {
    int stack = 1000,
    TableMode tableMode = TableMode.cardsAndChips,
  }) {
    final game = GameService(
      tableId: 'BETS',
      tableMode: tableMode,
      startingStack: stack,
      smallBlindAmount: 5,
      bigBlindAmount: 10,
      random: Random(18),
    );
    for (var index = 0; index < playerCount; index += 1) {
      game.addPlayer(
        id: 'p$index',
        sessionToken: 't$index',
        name: 'Joueur $index',
        isHost: index == 0,
      );
    }
    return game;
  }

  void completeRoundPassively(GameService game) {
    var guard = 0;
    while (!game.bettingRoundComplete) {
      if (guard++ > 30) fail('Le tour de mise ne se termine pas');
      final playerId = game.actingPlayerId!;
      final actions = game.allowedActionsFor(playerId);
      game.performBetAction(
        playerId,
        actions.contains(BettingAction.call)
            ? BettingAction.call
            : BettingAction.check,
      );
    }
  }

  group('Blinds', () {
    test('place SB et BB après le Dealer à trois joueurs', () {
      final game = makeGame(3)..startGame();
      final seats = game.handPlayers.map((player) => player.id).toList();
      final dealerIndex = seats.indexOf(game.dealerPlayerId!);

      expect(game.smallBlindPlayerId, seats[(dealerIndex + 1) % 3]);
      expect(game.bigBlindPlayerId, seats[(dealerIndex + 2) % 3]);
      expect(game.potAmount, 15);
      expect(game.currentBet, 10);
      expect(game.players.fold(0, (sum, player) => sum + player.stack), 2985);
    });

    test('en heads-up le Dealer est SB et agit avant le flop', () {
      final game = makeGame(2)..startGame();

      expect(game.smallBlindPlayerId, game.dealerPlayerId);
      expect(game.bigBlindPlayerId, isNot(game.dealerPlayerId));
      expect(game.actingPlayerId, game.dealerPlayerId);
    });

    test('affiche les positions même sans gestion des jetons', () {
      final game = GameService(tableId: 'FREE', random: Random(3));
      for (var index = 0; index < 3; index += 1) {
        game.addPlayer(
          id: 'free$index',
          sessionToken: 'token$index',
          name: 'Libre $index',
          isHost: index == 0,
        );
      }
      game.startGame();

      expect(game.smallBlindPlayerId, isNotNull);
      expect(game.bigBlindPlayerId, isNotNull);
      expect(game.potAmount, 0);
      expect(game.bettingRoundComplete, isTrue);
    });
  });

  group('Tours de mise', () {
    test('bloque le flop puis orchestre les quatre streets', () {
      final game = makeGame(4)..startGame();

      expect(game.revealFlop, throwsA(isA<GameException>()));
      completeRoundPassively(game);
      expect(game.bettingRoundComplete, isTrue);

      game.revealFlop();
      expect(game.phase, GamePhase.flop);
      expect(game.currentBet, 0);
      completeRoundPassively(game);
      game.revealTurn();
      completeRoundPassively(game);
      game.revealRiver();
      completeRoundPassively(game);
      game.finishHand();

      expect(game.phase, GamePhase.showdown);
      expect(game.pendingPots, isEmpty);
      expect(game.lastPayouts, isNotEmpty);
    });

    test('valide la relance minimale et redonne la parole', () {
      final game = makeGame(3)..startGame();
      final raiser = game.actingPlayerId!;

      expect(
        () => game.performBetAction(raiser, BettingAction.raise, raiseTo: 19),
        throwsA(isA<GameException>()),
      );
      game.performBetAction(raiser, BettingAction.raise, raiseTo: 20);

      expect(game.currentBet, 20);
      expect(game.minRaise, 10);
      expect(game.actingPlayerId, isNot(raiser));
      completeRoundPassively(game);
      expect(game.potAmount, 60);
    });

    test("un all-in court ne rouvre pas le droit de sur-relancer", () {
      final game = makeGame(3)..startGame();
      final firstActorId = game.actingPlayerId!;
      game.performBetAction(firstActorId, BettingAction.call);

      final shortRaiser = game.players.firstWhere(
        (player) => player.id == game.actingPlayerId,
      );
      shortRaiser.stack = 15 - shortRaiser.committedThisStreet;
      game.performBetAction(shortRaiser.id, BettingAction.allIn);

      var guard = 0;
      while (game.actingPlayerId != firstActorId) {
        if (guard++ > 5) fail('Le premier joueur ne récupère pas la parole');
        final actorId = game.actingPlayerId!;
        final actions = game.allowedActionsFor(actorId);
        game.performBetAction(
          actorId,
          actions.contains(BettingAction.call)
              ? BettingAction.call
              : BettingAction.check,
        );
      }

      final reopenedActions = game.allowedActionsFor(firstActorId);
      expect(reopenedActions, contains(BettingAction.call));
      expect(reopenedActions, isNot(contains(BettingAction.raise)));
      expect(reopenedActions, isNot(contains(BettingAction.allIn)));
    });

    test('un fold heads-up attribue automatiquement le pot', () {
      final game = makeGame(2, stack: 100)..startGame();
      final folderId = game.actingPlayerId!;
      final winner = game.players.firstWhere((player) => player.id != folderId);

      game.performBetAction(folderId, BettingAction.fold);

      expect(game.phase, GamePhase.showdown);
      expect(game.potAmount, 0);
      expect(game.pendingPots, isEmpty);
      expect(winner.stack, 105);
      expect(game.players.fold(0, (sum, player) => sum + player.stack), 200);
    });

    test('un joueur déconnecté supprimé est foldé sans bloquer le tour', () {
      final game = makeGame(3)..startGame();
      final actor = game.actingPlayerId!;
      final record = game.players.firstWhere((player) => player.id == actor);
      record.connected = false;

      game.removeDisconnectedPlayer(actor);

      expect(record.folded, isTrue);
      expect(game.actingPlayerId, isNot(actor));
    });
  });

  group('All-in et side pots', () {
    test('construit et attribue correctement deux pots', () {
      final game = makeGame(3, stack: 200, tableMode: TableMode.chipsOnly);
      game.players[0].stack = 50;
      game.players[1].stack = 100;
      game.players[2].stack = 200;
      game.startGame();

      var guard = 0;
      while (!game.bettingRoundComplete) {
        if (guard++ > 30) fail('Le tour all-in ne se termine pas');
        final actor = game.players.firstWhere(
          (player) => player.id == game.actingPlayerId,
        );
        if (actor.id == 'p0' || actor.id == 'p1') {
          game.performBetAction(actor.id, BettingAction.allIn);
        } else {
          final actions = game.allowedActionsFor(actor.id);
          game.performBetAction(
            actor.id,
            actions.contains(BettingAction.call)
                ? BettingAction.call
                : BettingAction.check,
          );
        }
      }

      game.revealFlop();
      expect(game.bettingRoundComplete, isTrue);
      game.revealTurn();
      game.revealRiver();
      game.finishHand();

      expect(game.pendingPots.map((pot) => pot.amount), <int>[150, 100]);
      final mainPot = game.pendingPots.first;
      final sidePot = game.pendingPots.last;
      game.declarePotResult('p0', mainPot.id, wins: true);
      game.declarePotResult('p1', mainPot.id, wins: false);
      game.declarePotResult('p2', mainPot.id, wins: false);
      game.declarePotResult('p1', sidePot.id, wins: true);
      game.declarePotResult('p2', sidePot.id, wins: false);

      expect(game.players[0].stack, 150);
      expect(game.players[1].stack, 100);
      expect(game.players[2].stack, 100);
      expect(game.potAmount, 0);
      expect(game.players.fold(0, (sum, player) => sum + player.stack), 350);
    });

    test('interdit une nouvelle main avant attribution des pots', () {
      final game = makeGame(2, tableMode: TableMode.chipsOnly)..startGame();
      completeRoundPassively(game);
      game.revealFlop();
      completeRoundPassively(game);
      game.revealTurn();
      completeRoundPassively(game);
      game.revealRiver();
      completeRoundPassively(game);
      game.finishHand();

      expect(game.newHand, throwsA(isA<GameException>()));
      final pot = game.pendingPots.single;
      game.declarePotResult(pot.eligiblePlayerIds.first, pot.id, wins: true);
      game.declarePotResult(pot.eligiblePlayerIds.last, pot.id, wins: false);
      game.newHand();
      expect(game.phase, GamePhase.preflop);
    });

    test(
      'conserve les jetons du side pot si tous ses contributeurs quittent avant le showdown',
      () {
        final game = GameService(
          tableId: 'SIDE_DROP',
          tableMode: TableMode.cardsAndChips,
          startingStack: 100,
          smallBlindAmount: 5,
          bigBlindAmount: 10,
          random: Random(2),
        );
        final initialStacks = <int>[50, 50, 100, 100];
        for (var index = 0; index < initialStacks.length; index += 1) {
          game.addPlayer(
            id: 'p$index',
            sessionToken: 't$index',
            name: 'Joueur $index',
            isHost: index == 0,
          );
          game.players[index].stack = initialStacks[index];
        }

        game.startGame();

        expect(game.dealerPlayerId, 'p1');
        expect(game.smallBlindPlayerId, 'p2');
        expect(game.bigBlindPlayerId, 'p3');
        expect(game.actingPlayerId, 'p0');

        game.performBetAction('p0', BettingAction.allIn);
        game.performBetAction('p1', BettingAction.allIn);
        game.performBetAction('p2', BettingAction.allIn);
        game.performBetAction('p3', BettingAction.call);

        expect(game.bettingRoundComplete, isTrue);
        expect(game.potAmount, 300);

        game.revealFlop();
        game.revealTurn();
        game.revealRiver();

        game.markDisconnected('p2');
        game.removeDisconnectedPlayer('p2');
        game.markDisconnected('p3');
        game.removeDisconnectedPlayer('p3');

        game.finishHand();

        expect(game.phase, GamePhase.showdown);
        expect(game.pendingPots, isEmpty);
        expect(game.potAmount, 0);
        expect(game.players.fold(0, (sum, player) => sum + player.stack), 300);
        expect(
          game.lastPayouts.fold(0, (sum, payout) => sum + payout.amount),
          300,
        );
        expect(game.players[0].stack + game.players[1].stack, 300);
        expect(game.players[2].stack, 0);
        expect(game.players[3].stack, 0);
      },
    );

    test(
      'reporte un palier sans joueur éligible vers le pot inférieur le plus élevé',
      () {
        final game = makeGame(5, stack: 200, tableMode: TableMode.chipsOnly);
        game.players[0].stack = 50;
        game.players[1].stack = 100;
        game.players[2].stack = 100;
        game.players[3].stack = 200;
        game.players[4].stack = 200;
        game.startGame();

        var guard = 0;
        while (!game.bettingRoundComplete) {
          if (guard++ > 30) fail('Le tour all-in ne se termine pas');
          final actorId = game.actingPlayerId!;
          final actions = game.allowedActionsFor(actorId);
          game.performBetAction(
            actorId,
            actions.contains(BettingAction.allIn)
                ? BettingAction.allIn
                : actions.contains(BettingAction.call)
                ? BettingAction.call
                : BettingAction.check,
          );
        }

        expect(game.potAmount, 650);

        game.revealFlop();
        game.revealTurn();
        game.revealRiver();

        game.markDisconnected('p3');
        game.removeDisconnectedPlayer('p3');
        game.markDisconnected('p4');
        game.removeDisconnectedPlayer('p4');

        game.finishHand();

        expect(game.pendingPots.map((pot) => pot.amount), <int>[250, 400]);
        expect(
          game.pendingPots.first.eligiblePlayerIds,
          unorderedEquals(<String>['p0', 'p1', 'p2']),
        );
        expect(
          game.pendingPots.last.eligiblePlayerIds,
          unorderedEquals(<String>['p1', 'p2']),
        );
        expect(game.potAmount, 650);

        final mainPot = game.pendingPots.first;
        final sidePot = game.pendingPots.last;
        game.declarePotResult('p0', mainPot.id, wins: true);
        game.declarePotResult('p1', mainPot.id, wins: false);
        game.declarePotResult('p2', mainPot.id, wins: false);
        game.declarePotResult('p1', sidePot.id, wins: true);
        game.declarePotResult('p2', sidePot.id, wins: false);

        expect(game.players[0].stack, 250);
        expect(game.players[1].stack, 400);
        expect(game.players.fold(0, (sum, player) => sum + player.stack), 650);
        expect(game.potAmount, 0);
      },
    );
  });
}
