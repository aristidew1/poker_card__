import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../models/table_connection.dart';
import '../services/client_connection.dart';
import '../theme/speakeasy.dart';
import 'qr_scanner_screen.dart';
import 'session_screen.dart';

class JoinGameScreen extends StatefulWidget {
  const JoinGameScreen({this.initialCode, super.key});

  final String? initialCode;

  @override
  State<JoinGameScreen> createState() => _JoinGameScreenState();
}

class _JoinGameScreenState extends State<JoinGameScreen> {
  final _formKey = GlobalKey<FormState>();
  final _nameController = TextEditingController();
  late final _codeController = TextEditingController(
    text:
        (widget.initialCode ??
                (kIsWeb ? Uri.base.queryParameters['code'] : null))
            ?.trim(),
  );
  bool _loading = false;

  @override
  void dispose() {
    _nameController.dispose();
    _codeController.dispose();
    super.dispose();
  }

  Future<void> _scan() async {
    final raw = await Navigator.of(context).push<String>(
      MaterialPageRoute<String>(builder: (_) => const QrScannerScreen()),
    );
    if (raw == null || !mounted) return;
    final info = TableConnectionInfo.parse(raw);
    setState(() => _codeController.text = info.manualCode);
  }

  Future<void> _join() async {
    if (!_formKey.currentState!.validate() || _loading) return;
    late final TableConnectionInfo info;
    try {
      info = TableConnectionInfo.parse(_codeController.text);
      if (kIsWeb && Uri.base.scheme == 'https' && !info.isOnline) {
        throw const FormatException(
          'Pour une table Wi-Fi, utilisez l’app mobile.',
        );
      }
    } on FormatException catch (error) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(error.message)));
      return;
    }
    setState(() => _loading = true);
    final client = ClientConnection(
      info: info,
      playerName: _nameController.text.trim(),
    );
    try {
      await client.connect();
      if (!mounted) {
        client.dispose();
        return;
      }
      await Navigator.of(context).pushReplacement(
        MaterialPageRoute<void>(builder: (_) => SessionScreen.client(client)),
      );
    } on Object catch (error) {
      client.dispose();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Connexion impossible : $error')),
        );
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Rejoindre une partie')),
    body: SafeArea(
      child: SalonWidth(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                Text(
                  'Votre invitation',
                  style: Theme.of(context).textTheme.headlineMedium,
                ),
                const SizedBox(height: 8),
                const Text(
                  'Saisissez le code ou collez le lien reçu.',
                  style: TextStyle(color: Speakeasy.muted),
                ),
                const SizedBox(height: 22),
                TextFormField(
                  controller: _nameController,
                  maxLength: 24,
                  validator: (value) => value == null || value.trim().isEmpty
                      ? 'Saisissez un pseudo.'
                      : null,
                  decoration: const InputDecoration(
                    labelText: 'Votre pseudo',
                    hintText: 'Ex. Lucas',
                    prefixIcon: Icon(Icons.person_outline),
                  ),
                ),
                const SizedBox(height: 14),
                TextFormField(
                  controller: _codeController,
                  autocorrect: false,
                  keyboardType: TextInputType.url,
                  validator: (value) => value == null || value.trim().isEmpty
                      ? 'Scannez ou saisissez le code.'
                      : null,
                  decoration: const InputDecoration(
                    labelText: 'Code de connexion',
                    hintText: 'Ex. K3V8PQ7M',
                    prefixIcon: Icon(Icons.key_rounded),
                  ),
                ),
                const SizedBox(height: 14),
                OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size.fromHeight(52),
                  ),
                  onPressed: _loading ? null : _scan,
                  icon: const Icon(Icons.qr_code_scanner),
                  label: const Text('SCANNER LE QR CODE'),
                ),
                const SizedBox(height: 32),
                ElevatedButton(
                  onPressed: _loading ? null : _join,
                  child: _loading
                      ? const SizedBox.square(
                          dimension: 24,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Text('REJOINDRE LA TABLE'),
                ),
                const SizedBox(height: 16),
                if (!kIsWeb)
                  const Text(
                    'En Wi-Fi local, utilisez le QR code ou l’adresse fournie par l’hôte.',
                    textAlign: TextAlign.center,
                    style: TextStyle(color: Speakeasy.muted),
                  ),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}
