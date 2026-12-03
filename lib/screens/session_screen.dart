import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../core/network/protocol.dart';
import '../models/game_state.dart';
import '../models/table_connection.dart';
import '../theme/speakeasy.dart';
import '../services/client_connection.dart';
import '../services/game_service.dart';
import '../services/host_server.dart';
import '../widgets/board_widget.dart';
import '../widgets/connection_indicator.dart';
import '../widgets/player_list.dart';
import '../widgets/poker_card_widget.dart';
import '../widgets/tarot_hand_widget.dart';

enum _TableMenu { dealer, players, lobby, quit }

class SessionScreen extends StatefulWidget {
  const SessionScreen.host(HostServer server, {super.key})
    : hostServer = server,
      clientConnection = null;

  const SessionScreen.client(ClientConnection connection, {super.key})
    : clientConnection = connection,
      hostServer = null;

  final HostServer? hostServer;
  final ClientConnection? clientConnection;

  @override
  State<SessionScreen> createState() => _SessionScreenState();
}

class _SessionScreenState extends State<SessionScreen>
    with WidgetsBindingObserver {
  bool _ownCardsVisible = false;
  String? _privacyHandKey;
  int _lastClientErrorVersion = 0;
  bool _leaving = false;

  Listenable get _session => widget.hostServer ?? widget.clientConnection!;

  GameSnapshot? get _snapshot =>
      widget.hostServer?.hostSnapshot ?? widget.clientConnection?.snapshot;

  bool get _isHost =>
      widget.hostServer != null || _snapshot?.recipient?.isHost == true;
  bool get _online => widget.clientConnection?.info.isOnline == true;
  bool get _connected =>
      widget.hostServer != null ||
      widget.clientConnection?.status == ClientConnectionStatus.connected;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    widget.clientConnection?.addListener(_onClientChanged);
    _onClientChanged();
  }

  @override
  void didUpdateWidget(covariant SessionScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.clientConnection == widget.clientConnection) return;
    oldWidget.clientConnection?.removeListener(_onClientChanged);
    _lastClientErrorVersion = 0;
    widget.clientConnection?.addListener(_onClientChanged);
    _onClientChanged();
  }

  void _onClientChanged() {
    final client = widget.clientConnection;
    if (client == null || client.errorVersion == _lastClientErrorVersion) {
      return;
    }
    _lastClientErrorVersion = client.errorVersion;
    final message = client.errorMessage;
    if (client.snapshot == null || message == null) return;

    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || widget.clientConnection != client) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(message)));
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed && _ownCardsVisible && mounted) {
      setState(() => _ownCardsVisible = false);
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    widget.hostServer?.dispose();
    widget.clientConnection?.removeListener(_onClientChanged);
    widget.clientConnection?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
    animation: _session,
    builder: (context, _) {
      final snapshot = _snapshot;
      final persistentAction = snapshot == null
          ? null
          : _buildPersistentAction(snapshot);
      if (snapshot != null) {
        _syncCardPrivacy(snapshot);
      }
      return PopScope<Object?>(
        canPop: false,
        onPopInvokedWithResult: (didPop, _) {
          if (didPop) return;
          if (!_isHost && snapshot == null) {
            _leaveBeforeFirstState();
          } else {
            _quit();
          }
        },
        child: Scaffold(
          appBar: AppBar(
            automaticallyImplyLeading: false,
            leading: !_isHost && snapshot == null
                ? IconButton(
                    tooltip: 'Retour',
                    onPressed: _leaveBeforeFirstState,
                    icon: const Icon(Icons.arrow_back),
                  )
                : null,
            title: Text(
              snapshot == null ? 'LOCAL POKER' : 'TABLE ${snapshot.tableId}',
            ),
            actions: <Widget>[
              if (snapshot != null)
                PopupMenuButton<_TableMenu>(
                  onSelected: (value) => _handleMenu(value, snapshot),
                  itemBuilder: (context) => <PopupMenuEntry<_TableMenu>>[
                    if (_isHost && _canChangeDealer(snapshot))
                      PopupMenuItem(
                        value: _TableMenu.dealer,
                        child: Text(
                          snapshot.gameKind == GameKind.tarot
                              ? 'Changer le donneur'
                              : 'Changer le Dealer',
                        ),
                      ),
                    if (_isHost)
                      const PopupMenuItem(
                        value: _TableMenu.players,
                        child: Text('Joueurs connectés'),
                      ),
                    if (_isHost && snapshot.phase != GamePhase.waiting)
                      const PopupMenuItem(
                        value: _TableMenu.lobby,
                        child: Text("Revenir à la salle d'attente"),
                      ),
                    const PopupMenuDivider(),
                    PopupMenuItem(
                      value: _TableMenu.quit,
                      child: Text(
                        _isHost ? 'Fermer la table' : 'Quitter la table',
                      ),
                    ),
                  ],
                ),
            ],
            bottom: PreferredSize(
              preferredSize: const Size.fromHeight(30),
              child: Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: ConnectionIndicator(
                  host: widget.hostServer != null,
                  status: widget.clientConnection?.status,
                ),
              ),
            ),
          ),
          body: SalonWidth(
            child: snapshot == null
                ? _ConnectingView(client: widget.clientConnection!)
                : _buildTable(snapshot),
          ),
          bottomNavigationBar: persistentAction == null
              ? null
              : SalonWidth(child: persistentAction),
        ),
      );
    },
  );

  Widget _buildTable(GameSnapshot snapshot) {
    final table = snapshot.phase == GamePhase.waiting
        ? _buildLobby(snapshot)
        : _buildGame(snapshot);
    final client = widget.clientConnection;
    final banner = client == null || client.errorMessage == null
        ? null
        : client.joinRejected
        ? 'Reconnexion refusée\n${client.errorMessage}'
        : client.hostClosed || client.sessionReplaced
        ? client.errorMessage
        : null;
    if (banner == null) return table;

    final colors = Theme.of(context).colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Material(
          color: colors.errorContainer,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            child: Semantics(
              liveRegion: true,
              child: Text(
                banner,
                style: TextStyle(color: colors.onErrorContainer),
              ),
            ),
          ),
        ),
        Expanded(child: table),
      ],
    );
  }

  void _syncCardPrivacy(GameSnapshot snapshot) {
    final key =
        '${snapshot.tableId}:${snapshot.gameKind.name}:${snapshot.handId ?? snapshot.handNumber}';
    if (_privacyHandKey == key) return;
    _privacyHandKey = key;
    _ownCardsVisible = false;
  }

  void _toggleOwnCards() {
    setState(() => _ownCardsVisible = !_ownCardsVisible);
  }

  Widget? _buildPersistentAction(GameSnapshot snapshot) {
    if (snapshot.phase == GamePhase.waiting && _isHost) {
      final connectedPlayers = snapshot.players
          .where(
            (player) =>
                !player.removed && !player.isDealerOnly && player.connected,
          )
          .length;
      return SafeArea(
        minimum: const EdgeInsets.fromLTRB(20, 8, 20, 14),
        child: ElevatedButton.icon(
          onPressed:
              _connected && connectedPlayers >= snapshot.gameKind.minPlayers
              ? () => _hostCommand(TableCommand.startGame)
              : null,
          icon: const Icon(Icons.play_arrow_rounded),
          label: Text(
            connectedPlayers >= snapshot.gameKind.minPlayers
                ? 'LANCER LA PARTIE'
                : 'EN ATTENTE · $connectedPlayers/${snapshot.gameKind.minPlayers}',
          ),
        ),
      );
    }
    if (_online && _isHost && snapshot.phase == GamePhase.showdown) {
      final readyForNextHand =
          snapshot.players
              .where(
                (player) =>
                    player.connected && !player.removed && player.stack > 0,
              )
              .length >=
          snapshot.gameKind.minPlayers;
      return SafeArea(
        minimum: const EdgeInsets.fromLTRB(20, 8, 20, 14),
        child: ElevatedButton.icon(
          onPressed: !_connected
              ? null
              : readyForNextHand
              ? () => _hostCommand(TableCommand.newHand)
              : () => _confirmReturnToLobby(snapshot),
          icon: Icon(
            readyForNextHand ? Icons.play_arrow_rounded : Icons.refresh_rounded,
          ),
          label: Text(readyForNextHand ? 'NOUVELLE MAIN' : 'REVENIR AU SALON'),
        ),
      );
    }
    if (_connected &&
        snapshot.gameKind == GameKind.holdem &&
        snapshot.bettingEnabled &&
        snapshot.allowedActions.isNotEmpty) {
      return SafeArea(
        minimum: const EdgeInsets.fromLTRB(12, 6, 12, 10),
        child: _buildBettingControls(snapshot),
      );
    }
    return null;
  }

  Widget _buildLobby(GameSnapshot snapshot) => SafeArea(
    child: SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(20, 12, 20, 28),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Text(
            "SALLE D'ATTENTE",
            textAlign: TextAlign.center,
            style: Theme.of(context).textTheme.titleMedium?.copyWith(
              letterSpacing: 2,
              color: Colors.white70,
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            '${snapshot.gameKind.displayName} · ${snapshot.tableMode.displayName}',
            textAlign: TextAlign.center,
            style: TextStyle(
              color: Theme.of(context).colorScheme.primary,
              fontWeight: FontWeight.w800,
            ),
          ),
          if (snapshot.bettingEnabled)
            Padding(
              padding: const EdgeInsets.only(top: 5),
              child: Text(
                'Tapis ${snapshot.startingStack} · Blinds ${snapshot.smallBlindAmount}/${snapshot.bigBlindAmount}',
                textAlign: TextAlign.center,
                style: const TextStyle(color: Colors.white54),
              ),
            ),
          const SizedBox(height: 14),
          if (_isHost && _online) ...<Widget>[
            _OnlineInvitation(info: widget.clientConnection!.info),
            const SizedBox(height: 14),
          ] else if (widget.hostServer != null) ...<Widget>[
            Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Row(
                  children: <Widget>[
                    Container(
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: QrImageView(
                        data: widget.hostServer!.connectionInfo.toQrData(),
                        size: 142,
                        padding: EdgeInsets.zero,
                      ),
                    ),
                    const SizedBox(width: 16),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          const Text(
                            'FAITES SCANNER CE QR',
                            style: TextStyle(
                              color: Colors.white60,
                              fontSize: 11,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 1.1,
                            ),
                          ),
                          const SizedBox(height: 8),
                          const Text(
                            'Les téléphones doivent être sur le même Wi-Fi ou hotspot.',
                            style: TextStyle(color: Colors.white70),
                          ),
                          const SizedBox(height: 12),
                          SelectableText(
                            widget.hostServer!.connectionInfo.manualCode,
                            style: const TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 14,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
            if (widget.hostServer!.localAddress == '0.0.0.0')
              const Padding(
                padding: EdgeInsets.only(top: 10),
                child: Text(
                  "Adresse Wi-Fi introuvable. Vérifiez que le Host est connecté au réseau local.",
                  textAlign: TextAlign.center,
                  style: TextStyle(color: Speakeasy.rose),
                ),
              ),
            const SizedBox(height: 14),
          ] else ...<Widget>[
            const Icon(
              Icons.hourglass_top_rounded,
              size: 42,
              color: Colors.white54,
            ),
            const SizedBox(height: 10),
            const Text(
              'En attente du lancement de la partie',
              textAlign: TextAlign.center,
              style: TextStyle(color: Colors.white60),
            ),
            const SizedBox(height: 22),
          ],
          Card(
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  Text(
                    'JOUEURS · ${snapshot.players.where((player) => !player.removed && !player.isDealerOnly).length}/${snapshot.gameKind.maxPlayers}',
                    style: const TextStyle(
                      color: Colors.white60,
                      letterSpacing: 1.4,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 5),
                  PlayerList(
                    players: snapshot.players,
                    dealerPlayerId: snapshot.dealerPlayerId,
                    smallBlindPlayerId: snapshot.smallBlindPlayerId,
                    bigBlindPlayerId: snapshot.bigBlindPlayerId,
                    actingPlayerId: snapshot.actingPlayerId,
                    bettingEnabled: snapshot.bettingEnabled,
                    recipientPlayerId: snapshot.recipientPlayerId,
                  ),
                ],
              ),
            ),
          ),
          if (_isHost) const SizedBox(height: 12),
        ],
      ),
    ),
  );

  Widget _buildGame(GameSnapshot snapshot) =>
      snapshot.gameKind == GameKind.tarot
      ? _buildTarotGame(snapshot)
      : _buildHoldemGame(snapshot);

  Widget _buildHoldemGame(GameSnapshot snapshot) {
    final ownPlayer = snapshot.recipient;
    final alreadyRevealed = ownPlayer?.revealedCards.isNotEmpty == true;
    final handId = snapshot.handId;
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(16, 10, 16, 28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: <Widget>[
                Text(
                  snapshot.phase.frenchLabel,
                  style: TextStyle(
                    color: Theme.of(context).colorScheme.primary,
                    fontWeight: FontWeight.w900,
                    letterSpacing: 1.5,
                  ),
                ),
                const SizedBox(width: 12),
                Text(
                  'Main ${snapshot.handNumber}',
                  style: const TextStyle(color: Colors.white38),
                ),
              ],
            ),
            if (snapshot.bettingEnabled) ...<Widget>[
              const SizedBox(height: 12),
              Card(
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 16,
                    vertical: 12,
                  ),
                  child: Row(
                    children: <Widget>[
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: <Widget>[
                            Text(
                              'POT · ${snapshot.potAmount}',
                              style: const TextStyle(
                                fontSize: 18,
                                fontWeight: FontWeight.w900,
                              ),
                            ),
                            Text(
                              snapshot.currentBet > 0
                                  ? 'Mise actuelle ${snapshot.currentBet}'
                                  : 'Aucune mise sur cette street',
                              style: const TextStyle(color: Colors.white54),
                            ),
                          ],
                        ),
                      ),
                      Text(
                        snapshot.actingPlayerId == null
                            ? 'Tour terminé'
                            : 'À ${snapshot.playerById(snapshot.actingPlayerId)?.name ?? '—'}',
                        style: TextStyle(
                          color:
                              snapshot.actingPlayerId ==
                                  snapshot.recipientPlayerId
                              ? Theme.of(context).colorScheme.primary
                              : Colors.white70,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
            const SizedBox(height: 16),
            if (snapshot.cardsEnabled)
              Container(
                padding: const EdgeInsets.symmetric(
                  vertical: 22,
                  horizontal: 8,
                ),
                decoration: BoxDecoration(
                  gradient: const RadialGradient(
                    colors: [Speakeasy.action, Speakeasy.felt],
                    radius: 1.2,
                  ),
                  borderRadius: BorderRadius.circular(24),
                  border: Border.all(
                    color: Speakeasy.brass.withValues(alpha: .42),
                  ),
                ),
                child: BoardWidget(cards: snapshot.board),
              )
            else
              const _PhysicalCardsBanner(),
            const SizedBox(height: 22),
            if (_online && snapshot.phase == GamePhase.showdown) ...[
              _buildShowdownResult(snapshot),
              const SizedBox(height: 16),
            ],
            if (!snapshot.cardsEnabled)
              const SizedBox.shrink()
            else if (ownPlayer?.isDealerOnly == true)
              const _DealerOnlyBanner()
            else if (snapshot.privateCards.isEmpty)
              _OutOfHandBanner(eliminated: _isEliminated(snapshot))
            else ...<Widget>[
              Text(
                _ownCardsVisible ? 'VOS CARTES' : 'VOS CARTES · MASQUÉES',
                textAlign: TextAlign.center,
                style: const TextStyle(
                  color: Colors.white70,
                  letterSpacing: 2.2,
                  fontWeight: FontWeight.w800,
                ),
              ),
              const SizedBox(height: 12),
              FittedBox(
                fit: BoxFit.scaleDown,
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: <Widget>[
                    PokerCardWidget(
                      card: _ownCardsVisible && snapshot.privateCards.isNotEmpty
                          ? snapshot.privateCards[0]
                          : null,
                      faceDown: !_ownCardsVisible,
                    ),
                    const SizedBox(width: 15),
                    PokerCardWidget(
                      card: _ownCardsVisible && snapshot.privateCards.length > 1
                          ? snapshot.privateCards[1]
                          : null,
                      faceDown: !_ownCardsVisible,
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              FilledButton.tonalIcon(
                onPressed: _toggleOwnCards,
                icon: Icon(
                  _ownCardsVisible
                      ? Icons.visibility_off_outlined
                      : Icons.visibility_outlined,
                ),
                label: Text(
                  _ownCardsVisible ? 'MASQUER MES CARTES' : 'VOIR MES CARTES',
                ),
              ),
              const SizedBox(height: 5),
              const Text(
                'Confidentiel · visible uniquement sur ce téléphone',
                textAlign: TextAlign.center,
                style: TextStyle(color: Colors.white38, fontSize: 12),
              ),
            ],
            const SizedBox(height: 18),
            if (snapshot.bettingEnabled &&
                snapshot.allowedActions.isEmpty) ...<Widget>[
              _buildBettingControls(snapshot),
              const SizedBox(height: 12),
            ],
            if (handId != null &&
                snapshot.cardsEnabled &&
                ownPlayer?.isDealerOnly != true &&
                snapshot.privateCards.isNotEmpty &&
                !alreadyRevealed)
              OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size.fromHeight(48),
                ),
                onPressed: _connected
                    ? () => _confirmPublicReveal(handId, tarot: false)
                    : null,
                icon: const Icon(Icons.groups_outlined),
                label: const Text('MONTRER MES CARTES À LA TABLE'),
              ),
            if (!_online &&
                snapshot.phase == GamePhase.showdown &&
                snapshot.bettingEnabled) ...<Widget>[
              _buildShowdownResult(snapshot),
              const SizedBox(height: 12),
            ],
            if (_isHost && !_online) ...<Widget>[
              const SizedBox(height: 14),
              ElevatedButton(
                onPressed:
                    _connected &&
                        (!snapshot.bettingEnabled ||
                            snapshot.bettingRoundComplete) &&
                        snapshot.pendingPots.isEmpty
                    ? () => _hostCommand(_hostPhaseCommand(snapshot.phase))
                    : null,
                child: Text(_hostPhaseLabel(snapshot)),
              ),
              if (snapshot.phase == GamePhase.showdown &&
                  snapshot.cardsEnabled) ...<Widget>[
                const SizedBox(height: 10),
                TextButton.icon(
                  onPressed: () => _hostCommand(TableCommand.revealAllCards),
                  icon: const Icon(Icons.visibility),
                  label: const Text('Révéler toutes les cartes'),
                ),
              ],
            ],
            const SizedBox(height: 22),
            Text(
              'JOUEURS · Dealer : ${snapshot.dealer?.name ?? '—'}',
              style: const TextStyle(
                color: Colors.white60,
                letterSpacing: 1.2,
                fontWeight: FontWeight.w800,
              ),
            ),
            const SizedBox(height: 3),
            Text(
              'SB : ${snapshot.playerById(snapshot.smallBlindPlayerId)?.name ?? '—'}  ·  BB : ${snapshot.playerById(snapshot.bigBlindPlayerId)?.name ?? '—'}',
              style: const TextStyle(color: Colors.white54, fontSize: 12),
            ),
            const SizedBox(height: 5),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(7),
                child: PlayerList(
                  players: snapshot.players,
                  dealerPlayerId: snapshot.dealerPlayerId,
                  smallBlindPlayerId: snapshot.smallBlindPlayerId,
                  bigBlindPlayerId: snapshot.bigBlindPlayerId,
                  actingPlayerId: snapshot.actingPlayerId,
                  bettingEnabled: snapshot.bettingEnabled,
                  recipientPlayerId: snapshot.recipientPlayerId,
                  hideRecipientRevealedCards: !_ownCardsVisible,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  bool _isEliminated(GameSnapshot snapshot) {
    final ownPlayer = snapshot.recipient;
    return snapshot.bettingEnabled && ownPlayer != null && ownPlayer.stack <= 0;
  }

  Widget _buildTarotGame(GameSnapshot snapshot) {
    final ownPlayer = snapshot.recipient;
    final alreadyRevealed = ownPlayer?.revealedCards.isNotEmpty == true;
    final handId = snapshot.handId;
    final participantCount = snapshot.players
        .where((player) => !player.removed && !player.isDealerOnly)
        .length;
    final kittySize = participantCount == 5 ? 3 : 6;
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(16, 10, 16, 28),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: <Widget>[
                Text(
                  snapshot.phase == GamePhase.showdown
                      ? 'FIN DE MANCHE'
                      : 'TAROT',
                  style: TextStyle(
                    color: Theme.of(context).colorScheme.primary,
                    fontWeight: FontWeight.w900,
                    letterSpacing: 1.5,
                  ),
                ),
                const SizedBox(width: 12),
                Text(
                  'Donne ${snapshot.handNumber}',
                  style: const TextStyle(color: Colors.white38),
                ),
              ],
            ),
            const SizedBox(height: 16),
            Container(
              padding: const EdgeInsets.symmetric(vertical: 22, horizontal: 8),
              decoration: BoxDecoration(
                color: Speakeasy.felt,
                borderRadius: BorderRadius.circular(28),
                border: Border.all(color: Colors.white10),
              ),
              child: TarotKittyWidget(
                cards: snapshot.kitty,
                hiddenCardCount: kittySize,
              ),
            ),
            const SizedBox(height: 22),
            if (ownPlayer?.isDealerOnly == true)
              const _DealerOnlyBanner()
            else if (snapshot.privateCards.isEmpty)
              _OutOfHandBanner(eliminated: _isEliminated(snapshot))
            else ...<Widget>[
              Text(
                _ownCardsVisible
                    ? 'VOTRE JEU · ${snapshot.privateCards.length} CARTES'
                    : 'VOTRE JEU · MASQUÉ',
                textAlign: TextAlign.center,
                style: const TextStyle(
                  color: Colors.white70,
                  letterSpacing: 1.7,
                  fontWeight: FontWeight.w800,
                ),
              ),
              const SizedBox(height: 12),
              if (_ownCardsVisible)
                TarotHandWidget(cards: snapshot.privateCards)
              else
                _HiddenTarotHand(cardCount: snapshot.privateCards.length),
              const SizedBox(height: 12),
              FilledButton.tonalIcon(
                onPressed: _toggleOwnCards,
                icon: Icon(
                  _ownCardsVisible
                      ? Icons.visibility_off_outlined
                      : Icons.visibility_outlined,
                ),
                label: Text(
                  _ownCardsVisible ? 'MASQUER MON JEU' : 'VOIR MON JEU',
                ),
              ),
              const SizedBox(height: 5),
              const Text(
                'Confidentiel · visible uniquement sur ce téléphone',
                textAlign: TextAlign.center,
                style: TextStyle(color: Colors.white38, fontSize: 12),
              ),
              const SizedBox(height: 18),
              if (handId != null && !alreadyRevealed)
                OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size.fromHeight(48),
                  ),
                  onPressed: _isHost
                      ? () => _confirmPublicReveal(handId, tarot: true)
                      : widget.clientConnection!.status ==
                            ClientConnectionStatus.connected
                      ? () => _confirmPublicReveal(handId, tarot: true)
                      : null,
                  icon: const Icon(Icons.groups_outlined),
                  label: const Text('MONTRER MON JEU À LA TABLE'),
                ),
            ],
            if (_isHost) ...<Widget>[
              const SizedBox(height: 14),
              if (snapshot.phase == GamePhase.tarotPlay) ...<Widget>[
                if (snapshot.kitty.isEmpty)
                  ElevatedButton(
                    onPressed: () => _hostCommand(TableCommand.revealKitty),
                    child: const Text('AFFICHER LE CHIEN'),
                  ),
                const SizedBox(height: 10),
                OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size.fromHeight(52),
                  ),
                  onPressed: () => _hostCommand(TableCommand.finishTarotRound),
                  child: const Text('TERMINER LA MANCHE'),
                ),
              ] else if (snapshot.phase == GamePhase.showdown) ...<Widget>[
                ElevatedButton(
                  onPressed: () => _hostCommand(TableCommand.newHand),
                  child: const Text('NOUVELLE DONNE'),
                ),
                const SizedBox(height: 10),
                TextButton.icon(
                  onPressed: () => _hostCommand(TableCommand.revealAllCards),
                  icon: const Icon(Icons.visibility),
                  label: const Text('Révéler tous les jeux'),
                ),
              ],
            ],
            const SizedBox(height: 22),
            Text(
              'JOUEURS · Donneur : ${snapshot.dealer?.name ?? '—'}',
              style: const TextStyle(
                color: Colors.white60,
                letterSpacing: 1.2,
                fontWeight: FontWeight.w800,
              ),
            ),
            const SizedBox(height: 5),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(7),
                child: PlayerList(
                  players: snapshot.players,
                  dealerPlayerId: snapshot.dealerPlayerId,
                  smallBlindPlayerId: snapshot.smallBlindPlayerId,
                  bigBlindPlayerId: snapshot.bigBlindPlayerId,
                  actingPlayerId: snapshot.actingPlayerId,
                  bettingEnabled: snapshot.bettingEnabled,
                  recipientPlayerId: snapshot.recipientPlayerId,
                  hideRecipientRevealedCards: !_ownCardsVisible,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  TableCommand _hostPhaseCommand(GamePhase phase) => switch (phase) {
    GamePhase.preflop => TableCommand.revealFlop,
    GamePhase.flop => TableCommand.revealTurn,
    GamePhase.turn => TableCommand.revealRiver,
    GamePhase.river => TableCommand.finishHand,
    GamePhase.tarotPlay => TableCommand.finishTarotRound,
    GamePhase.showdown => TableCommand.newHand,
    GamePhase.waiting => TableCommand.startGame,
  };

  void _hostCommand(TableCommand command, {String? playerId}) {
    final local = widget.hostServer;
    if (local == null) {
      if (_connected) {
        widget.clientConnection!.performHostCommand(
          command,
          playerId: playerId,
        );
      }
      return;
    }
    _runHost(switch (command) {
      TableCommand.startGame => local.startGame,
      TableCommand.revealFlop => local.revealFlop,
      TableCommand.revealTurn => local.revealTurn,
      TableCommand.revealRiver => local.revealRiver,
      TableCommand.finishHand => local.finishHand,
      TableCommand.newHand => local.newHand,
      TableCommand.revealAllCards => local.revealAllCards,
      TableCommand.revealKitty => local.revealKitty,
      TableCommand.finishTarotRound => local.finishTarotRound,
      TableCommand.returnToLobby => local.returnToLobby,
      TableCommand.changeDealer => () => local.changeDealer(playerId!),
      TableCommand.removePlayer => () => local.removePlayer(playerId!),
    });
  }

  String _hostPhaseLabel(GameSnapshot snapshot) => switch (snapshot.phase) {
    GamePhase.preflop =>
      snapshot.cardsEnabled ? 'AFFICHER LE FLOP' : 'PASSER AU FLOP',
    GamePhase.flop =>
      snapshot.cardsEnabled ? 'AFFICHER LA TURN' : 'PASSER À LA TURN',
    GamePhase.turn =>
      snapshot.cardsEnabled ? 'AFFICHER LA RIVER' : 'PASSER À LA RIVER',
    GamePhase.river => 'TERMINER LA MAIN',
    GamePhase.tarotPlay => 'TERMINER LA MANCHE',
    GamePhase.showdown => 'NOUVELLE MAIN',
    GamePhase.waiting => 'LANCER LA PARTIE',
  };

  Widget _buildBettingControls(GameSnapshot snapshot) {
    if (snapshot.phase == GamePhase.showdown) {
      return const SizedBox.shrink();
    }
    if (snapshot.allowedActions.isEmpty) {
      final actor = snapshot.playerById(snapshot.actingPlayerId);
      return Text(
        snapshot.bettingRoundComplete
            ? (_online ? 'Distribution en cours…' : 'Tour de mise terminé.')
            : actor == null
            ? 'En attente…'
            : 'En attente de ${actor.name}…',
        textAlign: TextAlign.center,
        style: const TextStyle(color: Colors.white54),
      );
    }
    return Card(
      color: Theme.of(context).colorScheme.primary.withValues(alpha: 0.12),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            const Text(
              'À VOUS DE PARLER',
              textAlign: TextAlign.center,
              style: TextStyle(fontWeight: FontWeight.w900, letterSpacing: 1.4),
            ),
            const SizedBox(height: 12),
            Wrap(
              alignment: WrapAlignment.center,
              spacing: 8,
              runSpacing: 8,
              children: <Widget>[
                if (snapshot.allowedActions.contains(BettingAction.fold))
                  OutlinedButton(
                    style: OutlinedButton.styleFrom(
                      foregroundColor: Speakeasy.rose,
                      side: BorderSide(
                        color: Speakeasy.rose.withValues(alpha: .48),
                      ),
                    ),
                    onPressed: () => _dispatchBetAction(BettingAction.fold),
                    child: const Text('FOLD'),
                  ),
                if (snapshot.allowedActions.contains(BettingAction.check))
                  FilledButton.tonal(
                    onPressed: () => _dispatchBetAction(BettingAction.check),
                    child: const Text('CHECK'),
                  ),
                if (snapshot.allowedActions.contains(BettingAction.call))
                  FilledButton.tonal(
                    onPressed: () => _dispatchBetAction(BettingAction.call),
                    child: Text('SUIVRE · ${snapshot.callAmount}'),
                  ),
                if (snapshot.allowedActions.contains(BettingAction.raise))
                  FilledButton(
                    onPressed: () => _showRaiseDialog(snapshot),
                    child: Text(
                      snapshot.currentBet == 0 ? 'MISER' : 'RELANCER',
                    ),
                  ),
                if (snapshot.allowedActions.contains(BettingAction.allIn))
                  TextButton(
                    onPressed: () => _confirmAllIn(snapshot),
                    child: Text('ALL-IN · ${snapshot.maxRaiseTo}'),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  void _dispatchBetAction(BettingAction action, {int? raiseTo}) {
    if (widget.hostServer != null) {
      _runHost(
        () => widget.hostServer!.performHostBetAction(action, raiseTo: raiseTo),
      );
    } else {
      widget.clientConnection!.performBetAction(action, raiseTo: raiseTo);
    }
  }

  Future<void> _confirmPublicReveal(int handId, {required bool tarot}) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        icon: const Icon(Icons.groups_outlined),
        title: Text(tarot ? 'Montrer votre jeu ?' : 'Montrer vos cartes ?'),
        content: const Text(
          'Tous les joueurs de la table pourront les voir. Cette action ne peut pas être annulée pendant la main.',
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('ANNULER'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('MONTRER À LA TABLE'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted || _snapshot?.handId != handId) return;
    if (widget.hostServer != null) {
      _runHost(() => widget.hostServer!.revealOwnCards(handId));
    } else {
      widget.clientConnection!.revealCards(handId);
    }
  }

  Future<void> _showRaiseDialog(GameSnapshot snapshot) async {
    final minimum = snapshot.minRaiseTo;
    if (minimum == null) return;
    final amount = await showDialog<int>(
      context: context,
      builder: (context) =>
          _RaiseDialog(minimum: minimum, maximum: snapshot.maxRaiseTo),
    );
    if (amount != null && mounted && _sameBettingTurn(snapshot)) {
      _dispatchBetAction(BettingAction.raise, raiseTo: amount);
    }
  }

  bool _sameBettingTurn(GameSnapshot previous) {
    final current = _snapshot;
    return _connected &&
        current != null &&
        current.handId == previous.handId &&
        current.phase == previous.phase &&
        current.actingPlayerId == previous.actingPlayerId &&
        current.currentBet == previous.currentBet &&
        current.maxRaiseTo == previous.maxRaiseTo;
  }

  Future<void> _confirmAllIn(GameSnapshot snapshot) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Confirmer le all-in ?'),
        content: Text(
          'Votre mise totale sur cette street sera de ${snapshot.maxRaiseTo}.',
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('ANNULER'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('ALL-IN'),
          ),
        ],
      ),
    );
    if (confirmed == true && mounted && _sameBettingTurn(snapshot)) {
      _dispatchBetAction(BettingAction.allIn);
    }
  }

  Widget _buildShowdownResult(GameSnapshot snapshot) {
    if (snapshot.lastPayouts.isEmpty && snapshot.pendingPots.isEmpty) {
      return const SizedBox.shrink();
    }
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        if (snapshot.lastPayouts.isNotEmpty) ...<Widget>[
          Card(
            color: Theme.of(
              context,
            ).colorScheme.primary.withValues(alpha: 0.13),
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  const Text(
                    'RÉSULTAT DE LA MAIN',
                    style: TextStyle(
                      fontWeight: FontWeight.w900,
                      letterSpacing: 1.2,
                    ),
                  ),
                  const SizedBox(height: 10),
                  for (final payout in snapshot.lastPayouts)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 4),
                      child: Row(
                        children: <Widget>[
                          const Icon(Icons.emoji_events_rounded, size: 21),
                          const SizedBox(width: 9),
                          Expanded(
                            child: Text(
                              '${snapshot.playerById(payout.playerId)?.name ?? 'Joueur'}${payout.handLabel == null ? '' : ' · ${payout.handLabel}'}',
                              style: const TextStyle(
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                          Text(
                            '+${payout.amount}',
                            style: TextStyle(
                              color: Theme.of(context).colorScheme.primary,
                              fontWeight: FontWeight.w900,
                              fontSize: 18,
                            ),
                          ),
                        ],
                      ),
                    ),
                ],
              ),
            ),
          ),
          if (snapshot.pendingPots.isNotEmpty) const SizedBox(height: 9),
        ],
        for (var index = 0; index < snapshot.pendingPots.length; index += 1)
          Padding(
            padding: const EdgeInsets.only(bottom: 9),
            child: _buildPotDeclaration(
              snapshot,
              snapshot.pendingPots[index],
              index,
            ),
          ),
      ],
    );
  }

  Widget _buildPotDeclaration(
    GameSnapshot snapshot,
    PendingPotView pot,
    int index,
  ) {
    final eligible = pot.eligiblePlayerIds.contains(snapshot.recipientPlayerId);
    final declaration = pot.declarations[snapshot.recipientPlayerId];
    final potLabel = (pot.label != null && pot.label!.isNotEmpty)
        ? pot.label!
        : (index == 0 ? 'POT PRINCIPAL' : 'SIDE POT');
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Text(
              '$potLabel · ${pot.amount}',
              style: const TextStyle(fontWeight: FontWeight.w900),
            ),
            const SizedBox(height: 4),
            Text(
              '${pot.declarations.length}/${pot.eligiblePlayerIds.length} joueurs ont confirmé',
              style: const TextStyle(color: Colors.white54),
            ),
            const SizedBox(height: 12),
            if (!eligible)
              const Text(
                'Vous n’êtes pas éligible à ce pot.',
                textAlign: TextAlign.center,
              )
            else if (declaration != null)
              Text(
                declaration
                    ? '✓ Vous vous déclarez gagnant'
                    : '✓ Vous ne gagnez pas ce pot',
                textAlign: TextAlign.center,
                style: TextStyle(
                  color: Theme.of(context).colorScheme.primary,
                  fontWeight: FontWeight.w700,
                ),
              )
            else
              Row(
                children: <Widget>[
                  Expanded(
                    child: OutlinedButton(
                      onPressed: () => _dispatchPotDeclaration(pot.id, false),
                      child: const Text('JE NE GAGNE PAS'),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: FilledButton(
                      onPressed: () => _dispatchPotDeclaration(pot.id, true),
                      child: const Text('JE GAGNE'),
                    ),
                  ),
                ],
              ),
          ],
        ),
      ),
    );
  }

  void _dispatchPotDeclaration(int potId, bool wins) {
    if (widget.hostServer != null) {
      _runHost(
        () => widget.hostServer!.declareHostPotResult(potId, wins: wins),
      );
    } else {
      widget.clientConnection!.declarePotResult(potId, wins: wins);
    }
  }

  void _runHost(VoidCallback action) {
    try {
      action();
    } on GameException catch (error) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(error.message)));
    }
  }

  bool _canChangeDealer(GameSnapshot snapshot) =>
      snapshot.phase != GamePhase.waiting &&
      (!snapshot.bettingEnabled ||
          (snapshot.phase == GamePhase.showdown &&
              snapshot.pendingPots.isEmpty));

  Future<void> _handleMenu(_TableMenu value, GameSnapshot snapshot) async {
    switch (value) {
      case _TableMenu.dealer:
        await _showDealerDialog(snapshot);
      case _TableMenu.players:
        await _showPlayersDialog(snapshot);
      case _TableMenu.lobby:
        await _confirmReturnToLobby(snapshot);
      case _TableMenu.quit:
        await _quit();
    }
  }

  Future<void> _confirmReturnToLobby(GameSnapshot snapshot) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text("Revenir à la salle d'attente ?"),
        content: Text(
          snapshot.bettingEnabled
              ? 'La main en cours sera effacée, les pots seront vidés et tous les joueurs retrouveront leur tapis initial.'
              : 'La main en cours sera effacée.',
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('ANNULER'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('REVENIR AU SALON'),
          ),
        ],
      ),
    );
    if (confirmed == true && mounted) {
      _hostCommand(TableCommand.returnToLobby);
    }
  }

  Future<void> _showDealerDialog(GameSnapshot snapshot) async {
    final playerId = await showDialog<String>(
      context: context,
      builder: (context) => SimpleDialog(
        title: Text(
          snapshot.gameKind == GameKind.tarot
              ? 'Changer le donneur'
              : 'Changer le Dealer',
        ),
        children: <Widget>[
          for (final player in snapshot.players.where(
            (player) =>
                !player.removed &&
                player.connected &&
                !player.isDealerOnly &&
                (!snapshot.bettingEnabled || player.stack > 0),
          ))
            SimpleDialogOption(
              onPressed: () => Navigator.of(context).pop(player.id),
              child: Text(player.name),
            ),
        ],
      ),
    );
    if (playerId != null) {
      _hostCommand(TableCommand.changeDealer, playerId: playerId);
    }
  }

  Future<void> _showPlayersDialog(GameSnapshot snapshot) => showDialog<void>(
    context: context,
    builder: (dialogContext) => AlertDialog(
      title: const Text('Joueurs connectés'),
      content: SizedBox(
        width: double.maxFinite,
        child: ListView(
          shrinkWrap: true,
          children: <Widget>[
            for (final player in snapshot.players)
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: Icon(
                  Icons.circle,
                  size: 10,
                  color: player.connected ? Speakeasy.mint : Colors.grey,
                ),
                title: Text(player.name),
                subtitle: Text(player.connected ? 'Connecté' : 'Déconnecté'),
                trailing: !player.connected && !player.isHost && !player.removed
                    ? TextButton(
                        onPressed: () {
                          Navigator.of(dialogContext).pop();
                          _hostCommand(
                            TableCommand.removePlayer,
                            playerId: player.id,
                          );
                        },
                        child: const Text('SUPPRIMER'),
                      )
                    : null,
              ),
          ],
        ),
      ),
      actions: <Widget>[
        TextButton(
          onPressed: () => Navigator.of(dialogContext).pop(),
          child: const Text('FERMER'),
        ),
      ],
    ),
  );

  Future<void> _quit() async {
    if (_leaving) return;
    _leaving = true;
    try {
      final detachOnly =
          _online &&
          widget.clientConnection?.status ==
              ClientConnectionStatus.reconnecting;
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: Text(
            detachOnly
                ? 'Quitter cet écran ?'
                : _isHost
                ? 'Fermer la table ?'
                : 'Quitter la table ?',
          ),
          content: Text(
            detachOnly
                ? 'Gardez le code et votre pseudo pour reprendre votre place.'
                : _isHost
                ? 'Tous les joueurs seront déconnectés.'
                : 'Votre place sera libérée définitivement.',
          ),
          actions: <Widget>[
            TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: const Text('ANNULER'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(context, true),
              child: const Text('CONFIRMER'),
            ),
          ],
        ),
      );
      if (confirmed != true || !mounted) return;
      if (detachOnly ||
          (_online &&
              widget.clientConnection?.status ==
                  ClientConnectionStatus.reconnecting)) {
        Navigator.of(context).pop();
        return;
      }
      if (widget.hostServer != null) {
        await widget.hostServer!.stop();
      } else {
        await widget.clientConnection!.leave();
      }
      if (mounted) Navigator.of(context).pop();
    } finally {
      _leaving = false;
    }
  }

  Future<void> _leaveBeforeFirstState() async {
    if (_leaving) return;
    _leaving = true;
    try {
      await widget.clientConnection!.leave();
      if (mounted) Navigator.of(context).pop();
    } finally {
      _leaving = false;
    }
  }
}

