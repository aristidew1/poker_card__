import 'dart:convert';

class TableConnectionInfo {
  const TableConnectionInfo({
    required this.host,
    required this.port,
    required this.tableId,
    this.isOnline = false,
  });

  static const protocol = 'local-poker';
  static const version = 1;

  final String host;
  final int port;
  final String tableId;

  static const onlineServer = String.fromEnvironment(
    'POKER_ONLINE_WS',
    defaultValue: 'wss://poker.aristidew.com/online/ws',
  );

  final bool isOnline;
  static final _onlineCode = RegExp(r'^[A-HJ-NP-Z2-9]{8}$');

  factory TableConnectionInfo.online(String tableId) {
    final endpoint = Uri.parse(onlineServer);
    return TableConnectionInfo(
      host: endpoint.host,
      port: endpoint.port,
      tableId: tableId,
      isOnline: true,
    );
  }

  Uri socketUri({bool secureLocal = false}) => isOnline
      ? Uri.parse(onlineServer)
      : Uri(
          scheme: secureLocal ? 'wss' : 'ws',
          host: host,
          port: port,
          path: '/ws',
        );

  Uri? get inviteLink {
    if (!isOnline) return null;
    final endpoint = socketUri();
    return endpoint.replace(
      scheme: endpoint.scheme == 'wss' ? 'https' : 'http',
      path: '/app/',
      queryParameters: {'table': tableId},
    );
  }

  String get manualCode => isOnline ? tableId : '$host:$port/$tableId';
  String get localWebUrl => Uri(
    scheme: 'http',
    host: host,
    port: port,
    path: '/',
    queryParameters: {'table': tableId},
  ).toString();

  String get sessionKey => isOnline ? '$onlineServer#$tableId' : tableId;

  String toQrData() =>
      inviteLink?.toString() ??
      jsonEncode(<String, Object>{
        'protocol': protocol,
        'version': version,
        'host': host,
        'port': port,
        'tableId': tableId,
      });

  static TableConnectionInfo parse(String raw) {
    final input = raw.trim();
    if (_onlineCode.hasMatch(input.toUpperCase())) {
      return TableConnectionInfo.online(input.toUpperCase());
    }
    final uri = Uri.tryParse(input);
    if (uri != null && (uri.scheme == 'http' || uri.scheme == 'https')) {
      final code = uri.queryParameters['table']?.toUpperCase();
      if (code != null &&
          uri.scheme == 'http' &&
          uri.host.isNotEmpty &&
          (uri.path.isEmpty || uri.path == '/' || uri.path == '/index.html')) {
        return _validated(uri.host, uri.port, code);
      }
      if (code != null && _onlineCode.hasMatch(code)) {
        return TableConnectionInfo.online(code);
      }
    }
    if (input.startsWith('{')) {
      final decoded = jsonDecode(input);
      if (decoded is! Map ||
          decoded['protocol'] != protocol ||
          decoded['version'] != version) {
        throw const FormatException('QR code Local Poker incompatible');
      }
      return _validated(decoded['host'], decoded['port'], decoded['tableId']);
    }

    final match = RegExp(
      r'^([^:/\s]+):(\d{1,5})/([A-Za-z0-9]{4,12})$',
    ).firstMatch(input);
    if (match == null) {
      throw const FormatException(
        'Saisissez un code de table, un lien d’invitation ou une adresse IP:PORT/TABLE',
      );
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
