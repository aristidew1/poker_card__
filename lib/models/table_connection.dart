import 'dart:convert';

class TableConnectionInfo {
  const TableConnectionInfo({
    required this.host,
    required this.port,
    required this.tableId,
  });

  static const protocol = 'local-poker';
  static const version = 1;

  final String host;
  final int port;
  final String tableId;

  String get manualCode => '$host:$port/$tableId';

  String get localWebUrl => 'http://$host:$port/?table=$tableId';

  String toQrData() => jsonEncode(<String, Object>{
    'protocol': protocol,
    'version': version,
    'host': host,
    'port': port,
    'tableId': tableId,
  });

  static TableConnectionInfo parse(String raw) {
    final input = raw.trim();
    if (input.startsWith('{')) {
      final decoded = jsonDecode(input);
      if (decoded is! Map ||
          decoded['protocol'] != protocol ||
          decoded['version'] != version) {
        throw const FormatException('QR code Local Poker incompatible');
      }
      return _validated(decoded['host'], decoded['port'], decoded['tableId']);
    }

    if (input.startsWith('http://')) {
      final uri = Uri.tryParse(input);
      final tableParam = uri?.queryParameters['table'];
      if (uri != null &&
          uri.host.isNotEmpty &&
          uri.hasPort &&
          tableParam != null) {
        return _validated(uri.host, uri.port, tableParam);
      }
    }

    final match = RegExp(
      r'^([^:/\s]+):(\d{1,5})/([A-Za-z0-9]{4,12})$',
    ).firstMatch(input);
    if (match == null) {
      throw const FormatException('Format attendu : IP:PORT/TABLE');
    }
    return _validated(
      match.group(1),
      int.parse(match.group(2)!),
      match.group(3),
    );
  }

  static TableConnectionInfo _validated(
    Object? host,
    Object? port,
    Object? tableId,
  ) {
    if (host is! String ||
        host.trim().isEmpty ||
        port is! int ||
        port < 1 ||
        port > 65535 ||
        tableId is! String ||
        !RegExp(r'^[A-Za-z0-9]{4,12}$').hasMatch(tableId)) {
      throw const FormatException('Informations de connexion invalides');
    }
    return TableConnectionInfo(
      host: host.trim(),
      port: port,
      tableId: tableId.toUpperCase(),
    );
  }
}
