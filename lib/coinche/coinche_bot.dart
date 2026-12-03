import 'dart:math';

import '../models/playing_card.dart';
import 'coinche_game.dart';
import 'coinche_rules.dart';

void playCoincheBotTurn(CoincheGame game) {
  final hand = game.hand(game.turn);
  if (game.phase == CoinchePhase.playing) {
    game.play(_chooseCard(game));
    return;
  }
  if (game.phase != CoinchePhase.auction) return;
  final contract = game.contract;
  final strengths = {
    for (final mode in game.modes) mode: _handStrength(hand, mode),
  };
  final best = game.modes.reduce(
    (a, b) => strengths[a]! >= strengths[b]! ? a : b,
  );
  if (game.canSurcoinche && strengths[contract!.mode]! >= contract.bonus + 35) {
    game.surcoinche();
  } else if (game.canCoinche &&
      contract!.points != null &&
      strengths[contract.mode]! >= max(95, 190 - contract.points!)) {
    game.coinche();
  } else if (game.canBid &&
      (contract == null || coincheTeam(game.turn) != contract.team) &&
      strengths[best]! >= game.minimumBid) {
    game.bid(best, game.minimumBid);
  } else {
    game.pass();
  }
}

int _handStrength(List<PlayingCard> hand, CoincheMode mode) {
  var estimate = 22;
  for (final card in hand) {
    if (mode.isTrump(card)) {
      estimate += mode.points(card) + (mode == CoincheMode.allTrump ? 3 : 5);
    } else if (card.rank == CardRank.ace) {
      estimate += mode.points(card);
    } else if (card.rank == CardRank.ten) {
      estimate += 3;
    }
  }
  estimate += coincheAnnouncements(
    hand,
    mode,
  ).fold(0, (sum, entry) => sum + entry.points);
  return estimate;
}

PlayingCard _chooseCard(CoincheGame game) {
  final legal = game.legalCards;
  if (legal.length == 1) return legal.single;
  final mode = game.contract!.mode;
  final trick = game.trick;
  final team = coincheTeam(game.turn);
  int cost(PlayingCard card) =>
      mode.points(card) +
      mode.strength(card) +
      (mode.suit != null && mode.isTrump(card) ? 18 : 0);
  PlayingCard lowest(Iterable<PlayingCard> cards) =>
      cards.reduce((a, b) => cost(a) <= cost(b) ? a : b);
  if (trick.isEmpty) {
    final highLead = legal.where(
      (card) =>
          mode.strength(card) == 7 &&
          (!mode.isTrump(card) ||
              mode.suit == null ||
              game.contract!.team == team),
    );
    return highLead.isNotEmpty ? highLead.first : lowest(legal);
  }
  final winner = winningPlay(trick, mode);
  if (coincheTeam(winner.seat) == team) {
    final discardable = legal.where(
      (card) => mode.suit == null || !mode.isTrump(card),
    );
    if (discardable.isNotEmpty && trick.length == 3) {
      return discardable.reduce(
        (a, b) => mode.points(a) >= mode.points(b) ? a : b,
      );
    }
    return lowest(legal);
  }
  final winners = legal.where(
    (card) =>
        winningPlay([...trick, (seat: game.turn, card: card)], mode).seat ==
        game.turn,
  );
  return winners.isNotEmpty ? lowest(winners) : lowest(legal);
}
