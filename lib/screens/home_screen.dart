import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../models/table_connection.dart';
import '../theme/speakeasy.dart';
import 'coinche_screen.dart';
import 'create_game_screen.dart';
import 'join_game_screen.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  @override
  void initState() {
    super.initState();
    final params = Uri.base.queryParameters;
    if (params['jeu'] == 'coinche') {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _open(const CoincheScreen());
      });
      return;
    }
    final invite = params['table'];
    if (invite != null) {
      try {
        final info = TableConnectionInfo.parse(invite);
        if (info.isOnline) {
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (mounted) _open(JoinGameScreen(initialCode: info.manualCode));
          });
        }
      } on FormatException {
        // An invalid URL parameter should leave the normal entry points usable.
      }
    }
  }

  void _open(Widget screen) => Navigator.of(
    context,
  ).push(MaterialPageRoute<void>(builder: (_) => screen));

  @override
  Widget build(BuildContext context) => Scaffold(
    body: Stack(
      fit: StackFit.expand,
      children: [
        ExcludeSemantics(
          child: Align(
            alignment: Alignment.topCenter,
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 1050),
              child: SizedBox(
                height: 465,
                width: double.infinity,
                child: DecoratedBox(
                  position: DecorationPosition.foreground,
                  decoration: const BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: [
                        Color(0x550A1410),
                        Color(0x410A1410),
                        Speakeasy.background,
                      ],
                      stops: [0, .28, .98],
                    ),
                  ),
                  child: Image.asset(
                    'demo/assets/speakeasy-bg.webp',
                    alignment: Alignment.topCenter,
                    fit: BoxFit.cover,
                    color: const Color(0xFF779D8A),
                    colorBlendMode: BlendMode.multiply,
                  ),
                ),
              ),
            ),
          ),
        ),
        SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(24, 28, 24, 32),
            child: SalonWidth(
              maxWidth: 460,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Align(
                    alignment: Alignment.centerLeft,
                    child: Text.rich(
                      TextSpan(
                        text: '♠',
                        style: TextStyle(color: Speakeasy.brass),
                        children: [
                          TextSpan(
                            text: '  Local Poker',
                            style: TextStyle(color: Speakeasy.paper),
                          ),
                        ],
                      ),
                      style: TextStyle(
                        fontFamily: Speakeasy.serif,
                        fontSize: 25,
                      ),
                    ),
                  ),
                  const SizedBox(height: 75),
                  Semantics(
                    header: true,
                    child: Text.rich(
                      const TextSpan(
                        text: 'Prenez place\n',
                        children: [
                          TextSpan(
                            text: 'à la table.',
                            style: TextStyle(
                              color: Speakeasy.rose,
                              fontStyle: FontStyle.italic,
                            ),
                          ),
                        ],
                      ),
                      style: Theme.of(context).textTheme.displayLarge?.copyWith(
                        color: Speakeasy.paper,
                        fontSize: 64,
                        height: .91,
                      ),
                    ),
                  ),
                  const SizedBox(height: 18),
                  const Text(
                    'Du Texas Hold’em entre amis, où que vous soyez.',
                    style: TextStyle(color: Speakeasy.paper, fontSize: 16),
                  ),
                  const SizedBox(height: 30),
                  Card(
                    margin: EdgeInsets.zero,
                    child: Padding(
                      padding: const EdgeInsets.all(18),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const Text(
                            'Table en ligne',
                            style: TextStyle(
                              fontFamily: Speakeasy.serif,
                              color: Speakeasy.paper,
                              fontSize: 30,
                            ),
                          ),
                          const Text(
                            'Texas Hold’em · 2 à 10 joueurs',
                            style: TextStyle(color: Speakeasy.muted),
                          ),
                          const SizedBox(height: 16),
                          ElevatedButton.icon(
                            onPressed: () =>
                                _open(const CreateGameScreen(online: true)),
                            icon: const Icon(Icons.add_rounded),
                            label: const Text('CRÉER UNE PARTIE'),
                          ),
                          const SizedBox(height: 8),
                          OutlinedButton.icon(
                            style: OutlinedButton.styleFrom(
                              minimumSize: const Size.fromHeight(50),
                            ),
                            onPressed: () => _open(const JoinGameScreen()),
                            icon: const Icon(Icons.login_rounded),
                            label: const Text('REJOINDRE UNE PARTIE'),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Card(
                    margin: EdgeInsets.zero,
                    child: ListTile(
                      leading: const Icon(
                        Icons.style_outlined,
                        color: Speakeasy.rose,
                      ),
                      title: const Text('Jouer à la coinche'),
                      subtitle: const Text(
                        'Belote coinchée avec trois joueurs virtuels',
                      ),
                      trailing: const Icon(Icons.chevron_right_rounded),
                      onTap: () => _open(const CoincheScreen()),
                    ),
                  ),
                  if (!kIsWeb) ...[
                    const SizedBox(height: 12),
                    Card(
                      margin: EdgeInsets.zero,
                      child: ListTile(
                        leading: const Icon(
                          Icons.wifi_rounded,
                          color: Speakeasy.mint,
                        ),
                        title: const Text('Créer une table Wi-Fi'),
                        subtitle: const Text(
                          'Poker ou Tarot autour de la même table',
                        ),
                        trailing: const Icon(Icons.chevron_right_rounded),
                        onTap: () => _open(const CreateGameScreen()),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
      ],
    ),
  );
}
