import 'dart:math';

import 'package:collection/collection.dart';

import '../models/game_state.dart';
import '../models/player.dart';
import '../models/playing_card.dart';
import 'deck_service.dart';
import 'holdem_hand_evaluator.dart';

class GameException implements Exception {
  const GameException(this.message);
  final String message;

  @override
  String toString() => message;
}

class _PendingPot {
  _PendingPot({
    required this.id,
    required this.label,
    required this.amount,
    required List<String> eligiblePlayerIds,
  }) : eligiblePlayerIds = List<String>.of(eligiblePlayerIds);

  final int id;
  final String label;
  final int amount;
  final List<String> eligiblePlayerIds;
  final Map<String, bool> declarations = <String, bool>{};
}

class GameService {
  GameService({
    required this.tableId,
    this.gameKind = GameKind.holdem,
    TableMode? tableMode,
    bool bettingEnabled = false,
    this.startingStack = 1000,
    this.smallBlindAmount = 5,
    this.bigBlindAmount = 10,
    Random? random,
  }) : _random = random ?? Random.secure(),
       tableMode = gameKind == GameKind.tarot
           ? TableMode.cardsOnly
           : tableMode ??
                 (bettingEnabled
                     ? TableMode.cardsAndChips
                     : TableMode.cardsOnly),
       deck = DeckService(gameKind: gameKind, random: random) {
    if (this.bettingEnabled &&
        (startingStack <= 0 ||
            startingStack > maxStartingStack ||
            smallBlindAmount <= 0 ||
            bigBlindAmount < smallBlindAmount ||
            bigBlindAmount > startingStack)) {
      throw ArgumentError('Configuration des jetons invalide.');
    }
  }

  final _listeners = <void Function()>{};

  void addListener(void Function() listener) => _listeners.add(listener);
  void removeListener(void Function() listener) => _listeners.remove(listener);
  void dispose() => _listeners.clear();

  void notifyListeners() {
    for (final listener in _listeners.toList()) {
      if (_listeners.contains(listener)) listener();
    }
  }

  // Keep chip counts exact in Web clients. The minimum raise target adds
  // two amounts that can each be as large as the table's total chips.
  static final int maxStartingStack =
      9_007_199_254_740_991 ~/ (2 * GameKind.holdem.maxPlayers);

  final String tableId;
  final GameKind gameKind;
  final TableMode tableMode;
  bool get bettingEnabled => tableMode.bettingEnabled;
  bool get cardsEnabled => tableMode.cardsEnabled;
  final int startingStack;
  final int smallBlindAmount;
  final int bigBlindAmount;
  final Random _random;
  final DeckService deck;
  final List<PlayerRecord> _players = <PlayerRecord>[];
  final List<PlayingCard> _board = <PlayingCard>[];
  final List<PlayingCard> _burnCards = <PlayingCard>[];
  final List<PlayingCard> _kitty = <PlayingCard>[];
  final Set<String> _needsAction = <String>{};
  final Set<String> _canRaise = <String>{};
  final List<_PendingPot> _pendingPots = <_PendingPot>[];
  final Map<String, PayoutView> _lastPayouts = <String, PayoutView>{};

  GamePhase _phase = GamePhase.waiting;
  String? _dealerPlayerId;
  int _handId = 0; // Continues across returns to the lobby.
  int _handNumber = 0;
  bool _kittyRevealed = false;
  String? _smallBlindPlayerId;
  String? _bigBlindPlayerId;
  String? _actingPlayerId;
  int _currentBet = 0;
  int _minRaise = 0;
  bool _bettingRoundComplete = true;
  int _nextPotId = 1;

  GamePhase get phase => _phase;
  String? get dealerPlayerId => _dealerPlayerId;
  int get handNumber => _handNumber;
  int get handId => _handId;
  int get burnCardCount => _burnCards.length;
  int get minPlayers => gameKind.minPlayers;
  int get maxPlayers => gameKind.maxPlayers;
  String? get smallBlindPlayerId => _smallBlindPlayerId;
  String? get bigBlindPlayerId => _bigBlindPlayerId;
  String? get actingPlayerId => _actingPlayerId;
  int get currentBet => _currentBet;
  int get minRaise => _minRaise;
  bool get bettingRoundComplete => _bettingRoundComplete;
  int get potAmount => _pendingPots.isNotEmpty
      ? _pendingPots.fold(0, (sum, pot) => sum + pot.amount)
      : _players.fold(0, (sum, player) => sum + player.committedThisHand);
  List<PlayingCard> get board => UnmodifiableListView(_board);
  List<PlayingCard> get kitty => UnmodifiableListView(_kitty);
  List<PlayerRecord> get players => UnmodifiableListView(_players);
  List<PlayerRecord> get activePlayers =>
      _players.where((player) => !player.removed).toList(growable: false);
  List<PlayerRecord> get cardPlayers => _players
      .where((player) => !player.removed && !player.isDealerOnly)
      .toList(growable: false);
  List<PlayerRecord> get handPlayers =>
      _players.where((player) => player.inHand).toList(growable: false);
  List<PayoutView> get lastPayouts =>
      List<PayoutView>.unmodifiable(_lastPayouts.values);
  List<PendingPotView> get pendingPots => _pendingPots
      .map(
        (pot) => PendingPotView(
          id: pot.id,
          label: pot.label,
          amount: pot.amount,
          eligiblePlayerIds: List.unmodifiable(pot.eligiblePlayerIds),
          declarations: Map.unmodifiable(pot.declarations),
        ),
      )
      .toList(growable: false);