class _OnlineInvitation extends StatelessWidget {
  const _OnlineInvitation({required this.info});
  final TableConnectionInfo info;

  Future<void> _copy(BuildContext context, String value, String message) async {
    await Clipboard.setData(ClipboardData(text: value));
    if (context.mounted) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(message)));
    }
  }

  @override
  Widget build(BuildContext context) => Card(
    child: Padding(
      padding: const EdgeInsets.all(20),
      child: Column(
        children: [
          const Text('INVITATION PRIVÉE'),
          const SizedBox(height: 4),
          SelectableText(
            info.manualCode,
            textAlign: TextAlign.center,
            style: const TextStyle(
              color: Speakeasy.mint,
              fontSize: 28,
              fontWeight: FontWeight.w700,
              letterSpacing: 4,
            ),
          ),
          const SizedBox(height: 5),
          const Text('Envoyez le code ou le lien à vos amis.'),
          const SizedBox(height: 14),
          Wrap(
            alignment: WrapAlignment.center,
            spacing: 8,
            runSpacing: 6,
            children: [
              OutlinedButton.icon(
                onPressed: () => _copy(context, info.manualCode, 'Code copié'),
                icon: const Icon(Icons.copy_rounded),
                label: const Text('Copier le code'),
              ),
              FilledButton.icon(
                onPressed: () =>
                    _copy(context, info.inviteLink.toString(), 'Lien copié'),
                icon: const Icon(Icons.link_rounded),
                label: const Text('Copier le lien'),
              ),
            ],
          ),
        ],
      ),
    ),
  );
}

