import 'package:flutter/material.dart';

import '../services/client_connection.dart';
import '../theme/speakeasy.dart';

class ConnectionIndicator extends StatelessWidget {
  const ConnectionIndicator({this.status, this.host = false, super.key});

  final ClientConnectionStatus? status;
  final bool host;

  @override
  Widget build(BuildContext context) {
    final effective = host ? ClientConnectionStatus.connected : status;
    final (label, color) = switch (effective) {
      ClientConnectionStatus.connected => ('Connecté', Speakeasy.mint),
      ClientConnectionStatus.connecting => ('Connexion…', Speakeasy.muted),
      ClientConnectionStatus.reconnecting => ('Reconnexion…', Speakeasy.muted),
      ClientConnectionStatus.disconnected ||
      null => ('Déconnecté', Speakeasy.rose),
    };
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Container(
          width: 8,
          height: 8,
          decoration: BoxDecoration(color: color, shape: BoxShape.circle),
        ),
        const SizedBox(width: 7),
        Text(
          label,
          style: const TextStyle(color: Colors.white70, fontSize: 12),
        ),
      ],
    );
  }
}