  PlayerRecord addPlayer({
    required String id,
    required String sessionToken,
    required String name,
    bool isHost = false,
    bool isDealerOnly = false,
  }) {
    final cleanName = name.trim();
    if (cleanName.isEmpty || cleanName.length > 24) {
      throw const GameException(
        'Le pseudo doit contenir entre 1 et 24 caractères.',
      );
    }
    if (_phase != GamePhase.waiting) {
      throw const GameException('La partie a déjà commencé.');
    }
    if (isDealerOnly && !isHost) {
      throw const GameException('Seul le Host peut être croupier uniquement.');
    }
    if (!isDealerOnly && cardPlayers.length >= maxPlayers) {
      throw GameException(
        'La table ${gameKind.displayName} est complète ($maxPlayers joueurs).',
      );
    }
    if (_players.any((player) => player.id == id)) {
      throw const GameException('Identifiant joueur déjà utilisé.');
    }
    if (_players.any(
      (player) =>
          !player.removed &&
          player.name.toLowerCase() == cleanName.toLowerCase(),
    )) {
      throw const GameException('Ce pseudo est déjà utilisé à cette table.');
    }
    final player = PlayerRecord(
      id: id,
      sessionToken: sessionToken,
      name: cleanName,
      isHost: isHost,
      isDealerOnly: isDealerOnly,
      stack: bettingEnabled && !isDealerOnly ? startingStack : 0,
    );
    _players.add(player);
    notifyListeners();
    return player;
  }

  PlayerRecord reconnect({required String id, required String sessionToken}) {
    final player = _playerById(id);
    if (player == null ||
        player.sessionToken != sessionToken ||
        player.removed) {
      throw const GameException('Session de reconnexion invalide.');
    }
    player.connected = true;
    notifyListeners();
    return player;
  }

  void markDisconnected(String id, {bool includeHost = false}) {
    final player = _playerById(id);
    if (player == null ||
        (player.isHost && !includeHost) ||
        !player.connected) {
      return;
    }
    player.connected = false;
    notifyListeners();
  }

  void removeDisconnectedPlayer(String id) {
    final player = _playerById(id);
    if (player == null || player.isHost) {
      throw const GameException('Ce joueur ne peut pas être supprimé.');
    }
    if (player.connected) {
      throw const GameException(
        'Seul un joueur déconnecté peut être supprimé.',
      );
    }
    if (_phase == GamePhase.waiting) {
      _players.remove(player);
    } else {
      player.removed = true;
      if (_phase == GamePhase.showdown) {
        if (bettingEnabled && _pendingPots.isNotEmpty) {
          _reconcilePendingPotsAfterRemoval(player);
        }
      } else if (bettingEnabled && player.inHand && !player.folded) {
        final actingSeatIndex = _players.indexWhere(
          (candidate) => candidate.id == _actingPlayerId,
        );
        // Resume at the current actor after an out-of-turn removal.
        final previousSeatIndex = _actingPlayerId == player.id
            ? actingSeatIndex
            : max(-1, actingSeatIndex - 1);
        player.folded = true;
        _needsAction.remove(player.id);
        _canRaise.remove(player.id);
        _afterBetAction(previousSeatIndex);
      }
    }
    notifyListeners();
  }

  void startGame() {
    if (_phase != GamePhase.waiting) {
      throw const GameException('La partie est déjà lancée.');
    }
    final candidates = cardPlayers
        .where(
          (player) => player.connected && (!bettingEnabled || player.stack > 0),
        )
        .toList(growable: false);
    if (candidates.length < minPlayers) {
      throw GameException(
        'Il faut au moins $minPlayers joueurs connectés pour commencer.',
      );
    }
    _dealerPlayerId = candidates[_random.nextInt(candidates.length)].id;
    _handNumber = 1;
    _dealFreshHand();
  }

  void revealFlop() {
    _requireGame(GameKind.holdem);
    _requirePhase(GamePhase.preflop);
    _requireBettingRoundComplete();
    if (cardsEnabled) {
      _burnCards.add(deck.draw());
      _board.addAll(deck.drawMany(3));
    }
    _phase = GamePhase.flop;
    _beginPostflopBettingRound();
    notifyListeners();
  }

  void revealTurn() {
    _requireGame(GameKind.holdem);
    _requirePhase(GamePhase.flop);
    _requireBettingRoundComplete();
    if (cardsEnabled) {
      _burnCards.add(deck.draw());
      _board.add(deck.draw());
    }
    _phase = GamePhase.turn;
    _beginPostflopBettingRound();
    notifyListeners();
  }