class _RaiseDialog extends StatefulWidget {
  const _RaiseDialog({required this.minimum, required this.maximum});

  final int minimum;
  final int maximum;

  @override
  State<_RaiseDialog> createState() => _RaiseDialogState();
}

class _RaiseDialogState extends State<_RaiseDialog> {
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _controller;

  @override
  void initState() {
    super.initState();
    _controller = TextEditingController(text: '${widget.minimum}');
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: const Text('Relancer à'),
    content: Form(
      key: _formKey,
      child: TextFormField(
        controller: _controller,
        autofocus: true,
        keyboardType: TextInputType.number,
        decoration: InputDecoration(
          labelText: 'Mise totale sur la street',
          helperText: 'De ${widget.minimum} à ${widget.maximum}',
        ),
        validator: (value) {
          final amount = int.tryParse(value ?? '');
          if (amount == null ||
              amount < widget.minimum ||
              amount > widget.maximum) {
            return 'Montant invalide';
          }
          return null;
        },
      ),
    ),
    actions: <Widget>[
      TextButton(
        onPressed: () => Navigator.pop(context),
        child: const Text('ANNULER'),
      ),
      FilledButton(
        onPressed: () {
          if (_formKey.currentState!.validate()) {
            Navigator.pop(context, int.parse(_controller.text));
          }
        },
        child: const Text('RELANCER'),
      ),
    ],
  );
}

