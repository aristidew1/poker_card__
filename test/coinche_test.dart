import 'dart:math';

import 'package:flutter_test/flutter_test.dart';
import 'package:poker_card/coinche/coinche_bot.dart';
import 'package:poker_card/coinche/coinche_game.dart';
import 'package:poker_card/coinche/coinche_rules.dart';
import 'package:poker_card/models/playing_card.dart';

PlayingCard card(CardRank rank, CardSuit suit) =>
    PlayingCard(rank: rank, suit: suit);

void main() {
  const hearts = CoincheMode.hearts;
  const aceOfSpades = PlayingCard(rank: CardRank.ace, suit: CardSuit.spades);
  const sevenOfSpades = PlayingCard(
    rank: CardRank.seven,
    suit: CardSuit.spades,
  );
  const jackOfHearts = PlayingCard(rank: CardRank.jack, suit: CardSuit.hearts);
  const nineOfHearts = PlayingCard(rank: CardRank.nine, suit: CardSuit.hearts);
  const sevenOfHearts = PlayingCard(
    rank: CardRank.seven,
    suit: CardSuit.hearts,
  );
  const tenOfClubs = PlayingCard(rank: CardRank.ten, suit: CardSuit.clubs);

  test('on fournit, on coupe et on surcoupe selon le maître du pli', () {
    final lead = [(seat: 1, card: aceOfSpades)];
    final cut = [...lead, (seat: 2, card: nineOfHearts)];
    List<PlayingCard> legal(
      List<PlayingCard> hand,
      List<CoinchePlay> trick,
      int seat,
    ) => legalCoincheCards(hand: hand, trick: trick, mode: hearts, seat: seat);

    expect(legal([sevenOfSpades, jackOfHearts], lead, 2), [sevenOfSpades]);
    expect(legal([tenOfClubs, sevenOfHearts], lead, 2), [sevenOfHearts]);
    expect(legal([tenOfClubs, sevenOfHearts], lead, 3), [
      tenOfClubs,
      sevenOfHearts,
    ]);
    expect(legal([tenOfClubs, sevenOfHearts, jackOfHearts], cut, 3), [
      jackOfHearts,
    ]);
    expect(legal([tenOfClubs, sevenOfHearts], cut, 3), [
      tenOfClubs,
      sevenOfHearts,
    ]);
    expect(legal([tenOfClubs, sevenOfHearts, jackOfHearts], cut, 0), [
      tenOfClubs,
      jackOfHearts,
    ]);
    expect(legal([sevenOfHearts, jackOfHearts], cut, 0), [
      sevenOfHearts,
      jackOfHearts,
    ]);
    expect(
      legal([sevenOfHearts, jackOfHearts], [(seat: 2, card: nineOfHearts)], 0),
      [jackOfHearts],
    );
  });

  test(
    'les variantes ne coupent pas et leur paquet vaut 152 avant le dernier pli',
    () {
      final deck = coincheDeck();
      expect(deck.toSet(), hasLength(32));
      for (final mode in CoincheMode.values) {
        expect(deck.fold(0, (total, card) => total + mode.points(card)), 152);
      }
      final lead = [(seat: 0, card: sevenOfSpades)];
      expect(
        legalCoincheCards(
          hand: [jackOfHearts, tenOfClubs],
          trick: lead,
          mode: CoincheMode.allTrump,
          seat: 1,
        ),
        [jackOfHearts, tenOfClubs],
      );
      expect(
        winningPlay([
          ...lead,
          (seat: 1, card: jackOfHearts),
        ], CoincheMode.allTrump).seat,
        0,
      );
      final hand = [sevenOfSpades, aceOfSpades, jackOfHearts];
      expect(
        legalCoincheCards(
          hand: hand,
          trick: [(seat: 0, card: card(CardRank.ten, CardSuit.spades))],
          mode: CoincheMode.allTrump,
          seat: 1,
        ),
        [aceOfSpades],
      );
      expect(CoincheMode.noTrump.points(aceOfSpades), 19);
    },
  );

  test(
    'une égalité des meilleures annonces annule les annonces des deux camps',
    () {
      List<CoincheAnnouncement> tierce(CardSuit suit) => coincheAnnouncements([
        for (final rank in [CardRank.queen, CardRank.king, CardRank.ace])
          card(rank, suit),
      ], hearts);
      expect(
        winningAnnouncements([
          tierce(CardSuit.spades),
          tierce(CardSuit.clubs),
          [],
          [],
        ], hearts),
        isNull,
      );
      expect(
        winningAnnouncements([
          tierce(CardSuit.spades),
          tierce(CardSuit.hearts),
          [],
          [],
        ], hearts),
        1,
      );
      final run = coincheAnnouncements([
        for (final rank in coincheRanks) card(rank, CardSuit.spades),
      ], hearts);
      expect(run.map((entry) => entry.points), [100, 20]);
      expect(run.expand((entry) => entry.cards).toSet(), hasLength(8));
      final aces = CardSuit.values
          .map((suit) => card(CardRank.ace, suit))
          .toList();
      expect(
        coincheAnnouncements(aces, CoincheMode.noTrump).single.points,
        200,
      );
    },
  );

  test('un tour sans preneur change le donneur sans marquer', () {
    final game = CoincheGame(target: 1000, random: Random(4));
    final first = game.turn;
    final dealer = game.dealer;
    for (var i = 0; i < 4; i++) {
      expect(game.turn, (first + i) % 4);
      game.pass();
    }
    expect(game.phase, CoinchePhase.dealComplete);
    expect(game.result, isNull);
    expect(game.scores, [0, 0]);
    game.nextDeal();
    expect(game.dealer, (dealer + 1) % 4);
    expect(game.dealNumber, 2);
    expect(
      [for (var seat = 0; seat < 4; seat++) game.cardCount(seat)],
      [8, 8, 8, 8],
    );
  });

  test('les enchères sont croissantes et la coinche ferme les surenchères', () {
    final game = CoincheGame(target: 1000, random: Random(7));
    final first = game.turn;
    expect(game.bid(hearts, 75), isFalse);
    expect(game.bid(hearts, 660), isFalse);
    expect(game.bid(CoincheMode.noTrump, 80), isFalse);
    expect(game.bid(hearts, 80), isTrue);
    expect(game.bid(hearts, 80), isFalse);
    game.coinche();
    expect(game.multiplier, 2);
    expect(game.bid(hearts, 90), isFalse);
    expect(game.canSurcoinche, isTrue);
    game.surcoinche();
    expect(game.multiplier, 4);
    expect(game.phase, CoinchePhase.playing);
    expect(game.turn, first);
  });

  test(
    'le contrat compare les points réels et conserve la belote à la chute',
    () {
      final result = scoreCoincheDeal(
        contract: const CoincheContract(seat: 0, mode: hearts, points: 90),
        multiplier: 2,
        tricks: [4, 4],
        cardPoints: [69, 83],
        lastTrickTeam: 1,
        announcements: [0, 0],
        belotes: [20, 0],
      );
      expect(result.made, isFalse);
      expect(result.trickPoints, [69, 93]);
      expect(result.scored, [20, 500]);
      final tied = scoreCoincheDeal(
        contract: const CoincheContract(seat: 0, mode: hearts, points: 80),
        multiplier: 1,
        tricks: [4, 4],
        cardPoints: [81, 71],
        lastTrickTeam: 1,
        announcements: [0, 0],
        belotes: [0, 0],
      );
      expect(tied.made, isFalse);
      expect(tied.scored, [0, 240]);
    },
  );

  test('le capot ramène la défense à sa belote et transfère ses annonces', () {
    final result = scoreCoincheDeal(
      contract: const CoincheContract(seat: 0, mode: hearts),
      multiplier: 4,
      tricks: [8, 0],
      cardPoints: [152, 0],
      lastTrickTeam: 0,
      announcements: [0, 20],
      belotes: [0, 20],
    );
    expect(result.made, isTrue);
    expect(result.trickPoints, [252, 0]);
    expect(result.scored, [2080, 20]);
  });

  test(
    'des parties complètes aux trois types de contrat consomment les 32 cartes',
    () {
      for (final mode in [hearts, CoincheMode.noTrump, CoincheMode.allTrump]) {
        final game = CoincheGame(
          target: 500,
          variants: true,
          random: Random(12),
        );
        for (var deal = 0; game.matchWinner == null && deal < 20; deal++) {
          final seen = <PlayingCard>{};
          expect(game.bid(mode, 80), isTrue);
          for (var i = 0; i < 3; i++) {
            game.pass();
          }
          while (game.phase != CoinchePhase.dealComplete) {
            if (game.phase == CoinchePhase.trickComplete) {
              expect(game.trick, hasLength(4));
              for (final play in game.trick) {
                expect(seen.add(play.card), isTrue);
              }
              game.collectTrick();
            } else {
              playCoincheBotTurn(game);
            }
          }
          expect(seen, hasLength(32));
          expect(game.tricks[0] + game.tricks[1], 8);
          expect(
            game.result!.trickPoints.reduce((a, b) => a + b),
            game.result!.capotTeam == null ? 162 : 252,
          );
          game.nextDeal();
        }
        expect(game.matchWinner, isNotNull);
      }
    },
  );
}
