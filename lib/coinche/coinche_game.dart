import 'dart:math';

import '../models/playing_card.dart';
import 'coinche_rules.dart';

enum CoinchePhase { auction, playing, trickComplete, dealComplete }

class CoincheGame {
  CoincheGame({required this.target, this.variants = false, Random? random})
    : _random = random ?? Random() {
    dealer = _random.nextInt(4);
    _deal();
  }

  final int target;
  final bool variants;
  final Random _random;
  final _hands = List.generate(4, (_) => <PlayingCard>[]);
  final _scores = [0, 0];
  final _tricks = [0, 0];
  final _cardPoints = [0, 0];
  final _belotes = [0, 0];
  final _pendingWin = [false, false];
  final _beloteSuits = List.generate(4, (_) => <CardSuit>{});
  final _announcements = List.generate(4, (_) => <CoincheAnnouncement>[]);
  final _announcedBelotes = List.generate(4, (_) => <CardSuit>{});
  final _notices = <({int seat, String text})>[];
  final _auction = <({int seat, String text})>[];
  final _trick = <CoinchePlay>[];
  List<CoinchePlay> _lastTrick = const [];
  CoinchePhase phase = CoinchePhase.auction;
  CoincheContract? contract;
  CoincheResult? result;
  int multiplier = 1;
  int dealNumber = 0;
  late int dealer;
  late int turn;
  int trickWinner = 0;
  int? matchWinner;
  int? announcementTeam;
  int _passes = 0;
  bool _announcementsResolved = false;

  List<int> get scores => List.unmodifiable(_scores);
  List<int> get tricks => List.unmodifiable(_tricks);
  List<CoinchePlay> get trick => List.unmodifiable(_trick);
  List<CoinchePlay> get lastTrick => _lastTrick;
  List<({int seat, String text})> get auction => List.unmodifiable(_auction);
  List<({int seat, String text})> get notices => List.unmodifiable(_notices);
  List<PlayingCard> hand(int seat) => List.unmodifiable(_hands[seat]);
  int cardCount(int seat) => _hands[seat].length;
  List<CoincheMode> get modes =>
      variants ? CoincheMode.values : CoincheMode.values.take(4).toList();
  int get minimumBid => contract?.points == null ? 80 : contract!.points! + 10;
  int get completedTricks => _tricks[0] + _tricks[1];
  bool get canBid =>
      phase == CoinchePhase.auction &&
      multiplier == 1 &&
      contract?.capot != true;
  bool get canCoinche =>
      phase == CoinchePhase.auction &&
      multiplier == 1 &&
      contract != null &&
      coincheTeam(turn) != contract!.team;
  bool get canSurcoinche =>
      phase == CoinchePhase.auction &&
      multiplier == 2 &&
      coincheTeam(turn) == contract!.team;

  void _deal() {
    dealNumber++;
    phase = CoinchePhase.auction;
    turn = (dealer + 1) % 4;
    multiplier = 1;
    _passes = 0;
    contract = null;
    result = null;
    announcementTeam = null;
    _announcementsResolved = false;
    _trick.clear();
    _lastTrick = const [];
    _auction.clear();
    _notices.clear();
    _cardPoints.fillRange(0, 2, 0);
    _tricks.fillRange(0, 2, 0);
    _belotes.fillRange(0, 2, 0);
    final deck = coincheDeck()..shuffle(_random);
    final cut = 3 + _random.nextInt(deck.length - 5);
    final packet = [...deck.skip(cut), ...deck.take(cut)];
    for (var seat = 0; seat < 4; seat++) {
      _hands[seat].clear();
      _announcements[seat].clear();
      _beloteSuits[seat].clear();
      _announcedBelotes[seat].clear();
    }
    var offset = 0;
    for (final size in [3, 2, 3]) {
      for (var step = 0; step < 4; step++) {
        final seat = (turn + step) % 4;
        _hands[seat].addAll(packet.getRange(offset, offset + size));
        offset += size;
      }
    }
    for (final hand in _hands) {
      hand.sort((a, b) => a.sortOrder.compareTo(b.sortOrder));
    }
  }

  void nextDeal() {
    if (phase != CoinchePhase.dealComplete || matchWinner != null) return;
    dealer = (dealer + 1) % 4;
    _deal();
  }

  bool bid(CoincheMode mode, int? points) {
    if (!canBid || !modes.contains(mode)) return false;
    if (points != null &&
        (points < minimumBid ||
            points > maximumCoincheBid ||
            points % 10 != 0)) {
      return false;
    }
    contract = CoincheContract(seat: turn, mode: mode, points: points);
    _auction.add((seat: turn, text: contract!.label));
    _passes = 0;
    _nextTurn();
    return true;
  }

  void pass() {
    if (phase != CoinchePhase.auction) return;
    _auction.add((seat: turn, text: 'Passe'));
    _passes++;
    if (contract == null && _passes == 4) {
      phase = CoinchePhase.dealComplete;
    } else if (contract != null && _passes == 3) {
      _startPlay();
    } else {
      _nextTurn();
    }
  }

  void coinche() {
    if (!canCoinche) return;
    _auction.add((seat: turn, text: 'Coinche'));
    multiplier = 2;
    _passes = 0;
    _nextTurn();
  }

