import 'dart:async';
import 'dart:convert';
import 'dart:js_interop';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:web/web.dart' as web;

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
  ClientConnection({required this.info, required this.playerName});

  static const int _goingAwayCloseCode = 1001;

  final TableConnectionInfo info;
  final String playerName;

  web.WebSocket? _socket;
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
  int _attempt = 0;

  ClientConnectionStatus get status => _status;
  GameSnapshot? get snapshot => _snapshot;
  String? get playerId => _playerId;
  String? get errorMessage => _errorMessage;
  int get errorVersion => _errorVersion;
  bool get joinRejected => _joinRejected;
  bool get hostClosed => _hostClosed;

  Future<void> connect() async {
    _closedByUser = false;
    _joinRejected = false;
    _hostClosed = false;
    final preferences = await SharedPreferences.getInstance();
    _playerId = preferences.getString('${info.tableId}.playerId');
    _sessionToken = preferences.getString('${info.tableId}.sessionToken');
    await _open();
  }

  Future<void> _open() async {
    if (_closedByUser || _joinRejected || _hostClosed) return;
    _setStatus(
      _attempt == 0
          ? ClientConnectionStatus.connecting
          : ClientConnectionStatus.reconnecting,
    );
    try {
      final securePage = web.window.location.protocol == 'https:';
      final scheme = securePage ? 'wss' : 'ws';
      final socket = web.WebSocket('$scheme://${info.host}:${info.port}/ws');
      final opened = Completer<void>();
      socket.onopen = ((web.Event _) {
        if (!opened.isCompleted) opened.complete();
      }).toJS;
      socket.onerror = ((web.Event _) {
        if (!opened.isCompleted) {
          opened.completeError(StateError('WebSocket indisponible'));
        } else {
          _handleClosed(socket);
        }
      }).toJS;
      socket.onclose = ((web.CloseEvent event) =>
              _handleClosed(socket, closeCode: event.code))
          .toJS;
      await opened.future.timeout(
        const Duration(seconds: 7),
        onTimeout: () {
          socket.close();
          throw TimeoutException('Délai de connexion dépassé');
        },
      );
      if (_closedByUser || _joinRejected || _hostClosed) {
        _clearSocketHandlers(socket);
        socket.close();
        return;
      }
      _clearSocketHandlers();
      _clearSocketHandlers(socket);
      _socket = socket;
      socket.onmessage = ((web.MessageEvent event) {
        _handleData(event.data?.dartify());
      }).toJS;
      socket.onerror = ((web.Event _) => _handleClosed(socket)).toJS;
      socket.onclose = ((web.CloseEvent event) =>
              _handleClosed(socket, closeCode: event.code))
          .toJS;
      _send(
        NetworkMessage(MessageType.joinTable, <String, Object?>{
          'tableId': info.tableId,
          'name': playerName.trim(),
          if (_playerId != null) 'playerId': _playerId,
          if (_sessionToken != null) 'sessionToken': _sessionToken,
        }),
      );
    } on Object {
      _errorMessage = web.window.location.protocol == 'https:'
          ? 'Connexion sécurisée impossible. Le Host mobile utilise le réseau local non chiffré, bloqué par les navigateurs HTTPS.'
          : 'Impossible de joindre ${info.host}:${info.port}.';
      _scheduleReconnect();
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
          _playerId = id;
          _sessionToken = token;
          _attempt = 0;
          _errorMessage = null;
          _setStatus(ClientConnectionStatus.connected);
          _startPing();
          unawaited(_saveSession());
        case MessageType.gameState:
          _snapshot = GameSnapshot.fromJson(message.payload);
          notifyListeners();
        case MessageType.ping:
          _send(const NetworkMessage(MessageType.pong));
        case MessageType.pong:
          break;
        case MessageType.error:
          final reason = message.payload['message'];
          _errorMessage = reason is String ? reason : 'Erreur réseau inconnue.';
          _errorVersion += 1;
          if (_status != ClientConnectionStatus.connected) {
            _joinRejected = true;
            _playerId = null;
            _sessionToken = null;
            unawaited(_clearSession());
          }
          notifyListeners();
        case MessageType.joinTable ||
            MessageType.revealCards ||
            MessageType.betAction ||
            MessageType.declarePotResult ||
            MessageType.leaveTable:
          break;
      }
    } on Object {
      _errorMessage = 'Le Host a envoyé un message invalide.';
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
    }),
  );

  void declarePotResult(int potId, {required bool wins}) => _send(
    NetworkMessage(MessageType.declarePotResult, <String, Object?>{
      'potId': potId,
      'wins': wins,
    }),
  );

  Future<void> leave() async {
    _closedByUser = true;
    _reconnectTimer?.cancel();
    _pingTimer?.cancel();
    _send(const NetworkMessage(MessageType.leaveTable));
    final socket = _socket;
    _clearSocketHandlers(socket);
    socket?.close(1000, 'Départ volontaire');
    _socket = null;
    _playerId = null;
    _sessionToken = null;
    await _clearSession();
    _setStatus(ClientConnectionStatus.disconnected);
  }

  Future<void> _saveSession() async {
    final id = _playerId;
    final token = _sessionToken;
    if (id == null || token == null) return;
    final preferences = await SharedPreferences.getInstance();
    await preferences.setString('${info.tableId}.playerId', id);
    await preferences.setString('${info.tableId}.sessionToken', token);
  }

  Future<void> _clearSession() async {
    final preferences = await SharedPreferences.getInstance();
    await preferences.remove('${info.tableId}.playerId');
    await preferences.remove('${info.tableId}.sessionToken');
  }

  void _handleClosed(web.WebSocket socket, {int? closeCode}) {
    _clearSocketHandlers(socket);
    if (_socket != null && _socket != socket) return;
    _socket = null;
    _pingTimer?.cancel();
    if (!_closedByUser &&
        !_joinRejected &&
        !_hostClosed &&
        closeCode == _goingAwayCloseCode) {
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
    if (socket?.readyState == web.WebSocket.OPEN) {
      socket!.send(jsonEncode(message.toJson()).toJS);
    }
  }

  void _clearSocketHandlers([web.WebSocket? target]) {
    final socket = target ?? _socket;
    if (socket == null) return;
    socket.onopen = null;
    socket.onmessage = null;
    socket.onerror = null;
    socket.onclose = null;
  }

  void _setStatus(ClientConnectionStatus value) {
    if (_status == value) return;
    _status = value;
    notifyListeners();
  }

  @override
  void dispose() {
    _closedByUser = true;
    _reconnectTimer?.cancel();
    _pingTimer?.cancel();
    final socket = _socket;
    _clearSocketHandlers(socket);
    socket?.close();
    _socket = null;
    super.dispose();
  }
}