  void revealRiver() {
    _requireGame(GameKind.holdem);
    _requirePhase(GamePhase.turn);
    _requireBettingRoundComplete();
    if (cardsEnabled) {
      _burnCards.add(deck.draw());
      _board.add(deck.draw());
    }
    _phase = GamePhase.river;
    _beginPostflopBettingRound();
    notifyListeners();
  }

  void finishHand() {
    _requireGame(GameKind.holdem);
    _requirePhase(GamePhase.river);
    _requireBettingRoundComplete();
    _phase = GamePhase.showdown;
    if (bettingEnabled) {
      _preparePendingPots();
      if (cardsEnabled) _settleDigitalShowdown();
    }
    notifyListeners();
  }

  void revealKitty() {
    _requireGame(GameKind.tarot);
    _requirePhase(GamePhase.tarotPlay);
    if (_kittyRevealed) {
      throw const GameException('Le chien est déjà affiché.');
    }
    _kittyRevealed = true;
    notifyListeners();
  }

  void finishTarotRound() {
    _requireGame(GameKind.tarot);
    _requirePhase(GamePhase.tarotPlay);
    _phase = GamePhase.showdown;
    notifyListeners();
  }

  List<BettingAction> allowedActionsFor(String playerId) {
    if (!bettingEnabled || _actingPlayerId != playerId) {
      return const <BettingAction>[];
    }
    final player = _playerById(playerId);
    if (player == null || !player.inHand || player.folded || player.allIn) {
      return const <BettingAction>[];
    }
    final toCall = min(
      max(0, _currentBet - player.committedThisStreet),
      player.stack,
    );
    final actions = <BettingAction>[BettingAction.fold];
    if (toCall == 0) {
      actions.add(BettingAction.check);
    } else {
      actions.add(BettingAction.call);
    }
    if (_canRaise.contains(playerId) &&
        player.committedThisStreet + player.stack >= _currentBet + _minRaise) {
      actions.add(BettingAction.raise);
    }
    final allInTarget = player.committedThisStreet + player.stack;
    if (player.stack > 0 &&
        (allInTarget <= _currentBet || _canRaise.contains(playerId))) {
      actions.add(BettingAction.allIn);
    }
    return actions;
  }

  void performBetAction(String playerId, BettingAction action, {int? raiseTo}) {
    _requireGame(GameKind.holdem);
    if (!bettingEnabled) {
      throw const GameException('La gestion des mises est désactivée.');
    }
    if (_actingPlayerId != playerId || _bettingRoundComplete) {
      throw const GameException("Ce n'est pas votre tour.");
    }
    final player = _playerById(playerId);
    if (player == null || !player.inHand || player.folded || player.allIn) {
      throw const GameException('Action impossible pour ce joueur.');
    }
    final seatIndex = _players.indexOf(player);
    final amountToCall = max(0, _currentBet - player.committedThisStreet);

    switch (action) {
      case BettingAction.fold:
        player.folded = true;
        _needsAction.remove(playerId);
        _canRaise.remove(playerId);
      case BettingAction.check:
        if (amountToCall != 0) {
          throw const GameException(
            'Impossible de checker : une mise est en cours.',
          );
        }
        _needsAction.remove(playerId);
        _canRaise.remove(playerId);
      case BettingAction.call:
        if (amountToCall == 0) {
          throw const GameException('Aucune mise à suivre.');
        }
        _commitChips(player, min(amountToCall, player.stack));
        _needsAction.remove(playerId);
        _canRaise.remove(playerId);
      case BettingAction.raise:
        if (!_canRaise.contains(playerId)) {
          throw const GameException(
            "Vous n'avez pas le droit de sur-relancer.",
          );
        }
        if (raiseTo == null) {
          throw const GameException('Montant de relance manquant.');
        }
        _raisePlayerTo(player, raiseTo);
      case BettingAction.allIn:
        if (player.stack <= 0) {
          throw const GameException('Aucun jeton disponible.');
        }
        final target = player.committedThisStreet + player.stack;
        if (target > _currentBet) {
          if (!_canRaise.contains(playerId)) {
            throw const GameException(
              "L'action n'a pas été rouverte pour une sur-relance.",
            );
          }
          _raisePlayerTo(player, target, allowShortAllIn: true);
        } else {
          _commitChips(player, player.stack);
          _needsAction.remove(playerId);
          _canRaise.remove(playerId);
        }
    }
    _afterBetAction(seatIndex);
    notifyListeners();
  }

  void declarePotResult(String playerId, int potId, {required bool wins}) {
    _requireGame(GameKind.holdem);
    _requirePhase(GamePhase.showdown);
    if (tableMode != TableMode.chipsOnly) {
      throw const GameException('Les gains sont calculés automatiquement.');
    }
    final potIndex = _pendingPots.indexWhere((pot) => pot.id == potId);
    if (potIndex < 0) throw const GameException('Pot introuvable.');
    final pot = _pendingPots[potIndex];
    if (!pot.eligiblePlayerIds.contains(playerId)) {
      throw const GameException("Vous n'êtes pas éligible à ce pot.");
    }
    pot.declarations[playerId] = wins;
    _settlePendingPotIfReady(potIndex, throwOnNoWinner: true);
    notifyListeners();
  }