class _DealerOnlyBanner extends StatelessWidget {
  const _DealerOnlyBanner();

  @override
  Widget build(BuildContext context) => Card(
    child: Padding(
      padding: const EdgeInsets.all(18),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: <Widget>[
          Icon(
            Icons.casino_outlined,
            color: Theme.of(context).colorScheme.secondary,
          ),
          const SizedBox(width: 10),
          const Flexible(
            child: Text(
              'Mode croupier · aucune carte distribuée',
              textAlign: TextAlign.center,
              style: TextStyle(fontWeight: FontWeight.w700),
            ),
          ),
        ],
      ),
    ),
  );
}

class _OutOfHandBanner extends StatelessWidget {
  const _OutOfHandBanner({required this.eliminated});

  final bool eliminated;

  @override
  Widget build(BuildContext context) => Card(
    child: Padding(
      padding: const EdgeInsets.all(18),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: <Widget>[
          Icon(
            eliminated ? Icons.block_outlined : Icons.event_busy_outlined,
            color: Theme.of(context).colorScheme.secondary,
          ),
          const SizedBox(width: 10),
          Flexible(
            child: Text(
              eliminated
                  ? 'Éliminé · plus de jetons, aucune carte pour cette donne'
                  : 'Absent de cette donne · aucune carte reçue',
              textAlign: TextAlign.center,
              style: const TextStyle(fontWeight: FontWeight.w700),
            ),
          ),
        ],
      ),
    ),
  );
}

