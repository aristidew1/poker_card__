import 'dart:math';

import 'package:flutter_test/flutter_test.dart';
import 'package:poker_card/models/game_state.dart';
import 'package:poker_card/services/game_service.dart';

void main() {
  GameService makeGame(
    int playerCount, {
    int stack = 1000,
    TableMode tableMode = TableMode.cardsAndChips,
    int seed = 18,
  }) {
    final game = GameService(
      tableId: 'BETS',
      tableMode: tableMode,
      startingStack: stack,
      smallBlindAmount: 5,
      bigBlindAmount: 10,
      random: Random(seed),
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

  void finishHandPassively(GameService game) {
    for (final reveal in [game.revealFlop, game.revealTurn, game.revealRiver]) {
      reveal();
      completeRoundPassively(game);
    }
    game.finishHand();
  }

  group('Tapis initial', () {
    const maximum = 450_359_962_737_049;

    test(
      'refuse un tapis initial supérieur à la borne dans les deux modes',
      () {
        for (final mode in [TableMode.chipsOnly, TableMode.cardsAndChips]) {
          expect(
            () => makeGame(2, stack: maximum + 1, tableMode: mode),
            throwsArgumentError,
            reason: mode.name,
          );
        }
      },
    );

    test('règle intégralement le pot avec dix tapis initiaux maximaux', () {
      final game = makeGame(10, stack: maximum, tableMode: TableMode.chipsOnly)
        ..startGame();
      final winnerId = game.actingPlayerId!;
      game.performBetAction(winnerId, BettingAction.allIn);

      final response = game.snapshotFor(game.actingPlayerId!);
      expect(response.callAmount, maximum);
      expect(response.minRaiseTo, isNull);
      expect(response.allowedActions, isNot(contains(BettingAction.raise)));
      completeRoundPassively(game);

      const total = 4_503_599_627_370_490;
      expect(game.potAmount, total);
      finishHandPassively(game);
      final pot = game.pendingPots.single;
      expect(pot.amount, total);
      for (final playerId in pot.eligiblePlayerIds) {
        game.declarePotResult(playerId, pot.id, wins: playerId == winnerId);
      }

      expect(game.potAmount, 0);
      expect(game.lastPayouts.single.amount, total);
      expect(
        game.players.firstWhere((player) => player.id == winnerId).stack,
        total,
      );
    });
  });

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

    test('la petite blind couvre une grosse blind à tapis pour 3', () {
      final game = makeGame(2, stack: 197);
      final bigBlind = game.players[1]..stack = 3;
      game.startGame();

      expect(game.bigBlindPlayerId, bigBlind.id);
      expect(bigBlind.allIn, isTrue);
      expect(game.currentBet, 5);
      expect(game.potAmount, 8);
      expect(game.bettingRoundComplete, isTrue);
      expect(game.actingPlayerId, isNull);
      final snapshot = game.snapshotFor(game.smallBlindPlayerId!);
      expect(snapshot.callAmount, 0);
      expect(snapshot.allowedActions, isEmpty);

      game.revealFlop();
      expect(game.phase, GamePhase.flop);
    });

    test('la grosse blind couvre une petite blind à tapis pour 5', () {
      final game = makeGame(2, stack: 195);
      final smallBlind = game.players[0]..stack = 5;
      game.startGame();

      expect(game.smallBlindPlayerId, smallBlind.id);
      expect(smallBlind.allIn, isTrue);
      expect(game.bettingRoundComplete, isTrue);
      expect(game.allowedActionsFor(game.bigBlindPlayerId!), isEmpty);

      game.revealFlop();
      expect(game.phase, GamePhase.flop);
    });

    test('autorise un tapis court pour suivre une grosse blind à tapis', () {
      final game = makeGame(2);
      final smallBlind = game.players[0]..stack = 7;
      final bigBlind = game.players[1]..stack = 9;
      game.startGame();

      expect(game.actingPlayerId, smallBlind.id);
      expect(game.bigBlindPlayerId, bigBlind.id);
      expect(game.currentBet, 9);
      final snapshot = game.snapshotFor(smallBlind.id);
      expect(snapshot.callAmount, 2);
      expect(snapshot.allowedActions, [
        BettingAction.fold,
        BettingAction.call,
        BettingAction.allIn,
      ]);

      game.performBetAction(smallBlind.id, BettingAction.allIn);
      expect(game.bettingRoundComplete, isTrue);
      expect(game.currentBet, 9);
      game.revealFlop();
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

    test(
      'donne le bouton à la grosse blind précédente au passage de 3 à 2 joueurs quand le dealer quitte',
      () {
        final game = makeGame(3)..startGame();
        final dealerId = game.dealerPlayerId!;
        final smallBlindId = game.smallBlindPlayerId!;
        final bigBlindId = game.bigBlindPlayerId!;
        expect(dealerId, isNot('p0'));

        completeRoundPassively(game);
        finishHandPassively(game);

        game.markDisconnected(dealerId);
        game.removeDisconnectedPlayer(dealerId);
        game.newHand();

        expect(game.dealerPlayerId, bigBlindId);
        expect(game.smallBlindPlayerId, bigBlindId);
        expect(game.bigBlindPlayerId, smallBlindId);
        expect(game.actingPlayerId, bigBlindId);

        game.performBetAction(bigBlindId, BettingAction.fold);
        game.newHand();

        expect(game.dealerPlayerId, smallBlindId);
        expect(game.smallBlindPlayerId, smallBlindId);
        expect(game.bigBlindPlayerId, bigBlindId);
      },
    );

    test(
      'donne le bouton à la grosse blind précédente au passage de 4 à 2 joueurs',
      () {
        final game = makeGame(4)..startGame();
        final prevSmallBlindId = game.smallBlindPlayerId!;
        final prevBigBlindId = game.bigBlindPlayerId!;

        completeRoundPassively(game);
        finishHandPassively(game);

        for (final player in game.players) {
          if (player.id != prevSmallBlindId && player.id != prevBigBlindId) {
            player.stack = 0;
          }
        }

        game.newHand();

        expect(game.dealerPlayerId, prevBigBlindId);
        expect(game.smallBlindPlayerId, prevBigBlindId);
        expect(game.bigBlindPlayerId, prevSmallBlindId);
      },
    );

    test(
      'conserve la rotation normale au passage de 3 à 2 joueurs si la grosse blind quitte',
      () {
        final game = GameService(
          tableId: 'HU_DROP_BB',
          tableMode: TableMode.cardsAndChips,
          startingStack: 1000,
          smallBlindAmount: 5,
          bigBlindAmount: 10,
          random: Random(18),
        );
        game.addPlayer(
          id: 'host',
          sessionToken: 'host-token',
          name: 'Croupier',
          isHost: true,
          isDealerOnly: true,
        );
        for (var index = 1; index <= 3; index += 1) {
          game.addPlayer(
            id: 'p$index',
            sessionToken: 't$index',
            name: 'Joueur $index',
          );
        }
        game.startGame();
        final prevDealerId = game.dealerPlayerId!;
        final prevSmallBlindId = game.smallBlindPlayerId!;
        final prevBigBlindId = game.bigBlindPlayerId!;

        completeRoundPassively(game);
        finishHandPassively(game);

        game.markDisconnected(prevBigBlindId);
        game.removeDisconnectedPlayer(prevBigBlindId);
        game.newHand();

        expect(game.dealerPlayerId, prevSmallBlindId);
        expect(game.smallBlindPlayerId, prevSmallBlindId);
        expect(game.bigBlindPlayerId, prevDealerId);
      },
    );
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

    test('limite la réponse du dernier joueur au plus gros tapis réel', () {
      final game = makeGame(3);
      final bigBlind = game.players[0]..stack = 7;
      final firstActor = game.players[1]..stack = 8;
      final smallBlind = game.players[2];
      game.startGame();

      expect(game.bigBlindPlayerId, bigBlind.id);
      expect(game.actingPlayerId, firstActor.id);
      expect(game.currentBet, 10);
      game.performBetAction(firstActor.id, BettingAction.call);

      expect(game.actingPlayerId, smallBlind.id);
      expect(game.currentBet, 8);
      final snapshot = game.snapshotFor(smallBlind.id);
      expect(snapshot.callAmount, 3);
      expect(snapshot.allowedActions, [BettingAction.fold, BettingAction.call]);
      expect(
        () => game.performBetAction(
          smallBlind.id,
          BettingAction.raise,
          raiseTo: 20,
        ),
        throwsA(isA<GameException>()),
      );
      expect(
        () => game.performBetAction(smallBlind.id, BettingAction.allIn),
        throwsA(isA<GameException>()),
      );

      game.performBetAction(smallBlind.id, BettingAction.call);
      expect(smallBlind.committedThisStreet, 8);
      expect(game.potAmount, 23);
      expect(game.bettingRoundComplete, isTrue);
      game.revealFlop();
    });

    test('clôt le tour après un fold si le tapis court est couvert', () {
      final game = makeGame(3);
      final bigBlind = game.players[0]..stack = 3;
      game.startGame();

      expect(game.bigBlindPlayerId, bigBlind.id);
      game.performBetAction(game.actingPlayerId!, BettingAction.fold);

      expect(game.bettingRoundComplete, isTrue);
      expect(game.actingPlayerId, isNull);
      expect(game.potAmount, 8);
      game.revealFlop();
    });

    test('limite la mise après la suppression d’un joueur hors tour', () {
      final game = makeGame(3);
      final bigBlind = game.players[0]..stack = 7;
      game.startGame();
      final actor = game.actingPlayerId!;
      final smallBlindId = game.smallBlindPlayerId!;

      expect(game.bigBlindPlayerId, bigBlind.id);
      expect(actor, isNot(smallBlindId));
      game.markDisconnected(smallBlindId);
      game.removeDisconnectedPlayer(smallBlindId);

      expect(game.actingPlayerId, actor);
      expect(game.currentBet, 7);
      expect(game.allowedActionsFor(actor), [
        BettingAction.fold,
        BettingAction.call,
      ]);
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

    test('deux tapis courts cumulant une relance pleine la rouvrent', () {
      final game = makeGame(4)..startGame();
      final firstActorId = game.actingPlayerId!;
      game.performBetAction(firstActorId, BettingAction.call);

      for (final allInTarget in [15, 20]) {
        final shortRaiser = game.players.firstWhere(
          (player) => player.id == game.actingPlayerId,
        );
        shortRaiser.stack = allInTarget - shortRaiser.committedThisStreet;
        game.performBetAction(shortRaiser.id, BettingAction.allIn);
      }
      expect(game.currentBet, 20);

      final lastActorId = game.actingPlayerId!;
      expect(lastActorId, isNot(firstActorId));
      game.performBetAction(lastActorId, BettingAction.call);

      expect(game.actingPlayerId, firstActorId);
      expect(
        game.allowedActionsFor(firstActorId),
        contains(BettingAction.raise),
      );
      game.performBetAction(firstActorId, BettingAction.raise, raiseTo: 30);
      expect(game.currentBet, 30);
      expect(game.actingPlayerId, lastActorId);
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

  group('Attribution des pots après un fold', () {
    test('la petite blind couchée contribue à un seul pot à valider', () {
      final game = makeGame(3, tableMode: TableMode.chipsOnly)..startGame();
      final dealer = game.dealerPlayerId!;
      final bigBlind = game.bigBlindPlayerId!;

      game.performBetAction(dealer, BettingAction.call);
      game.performBetAction(game.smallBlindPlayerId!, BettingAction.fold);
      game.performBetAction(bigBlind, BettingAction.check);
      finishHandPassively(game);

      expect(game.pendingPots, hasLength(1));
      final pot = game.pendingPots.single;
      expect(pot.amount, 25);
      expect(pot.eligiblePlayerIds, unorderedEquals([dealer, bigBlind]));

      game.declarePotResult(dealer, pot.id, wins: true);
      game.declarePotResult(bigBlind, pot.id, wins: false);
      expect(game.pendingPots, isEmpty);
      expect(game.lastPayouts.single.amount, 25);
    });

    test('partage 75 jetons à égalité entre trois joueurs', () {
      // Cette graine donne une quinte flush royale sur le tableau.
      final game = makeGame(5, seed: 999764)..startGame();
      final raiser = game.actingPlayerId!;

      game.performBetAction(raiser, BettingAction.raise, raiseTo: 20);
      final caller = game.actingPlayerId!;
      game.performBetAction(caller, BettingAction.call);
      final dealer = game.dealerPlayerId!;
      game.performBetAction(dealer, BettingAction.call);
      game.performBetAction(game.smallBlindPlayerId!, BettingAction.fold);
      game.performBetAction(game.bigBlindPlayerId!, BettingAction.fold);
      finishHandPassively(game);

      expect(
        game.board.map((card) => card.code),
        unorderedEquals(['10H', 'JH', 'QH', 'KH', 'AH']),
      );
      expect(
        {for (final payout in game.lastPayouts) payout.playerId: payout.amount},
        {raiser: 25, caller: 25, dealer: 25},
      );
    });
  });

  group('All-in et side pots', () {
    test('attribue automatiquement le side pot au seul joueur éligible', () {
      final game = makeGame(3, stack: 300, tableMode: TableMode.chipsOnly)
        ..startGame();
      final a = game.dealerPlayerId!;
      final b = game.smallBlindPlayerId!;
      final c = game.bigBlindPlayerId!;
      game.players.firstWhere((player) => player.id == a).stack = 50;

      game.performBetAction(a, BettingAction.allIn);
      game.performBetAction(b, BettingAction.raise, raiseTo: 150);
      game.performBetAction(c, BettingAction.call);

      game.revealFlop();
      game.performBetAction(b, BettingAction.raise, raiseTo: 100);
      game.performBetAction(c, BettingAction.fold);
      game.revealTurn();
      game.revealRiver();
      game.finishHand();

      expect(game.pendingPots, hasLength(1));
      final mainPot = game.pendingPots.single;
      expect(mainPot.label, 'POT PRINCIPAL');
      expect(mainPot.amount, 150);
      expect(mainPot.eligiblePlayerIds, unorderedEquals([a, b]));
      expect(game.potAmount, 150);

      final sidePayout = game.lastPayouts.single;
      expect(sidePayout.playerId, b);
      expect(sidePayout.amount, 200);
      expect(sidePayout.handLabel, 'Dernier joueur en jeu');
      // B récupère aussi sa mise de 100 non suivie au flop.
      expect(game.snapshotFor(b).playerById(b)!.stack, 350);

      game.declarePotResult(a, mainPot.id, wins: true);
      game.declarePotResult(b, mainPot.id, wins: false);

      expect(game.pendingPots, isEmpty);
      expect(game.potAmount, 0);
      expect(game.snapshotFor(a).playerById(a)!.stack, 150);
      expect(game.snapshotFor(b).playerById(b)!.stack, 350);
      expect(game.snapshotFor(c).playerById(c)!.stack, 150);
      game.newHand();
      expect(game.phase, GamePhase.preflop);
    });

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
      expect(mainPot.label, 'POT PRINCIPAL');
      expect(sidePot.label, 'SIDE POT');
      game.declarePotResult('p0', mainPot.id, wins: true);
      game.declarePotResult('p1', mainPot.id, wins: false);
      game.declarePotResult('p2', mainPot.id, wins: false);
      expect(game.pendingPots.single.label, 'SIDE POT');
      final wireSnapshot = GameSnapshot.fromJson(game.snapshotFor('p1').toJson());
      expect(wireSnapshot.pendingPots.single.label, 'SIDE POT');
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

    GameService reachChipsOnlyShowdown(int playerCount, {int stack = 1000}) {
      final game = makeGame(
        playerCount,
        stack: stack,
        tableMode: TableMode.chipsOnly,
      )..startGame();
      completeRoundPassively(game);
      game.revealFlop();
      completeRoundPassively(game);
      game.revealTurn();
      completeRoundPassively(game);
      game.revealRiver();
      completeRoundPassively(game);
      game.finishHand();
      return game;
    }

    test(
      'retire un joueur supprimé au showdown avant toute déclaration et débloque la main suivante',
      () {
        final game = reachChipsOnlyShowdown(3);

        game.markDisconnected('p2');
        game.removeDisconnectedPlayer('p2');

        expect(game.pendingPots, hasLength(1));
        final pot = game.pendingPots.single;
        expect(pot.eligiblePlayerIds, <String>['p0', 'p1']);

        game.declarePotResult('p0', pot.id, wins: true);
        game.declarePotResult('p1', pot.id, wins: false);

        expect(game.pendingPots, isEmpty);
        expect(game.potAmount, 0);
        expect(game.players[0].stack, 1020);
        expect(
          game.players.fold(0, (sum, player) => sum + player.stack),
          3000,
        );

        game.newHand();
        expect(game.phase, GamePhase.preflop);
      },
    );

    test(
      'règle immédiatement un pot en attente si la suppression complète les déclarations',
      () {
        final game = reachChipsOnlyShowdown(3);
        final pot = game.pendingPots.single;

        game.declarePotResult('p0', pot.id, wins: true);
        game.declarePotResult('p1', pot.id, wins: false);
        expect(game.pendingPots, hasLength(1));

        game.markDisconnected('p2');
        game.removeDisconnectedPlayer('p2');

        expect(game.pendingPots, isEmpty);
        expect(game.potAmount, 0);
        expect(game.players[0].stack, 1020);

        game.newHand();
        expect(game.phase, GamePhase.preflop);
      },
    );

    test(
      'réinitialise les déclarations sans erreur si les joueurs restants ont tous perdu',
      () {
        final game = reachChipsOnlyShowdown(3);
        final potId = game.pendingPots.single.id;

        game.declarePotResult('p0', potId, wins: false);
        game.declarePotResult('p1', potId, wins: false);

        game.markDisconnected('p2');
        game.removeDisconnectedPlayer('p2');

        expect(game.pendingPots, hasLength(1));
        final updatedPot = game.pendingPots.single;
        expect(updatedPot.eligiblePlayerIds, <String>['p0', 'p1']);
        expect(updatedPot.declarations, isEmpty);

        game.declarePotResult('p0', potId, wins: true);
        game.declarePotResult('p1', potId, wins: false);
        expect(game.pendingPots, isEmpty);
        expect(game.players[0].stack, 1020);
      },
    );

    test(
      'laisse les pots déjà attribués intacts et attribue le side pot restant au dernier survivant',
      () {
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
        game.revealTurn();
        game.revealRiver();
        game.finishHand();

        expect(game.pendingPots.map((pot) => pot.amount), <int>[150, 100]);
        final mainPot = game.pendingPots.first;
        game.declarePotResult('p0', mainPot.id, wins: true);
        game.declarePotResult('p1', mainPot.id, wins: false);
        game.declarePotResult('p2', mainPot.id, wins: false);
        expect(game.players[0].stack, 150);
        expect(game.pendingPots, hasLength(1));

        game.markDisconnected('p2');
        game.removeDisconnectedPlayer('p2');

        expect(game.players[0].stack, 150);
        expect(game.players[1].stack, 100);
        expect(game.players[2].stack, 100);
        expect(
          game.players.fold(0, (sum, player) => sum + player.stack),
          350,
        );
        expect(game.pendingPots, isEmpty);
        expect(game.potAmount, 0);

        game.newHand();
        expect(game.phase, GamePhase.preflop);
      },
    );

    test(
      'règle le side pot à la suppression tout en laissant le pot principal confirmable',
      () {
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
        game.revealTurn();
        game.revealRiver();
        game.finishHand();

        expect(game.pendingPots.map((pot) => pot.amount), <int>[150, 100]);

        game.markDisconnected('p2');
        game.removeDisconnectedPlayer('p2');

        expect(game.lastPayouts, hasLength(1));
        expect(game.lastPayouts.single.playerId, 'p1');
        expect(game.lastPayouts.single.amount, 100);
        expect(game.lastPayouts.single.handLabel, 'Dernier joueur en jeu');

        expect(game.pendingPots, hasLength(1));
        final mainPot = game.pendingPots.single;
        expect(mainPot.amount, 150);
        expect(mainPot.eligiblePlayerIds, <String>['p0', 'p1']);
        expect(game.potAmount, 150);
        expect(game.newHand, throwsA(isA<GameException>()));

        game.declarePotResult('p0', mainPot.id, wins: true);
        game.declarePotResult('p1', mainPot.id, wins: false);

        expect(game.pendingPots, isEmpty);
        expect(game.potAmount, 0);
        expect(game.players[0].stack, 150);
        expect(game.players[1].stack, 100);
        expect(game.players[2].stack, 100);
        expect(
          game.players.fold(0, (sum, player) => sum + player.stack),
          350,
        );
        expect(
          game.lastPayouts.map((p) => (p.playerId, p.amount)).toList(),
          <(String, int)>[('p1', 100), ('p0', 150)],
        );

        game.newHand();
        expect(game.phase, GamePhase.preflop);
      },
    );

    test(
      'ne modifie ni les stacks ni lastPayouts si un joueur est supprimé après règlement',
      () {
        final game = makeGame(2, tableMode: TableMode.cardsAndChips)
          ..startGame();
        completeRoundPassively(game);
        game.revealFlop();
        completeRoundPassively(game);
        game.revealTurn();
        completeRoundPassively(game);
        game.revealRiver();
        completeRoundPassively(game);
        game.finishHand();

        final stacksBefore = game.players.map((p) => p.stack).toList();
        final payoutsBefore = game.lastPayouts
            .map((p) => (p.playerId, p.amount, p.handLabel))
            .toList();

        game.markDisconnected('p1');
        game.removeDisconnectedPlayer('p1');

        expect(game.players.map((p) => p.stack).toList(), stacksBefore);
        expect(
          game.lastPayouts
              .map((p) => (p.playerId, p.amount, p.handLabel))
              .toList(),
          payoutsBefore,
        );
      },
    );
  });

  group('Changement de Dealer', () {
    test(
      'refuse changeDealer pendant la main à jetons puis l’autorise au showdown',
      () {
        final game = makeGame(3, tableMode: TableMode.cardsAndChips)
          ..startGame();
        final initialDealerId = game.dealerPlayerId!;
        final smallBlindId = game.smallBlindPlayerId!;
        final otherId = game.handPlayers
            .firstWhere((player) => player.id != initialDealerId)
            .id;
        final expectLocked = throwsA(
          isA<GameException>().having(
            (e) => e.message,
            'message',
            'Le Dealer pourra être corrigé à la fin de la main.',
          ),
        );

        expect(() => game.changeDealer(otherId), expectLocked);
        expect(game.dealerPlayerId, initialDealerId);

        completeRoundPassively(game);
        game.revealFlop();
        expect(game.phase, GamePhase.flop);
        expect(game.actingPlayerId, smallBlindId);
        expect(() => game.changeDealer(otherId), expectLocked);

        completeRoundPassively(game);
        game.revealTurn();
        expect(game.phase, GamePhase.turn);
        expect(() => game.changeDealer(otherId), expectLocked);

        completeRoundPassively(game);
        game.revealRiver();
        expect(game.phase, GamePhase.river);
        expect(() => game.changeDealer(otherId), expectLocked);

        completeRoundPassively(game);
        game.finishHand();
        expect(game.phase, GamePhase.showdown);
        expect(game.pendingPots, isEmpty);

        game.changeDealer(otherId);
        expect(game.dealerPlayerId, otherId);
      },
    );

    test(
      'en mode jetons seuls, attend le règlement des pots au showdown',
      () {
        final game = makeGame(3, tableMode: TableMode.chipsOnly)..startGame();
        final initialDealerId = game.dealerPlayerId!;
        final otherId = game.handPlayers
            .firstWhere((player) => player.id != initialDealerId)
            .id;
        final expectLocked = throwsA(
          isA<GameException>().having(
            (e) => e.message,
            'message',
            'Le Dealer pourra être corrigé à la fin de la main.',
          ),
        );

        expect(() => game.changeDealer(otherId), expectLocked);

        completeRoundPassively(game);
        finishHandPassively(game);
        expect(game.phase, GamePhase.showdown);
        expect(game.pendingPots, hasLength(1));

        expect(() => game.changeDealer(otherId), expectLocked);
        expect(game.dealerPlayerId, initialDealerId);

        final pot = game.pendingPots.single;
        game.declarePotResult(
          pot.eligiblePlayerIds.first,
          pot.id,
          wins: true,
        );
        for (final playerId in pot.eligiblePlayerIds.skip(1)) {
          game.declarePotResult(playerId, pot.id, wins: false);
        }
        expect(game.pendingPots, isEmpty);

        game.changeDealer(otherId);
        expect(game.dealerPlayerId, otherId);
      },
    );

    test('reste autorisé en pleine main en mode cartes uniquement', () {
      final game = makeGame(3, tableMode: TableMode.cardsOnly)..startGame();
      final initialDealerId = game.dealerPlayerId!;
      final otherId = game.handPlayers
          .firstWhere((player) => player.id != initialDealerId)
          .id;

      expect(game.phase, GamePhase.preflop);
      game.changeDealer(otherId);
      expect(game.dealerPlayerId, otherId);
    });
  });
}