  void newHand() {
    _requirePhase(GamePhase.showdown);
    if (_pendingPots.isNotEmpty) {
      throw const GameException(
        'Attribuez tous les pots avant la nouvelle main.',
      );
    }
    final previousDealerIndex = _players.indexWhere(
      (player) => player.id == _dealerPlayerId,
    );
    final eligiblePlayers = cardPlayers
        .where(
          (player) => player.connected && (!bettingEnabled || player.stack > 0),
        )
        .toList(growable: false);
    final nextDealer = _selectNextDealer(
      previousDealerIndex: previousDealerIndex,
      eligiblePlayers: eligiblePlayers,
    );
    if (nextDealer == null || eligiblePlayers.length < minPlayers) {
      throw GameException(
        'Il faut au moins $minPlayers joueurs pour une nouvelle donne.',
      );
    }
    _dealerPlayerId = nextDealer.id;
    _players.removeWhere((player) => player.removed);
    _handNumber += 1;
    _dealFreshHand();
  }

  void changeDealer(String playerId) {
    if (bettingEnabled &&
        (_phase == GamePhase.preflop ||
            _phase == GamePhase.flop ||
            _phase == GamePhase.turn ||
            _phase == GamePhase.river ||
            _pendingPots.isNotEmpty)) {
      throw const GameException(
        'Le Dealer pourra être corrigé à la fin de la main.',
      );
    }
    final player = _playerById(playerId);
    if (player == null ||
        player.removed ||
        !player.connected ||
        player.isDealerOnly ||
        (bettingEnabled && player.stack <= 0)) {
      throw const GameException('Joueur introuvable.');
    }
    _dealerPlayerId = playerId;
    notifyListeners();
  }

  void revealOwnCards(String playerId, int handId) {
    if (_phase == GamePhase.waiting) {
      throw const GameException('Aucune main en cours.');
    }
    if (handId != _handId) {
      throw const GameException('La donne a changé.');
    }
    final player = _playerById(playerId);
    if (player == null || player.removed || player.privateCards.isEmpty) {
      throw const GameException('Cartes privées indisponibles.');
    }
    if (player.cardsRevealed) return;
    player.cardsRevealed = true;
    notifyListeners();
  }

  void revealAllCards() {
    _requirePhase(GamePhase.showdown);
    for (final player in _players) {
      if (!player.removed && player.privateCards.isNotEmpty) {
        player.cardsRevealed = true;
      }
    }
    notifyListeners();
  }

  void returnToLobby() {
    _phase = GamePhase.waiting;
    _dealerPlayerId = null;
    _handNumber = 0;
    _board.clear();
    _burnCards.clear();
    _kitty.clear();
    _kittyRevealed = false;
    _smallBlindPlayerId = null;
    _bigBlindPlayerId = null;
    _actingPlayerId = null;
    _currentBet = 0;
    _minRaise = 0;
    _bettingRoundComplete = true;
    _needsAction.clear();
    _canRaise.clear();
    _pendingPots.clear();
    _lastPayouts.clear();
    for (final player in _players) {
      player.privateCards = <PlayingCard>[];
      player.cardsRevealed = false;
      player.inHand = false;
      player.folded = false;
      player.allIn = false;
      player.committedThisStreet = 0;
      player.committedThisHand = 0;
      player.stack = bettingEnabled && !player.isDealerOnly ? startingStack : 0;
    }
    _players.removeWhere((player) => player.removed);
    deck.reset();
    notifyListeners();
  }

  GameSnapshot snapshotFor(String recipientPlayerId) {
    final recipient = _playerById(recipientPlayerId);
    if (recipient == null) throw const GameException('Joueur inconnu.');
    return GameSnapshot(
      tableId: tableId,
      gameKind: gameKind,
      phase: _phase,
      board: List.unmodifiable(_board),
      kitty: _kittyRevealed ? List.unmodifiable(_kitty) : const <PlayingCard>[],
      players: List.unmodifiable(
        _players.map(
          (player) => PlayerView(
            id: player.id,
            name: player.name,
            isHost: player.isHost,
            isDealerOnly: player.isDealerOnly,
            connected: player.connected,
            removed: player.removed,
            inHand: player.inHand,
            folded: player.folded,
            allIn: player.allIn,
            stack: player.stack,
            committedThisStreet: player.committedThisStreet,
            committedThisHand: player.committedThisHand,
            revealedCards: player.cardsRevealed
                ? List.unmodifiable(player.privateCards)
                : const <PlayingCard>[],
          ),
        ),
      ),
      dealerPlayerId: _dealerPlayerId,
      privateCards: List.unmodifiable(recipient.privateCards),
      recipientPlayerId: recipientPlayerId,
      handId: _phase == GamePhase.waiting ? null : _handId,
      handNumber: _handNumber,
      tableMode: tableMode,
      bettingEnabled: bettingEnabled,
      startingStack: startingStack,
      smallBlindAmount: gameKind == GameKind.holdem ? smallBlindAmount : 0,
      bigBlindAmount: gameKind == GameKind.holdem ? bigBlindAmount : 0,
      smallBlindPlayerId: _smallBlindPlayerId,
      bigBlindPlayerId: _bigBlindPlayerId,
      potAmount: potAmount,
      currentBet: _currentBet,
      minRaise: _minRaise,
      actingPlayerId: _actingPlayerId,
      bettingRoundComplete: _bettingRoundComplete,
      pendingPots: pendingPots,
      allowedActions: allowedActionsFor(recipientPlayerId),
      callAmount: _callAmountFor(recipient),
      minRaiseTo: _minimumRaiseToFor(recipient),
      maxRaiseTo: recipient.committedThisStreet + recipient.stack,
      lastPayouts: List.unmodifiable(_lastPayouts.values),
    );
  }