  void surcoinche() {
    if (!canSurcoinche) return;
    _auction.add((seat: turn, text: 'Surcoinche'));
    multiplier = 4;
    _startPlay();
  }

  void _nextTurn() => turn = (turn + 1) % 4;

  void _startPlay() {
    phase = CoinchePhase.playing;
    turn = (dealer + 1) % 4;
    final mode = contract!.mode;
    for (var seat = 0; seat < 4; seat++) {
      final hand = _hands[seat];
      _announcements[seat].addAll(coincheAnnouncements(hand, mode));
      for (final king in hand.where(
        (card) => card.rank == CardRank.king && mode.isTrump(card),
      )) {
        final suit = king.suit!;
        if (hand.contains(PlayingCard(rank: CardRank.queen, suit: suit))) {
          _beloteSuits[seat].add(suit);
        }
      }
    }
  }

  List<PlayingCard> get legalCards => phase == CoinchePhase.playing
      ? legalCoincheCards(
          hand: _hands[turn],
          trick: _trick,
          mode: contract!.mode,
          seat: turn,
        )
      : const [];

  bool play(PlayingCard card) {
    if (phase != CoinchePhase.playing || !legalCards.contains(card)) {
      return false;
    }
    if (completedTricks == 0) {
      for (final announcement in _announcements[turn]) {
        _notices.add((seat: turn, text: announcement.label));
      }
    }
    if (_beloteSuits[turn].contains(card.suit) &&
        (card.rank == CardRank.king || card.rank == CardRank.queen)) {
      if (_announcedBelotes[turn].add(card.suit!)) {
        _notices.add((seat: turn, text: 'Belote'));
      } else {
        _notices.add((seat: turn, text: 'Rebelote'));
        _belotes[coincheTeam(turn)] += 20;
      }
    }
    _hands[turn].remove(card);
    _trick.add((seat: turn, card: card));
    if (completedTricks == 1 && !_announcementsResolved) {
      _resolveAnnouncements();
    }
    if (_trick.length < 4) {
      _nextTurn();
      return true;
    }
    final mode = contract!.mode;
    trickWinner = winningPlay(_trick, mode).seat;
    final team = coincheTeam(trickWinner);
    _tricks[team]++;
    _cardPoints[team] += _trick.fold(
      0,
      (total, play) => total + mode.points(play.card),
    );
    phase = CoinchePhase.trickComplete;
    return true;
  }

  void _resolveAnnouncements() {
    _announcementsResolved = true;
    final team = announcementTeam = winningAnnouncements(
      _announcements,
      contract!.mode,
    );
    if (team == null) {
      if (_announcements.any((list) => list.isNotEmpty)) {
        _notices.add((seat: turn, text: 'Égalité des annonces'));
      }
      return;
    }
    for (var seat = team; seat < 4; seat += 2) {
      for (final entry in _announcements[seat]) {
        final cards = entry.cards.map(coincheCardLabel).join(' ');
        _notices.add((seat: seat, text: '${entry.label} · $cards'));
      }
    }
  }

  void collectTrick() {
    if (phase != CoinchePhase.trickComplete) return;
    _lastTrick = List.unmodifiable(_trick);
    _trick.clear();
    if (completedTricks == 8) {
      _finishDeal();
    } else {
      turn = trickWinner;
      phase = CoinchePhase.playing;
    }
  }

  void _finishDeal() {
    final announcements = [0, 0];
    if (announcementTeam case final team?) {
      for (var seat = team; seat < 4; seat += 2) {
        for (final entry in _announcements[seat]) {
          announcements[team] += entry.points;
        }
      }
    }
    final deal = result = scoreCoincheDeal(
      contract: contract!,
      multiplier: multiplier,
      tricks: _tricks,
      cardPoints: _cardPoints,
      lastTrickTeam: coincheTeam(trickWinner),
      announcements: announcements,
      belotes: _belotes,
    );
    for (var team = 0; team < 2; team++) {
      if (_tricks[team] > 0) _pendingWin[team] = false;
      final previouslyBelow = _scores[team] < target;
      _scores[team] += deal.scored[team];
      final lostContract = !deal.made && team == contract!.team;
      final wasCapot = deal.capotTeam == 1 - team;
      if (previouslyBelow &&
          _scores[team] >= target &&
          (lostContract || wasCapot) &&
          deal.scored[team] == deal.belotes[team]) {
        _pendingWin[team] = true;
      }
    }
    final contenders = [
      for (var team = 0; team < 2; team++)
        if (_scores[team] >= target && !_pendingWin[team]) team,
    ];
    if (contenders.length == 1) {
      matchWinner = contenders.single;
    } else if (contenders.length == 2 && _scores[0] != _scores[1]) {
      matchWinner = _scores[0] > _scores[1] ? 0 : 1;
    }
    phase = CoinchePhase.dealComplete;
  }
}

String coincheCardLabel(PlayingCard card) {
  final rank = switch (card.rank) {
    CardRank.jack => 'V',
    CardRank.queen => 'D',
    CardRank.king => 'R',
    _ => card.rank!.label,
  };
  return '$rank${card.suit!.symbol}';
}