class _HiddenTarotHand extends StatelessWidget {
  const _HiddenTarotHand({required this.cardCount});

  final int cardCount;

  @override
  Widget build(BuildContext context) => Semantics(
    label: '$cardCount cartes masquées',
    child: Container(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
      decoration: BoxDecoration(
        color: Speakeasy.felt,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: Speakeasy.brass),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: <Widget>[
          const Icon(Icons.lock_outline_rounded, size: 30),
          const SizedBox(width: 12),
          Text(
            '$cardCount CARTES MASQUÉES',
            style: const TextStyle(
              fontWeight: FontWeight.w900,
              letterSpacing: 1.2,
            ),
          ),
        ],
      ),
    ),
  );
}

class _PhysicalCardsBanner extends StatelessWidget {
  const _PhysicalCardsBanner();

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(18),
    decoration: BoxDecoration(
      color: Speakeasy.felt,
      borderRadius: BorderRadius.circular(24),
      border: Border.all(color: Colors.white10),
    ),
    child: const Row(
      children: <Widget>[
        Icon(Icons.style_outlined, size: 32),
        SizedBox(width: 14),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Text(
                'CARTES PHYSIQUES',
                style: TextStyle(fontWeight: FontWeight.w900),
              ),
              SizedBox(height: 3),
              Text(
                'Distribuez et révélez les cartes sur la table. L’app orchestre les mises.',
                style: TextStyle(color: Colors.white60),
              ),
            ],
          ),
        ),
      ],
    ),
  );
}

class _ConnectingView extends StatelessWidget {
  const _ConnectingView({required this.client});

  final ClientConnection client;

  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(28),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          if (client.status != ClientConnectionStatus.disconnected)
            const CircularProgressIndicator(),
          const SizedBox(height: 20),
          Text(
            client.errorMessage ?? 'Connexion à la table…',
            textAlign: TextAlign.center,
            style: TextStyle(
              color: client.errorMessage == null
                  ? Colors.white70
                  : Colors.redAccent,
            ),
          ),
          if (client.status == ClientConnectionStatus.reconnecting) ...<Widget>[
            const SizedBox(height: 8),
            const Text(
              'La reconnexion est automatique.',
              style: TextStyle(color: Colors.white38),
            ),
          ],
        ],
      ),
    ),
  );
}
