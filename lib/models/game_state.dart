import 'player.dart';
import 'playing_card.dart';

enum TableMode {
  cardsOnly,
  chipsOnly,
  cardsAndChips;

  String get wireName => switch (this) {
    cardsOnly => 'CARDS_ONLY',
    chipsOnly => 'CHIPS_ONLY',
    cardsAndChips => 'CARDS_AND_CHIPS',
  };

  String get displayName => switch (this) {
    cardsOnly => 'Cartes uniquement',
    chipsOnly => 'Jetons uniquement',
    cardsAndChips => 'Cartes + jetons',
  };

  bool get cardsEnabled => this != chipsOnly;
  bool get bettingEnabled => this != cardsOnly;

  static TableMode fromWire(Object? value) {
    if (value is! String) return TableMode.cardsOnly;
    return values.firstWhere(
      (mode) => mode.wireName == value,
      orElse: () => TableMode.cardsOnly,
    );
  }
}

enum GameKind {
  holdem,
  tarot;

  String get wireName => name.toUpperCase();
  String get displayName => switch (this) {
    holdem => "Texas Hold'em",
    tarot => 'Tarot français',
  };
  int get minPlayers => this == holdem ? 2 : 3;
  int get maxPlayers => this == holdem ? 10 : 5;

  static GameKind fromWire(Object? value) {
    if (value is! String) throw const FormatException('Type de jeu invalide');
    return values.firstWhere(
      (kind) => kind.wireName == value,
      orElse: () => throw const FormatException('Type de jeu inconnu'),
    );
  }
}

enum GamePhase {
  waiting,
  preflop,
  flop,
  turn,
  river,
  tarotPlay,
  showdown;

  String get wireName => name.toUpperCase();

  String get frenchLabel => switch (this) {
    waiting => 'EN ATTENTE',
    preflop => 'PRÉFLOP',
    flop => 'FLOP',
    turn => 'TURN',
    river => 'RIVER',
    tarotPlay => 'JEU',
    showdown => 'SHOWDOWN',
  };

  static GamePhase fromWire(Object? value) {
    if (value is! String) throw const FormatException('Phase invalide');
    return values.firstWhere(
      (phase) => phase.wireName == value,
      orElse: () => throw const FormatException('Phase inconnue'),
    );
  }
}

enum BettingAction {
  check,
  call,
  raise,
  fold,
  allIn;

  String get wireName => switch (this) {
    check => 'CHECK',
    call => 'CALL',
    raise => 'RAISE',
    fold => 'FOLD',
    allIn => 'ALL_IN',
  };

  static BettingAction fromWire(Object? value) {
    if (value is! String) throw const FormatException('Action invalide');
    return values.firstWhere(
      (action) => action.wireName == value,
      orElse: () => throw const FormatException('Action inconnue'),
    );
  }
}

class PendingPotView {
  const PendingPotView({
    required this.id,
    required this.amount,
    required this.eligiblePlayerIds,
    this.declarations = const <String, bool>{},
    this.label,
  });

  final int id;
  final int amount;
  final List<String> eligiblePlayerIds;
  final Map<String, bool> declarations;
  final String? label;

  Map<String, Object> toJson() => <String, Object>{
    'id': id,
    'amount': amount,
    'eligiblePlayerIds': eligiblePlayerIds,
    'declarations': declarations,
    'label': ?label,
  };

  factory PendingPotView.fromJson(Object? json) {
    if (json is! Map || json['eligiblePlayerIds'] is! List) {
      throw const FormatException('Pot invalide');
    }
    return PendingPotView(
      id: json['id'] as int,
      amount: json['amount'] as int,
      eligiblePlayerIds: (json['eligiblePlayerIds'] as List)
          .cast<String>()
          .toList(growable: false),
      declarations: json['declarations'] is Map
          ? (json['declarations'] as Map).map(
              (key, value) => MapEntry(key.toString(), value == true),
            )
          : const <String, bool>{},
      label: json['label'] is String ? json['label'] as String : null,
    );
  }
}

class PayoutView {
  const PayoutView({
    required this.playerId,
    required this.amount,
    this.handLabel,
  });

  final String playerId;
  final int amount;
  final String? handLabel;

  Map<String, Object?> toJson() => <String, Object?>{
    'playerId': playerId,
    'amount': amount,
    'handLabel': handLabel,
  };

  factory PayoutView.fromJson(Object? json) {
    if (json is! Map) throw const FormatException('Gain invalide');
    return PayoutView(
      playerId: json['playerId'] as String,
      amount: json['amount'] as int,
      handLabel: json['handLabel'] as String?,
    );
  }
}

class GameSnapshot {
  const GameSnapshot({
    required this.tableId,
    required this.gameKind,
    required this.phase,
    required this.board,
    required this.kitty,
    required this.players,
    required this.dealerPlayerId,
    required this.privateCards,
    required this.recipientPlayerId,
    required this.handId,
    required this.handNumber,
    required this.tableMode,
    required this.bettingEnabled,
    required this.startingStack,
    required this.smallBlindAmount,
    required this.bigBlindAmount,
    required this.smallBlindPlayerId,
    required this.bigBlindPlayerId,
    required this.potAmount,
    required this.currentBet,
    required this.minRaise,
    required this.actingPlayerId,
    required this.bettingRoundComplete,
    required this.pendingPots,
    required this.allowedActions,
    required this.callAmount,
    required this.minRaiseTo,
    required this.maxRaiseTo,
    required this.lastPayouts,
  });

