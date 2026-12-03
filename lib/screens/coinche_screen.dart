import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../coinche/coinche_bot.dart';
import '../coinche/coinche_game.dart';
import '../coinche/coinche_rules.dart';
import '../models/playing_card.dart';
import '../theme/speakeasy.dart';

const _seats = ['Vous', 'Camille', 'Sacha', 'Lou'];
const _teams = ['Vous et Sacha', 'Camille et Lou'];

class CoincheScreen extends StatefulWidget {
  const CoincheScreen({super.key});

  @override
  State<CoincheScreen> createState() => _CoincheScreenState();
}

class _CoincheScreenState extends State<CoincheScreen> {
  final _amount = TextEditingController();
  CoincheGame? _game;
  CoincheMode _mode = CoincheMode.spades;
  int _target = 1000;
  bool _variants = false;
  Timer? _timer;

  @override
  void dispose() {
    _timer?.cancel();
    _amount.dispose();
    super.dispose();
  }

  void _start() {
    setState(() {
      _game = CoincheGame(target: _target, variants: _variants);
      _mode = CoincheMode.spades;
      _amount.text = '80';
    });
    _schedule();
  }

  void _update(VoidCallback action) {
    final game = _game!;
    final oldMinimum = game.minimumBid;
    final oldDeal = game.dealNumber;
    setState(() {
      action();
      if (game.dealNumber != oldDeal || game.minimumBid != oldMinimum) {
        _amount.text = '${game.minimumBid}';
      }
    });
    _schedule();
  }

  void _schedule() {
    _timer?.cancel();
    final game = _game!;
    if (game.phase == CoinchePhase.trickComplete) {
      _timer = Timer(
        const Duration(milliseconds: 1250),
        () => _update(game.collectTrick),
      );
    } else if (game.phase != CoinchePhase.dealComplete && game.turn != 0) {
      _timer = Timer(
        const Duration(milliseconds: 490),
        () => _update(() => playCoincheBotTurn(game)),
      );
    }
  }