  void _dealFreshHand() {
    _handId += 1;
    deck.reset();
    _board.clear();
    _burnCards.clear();
    _kitty.clear();
    _kittyRevealed = false;
    _smallBlindPlayerId = null;
    _bigBlindPlayerId = null;
    _actingPlayerId = null;
    _currentBet = 0;
    _minRaise = bettingEnabled ? bigBlindAmount : 0;
    _bettingRoundComplete = !bettingEnabled;
    _needsAction.clear();
    _canRaise.clear();
    _pendingPots.clear();
    _lastPayouts.clear();
    for (final player in _players) {
      player.privateCards = <PlayingCard>[];
      player.cardsRevealed = false;
      player.inHand =
          !player.removed &&
          player.connected &&
          !player.isDealerOnly &&
          (!bettingEnabled || player.stack > 0);
      player.folded = false;
      player.allIn = false;
      player.committedThisStreet = 0;
      player.committedThisHand = 0;
    }
    if (gameKind == GameKind.holdem) {
      _dealHoldem();
    } else {
      _dealTarot();
    }
    notifyListeners();
  }

  void _dealHoldem() {
    if (cardsEnabled) {
      final participants = handPlayers;
      final dealerIndex = participants.indexWhere(
        (player) => player.id == _dealerPlayerId,
      );
      final ordered = <PlayerRecord>[
        for (var offset = 1; offset <= participants.length; offset += 1)
          participants[(dealerIndex + offset) % participants.length],
      ];
      for (var round = 0; round < 2; round += 1) {
        for (final player in ordered) {
          player.privateCards.add(deck.draw());
        }
      }
    }
    _assignBlinds();
    if (bettingEnabled) _beginPreflopBettingRound();
    _phase = GamePhase.preflop;
  }

  void _dealTarot() {
    final recipients = handPlayers;
    final cardsPerPlayer = switch (recipients.length) {
      3 => 24,
      4 => 18,
      5 => 15,
      _ => throw const GameException('Le Tarot se joue à 3, 4 ou 5 joueurs.'),
    };
    final kittySize = recipients.length == 5 ? 3 : 6;
    final dealerIndex = recipients.indexWhere(
      (player) => player.id == _dealerPlayerId,
    );
    final ordered = <PlayerRecord>[
      for (var offset = 1; offset <= recipients.length; offset += 1)
        recipients[(dealerIndex + offset) % recipients.length],
    ];
    final totalPackets = cardsPerPlayer ~/ 3 * recipients.length;
    final kittyPositions = <int>{
      for (var index = 1; index <= kittySize; index += 1)
        (totalPackets * index / (kittySize + 1)).floor(),
    };
    for (var packet = 0; packet < totalPackets; packet += 1) {
      ordered[packet % ordered.length].privateCards.addAll(deck.drawMany(3));
      if (kittyPositions.contains(packet + 1)) {
        _kitty.add(deck.draw());
      }
    }
    for (final player in recipients) {
      player.privateCards.sort(
        (first, second) => first.sortOrder.compareTo(second.sortOrder),
      );
    }
    _kitty.sort((first, second) => first.sortOrder.compareTo(second.sortOrder));
    _phase = GamePhase.tarotPlay;
  }

  void _assignBlinds() {
    final participants = handPlayers;
    if (participants.length < 2) return;
    final dealerIndex = participants.indexWhere(
      (player) => player.id == _dealerPlayerId,
    );
    final smallBlindIndex = participants.length == 2
        ? dealerIndex
        : (dealerIndex + 1) % participants.length;
    final bigBlindIndex = (smallBlindIndex + 1) % participants.length;
    _smallBlindPlayerId = participants[smallBlindIndex].id;
    _bigBlindPlayerId = participants[bigBlindIndex].id;
  }

