import 'dart:convert';
import 'dart:math';

import 'package:flutter_test/flutter_test.dart';
import 'package:poker_card/models/game_state.dart';
import 'package:poker_card/services/game_service.dart';

void main() {
  GameService makeGame(int playerCount) {
    final game = GameService(tableId: 'TEST', random: Random(42));
    for (var index = 0; index < playerCount; index += 1) {
      game.addPlayer(
        id: 'player-$index',
        sessionToken: 'token-$index',
        name: 'Joueur $index',
        isHost: index == 0,
      );
    }
    return game;
  }

  void reachShowdown(GameService game) {
    game.revealFlop();
    game.revealTurn();
    game.revealRiver();
    game.finishHand();
  }

  test('refuse de démarrer avec le Host seul', () {
    final game = makeGame(1);

    expect(game.startGame, throwsA(isA<GameException>()));
    expect(game.phase, GamePhase.waiting);
  });

  test('refuse de compter un siège déconnecté au lancement', () {
    final game = makeGame(2)..markDisconnected('player-1');

    expect(game.startGame, throwsA(isA<GameException>()));
    expect(game.phase, GamePhase.waiting);
  });

  test('distribue exactement deux cartes par joueur sans doublon', () {
    final game = makeGame(10)..startGame();
    final privateCards = game.players
        .expand((player) => player.privateCards)
        .toList();

    for (final player in game.players) {
      expect(player.privateCards, hasLength(2));
    }
    expect(privateCards, hasLength(20));
    expect(privateCards.toSet(), hasLength(20));
    expect(game.deck.remaining, 32);
  });

  test('construit le board et brûle exactement trois cartes', () {
    final game = makeGame(4)..startGame();
    final privateCards = game.players
        .expand((player) => player.privateCards)
        .toSet();

    game.revealFlop();
    expect(game.phase, GamePhase.flop);
    expect(game.board, hasLength(3));

    game.revealTurn();
    expect(game.phase, GamePhase.turn);
    expect(game.board, hasLength(4));

    game.revealRiver();
    expect(game.phase, GamePhase.river);
    expect(game.board, hasLength(5));
    expect(game.burnCardCount, 3);
    expect(game.board.toSet().intersection(privateCards), isEmpty);
    expect(game.board.toSet(), hasLength(5));
  });

  test('le mode jetons seuls ne crée aucune carte numérique', () {
    final game = GameService(
      tableId: 'CHIP',
      tableMode: TableMode.chipsOnly,
      startingStack: 100,
      smallBlindAmount: 5,
      bigBlindAmount: 10,
      random: Random(8),
    );
    for (var index = 0; index < 2; index += 1) {
      game.addPlayer(
        id: 'chip-$index',
        sessionToken: 'token-$index',
        name: 'Jeton $index',
        isHost: index == 0,
      );
    }
    game.startGame();
    while (!game.bettingRoundComplete) {
      final actor = game.actingPlayerId!;
      final actions = game.allowedActionsFor(actor);
      game.performBetAction(
        actor,
        actions.contains(BettingAction.call)
            ? BettingAction.call
            : BettingAction.check,
      );
    }
    game.revealFlop();

    expect(game.players.expand((player) => player.privateCards), isEmpty);
    expect(game.board, isEmpty);
    expect(game.snapshotFor('chip-0').cardsEnabled, isFalse);
  });

  test('interdit les transitions répétées ou hors ordre', () {
    final game = makeGame(2)..startGame();

    expect(game.revealTurn, throwsA(isA<GameException>()));
    game.revealFlop();
    expect(game.revealFlop, throwsA(isA<GameException>()));
    expect(game.board, hasLength(3));
  });

  test('fait tourner le Dealer et revient au premier siège', () {
    final game = makeGame(4)..startGame();
    final seatIds = game.players.map((player) => player.id).toList();
    final initialIndex = seatIds.indexOf(game.dealerPlayerId!);

    for (var hand = 1; hand <= seatIds.length; hand += 1) {
      reachShowdown(game);
      game.newHand();
      expect(
        game.dealerPlayerId,
        seatIds[(initialIndex + hand) % seatIds.length],
      );
    }
  });

  test("l'état de A ne contient jamais les cartes privées de B", () {
    final game = makeGame(3)..startGame();
    final snapshotA = game.snapshotFor('player-0');
    final jsonA = snapshotA.toJson();

    expect(snapshotA.privateCards, game.players[0].privateCards);
    final publicPlayers = jsonA['players']! as List<Object?>;
    for (final rawPlayer in publicPlayers) {
      final player = rawPlayer! as Map<String, Object?>;
      expect(player.containsKey('privateCards'), isFalse);
      expect(player.containsKey('sessionToken'), isFalse);
      expect(player.containsKey('revealedCards'), isFalse);
    }

    final encoded = jsonEncode(jsonA);
    for (final card in game.players[1].privateCards) {
      expect(encoded.contains(jsonEncode(card.toJson())), isFalse);
    }
  });

  test('ne révèle que sur action volontaire puis révèle tout au showdown', () {
    final game = makeGame(3)..startGame();

    game.revealOwnCards('player-1', game.snapshotFor('player-1').handId!);
    expect(game.snapshotFor('player-0').players[1].revealedCards, hasLength(2));
    expect(game.snapshotFor('player-0').players[2].revealedCards, isEmpty);

    reachShowdown(game);
    game.revealAllCards();
    for (final player in game.snapshotFor('player-0').players) {
      expect(player.revealedCards, hasLength(2));
    }
  });

  test('restaure la même main après reconnexion authentifiée', () {
    final game = makeGame(2)..startGame();
    final before = List.of(game.players[1].privateCards);
    game.markDisconnected('player-1');

    expect(game.players[1].connected, isFalse);
    game.reconnect(id: 'player-1', sessionToken: 'token-1');

    expect(game.players[1].connected, isTrue);
    expect(game.snapshotFor('player-1').privateCards, before);
    expect(
      () => game.reconnect(id: 'player-1', sessionToken: 'mauvais-token'),
      throwsA(isA<GameException>()),
    );
  });

  test('refuse les pseudos vides et dupliqués', () {
    final game = makeGame(1);

    expect(
      () => game.addPlayer(id: 'empty', sessionToken: 'x', name: '  '),
      throwsA(isA<GameException>()),
    );
    expect(
      () =>
          game.addPlayer(id: 'duplicate', sessionToken: 'x', name: 'joueur 0'),
      throwsA(isA<GameException>()),
    );
  });

  group('Host uniquement croupier', () {
    test('ne compte pas comme joueur et ne reçoit aucune carte', () {
      final game = GameService(tableId: 'DEAL', random: Random(12));
      game.addPlayer(
        id: 'host',
        sessionToken: 'host-token',
        name: 'Croupier',
        isHost: true,
        isDealerOnly: true,
      );
      for (var index = 0; index < 2; index += 1) {
        game.addPlayer(
          id: 'p$index',
          sessionToken: 't$index',
          name: 'Joueur $index',
        );
      }

      game.startGame();

      expect(game.players.first.privateCards, isEmpty);
      expect(game.snapshotFor('host').privateCards, isEmpty);
      expect(
        game.players.skip(1).every((player) => player.privateCards.length == 2),
        isTrue,
      );
      expect(game.dealerPlayerId, isNot('host'));
      expect(game.cardPlayers, hasLength(2));
    });

    test('ne permet pas de lancer avec un croupier et un seul joueur', () {
      final game = GameService(tableId: 'DEAL');
      game.addPlayer(
        id: 'host',
        sessionToken: 'host-token',
        name: 'Croupier',
        isHost: true,
        isDealerOnly: true,
      );
      game.addPlayer(id: 'p1', sessionToken: 't1', name: 'Joueur');

      expect(game.startGame, throwsA(isA<GameException>()));
    });
  });

  group('Tarot français', () {
    GameService makeTarot(int playerCount) {
      final game = GameService(
        tableId: 'TARO',
        gameKind: GameKind.tarot,
        random: Random(99),
      );
      game.addPlayer(
        id: 'host',
        sessionToken: 'host-token',
        name: 'Croupier',
        isHost: true,
        isDealerOnly: true,
      );
      for (var index = 0; index < playerCount; index += 1) {
        game.addPlayer(
          id: 'tarot-$index',
          sessionToken: 'token-$index',
          name: 'Tarot $index',
        );
      }
      return game;
    }

    for (final configuration in <(int, int, int)>[
      (3, 24, 6),
      (4, 18, 6),
      (5, 15, 3),
    ]) {
      test(
        'distribue à ${configuration.$1} joueurs : ${configuration.$2} cartes et chien de ${configuration.$3}',
        () {
          final game = makeTarot(configuration.$1)..startGame();
          final dealt = game.cardPlayers
              .expand((player) => player.privateCards)
              .followedBy(game.kitty)
              .toList();

          expect(game.phase, GamePhase.tarotPlay);
          for (final player in game.cardPlayers) {
            expect(player.privateCards, hasLength(configuration.$2));
          }
          expect(game.kitty, hasLength(configuration.$3));
          expect(game.deck.remaining, 0);
          expect(dealt, hasLength(78));
          expect(dealt.toSet(), hasLength(78));
          expect(game.snapshotFor('tarot-0').kitty, isEmpty);

          game.revealKitty();
          expect(
            game.snapshotFor('tarot-0').kitty,
            hasLength(configuration.$3),
          );
        },
      );
    }

    test('respecte les limites de 3 à 5 joueurs', () {
      final tooFew = makeTarot(2);
      expect(tooFew.startGame, throwsA(isA<GameException>()));

      final full = makeTarot(5);
      expect(
        () => full.addPlayer(
          id: 'sixth',
          sessionToken: 'sixth-token',
          name: 'Sixième',
        ),
        throwsA(isA<GameException>()),
      );
    });

    test('termine la manche, tourne le donneur et redistribue', () {
      final game = makeTarot(4)..startGame();
      final seats = game.cardPlayers.map((player) => player.id).toList();
      final firstDealer = seats.indexOf(game.dealerPlayerId!);

      game.finishTarotRound();
      expect(game.phase, GamePhase.showdown);
      game.newHand();

      expect(game.phase, GamePhase.tarotPlay);
      expect(game.handNumber, 2);
      expect(game.dealerPlayerId, seats[(firstDealer + 1) % seats.length]);
      expect(game.players.first.privateCards, isEmpty);
    });

    test("n'envoie jamais les jeux privés des autres joueurs", () {
      final game = makeTarot(3)..startGame();
      final json = game.snapshotFor('tarot-0').toJson();
      final publicPlayers = json['players']! as List<Object?>;

      for (final rawPlayer in publicPlayers) {
        final player = rawPlayer! as Map<String, Object?>;
        expect(player.containsKey('privateCards'), isFalse);
      }
      final encoded = jsonEncode(json);
      for (final card in game.cardPlayers[1].privateCards) {
        expect(encoded.contains(jsonEncode(card.toJson())), isFalse);
      }
    });
  });
}
