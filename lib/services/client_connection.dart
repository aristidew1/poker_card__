import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

import '../core/network/protocol.dart';
import '../models/game_state.dart';
import '../models/table_connection.dart';

enum ClientConnectionStatus {
  connecting,
  connected,
  reconnecting,
  disconnected,
}

class ClientConnection extends ChangeNotifier {
  ClientConnection({
    required TableConnectionInfo info,
    required String playerName,
  }) : this._(info, playerName, null);

  ClientConnection._(this._info, this.playerName, this._creation);

  static Future<ClientConnection> createOnline({
    required String playerName,
    required int startingStack,
    required int smallBlindAmount,
    required int bigBlindAmount,
  }) async {
    final client = ClientConnection._(
      TableConnectionInfo.online(''),
      playerName,
      NetworkMessage(MessageType.createTable, {
        'name': playerName,
        'startingStack': startingStack,
        'smallBlindAmount': smallBlindAmount,
        'bigBlindAmount': bigBlindAmount,
      }),
    );
    final firstState = client._firstState = Completer<void>();
    unawaited(client._open());
    try {
      await firstState.future.timeout(const Duration(seconds: 10));
      return client;
    } catch (_) {
      if (client._playerId != null) unawaited(client.leave());
      client.dispose();
      rethrow;
    } finally {
      client._firstState = null;
    }
  }

  TableConnectionInfo _info;
  TableConnectionInfo get info => _info;
  final NetworkMessage? _creation;
  Completer<void>? _firstState;
  final String playerName;

  WebSocketChannel? _socket;
  bool _ready = false;
  bool _disposed = false;
  Timer? _joinTimeout;
  Timer? _reconnectTimer;
  Timer? _pingTimer;
  ClientConnectionStatus _status = ClientConnectionStatus.connecting;
  GameSnapshot? _snapshot;
  String? _playerId;
  String? _sessionToken;
  String? _errorMessage;
  int _errorVersion = 0;
  bool _closedByUser = false;
  bool _joinRejected = false;
  bool _hostClosed = false;
  bool _sessionReplaced = false;
  int _attempt = 0;

  ClientConnectionStatus get status => _status;
  GameSnapshot? get snapshot => _snapshot;
  String? get playerId => _playerId;
  String? get errorMessage => _errorMessage;
  int get errorVersion => _errorVersion;
  bool get joinRejected => _joinRejected;
  bool get hostClosed => _hostClosed;
  bool get sessionReplaced => _sessionReplaced;
  String get _onlineSessionKey =>
      '${info.sessionKey}#${playerName.trim().toLowerCase()}';

  Future<void> connect() async {
    _closedByUser = false;
    _joinRejected = false;
    _hostClosed = false;
    final preferences = await SharedPreferences.getInstance();
    if (_closedByUser) return;
    if (info.isOnline) {
      final credentials = preferences.getStringList(_onlineSessionKey);
      if (credentials?.length == 2) {
        _playerId = credentials!.first;
        _sessionToken = credentials.last;
      }
    } else {
      _playerId = preferences.getString('${info.sessionKey}.playerId');
      _sessionToken = preferences.getString('${info.sessionKey}.sessionToken');
    }
    await _open();
  }

  Future<void> _open() async {
    if (_closedByUser || _joinRejected || _hostClosed) return;
    _setStatus(
      _attempt == 0
          ? ClientConnectionStatus.connecting
          : ClientConnectionStatus.reconnecting,
    );
    final uri = info.socketUri(
      secureLocal: kIsWeb && Uri.base.scheme == 'https',
    );
    final socket = WebSocketChannel.connect(uri);
    _socket = socket;
    socket.stream.listen(
      _handleData,
      onDone: () => _handleClosed(socket),
      onError: (Object _) => _handleClosed(socket),
      cancelOnError: true,
    );
    try {
      await socket.ready.timeout(const Duration(seconds: 7));
      if (_socket != socket || _closedByUser) return;
      _ready = true;
      _joinTimeout = Timer(const Duration(seconds: 8), () {
        _handleClosed(socket);
      });
      _send(
        (info.tableId.isEmpty ? _creation : null) ??
            NetworkMessage(MessageType.joinTable, <String, Object?>{
              'tableId': info.tableId,
              'name': playerName.trim(),
              if (_playerId != null) 'playerId': _playerId,
              if (_sessionToken != null) 'sessionToken': _sessionToken,
            }),
      );
    } on Object {
      _handleClosed(socket);
    }
  }