  void _beginPreflopBettingRound() {
    final smallBlind = _playerById(_smallBlindPlayerId!);
    final bigBlind = _playerById(_bigBlindPlayerId!);
    if (smallBlind == null || bigBlind == null) {
      throw const GameException('Blinds introuvables.');
    }
    _commitChips(smallBlind, min(smallBlindAmount, smallBlind.stack));
    _commitChips(bigBlind, min(bigBlindAmount, bigBlind.stack));
    _currentBet = bigBlindAmount;
    _minRaise = bigBlindAmount;
    _needsAction
      ..clear()
      ..addAll(
        handPlayers
            .where((player) => !player.folded && !player.allIn)
            .map((player) => player.id),
      );
    _canRaise
      ..clear()
      ..addAll(_needsAction);
    _afterBetAction(_players.indexOf(bigBlind));
  }

  void _beginPostflopBettingRound() {
    if (!bettingEnabled) return;
    for (final player in handPlayers) {
      player.committedThisStreet = 0;
    }
    _currentBet = 0;
    _minRaise = bigBlindAmount;
    final actionable = handPlayers
        .where((player) => !player.folded && !player.allIn)
        .toList(growable: false);
    _needsAction
      ..clear()
      ..addAll(actionable.map((player) => player.id));
    _canRaise
      ..clear()
      ..addAll(_needsAction);
    if (actionable.length < 2) {
      _needsAction.clear();
      _canRaise.clear();
      _actingPlayerId = null;
      _bettingRoundComplete = true;
      return;
    }
    _selectFirstActorAfter(_dealerPlayerId!);
  }

  void _selectFirstActorAfter(String playerId) {
    if (_needsAction.isEmpty) {
      _canRaise.clear();
      _actingPlayerId = null;
      _bettingRoundComplete = true;
      return;
    }
    final startIndex = _players.indexWhere((player) => player.id == playerId);
    _actingPlayerId = _nextNeededPlayerAfter(startIndex)?.id;
    _bettingRoundComplete = _actingPlayerId == null;
  }

  PlayerRecord? _nextNeededPlayerAfter(int seatIndex) {
    if (_players.isEmpty) return null;
    for (var offset = 1; offset <= _players.length; offset += 1) {
      final player = _players[(seatIndex + offset) % _players.length];
      if (_needsAction.contains(player.id) &&
          player.inHand &&
          !player.folded &&
          !player.allIn) {
        return player;
      }
    }
    return null;
  }

  void _commitChips(PlayerRecord player, int amount) {
    if (amount < 0 || amount > player.stack) {
      throw const GameException('Montant de mise invalide.');
    }
    player.stack -= amount;
    player.committedThisStreet += amount;
    player.committedThisHand += amount;
    if (player.stack == 0) player.allIn = true;
  }

  void _raisePlayerTo(
    PlayerRecord player,
    int target, {
    bool allowShortAllIn = false,
  }) {
    final maximum = player.committedThisStreet + player.stack;
    if (target <= _currentBet || target > maximum) {
      throw const GameException('Montant de relance invalide.');
    }
    final raiseSize = target - _currentBet;
    final isShortAllIn = target == maximum && raiseSize < _minRaise;
    if (raiseSize < _minRaise && !(allowShortAllIn && isShortAllIn)) {
      throw GameException(
        'La relance minimale est de ${_currentBet + _minRaise}.',
      );
    }
    _commitChips(player, target - player.committedThisStreet);
    _currentBet = target;
    if (!isShortAllIn) {
      _minRaise = raiseSize;
      _needsAction
        ..clear()
        ..addAll(
          handPlayers
              .where(
                (other) =>
                    other.id != player.id && !other.folded && !other.allIn,
              )
              .map((other) => other.id),
        );
      _canRaise
        ..clear()
        ..addAll(_needsAction);
    } else {
      _needsAction.remove(player.id);
      _canRaise.remove(player.id);
      for (final other in handPlayers) {
        if (other.id != player.id &&
            !other.folded &&
            !other.allIn &&
            other.committedThisStreet < _currentBet) {
          _needsAction.add(other.id);
          // Plusieurs tapis courts cumulés peuvent former une relance pleine
          // pour un joueur ayant déjà agi : la relance lui est alors rouverte.
          if (_currentBet - other.committedThisStreet >= _minRaise) {
            _canRaise.add(other.id);
          }
        }
      }
    }
  }

  void _afterBetAction(int previousSeatIndex) {
    final contenders = handPlayers
        .where((player) => !player.folded)
        .toList(growable: false);
    if (contenders.length == 1) {
      _awardFoldWin(contenders.single);
      return;
    }
    final playersWithChips = contenders.where((player) => !player.allIn);
    if (playersWithChips.length <= 1) {
      _currentBet = contenders.fold<int>(
        0,
        (highestBet, player) => max(highestBet, player.committedThisStreet),
      );
      _needsAction.clear();
      _canRaise.clear();
      final player = playersWithChips.firstOrNull;
      if (player != null && player.committedThisStreet < _currentBet) {
        _needsAction.add(player.id);
      }
    } else {
      _needsAction.removeWhere((id) {
        final player = _playerById(id);
        return player == null ||
            player.folded ||
            player.allIn ||
            !player.inHand;
      });
    }
    if (_needsAction.isEmpty) {
      _canRaise.clear();
      _actingPlayerId = null;
      _bettingRoundComplete = true;
      return;
    }
    _actingPlayerId = _nextNeededPlayerAfter(previousSeatIndex)?.id;
    _bettingRoundComplete = _actingPlayerId == null;
  }

