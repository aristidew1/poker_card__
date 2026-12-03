import 'package:flutter/material.dart';

import '../models/game_state.dart';
import '../services/client_connection.dart';
import '../services/game_service.dart';
import '../services/host_server.dart';
import '../theme/speakeasy.dart';
import 'session_screen.dart';

class CreateGameScreen extends StatefulWidget {
  const CreateGameScreen({this.online = false, super.key});

  final bool online;

  @override
  State<CreateGameScreen> createState() => _CreateGameScreenState();
}

class _CreateGameScreenState extends State<CreateGameScreen> {
  final _formKey = GlobalKey<FormState>();
  final _nameController = TextEditingController();
  final _startingStackController = TextEditingController(text: '1000');
  final _smallBlindController = TextEditingController(text: '5');
  final _bigBlindController = TextEditingController(text: '10');
  bool _loading = false;
  GameKind _gameKind = GameKind.holdem;
  bool _dealerOnly = false;
  TableMode _tableMode = TableMode.cardsOnly;

  @override
  void initState() {
    super.initState();
    if (widget.online) _tableMode = TableMode.cardsAndChips;
  }

  @override
  void dispose() {
    _nameController.dispose();
    _startingStackController.dispose();
    _smallBlindController.dispose();
    _bigBlindController.dispose();
    super.dispose();
  }