  void _showDetails(String title, Widget content) => showDialog<void>(
    context: context,
    builder: (context) => AlertDialog(
      title: Text(title),
      content: SingleChildScrollView(child: content),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Fermer'),
        ),
      ],
    ),
  );

  void _showRules() => _showDetails(
    'Règles de la coinche',
    const Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Quatre joueurs, deux équipes. Votre partenaire est assis en face de vous. Chaque donne commence avec huit cartes par joueur.',
        ),
        SizedBox(height: 12),
        Text(
          'Les enchères commencent à 80 et montent par dizaines. Un capot engage à gagner les huit plis. La défense peut coincher et les preneurs peuvent surcoincher.',
        ),
        SizedBox(height: 12),
        Text(
          'Fournissez la couleur demandée. Si vous en manquez et que votre partenaire ne tient pas le pli, coupez si possible. À l’atout, montez quand la règle l’impose. La table indique les cartes jouables.',
        ),
        SizedBox(height: 12),
        Text(
          'Hors atout, l’as domine le dix, puis viennent le roi, la dame, le valet, le 9, le 8 et le 7. À l’atout, le valet et le 9 passent devant l’as.',
        ),
        SizedBox(height: 12),
        Text(
          'Les annonces et la belote sont déclarées automatiquement. Les preneurs doivent atteindre leur contrat et dépasser la défense. Le dernier pli rapporte 10 points, ou 100 en cas de capot.',
        ),
        SizedBox(height: 12),
        Text(
          'Les options Sans Atout et Tout Atout modifient la valeur des cartes. À Tout Atout, montez dans la couleur demandée si vous le pouvez.',
        ),
      ],
    ),
  );

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('Coinche'),
      actions: [
        IconButton(
          onPressed: _showRules,
          icon: const Icon(Icons.help_outline),
          tooltip: 'Règles du jeu',
        ),
      ],
    ),
    body: SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 28),
        child: SalonWidth(
          maxWidth: 850,
          child: _game == null ? _setup() : _table(_game!),
        ),
      ),
    ),
  );

  Widget _setup() => SalonWidth(
    maxWidth: 510,
    child: Card(
      margin: const EdgeInsets.symmetric(vertical: 22),
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'Prenez place à la coinche',
              style: Theme.of(context).textTheme.headlineMedium,
            ),
            const SizedBox(height: 8),
            const Text(
              'Jouez en équipe avec Sacha face à Camille et Lou. Les trois autres places sont tenues par des joueurs virtuels.',
            ),
            const SizedBox(height: 22),
            DropdownButtonFormField<int>(
              initialValue: _target,
              decoration: const InputDecoration(
                labelText: 'Objectif de la partie',
              ),
              items: [
                for (final points in [500, 1000, 1500])
                  DropdownMenuItem(
                    value: points,
                    child: Text('$points points'),
                  ),
              ],
              onChanged: (value) => setState(() => _target = value!),
            ),
            const SizedBox(height: 12),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Sans Atout et Tout Atout'),
              subtitle: const Text(
                'Ajouter ces deux contrats aux quatre couleurs.',
              ),
              value: _variants,
              onChanged: (value) => setState(() => _variants = value),
            ),
            const SizedBox(height: 18),
            FilledButton(
              onPressed: _start,
              child: const Text('Commencer la partie'),
            ),
          ],
        ),
      ),
    ),
  );

  Widget _table(CoincheGame game) {
    final contract = game.contract;
    final lastNotice = game.notices.lastOrNull;
    final playing = game.phase == CoinchePhase.playing;
    final legal = playing && game.turn == 0
        ? game.legalCards
        : const <PlayingCard>[];
    final cards = game.hand(0);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            for (var team = 0; team < 2; team++)
              Expanded(
                child: Padding(
                  padding: EdgeInsets.only(
                    left: team == 0 ? 0 : 4,
                    right: team == 0 ? 4 : 0,
                  ),
                  child: _score(game, team),
                ),
              ),
          ],
        ),
        const SizedBox(height: 10),
        Semantics(
          liveRegion: true,
          child: Text(
            _status(game),
            textAlign: TextAlign.center,
            style: const TextStyle(fontWeight: FontWeight.w700),
          ),
        ),
        const SizedBox(height: 4),
        Text(
          'Donne ${game.dealNumber} · ${contract == null ? 'Enchères' : '${contract.label}${game.multiplier > 1 ? ' ×${game.multiplier}' : ''} · ${_teams[contract.team]}'}',
          textAlign: TextAlign.center,
          style: const TextStyle(color: Speakeasy.muted),
        ),
        const SizedBox(height: 10),
        _felt(game),
        if (lastNotice != null && game.phase != CoinchePhase.dealComplete)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Semantics(
              liveRegion: true,
              child: Text(
                '${_seats[lastNotice.seat]} · ${lastNotice.text}',
                textAlign: TextAlign.center,
                style: const TextStyle(color: Speakeasy.gold),
              ),
            ),
          ),
        if (game.phase == CoinchePhase.dealComplete) _result(game),
        if (cards.isNotEmpty && game.phase != CoinchePhase.dealComplete) ...[
          const SizedBox(height: 10),
          Wrap(
            alignment: WrapAlignment.center,
            spacing: 5,
            runSpacing: 5,
            children: [
              for (final card in cards)
                _CoincheCard(
                  card: card,
                  trump: contract?.mode.suit == card.suit,
                  inactive: playing && game.turn == 0 && !legal.contains(card),
                  onPlay: legal.contains(card)
                      ? () => _update(() => game.play(card))
                      : null,
                ),
            ],
          ),
        ],
        if (game.phase == CoinchePhase.auction && game.turn == 0)
          _bidding(game),
        _history(game),
      ],
    );
  }

  String _status(CoincheGame game) => switch (game.phase) {
    CoinchePhase.auction =>
      game.turn == 0 ? 'À vous de parler' : '${_seats[game.turn]} réfléchit',
    CoinchePhase.playing =>
      '${game.turn == 0 ? 'À vous de jouer' : '${_seats[game.turn]} joue'} · Pli ${game.completedTricks + 1}/8',
    CoinchePhase.trickComplete =>
      game.trickWinner == 0
          ? 'Vous remportez le pli'
          : '${_seats[game.trickWinner]} remporte le pli',
    CoinchePhase.dealComplete =>
      game.result == null ? 'Tout le monde a passé' : 'Donne terminée',
  };

  Widget _score(CoincheGame game, int team) => DecoratedBox(
    decoration: BoxDecoration(
      color: Speakeasy.surface,
      border: Border.all(color: Speakeasy.line),
      borderRadius: BorderRadius.circular(12),
    ),
    child: Padding(
      padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 10),
      child: Column(
        children: [
          Text(_teams[team], textAlign: TextAlign.center),
          Text(
            '${game.scores[team]} / ${game.target}',
            style: TextStyle(
              color: team == 0 ? Speakeasy.mint : Speakeasy.gold,
              fontSize: 20,
            ),
          ),
          if (game.contract != null)
            Text(
              '${game.tricks[team]} pli${game.tricks[team] == 1 ? '' : 's'}',
              style: const TextStyle(color: Speakeasy.muted),
            ),
        ],
      ),
    ),
  );

  Widget _felt(CoincheGame game) {
    final trick = game.trick;
    return DecoratedBox(
      decoration: BoxDecoration(
        gradient: const RadialGradient(
          radius: 1.1,
          colors: [Color(0xFF1B3A2D), Speakeasy.felt],
        ),
        border: Border.all(color: Speakeasy.line),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 8),
        child: Column(
          children: [
            _seat(game, 2, trick),
            Row(
              children: [
                Expanded(child: _seat(game, 3, trick)),
                Expanded(
                  child: Center(
                    child: Text(
                      game.phase == CoinchePhase.auction
                          ? 'Enchères'
                          : trick.isEmpty
                          ? ''
                          : trick.first.card.suit!.symbol,
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                        color: Speakeasy.gold,
                        fontFamily: Speakeasy.serif,
                        fontSize: 20,
                      ),
                    ),
                  ),
                ),
                Expanded(child: _seat(game, 1, trick)),
              ],
            ),
            _seat(game, 0, trick),
          ],
        ),
      ),
    );
  }

  Widget _seat(CoincheGame game, int seat, List<CoinchePlay> trick) {
    final active = game.phase == CoinchePhase.trickComplete
        ? game.trickWinner == seat
        : game.phase != CoinchePhase.dealComplete && game.turn == seat;
    final card = trick.where((play) => play.seat == seat).firstOrNull?.card;
    final lastBid = game.phase == CoinchePhase.auction
        ? game.auction.reversed
              .where((entry) => entry.seat == seat)
              .firstOrNull
              ?.text
        : null;
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          '${_seats[seat]}${game.dealer == seat ? ' · Donne' : ''}',
          textAlign: TextAlign.center,
          style: TextStyle(
            color: active ? Speakeasy.gold : Speakeasy.paper,
            fontWeight: active ? FontWeight.bold : FontWeight.normal,
          ),
        ),
        if (card != null)
          _CoincheCard(
            card: card,
            compact: true,
            trump: game.contract!.mode.suit == card.suit,
          )
        else
          SizedBox(
            height: 44,
            child: Center(
              child: Text(
                lastBid ?? (seat == 0 ? '' : '${game.cardCount(seat)} cartes'),
                textAlign: TextAlign.center,
                style: const TextStyle(color: Speakeasy.muted, fontSize: 13),
              ),
            ),
          ),
      ],
    );
  }

  Widget _bidding(CoincheGame game) => Padding(
    padding: const EdgeInsets.only(top: 14),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (game.canBid) ...[
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _amount,
                  enabled: game.minimumBid <= maximumCoincheBid,
                  decoration: InputDecoration(
                    labelText: game.minimumBid <= maximumCoincheBid
                        ? 'Points (${game.minimumBid} min.)'
                        : 'Plafond atteint',
                  ),
                  keyboardType: TextInputType.number,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                  onChanged: (_) => setState(() {}),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: DropdownButtonFormField<CoincheMode>(
                  initialValue: _mode,
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'Atout'),
                  items: [
                    for (final mode in game.modes)
                      DropdownMenuItem(value: mode, child: Text(mode.display)),
                  ],
                  onChanged: (mode) => setState(() => _mode = mode!),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
        ],
        Wrap(
          spacing: 8,
          runSpacing: 6,
          children: [
            if (game.canBid) ...[
              FilledButton(
                onPressed: _validAmount(game)
                    ? () => _update(
                        () => game.bid(_mode, int.parse(_amount.text)),
                      )
                    : null,
                child: const Text('Enchérir'),
              ),
              OutlinedButton(
                onPressed: () => _update(() => game.bid(_mode, null)),
                child: const Text('Capot'),
              ),
            ],
            if (game.canCoinche)
              FilledButton(
                onPressed: () => _update(game.coinche),
                child: const Text('Coincher'),
              ),
            if (game.canSurcoinche)
              FilledButton(
                onPressed: () => _update(game.surcoinche),
                child: const Text('Surcoincher'),
              ),
            OutlinedButton(
              onPressed: () => _update(game.pass),
              child: const Text('Passer'),
            ),
          ],
        ),
      ],
    ),
  );

  bool _validAmount(CoincheGame game) {
    final points = int.tryParse(_amount.text);
    return points != null &&
        points >= game.minimumBid &&
        points <= maximumCoincheBid &&
        points % 10 == 0;
  }

  Widget _result(CoincheGame game) {
    final result = game.result;
    final winner = game.matchWinner;
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (result != null) ...[
            Text(
              result.made ? 'Contrat réussi' : 'Contrat chuté',
              style: Theme.of(context).textTheme.titleLarge,
            ),
            if (result.capotTeam case final capot?)
              Text('Capot · ${_teams[capot]}'),
            for (var team = 0; team < 2; team++)
              Text(
                '${_teams[team]} · ${result.trickPoints[team]} aux plis, ${result.announcements[team]} d’annonces, ${result.belotes[team]} de belote · +${result.scored[team]} au score',
              ),
          ] else
            const Text(
              'Personne ne prend. Le donneur change et le score reste identique.',
            ),
          if (winner != null)
            Text(
              winner == 0
                  ? 'Votre équipe gagne la partie !'
                  : 'Camille et Lou gagnent la partie.',
              style: Theme.of(context).textTheme.titleLarge,
            ),
          const SizedBox(height: 8),
          FilledButton(
            onPressed: winner == null
                ? () => _update(game.nextDeal)
                : () => setState(() => _game = null),
            child: Text(winner == null ? 'Donne suivante' : 'Nouvelle partie'),
          ),
        ],
      ),
    );
  }

  Widget _history(CoincheGame game) => Wrap(
    spacing: 6,
    children: [
      if (game.auction.isNotEmpty)
        TextButton(
          onPressed: () => _showDetails('Enchères', _entries(game.auction)),
          child: const Text('Enchères'),
        ),
      if (game.notices.isNotEmpty)
        TextButton(
          onPressed: () => _showDetails('Annonces', _entries(game.notices)),
          child: const Text('Annonces'),
        ),
      if (game.lastTrick.isNotEmpty)
        TextButton(
          onPressed: () => _showDetails(
            'Dernier pli',
            _entries([
              for (final entry in game.lastTrick)
                (seat: entry.seat, text: coincheCardLabel(entry.card)),
            ]),
          ),
          child: const Text('Dernier pli'),
        ),
    ],
  );

  Widget _entries(List<({int seat, String text})> entries) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    mainAxisSize: MainAxisSize.min,
    children: [
      for (final entry in entries)
        Text('${_seats[entry.seat]} · ${entry.text}'),
    ],
  );
}

class _CoincheCard extends StatelessWidget {
  const _CoincheCard({
    required this.card,
    this.trump = false,
    this.compact = false,
    this.inactive = false,
    this.onPlay,
  });

  final PlayingCard card;
  final bool trump;
  final bool compact;
  final bool inactive;
  final VoidCallback? onPlay;

  @override
  Widget build(BuildContext context) => Opacity(
    opacity: inactive ? .45 : 1,
    child: Material(
      color: Speakeasy.paper,
      shape: RoundedRectangleBorder(
        side: BorderSide(
          color: trump ? Speakeasy.gold : const Color(0xFFB7A58B),
          width: trump ? 2 : 1,
        ),
        borderRadius: BorderRadius.circular(7),
      ),
      child: InkWell(
        onTap: onPlay,
        borderRadius: BorderRadius.circular(7),
        child: SizedBox(
          width: compact ? 40 : 45,
          height: compact ? 42 : 62,
          child: Center(
            child: Text(
              coincheCardLabel(card),
              style: TextStyle(
                fontSize: compact ? 18 : 20,
                fontWeight: FontWeight.w800,
                color: card.isRed ? const Color(0xFFA02E3E) : Speakeasy.felt,
              ),
            ),
          ),
        ),
      ),
    ),
  );
}