  void _awardFoldWin(PlayerRecord winner) {
    final amount = _players.fold(
      0,
      (sum, player) => sum + player.committedThisHand,
    );
    winner.stack += amount;
    _recordPayout(winner.id, amount, 'Dernier joueur en jeu');
    _pendingPots.clear();
    _clearCommittedChips();
    _needsAction.clear();
    _canRaise.clear();
    _actingPlayerId = null;
    _bettingRoundComplete = true;
    _phase = GamePhase.showdown;
  }

  void _preparePendingPots() {
    _pendingPots.clear();
    final levels =
        _players
            .map((player) => player.committedThisHand)
            .where((amount) => amount > 0)
            .toSet()
            .toList()
          ..sort();
    final rawPots = <({int amount, List<String> eligible})>[];
    var previousLevel = 0;
    for (final level in levels) {
      final contributors = _players
          .where((player) => player.committedThisHand >= level)
          .toList(growable: false);
      final amount = (level - previousLevel) * contributors.length;
      previousLevel = level;
      if (contributors.length == 1) {
        contributors.single.stack += amount;
        continue;
      }
      final eligible = contributors
          .where((player) => player.inHand && !player.folded)
          .map((player) => player.id)
          .toList(growable: false);
      if (amount <= 0) continue;
      if (eligible.isNotEmpty) {
        final previousPot = rawPots.lastOrNull;
        if (previousPot != null &&
            const ListEquality<String>().equals(
              previousPot.eligible,
              eligible,
            )) {
          rawPots[rawPots.length - 1] = (
            amount: previousPot.amount + amount,
            eligible: eligible,
          );
        } else {
          rawPots.add((amount: amount, eligible: eligible));
        }
      } else if (rawPots.isNotEmpty) {
        final previousPot = rawPots.last;
        rawPots[rawPots.length - 1] = (
          amount: previousPot.amount + amount,
          eligible: previousPot.eligible,
        );
      }
    }
    final sidePotCount = max(0, rawPots.length - 1);
    for (var index = 0; index < rawPots.length; index += 1) {
      final raw = rawPots[index];
      final label = index == 0
          ? 'POT PRINCIPAL'
          : sidePotCount == 1
          ? 'SIDE POT'
          : 'SIDE POT $index';
      final pot = _PendingPot(
        id: _nextPotId++,
        label: label,
        amount: raw.amount,
        eligiblePlayerIds: raw.eligible,
      );
      if (tableMode == TableMode.chipsOnly &&
          pot.eligiblePlayerIds.length == 1) {
        final winnerId = pot.eligiblePlayerIds.single;
        _awardPotTo(
          pot,
          pot.eligiblePlayerIds,
          handLabels: <String, String>{winnerId: 'Dernier joueur en jeu'},
        );
      } else {
        _pendingPots.add(pot);
      }
    }
    if (_pendingPots.isEmpty) _clearCommittedChips();
  }

  void _settleDigitalShowdown() {
    for (final pot in List<_PendingPot>.of(_pendingPots)) {
      HoldemHandValue? best;
      final winnerIds = <String>[];
      final labels = <String, String>{};
      for (final playerId in pot.eligiblePlayerIds) {
        final player = _playerById(playerId)!;
        final value = HoldemHandEvaluator.bestOf(<PlayingCard>[
          ...player.privateCards,
          ..._board,
        ]);
        labels[playerId] = value.label;
        final comparison = best == null ? 1 : value.compareTo(best);
        if (comparison > 0) {
          best = value;
          winnerIds
            ..clear()
            ..add(playerId);
        } else if (comparison == 0) {
          winnerIds.add(playerId);
        }
      }
      for (final playerId in winnerIds) {
        _playerById(playerId)!.cardsRevealed = true;
      }
      _awardPotTo(pot, winnerIds, handLabels: labels);
    }
    _pendingPots.clear();
    _clearCommittedChips();
  }

  void _awardPotTo(
    _PendingPot pot,
    List<String> winnerIds, {
    Map<String, String> handLabels = const <String, String>{},
  }) {
    final share = pot.amount ~/ winnerIds.length;
    var remainder = pot.amount % winnerIds.length;
    final dealerIndex = _players.indexWhere(
      (player) => player.id == _dealerPlayerId,
    );
    final orderedWinners = <PlayerRecord>[
      for (var offset = 1; offset <= _players.length; offset += 1)
        if (winnerIds.contains(
          _players[(dealerIndex + offset) % _players.length].id,
        ))
          _players[(dealerIndex + offset) % _players.length],
    ];
    for (final winner in orderedWinners) {
      final amount = share + (remainder > 0 ? 1 : 0);
      winner.stack += amount;
      _recordPayout(winner.id, amount, handLabels[winner.id]);
      if (remainder > 0) remainder -= 1;
    }
  }