  void _handleData(Object? raw) {
    try {
      if (raw is! String) return;
      final message = NetworkMessage.fromJson(jsonDecode(raw));
      switch (message.type) {
        case MessageType.joinAccepted:
          final id = message.payload['playerId'];
          final token = message.payload['sessionToken'];
          if (id is! String || token is! String) {
            throw const FormatException('Acceptation invalide');
          }
          _joinTimeout?.cancel();
          if (info.tableId.isEmpty) {
            final code = message.payload['tableId'];
            if (code is! String || !TableConnectionInfo.parse(code).isOnline) {
              throw const FormatException('Code de table invalide');
            }
            _info = TableConnectionInfo.online(code);
          }
          _playerId = id;
          _sessionToken = token;
          _attempt = 0;
          _errorMessage = null;
          _setStatus(ClientConnectionStatus.connected);
          _startPing();
          unawaited(_saveSession());
        case MessageType.gameState:
          _snapshot = GameSnapshot.fromJson(message.payload);
          final firstState = _firstState;
          if (firstState != null && !firstState.isCompleted) {
            firstState.complete();
          }
          notifyListeners();
        case MessageType.ping:
          _send(const NetworkMessage(MessageType.pong));
        case MessageType.pong:
          break;
        case MessageType.error:
          final reason = message.payload['message'];
          final messageText = reason is String
              ? reason
              : 'Erreur réseau inconnue.';
          _errorMessage = messageText;
          _errorVersion += 1;
          if (_status != ClientConnectionStatus.connected) {
            _joinRejected = true;
            _joinTimeout?.cancel();
            final firstState = _firstState;
            if (firstState != null && !firstState.isCompleted) {
              firstState.completeError(FormatException(messageText));
            }
            _playerId = null;
            _sessionToken = null;
            unawaited(_clearSession());
          }
          notifyListeners();
        case MessageType.createTable ||
            MessageType.hostAction ||
            MessageType.joinTable ||
            MessageType.revealCards ||
            MessageType.betAction ||
            MessageType.declarePotResult ||
            MessageType.leaveTable:
          break;
      }
    } on Object {
      _errorMessage = 'Le serveur a envoyé un message invalide.';
      notifyListeners();
    }
  }

  void revealCards(int handId) => _send(
    NetworkMessage(MessageType.revealCards, <String, Object?>{
      'handId': handId,
    }),
  );

  void performBetAction(BettingAction action, {int? raiseTo}) => _send(
    NetworkMessage(MessageType.betAction, <String, Object?>{
      'action': action.wireName,
      'raiseTo': ?raiseTo,
      if (info.isOnline) 'handId': _snapshot?.handId,
      if (info.isOnline) 'phase': _snapshot?.phase.wireName,
    }),
  );

  void declarePotResult(int potId, {required bool wins}) => _send(
    NetworkMessage(MessageType.declarePotResult, <String, Object?>{
      'potId': potId,
      'wins': wins,
    }),
  );

  void performHostCommand(TableCommand command, {String? playerId}) => _send(
    NetworkMessage(MessageType.hostAction, {
      'command': command.name,
      'playerId': ?playerId,
    }),
  );

  Future<void> leave() async {
    _closedByUser = true;
    _reconnectTimer?.cancel();
    _pingTimer?.cancel();
    _joinTimeout?.cancel();
    _send(const NetworkMessage(MessageType.leaveTable));
    final socket = _socket;
    _socket = null;
    _ready = false;
    unawaited(_closeSocket(socket, code: 1000, reason: 'Départ volontaire'));
    _playerId = null;
    _sessionToken = null;
    if (!_sessionReplaced) await _clearSession();
    _setStatus(ClientConnectionStatus.disconnected);
  }

