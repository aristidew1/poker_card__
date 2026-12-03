import '../models/playing_card.dart';

int coincheTeam(int seat) => seat % 2;

const maximumCoincheBid = 650;

const coincheRanks = [
  CardRank.seven,
  CardRank.eight,
  CardRank.nine,
  CardRank.ten,
  CardRank.jack,
  CardRank.queen,
  CardRank.king,
  CardRank.ace,
];

const _plainOrder = [
  CardRank.seven,
  CardRank.eight,
  CardRank.nine,
  CardRank.jack,
  CardRank.queen,
  CardRank.king,
  CardRank.ten,
  CardRank.ace,
];
const _trumpOrder = [
  CardRank.seven,
  CardRank.eight,
  CardRank.queen,
  CardRank.king,
  CardRank.ten,
  CardRank.ace,
  CardRank.nine,
  CardRank.jack,
];
const _plainPoints = [0, 0, 0, 2, 3, 4, 10, 11];
const _trumpPoints = [0, 0, 3, 4, 10, 11, 14, 20];
const _allTrumpPoints = [0, 0, 2, 3, 5, 6, 9, 13];

List<PlayingCard> coincheDeck() => [
  for (final suit in CardSuit.values)
    for (final rank in coincheRanks) PlayingCard(rank: rank, suit: suit),
];

enum CoincheMode {
  spades('Pique', CardSuit.spades),
  hearts('Cœur', CardSuit.hearts),
  diamonds('Carreau', CardSuit.diamonds),
  clubs('Trèfle', CardSuit.clubs),
  noTrump('Sans Atout'),
  allTrump('Tout Atout');

  const CoincheMode(this.label, [this.suit]);

  final String label;
  final CardSuit? suit;
  String get display => suit == null ? label : '${suit!.symbol} $label';

  bool isTrump(PlayingCard card) => this == allTrump || suit == card.suit;

  int strength(PlayingCard card) =>
      (isTrump(card) ? _trumpOrder : _plainOrder).indexOf(card.rank!);

  int points(PlayingCard card) {
    final order = strength(card);
    if (this == allTrump) return _allTrumpPoints[order];
    if (this == noTrump && card.rank == CardRank.ace) return 19;
    return isTrump(card) ? _trumpPoints[order] : _plainPoints[order];
  }
}

typedef CoinchePlay = ({int seat, PlayingCard card});

CoinchePlay winningPlay(List<CoinchePlay> trick, CoincheMode mode) {
  final led = trick.first.card.suit;
  int value(PlayingCard card) {
    if (mode.suit == card.suit) return 16 + mode.strength(card);
    return card.suit == led ? mode.strength(card) : -1;
  }

  return trick.reduce(
    (winner, play) => value(play.card) > value(winner.card) ? play : winner,
  );
}

List<PlayingCard> legalCoincheCards({
  required List<PlayingCard> hand,
  required List<CoinchePlay> trick,
  required CoincheMode mode,
  required int seat,
}) {
  if (trick.isEmpty) return hand;
  final led = trick.first.card.suit;
  final following = hand.where((card) => card.suit == led).toList();
  final winner = winningPlay(trick, mode);
  List<PlayingCard> aboveWinner(List<PlayingCard> cards) => cards
      .where((card) => mode.strength(card) > mode.strength(winner.card))
      .toList();

  if (following.isNotEmpty) {
    if (mode.isTrump(trick.first.card)) {
      final higher = aboveWinner(following);
      if (higher.isNotEmpty) return higher;
    }
    return following;
  }

  if (mode.suit == null) return hand;
  final trumps = hand.where(mode.isTrump).toList();
  if (trumps.isEmpty) return hand;
  if (coincheTeam(winner.seat) == coincheTeam(seat)) {
    if (!mode.isTrump(winner.card) || trumps.length == hand.length) return hand;
    final higher = aboveWinner(trumps);
    if (higher.isEmpty) return hand;
    return hand
        .where((card) => !mode.isTrump(card) || higher.contains(card))
        .toList();
  }
  if (!mode.isTrump(winner.card)) return trumps;
  final higher = aboveWinner(trumps);
  return higher.isNotEmpty ? higher : hand;
}

class CoincheAnnouncement {
  const CoincheAnnouncement._(
    this.cards,
    this.points,
    this.square,
    this.height,
  );

  final List<PlayingCard> cards;
  final int points;
  final bool square;
  final int height;

  String get label => square
      ? 'Carré'
      : switch (points) {
          100 => 'Cent',
          50 => 'Cinquante',
          _ => 'Tierce',
        };

  int priority(CoincheMode mode) {
    final suitedTrump = !square && cards.first.suit == mode.suit;
    return (square ? 10000 : 0) +
        points * 100 +
        height * 2 +
        (suitedTrump ? 1 : 0);
  }
}