  void _recordPayout(String playerId, int amount, String? handLabel) {
    final previous = _lastPayouts[playerId];
    _lastPayouts[playerId] = PayoutView(
      playerId: playerId,
      amount: (previous?.amount ?? 0) + amount,
      handLabel: handLabel ?? previous?.handLabel,
    );
  }

  bool _settlePendingPotIfReady(int potIndex, {required bool throwOnNoWinner}) {
    final pot = _pendingPots[potIndex];
    if (pot.declarations.length != pot.eligiblePlayerIds.length) {
      return false;
    }
    final winners = pot.eligiblePlayerIds
        .where((id) => pot.declarations[id] == true)
        .toList(growable: false);
    if (winners.isEmpty) {
      pot.declarations.clear();
      if (throwOnNoWinner) {
        notifyListeners();
        throw const GameException(
          "Personne ne s'est déclaré gagnant. Recommencez la validation.",
        );
      }
      return false;
    }
    _awardPotTo(pot, winners);
    _pendingPots.removeAt(potIndex);
    if (_pendingPots.isEmpty) _clearCommittedChips();
    return true;
  }

  void _reconcilePendingPotsAfterRemoval(PlayerRecord player) {
    var removedFromPot = false;
    var index = 0;
    while (index < _pendingPots.length) {
      final pot = _pendingPots[index];
      if (!pot.eligiblePlayerIds.contains(player.id)) {
        index += 1;
        continue;
      }
      removedFromPot = true;
      pot.declarations.remove(player.id);
      if (pot.eligiblePlayerIds.length == 1) {
        _awardPotTo(pot, List<String>.of(pot.eligiblePlayerIds));
        _pendingPots.removeAt(index);
        if (_pendingPots.isEmpty) _clearCommittedChips();
        continue;
      }
      pot.eligiblePlayerIds.remove(player.id);
      if (pot.eligiblePlayerIds.length == 1) {
        final soleWinnerId = pot.eligiblePlayerIds.single;
        _awardPotTo(
          pot,
          <String>[soleWinnerId],
          handLabels: <String, String>{soleWinnerId: 'Dernier joueur en jeu'},
        );
        _pendingPots.removeAt(index);
        if (_pendingPots.isEmpty) _clearCommittedChips();
        continue;
      }
      if (!_settlePendingPotIfReady(index, throwOnNoWinner: false)) {
        index += 1;
      }
    }
    if (removedFromPot) {
      player.folded = true;
    }
  }

  void _clearCommittedChips() {
    for (final player in _players) {
      player.committedThisStreet = 0;
      player.committedThisHand = 0;
    }
    _currentBet = 0;
  }

  int _callAmountFor(PlayerRecord player) {
    if (!bettingEnabled || _actingPlayerId != player.id) return 0;
    return min(max(0, _currentBet - player.committedThisStreet), player.stack);
  }

  int? _minimumRaiseToFor(PlayerRecord player) {
    if (!bettingEnabled || _actingPlayerId != player.id) return null;
    final minimum = _currentBet + _minRaise;
    final maximum = player.committedThisStreet + player.stack;
    return maximum >= minimum ? minimum : null;
  }

  void _requireBettingRoundComplete() {
    if (bettingEnabled && !_bettingRoundComplete) {
      throw const GameException('Le tour de mise doit être terminé.');
    }
  }

  PlayerRecord? _selectNextDealer({
    required int previousDealerIndex,
    required List<PlayerRecord> eligiblePlayers,
  }) {
    // Règle TDA 36-C : en passant de >=3 joueurs à 2, le joueur qui vient
    // de payer la grosse blind reçoit le bouton s'il participe encore.
    if (gameKind == GameKind.holdem &&
        handPlayers.length >= 3 &&
        eligiblePlayers.length == 2 &&
        _bigBlindPlayerId != null) {
      for (final player in eligiblePlayers) {
        if (player.id == _bigBlindPlayerId) {
          return player;
        }
      }
    }
    return _nextActivePlayer(previousDealerIndex);
  }

  PlayerRecord? _nextActivePlayer(int previousIndex) {
    if (_players.isEmpty) return null;
    final start = previousIndex < 0 ? 0 : previousIndex + 1;
    for (var offset = 0; offset < _players.length; offset += 1) {
      final player = _players[(start + offset) % _players.length];
      if (!player.removed &&
          player.connected &&
          !player.isDealerOnly &&
          (!bettingEnabled || player.stack > 0)) {
        return player;
      }
    }
    return null;
  }

  PlayerRecord? _playerById(String id) {
    for (final player in _players) {
      if (player.id == id) return player;
    }
    return null;
  }

  void _requirePhase(GamePhase expected) {
    if (_phase != expected) {
      throw GameException('Transition interdite depuis ${_phase.frenchLabel}.');
    }
  }

  void _requireGame(GameKind expected) {
    if (gameKind != expected) {
      throw GameException('Action indisponible pour ${gameKind.displayName}.');
    }
  }
}