  final String tableId;
  final GameKind gameKind;
  final GamePhase phase;
  final List<PlayingCard> board;
  final List<PlayingCard> kitty;
  final List<PlayerView> players;
  final String? dealerPlayerId;
  final List<PlayingCard> privateCards;
  final String recipientPlayerId;
  final int? handId;
  final int handNumber;
  final TableMode tableMode;
  final bool bettingEnabled;
  bool get cardsEnabled => tableMode.cardsEnabled;
  final int startingStack;
  final int smallBlindAmount;
  final int bigBlindAmount;
  final String? smallBlindPlayerId;
  final String? bigBlindPlayerId;
  final int potAmount;
  final int currentBet;
  final int minRaise;
  final String? actingPlayerId;
  final bool bettingRoundComplete;
  final List<PendingPotView> pendingPots;
  final List<BettingAction> allowedActions;
  final int callAmount;
  final int? minRaiseTo;
  final int maxRaiseTo;
  final List<PayoutView> lastPayouts;

  PlayerView? get dealer {
    for (final player in players) {
      if (player.id == dealerPlayerId) return player;
    }
    return null;
  }

  PlayerView? get recipient {
    for (final player in players) {
      if (player.id == recipientPlayerId) return player;
    }
    return null;
  }

  PlayerView? playerById(String? playerId) {
    if (playerId == null) return null;
    for (final player in players) {
      if (player.id == playerId) return player;
    }
    return null;
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'tableId': tableId,
    'gameKind': gameKind.wireName,
    'phase': phase.wireName,
    'board': board.map((card) => card.toJson()).toList(),
    'kitty': kitty.map((card) => card.toJson()).toList(),
    'players': players.map((player) => player.toJson()).toList(),
    'dealerPlayerId': dealerPlayerId,
    'privateCards': privateCards.map((card) => card.toJson()).toList(),
    'recipientPlayerId': recipientPlayerId,
    'handId': handId,
    'handNumber': handNumber,
    'tableMode': tableMode.wireName,
    'bettingEnabled': bettingEnabled,
    'startingStack': startingStack,
    'smallBlindAmount': smallBlindAmount,
    'bigBlindAmount': bigBlindAmount,
    'smallBlindPlayerId': smallBlindPlayerId,
    'bigBlindPlayerId': bigBlindPlayerId,
    'potAmount': potAmount,
    'currentBet': currentBet,
    'minRaise': minRaise,
    'actingPlayerId': actingPlayerId,
    'bettingRoundComplete': bettingRoundComplete,
    'pendingPots': pendingPots.map((pot) => pot.toJson()).toList(),
    'allowedActions': allowedActions.map((action) => action.wireName).toList(),
    'callAmount': callAmount,
    'minRaiseTo': minRaiseTo,
    'maxRaiseTo': maxRaiseTo,
    'lastPayouts': lastPayouts.map((payout) => payout.toJson()).toList(),
  };

  factory GameSnapshot.fromJson(Object? json) {
    if (json is! Map) throw const FormatException('État de partie invalide');
    final board = json['board'];
    final kitty = json['kitty'];
    final players = json['players'];
    final privateCards = json['privateCards'];
    final pendingPots = json['pendingPots'];
    final allowedActions = json['allowedActions'];
    final lastPayouts = json['lastPayouts'];
    if (board is! List ||
        kitty is! List ||
        players is! List ||
        privateCards is! List ||
        pendingPots is! List ||
        allowedActions is! List) {
      throw const FormatException('État de partie incomplet');
    }
    return GameSnapshot(
      tableId: json['tableId'] as String,
      gameKind: GameKind.fromWire(json['gameKind']),
      phase: GamePhase.fromWire(json['phase']),
      board: board.map(PlayingCard.fromJson).toList(growable: false),
      kitty: kitty.map(PlayingCard.fromJson).toList(growable: false),
      players: players.map(PlayerView.fromJson).toList(growable: false),
      dealerPlayerId: json['dealerPlayerId'] as String?,
      privateCards: privateCards
          .map(PlayingCard.fromJson)
          .toList(growable: false),
      recipientPlayerId: json['recipientPlayerId'] as String,
      handId: json['handId'] as int?,
      handNumber: json['handNumber'] as int? ?? 0,
      tableMode: json['tableMode'] == null
          ? (json['bettingEnabled'] == true
                ? TableMode.cardsAndChips
                : TableMode.cardsOnly)
          : TableMode.fromWire(json['tableMode']),
      bettingEnabled: json['bettingEnabled'] == true,
      startingStack: json['startingStack'] as int? ?? 0,
      smallBlindAmount: json['smallBlindAmount'] as int? ?? 0,
      bigBlindAmount: json['bigBlindAmount'] as int? ?? 0,
      smallBlindPlayerId: json['smallBlindPlayerId'] as String?,
      bigBlindPlayerId: json['bigBlindPlayerId'] as String?,
      potAmount: json['potAmount'] as int? ?? 0,
      currentBet: json['currentBet'] as int? ?? 0,
      minRaise: json['minRaise'] as int? ?? 0,
      actingPlayerId: json['actingPlayerId'] as String?,
      bettingRoundComplete: json['bettingRoundComplete'] == true,
      pendingPots: pendingPots
          .map(PendingPotView.fromJson)
          .toList(growable: false),
      allowedActions: allowedActions
          .map(BettingAction.fromWire)
          .toList(growable: false),
      callAmount: json['callAmount'] as int? ?? 0,
      minRaiseTo: json['minRaiseTo'] as int?,
      maxRaiseTo: json['maxRaiseTo'] as int? ?? 0,
      lastPayouts: lastPayouts is List
          ? lastPayouts.map(PayoutView.fromJson).toList(growable: false)
          : const <PayoutView>[],
    );
  }
}