List<CoincheAnnouncement> coincheAnnouncements(
  List<PlayingCard> hand,
  CoincheMode mode,
) {
  final candidates = <CoincheAnnouncement>[];
  for (final rank in coincheRanks.skip(2)) {
    final cards = hand.where((card) => card.rank == rank).toList();
    if (cards.length != 4) continue;
    final points = mode == CoincheMode.noTrump
        ? switch (rank) {
            CardRank.ace => 200,
            CardRank.ten => 150,
            _ => 100,
          }
        : switch (rank) {
            CardRank.jack => 200,
            CardRank.nine => 150,
            _ => 100,
          };
    candidates.add(CoincheAnnouncement._(cards, points, true, rank.index));
  }
  for (final suit in CardSuit.values) {
    final cards = {
      for (final card in hand.where((c) => c.suit == suit)) card.rank: card,
    };
    for (var start = 0; start < coincheRanks.length; start++) {
      final run = <PlayingCard>[];
      for (final rank in coincheRanks.skip(start).take(5)) {
        final card = cards[rank];
        if (card == null) break;
        run.add(card);
        if (run.length >= 3) {
          final points = [20, 50, 100][run.length - 3];
          candidates.add(
            CoincheAnnouncement._(
              List.unmodifiable(run),
              points,
              false,
              rank.index,
            ),
          );
        }
      }
    }
  }
  candidates.sort((a, b) => b.priority(mode).compareTo(a.priority(mode)));
  if (candidates.isEmpty) return const [];
  // Preserve the strongest announcement, then maximize the total of disjoint combinations.
  final strongest = candidates.first.priority(mode);
  var best = <CoincheAnnouncement>[];
  var bestPoints = 0;
  void choose(
    int start,
    Set<PlayingCard> used,
    List<CoincheAnnouncement> selected,
    int points,
  ) {
    if (selected.isNotEmpty &&
        selected.first.priority(mode) == strongest &&
        points > bestPoints) {
      best = selected;
      bestPoints = points;
    }
    for (var i = start; i < candidates.length; i++) {
      final candidate = candidates[i];
      if (selected.isEmpty && candidate.priority(mode) < strongest) break;
      if (candidate.cards.any(used.contains)) continue;
      choose(
        i + 1,
        {...used, ...candidate.cards},
        [...selected, candidate],
        points + candidate.points,
      );
    }
  }

  choose(0, {}, [], 0);
  return best;
}

int? winningAnnouncements(
  List<List<CoincheAnnouncement>> declarations,
  CoincheMode mode,
) {
  final best = [0, 0];
  for (var seat = 0; seat < declarations.length; seat++) {
    for (final entry in declarations[seat]) {
      final team = coincheTeam(seat);
      final priority = entry.priority(mode);
      if (priority > best[team]) best[team] = priority;
    }
  }
  if (best[0] == best[1]) return null;
  return best[0] > best[1] ? 0 : 1;
}

class CoincheContract {
  const CoincheContract({required this.seat, required this.mode, this.points});

  final int seat;
  final CoincheMode mode;
  final int? points;
  int get team => coincheTeam(seat);
  bool get capot => points == null;
  int get bonus => points ?? 250;
  String get label => '${points ?? 'Capot'} ${mode.display}';
}

class CoincheResult {
  const CoincheResult({
    required this.made,
    required this.trickPoints,
    required this.announcements,
    required this.belotes,
    required this.scored,
    required this.capotTeam,
  });

  final bool made;
  final List<int> trickPoints;
  final List<int> announcements;
  final List<int> belotes;
  final List<int> scored;
  final int? capotTeam;
}

CoincheResult scoreCoincheDeal({
  required CoincheContract contract,
  required int multiplier,
  required List<int> tricks,
  required List<int> cardPoints,
  required int lastTrickTeam,
  required List<int> announcements,
  required List<int> belotes,
}) {
  final taking = contract.team;
  final defense = 1 - taking;
  final capotTeam = tricks[lastTrickTeam] == 8 ? lastTrickTeam : null;
  final trickPoints = [...cardPoints];
  trickPoints[lastTrickTeam] += capotTeam == null ? 10 : 100;
  final totals = List.generate(
    2,
    (i) => trickPoints[i] + announcements[i] + belotes[i],
  );
  final made =
      (contract.capot
          ? tricks[taking] == 8
          : totals[taking] >= contract.points!) &&
      totals[taking] > totals[defense];
  final scored = [...totals];
  if (!made) {
    scored[taking] = belotes[taking];
    scored[defense] =
        (160 +
            announcements[0] +
            announcements[1] +
            belotes[defense] +
            contract.bonus) *
        multiplier;
  } else if (multiplier > 1) {
    scored[taking] =
        ((capotTeam == taking ? 250 : 160) +
            announcements[0] +
            announcements[1] +
            belotes[taking] +
            contract.bonus) *
        multiplier;
    scored[defense] = belotes[defense];
  } else {
    scored[taking] += contract.bonus;
    if (capotTeam == taking) {
      scored[taking] += announcements[defense];
      scored[defense] -= announcements[defense];
    }
  }
  return CoincheResult(
    made: made,
    trickPoints: trickPoints,
    announcements: List.unmodifiable(announcements),
    belotes: List.unmodifiable(belotes),
    scored: [for (final points in scored) (points + 5) ~/ 10 * 10],
    capotTeam: capotTeam,
  );
}