  Future<void> _create() async {
    if (!_formKey.currentState!.validate() || _loading) return;
    setState(() => _loading = true);
    try {
      final name = _nameController.text.trim();
      final stack = _tableMode.bettingEnabled
          ? int.parse(_startingStackController.text)
          : 1000;
      final small = _tableMode.bettingEnabled
          ? int.parse(_smallBlindController.text)
          : 5;
      final big = _tableMode.bettingEnabled
          ? int.parse(_bigBlindController.text)
          : 10;
      if (widget.online) {
        final client = await ClientConnection.createOnline(
          playerName: name,
          startingStack: stack,
          smallBlindAmount: small,
          bigBlindAmount: big,
        );
        if (!mounted) {
          await client.leave();
          client.dispose();
          return;
        }
        await Navigator.of(context).pushReplacement(
          MaterialPageRoute<void>(builder: (_) => SessionScreen.client(client)),
        );
        return;
      }
      final server = await HostServer.start(
        hostName: name,
        gameKind: _gameKind,
        hostIsDealerOnly: _dealerOnly,
        tableMode: _tableMode,
        startingStack: stack,
        smallBlindAmount: small,
        bigBlindAmount: big,
      );
      if (!mounted) {
        server.dispose();
        return;
      }
      await Navigator.of(context).pushReplacement(
        MaterialPageRoute<void>(builder: (_) => SessionScreen.host(server)),
      );
    } on Object catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Impossible de créer la table : $error')),
        );
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: Text(
        widget.online ? 'Créer une table en ligne' : 'Créer une table Wi-Fi',
      ),
    ),
    bottomNavigationBar: SafeArea(
      minimum: const EdgeInsets.fromLTRB(20, 8, 20, 16),
      child: SalonWidth(
        child: ElevatedButton.icon(
          onPressed: _loading ? null : _create,
          icon: _loading
              ? const SizedBox.square(
                  dimension: 20,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Icon(Icons.arrow_forward_rounded),
          label: Text(_loading ? 'CRÉATION…' : 'CRÉER LA TABLE'),
        ),
      ),
    ),
    body: SafeArea(
      child: SalonWidth(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 12, 20, 24),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                if (widget.online) ...[
                  Text(
                    'Texas Hold’em',
                    style: Theme.of(context).textTheme.headlineMedium,
                  ),
                  const Text(
                    'Table privée · 2 à 10 joueurs',
                    style: TextStyle(color: Speakeasy.muted),
                  ),
                  const SizedBox(height: 20),
                ] else ...[
                  const _SectionTitle(label: 'Choisissez le jeu'),
                  const SizedBox(height: 12),
                  SegmentedButton<GameKind>(
                    segments: const <ButtonSegment<GameKind>>[
                      ButtonSegment<GameKind>(
                        value: GameKind.holdem,
                        icon: Icon(Icons.style_rounded),
                        label: Text("Texas Hold'em"),
                      ),
                      ButtonSegment<GameKind>(
                        value: GameKind.tarot,
                        icon: Icon(Icons.auto_awesome),
                        label: Text('Tarot'),
                      ),
                    ],
                    selected: <GameKind>{_gameKind},
                    onSelectionChanged: _loading
                        ? null
                        : (selection) => setState(() {
                            _gameKind = selection.first;
                            if (_gameKind == GameKind.tarot) {
                              _tableMode = TableMode.cardsOnly;
                            }
                          }),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    _gameKind == GameKind.holdem
                        ? '2 à 10 joueurs · 52 cartes'
                        : '3 à 5 joueurs · 78 cartes et chien',
                    textAlign: TextAlign.center,
                    style: const TextStyle(color: Colors.white54),
                  ),
                  const SizedBox(height: 26),
                  if (_gameKind == GameKind.holdem) ...<Widget>[
                    const _SectionTitle(label: 'Options de la table'),
                    const SizedBox(height: 6),
                    const Text(
                      'Choisissez selon le matériel disponible entre amis.',
                      style: TextStyle(color: Colors.white54),
                    ),
                    const SizedBox(height: 12),
                    _ModeChoice(
                      selected: _tableMode == TableMode.cardsOnly,
                      icon: Icons.style_rounded,
                      title: 'Cartes uniquement',
                      subtitle: 'Vous gardez vos jetons physiques.',
                      onTap: () =>
                          setState(() => _tableMode = TableMode.cardsOnly),
                    ),
                    const SizedBox(height: 8),
                    _ModeChoice(
                      selected: _tableMode == TableMode.chipsOnly,
                      icon: Icons.paid_outlined,
                      title: 'Jetons uniquement',
                      subtitle:
                          "Vous gardez vos vraies cartes et l'app suit tout le pot.",
                      onTap: () =>
                          setState(() => _tableMode = TableMode.chipsOnly),
                    ),
                    const SizedBox(height: 8),
                    _ModeChoice(
                      selected: _tableMode == TableMode.cardsAndChips,
                      icon: Icons.auto_awesome_rounded,
                      title: 'Cartes + jetons',
                      subtitle:
                          'Partie entièrement orchestrée, gains automatiques.',
                      onTap: () =>
                          setState(() => _tableMode = TableMode.cardsAndChips),
                    ),
                    const SizedBox(height: 26),
                  ],
                ],
                const _SectionTitle(label: 'Votre place à table'),
                const SizedBox(height: 12),
                Text(
                  _dealerOnly ? 'Nom du croupier' : 'Votre pseudo',
                  style: Theme.of(context).textTheme.titleLarge,
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _nameController,
                  maxLength: 24,
                  textInputAction: TextInputAction.done,
                  enabled: !_loading,
                  onFieldSubmitted: (_) => _create(),
                  validator: (value) => value == null || value.trim().isEmpty
                      ? 'Saisissez un pseudo.'
                      : null,
                  decoration: const InputDecoration(
                    hintText: 'Ex. Axel',
                    prefixIcon: Icon(Icons.person_outline),
                  ),
                ),
                if (!widget.online)
                  Card(
                    child: SwitchListTile(
                      value: _dealerOnly,
                      onChanged: _loading
                          ? null
                          : (value) => setState(() => _dealerOnly = value),
                      title: const Text('Je suis uniquement le croupier'),
                      subtitle: const Text(
                        'Le Host contrôle la partie, mais ne reçoit aucune carte.',
                      ),
                      secondary: const Icon(Icons.casino_outlined),
                    ),
                  ),
                if (_gameKind == GameKind.holdem &&
                    _tableMode.bettingEnabled) ...<Widget>[
                  const SizedBox(height: 22),
                  const _SectionTitle(label: 'Jetons et blinds'),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _startingStackController,
                    keyboardType: TextInputType.number,
                    validator: (value) {
                      final basic = _positiveIntegerValidator(value);
                      if (basic != null) return basic;
                      if (int.parse(value!) > GameService.maxStartingStack) {
                        return 'Maximum : ${GameService.maxStartingStack} jetons';
                      }
                      return null;
                    },
                    decoration: const InputDecoration(
                      labelText: 'Tapis initial par joueur',
                      prefixIcon: Icon(Icons.account_balance_wallet_outlined),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: <Widget>[
                      Expanded(
                        child: TextFormField(
                          controller: _smallBlindController,
                          keyboardType: TextInputType.number,
                          validator: _positiveIntegerValidator,
                          decoration: const InputDecoration(
                            labelText: 'Small blind',
                            prefixText: 'SB  ',
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: TextFormField(
                          controller: _bigBlindController,
                          keyboardType: TextInputType.number,
                          validator: (value) {
                            final basic = _positiveIntegerValidator(value);
                            if (basic != null) return basic;
                            final big = int.parse(value!);
                            final small = int.tryParse(
                              _smallBlindController.text,
                            );
                            final stack = int.tryParse(
                              _startingStackController.text,
                            );
                            if (small != null && big < small) return '≥ SB';
                            if (stack != null && big > stack) return '≤ tapis';
                            return null;
                          },
                          decoration: const InputDecoration(
                            labelText: 'Big blind',
                            prefixText: 'BB  ',
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    ),
  );

  String? _positiveIntegerValidator(String? value) {
    final number = int.tryParse(value ?? '');
    return number == null || number <= 0 ? 'Entier positif requis' : null;
  }
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle({required this.label});

  final String label;

  @override
  Widget build(BuildContext context) =>
      Text(label, style: Theme.of(context).textTheme.titleLarge);
}

class _ModeChoice extends StatelessWidget {
  const _ModeChoice({
    required this.selected,
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  final bool selected;
  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    selected: selected,
    button: true,
    label: '$title. $subtitle',
    child: Card(
      margin: EdgeInsets.zero,
      color: selected
          ? Theme.of(context).colorScheme.primary.withValues(alpha: 0.14)
          : null,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side: BorderSide(
          color: selected
              ? Theme.of(context).colorScheme.primary
              : Colors.white12,
          width: selected ? 1.5 : 1,
        ),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          child: Row(
            children: <Widget>[
              Icon(
                icon,
                color: selected
                    ? Theme.of(context).colorScheme.primary
                    : Colors.white60,
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(
                      title,
                      style: const TextStyle(fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      subtitle,
                      style: const TextStyle(
                        color: Colors.white54,
                        fontSize: 13,
                      ),
                    ),
                  ],
                ),
              ),
              Icon(
                selected ? Icons.check_circle : Icons.circle_outlined,
                color: selected
                    ? Theme.of(context).colorScheme.primary
                    : Colors.white24,
              ),
            ],
          ),
        ),
      ),
    ),
  );
}
