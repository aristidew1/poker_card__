import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import 'create_game_screen.dart';
import 'join_game_screen.dart';

class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context) => Scaffold(
    body: SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            const SizedBox(height: 20),
            Align(
              child: Container(
                width: 76,
                height: 76,
                decoration: BoxDecoration(
                  color: Theme.of(
                    context,
                  ).colorScheme.primary.withValues(alpha: 0.13),
                  shape: BoxShape.circle,
                ),
                child: Icon(
                  Icons.style_rounded,
                  size: 40,
                  color: Theme.of(context).colorScheme.primary,
                ),
              ),
            ),
            const SizedBox(height: 24),
            Text(
              'LOCAL POKER',
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.headlineMedium?.copyWith(
                fontWeight: FontWeight.w900,
                letterSpacing: 2,
              ),
            ),
            const SizedBox(height: 8),
            const Text(
              'Le compagnon de vos parties entre amis',
              textAlign: TextAlign.center,
              style: TextStyle(color: Colors.white60, fontSize: 17),
            ),
            const SizedBox(height: 24),
            const Card(
              child: Padding(
                padding: EdgeInsets.all(18),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(
                      'IL VOUS MANQUE QUOI ?',
                      style: TextStyle(
                        color: Colors.white60,
                        fontWeight: FontWeight.w800,
                        letterSpacing: 1.2,
                      ),
                    ),
                    SizedBox(height: 14),
                    _HomeFeature(
                      icon: Icons.style_rounded,
                      title: 'Un paquet de cartes',
                      text: 'Distribution privée sur chaque téléphone.',
                    ),
                    SizedBox(height: 12),
                    _HomeFeature(
                      icon: Icons.paid_outlined,
                      title: 'Des jetons',
                      text: 'Blinds, mises, pots et gains suivis par l’app.',
                    ),
                    SizedBox(height: 12),
                    _HomeFeature(
                      icon: Icons.auto_awesome_rounded,
                      title: 'Les deux',
                      text: 'Une table entièrement orchestrée.',
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 28),
            if (kIsWeb) ...<Widget>[
              Card(
                color: Theme.of(
                  context,
                ).colorScheme.secondary.withValues(alpha: 0.12),
                child: const Padding(
                  padding: EdgeInsets.all(16),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Icon(Icons.info_outline_rounded, color: Colors.amber),
                      SizedBox(width: 12),
                      Expanded(
                        child: Text(
                          'Version Web cliente : créez la table depuis l’app Android ou iOS. Les navigateurs ne peuvent pas héberger le serveur local.',
                          style: TextStyle(color: Colors.white70),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 14),
            ],
            ElevatedButton.icon(
              onPressed: kIsWeb
                  ? null
                  : () => Navigator.of(context).push(
                      MaterialPageRoute<void>(
                        builder: (_) => const CreateGameScreen(),
                      ),
                    ),
              icon: const Icon(Icons.add_circle_outline),
              label: const Text('CRÉER UNE PARTIE'),
            ),
            const SizedBox(height: 14),
            OutlinedButton.icon(
              style: OutlinedButton.styleFrom(
                minimumSize: const Size.fromHeight(56),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(16),
                ),
              ),
              onPressed: () => Navigator.of(context).push(
                MaterialPageRoute<void>(builder: (_) => const JoinGameScreen()),
              ),
              icon: const Icon(Icons.login_rounded),
              label: const Text('REJOINDRE UNE PARTIE'),
            ),
            const SizedBox(height: 24),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: <Widget>[
                Icon(
                  kIsWeb ? Icons.language_rounded : Icons.wifi_off_rounded,
                  size: 16,
                  color: Colors.white38,
                ),
                const SizedBox(width: 7),
                Flexible(
                  child: Text(
                    kIsWeb
                        ? 'Client Web'
                        : 'Aucune connexion Internet requise',
                    style: const TextStyle(color: Colors.white38),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    ),
  );
}

class _HomeFeature extends StatelessWidget {
  const _HomeFeature({
    required this.icon,
    required this.title,
    required this.text,
  });

  final IconData icon;
  final String title;
  final String text;

  @override
  Widget build(BuildContext context) => Row(
    children: <Widget>[
      Icon(icon, color: Theme.of(context).colorScheme.primary, size: 24),
      const SizedBox(width: 14),
      Expanded(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Text(title, style: const TextStyle(fontWeight: FontWeight.w800)),
            Text(
              text,
              style: const TextStyle(color: Colors.white54, fontSize: 13),
            ),
          ],
        ),
      ),
    ],
  );
}