  Future<void> _saveSession() async {
    final id = _playerId;
    final token = _sessionToken;
    if (id == null || token == null) return;
    final preferences = await SharedPreferences.getInstance();
    if (_playerId != id || _sessionToken != token) return;
    if (info.isOnline) {
      await preferences.setStringList(_onlineSessionKey, [id, token]);
    } else {
      await preferences.setString('${info.sessionKey}.playerId', id);
      await preferences.setString('${info.sessionKey}.sessionToken', token);
    }
  }

  Future<void> _clearSession() async {
    final preferences = await SharedPreferences.getInstance();
    if (info.isOnline) {
      await preferences.remove(_onlineSessionKey);
    } else {
      await preferences.remove('${info.sessionKey}.playerId');
      await preferences.remove('${info.sessionKey}.sessionToken');
    }
  }

  void _handleClosed(WebSocketChannel socket) {
    if (_socket != socket) return;
    final closeCode = socket.closeCode;
    _socket = null;
    _ready = false;
    _joinTimeout?.cancel();
    unawaited(_closeSocket(socket));
    if (info.tableId.isEmpty) {
      final firstState = _firstState;
      if (firstState != null && !firstState.isCompleted) {
        firstState.completeError(
          const FormatException('Le serveur en ligne est indisponible.'),
        );
      }
      return;
    }
    _pingTimer?.cancel();
    if (info.isOnline && closeCode == sessionReplacedCloseCode) {
      _sessionReplaced = true;
      _errorMessage = 'Cette place a été reprise sur un autre écran.';
      _errorVersion += 1;
      _setStatus(ClientConnectionStatus.disconnected);
      return;
    }
    if (!_closedByUser &&
        !_joinRejected &&
        !_hostClosed &&
        closeCode == hostClosedCloseCode) {
      _hostClosed = true;
      _reconnectTimer?.cancel();
      _playerId = null;
      _sessionToken = null;
      unawaited(_clearSession());
      _errorMessage = 'Le Host a fermé la table.';
      _errorVersion += 1;
      _status = ClientConnectionStatus.disconnected;
      notifyListeners();
      return;
    }
    if (_closedByUser || _joinRejected || _hostClosed) {
      _setStatus(ClientConnectionStatus.disconnected);
    } else {
      _errorMessage ??= info.isOnline
          ? 'Impossible de joindre le serveur en ligne.'
          : kIsWeb && Uri.base.scheme == 'https'
          ? 'Depuis un navigateur HTTPS, utilisez une invitation en ligne.'
          : 'Impossible de joindre ${info.host}:${info.port}.';
      _scheduleReconnect();
    }
  }

  void _scheduleReconnect() {
    if (_closedByUser ||
        _joinRejected ||
        _hostClosed ||
        _reconnectTimer?.isActive == true) {
      return;
    }
    _attempt += 1;
    _setStatus(ClientConnectionStatus.reconnecting);
    final seconds = switch (_attempt) {
      1 => 1,
      2 => 2,
      3 => 4,
      _ => 8,
    };
    _reconnectTimer = Timer(Duration(seconds: seconds), _open);
  }

  void _startPing() {
    _pingTimer?.cancel();
    _pingTimer = Timer.periodic(
      const Duration(seconds: 10),
      (_) => _send(const NetworkMessage(MessageType.ping)),
    );
  }

  void _send(NetworkMessage message) {
    final socket = _socket;
    if (_ready && socket != null) socket.sink.add(jsonEncode(message.toJson()));
  }

  void _setStatus(ClientConnectionStatus value) {
    if (_disposed || _status == value) return;
    _status = value;
    notifyListeners();
  }

  Future<void> _closeSocket(
    WebSocketChannel? socket, {
    int? code,
    String? reason,
  }) async {
    try {
      await socket?.sink.close(code, reason);
    } on Object {
      // The channel may have failed before the transport opened.
    }
  }

  @override
  void dispose() {
    _closedByUser = true;
    _disposed = true;
    _reconnectTimer?.cancel();
    _pingTimer?.cancel();
    _joinTimeout?.cancel();
    final socket = _socket;
    _socket = null;
    _ready = false;
    unawaited(_closeSocket(socket));
    super.dispose();
  }
}
