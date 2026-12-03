import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:poker_card/core/network/protocol.dart';
import 'package:poker_card/models/game_state.dart';
import 'package:poker_card/services/game_service.dart';
import 'package:poker_card/services/table_room.dart';

Future<void> main(List<String> args) async {
  final port = args.isEmpty ? 8766 : int.parse(args.single);
  final server = await OnlineTableServer.start(port);
  stdout.writeln('Local Poker écoute sur 127.0.0.1:${server.port}');
  ProcessSignal.sigterm.watch().first.then((_) => server.close());
}

class OnlineTableServer {
  OnlineTableServer._(this._http, Duration reconnectWindow) {
    _http.listen(_handleRequest);
    _cleanup = Timer.periodic(const Duration(minutes: 1), (_) {
      final cutoff = DateTime.now().subtract(reconnectWindow);
      for (final room in _rooms.values.toList()) {
        if (room.emptySince?.isBefore(cutoff) ?? false) {
          unawaited(room.close());
        }
      }
    });
  }

  final HttpServer _http;
  final _rooms = <String, TableRoom>{};
  final _sockets = <WebSocket>{};
  late final Timer _cleanup;

  int get port => _http.port;

  static Future<OnlineTableServer> start(
    int port, {
    Duration reconnectWindow = const Duration(minutes: 30),
  }) async => OnlineTableServer._(
    await HttpServer.bind(InternetAddress.loopbackIPv4, port),
    reconnectWindow,
  );

  Future<void> _handleRequest(HttpRequest request) async {
    if (request.uri.path == '/healthz') {
      request.response.write('ok');
      await request.response.close();
      return;
    }
    if (request.uri.path != '/online/ws' ||
        !WebSocketTransformer.isUpgradeRequest(request)) {
      request.response.statusCode = HttpStatus.notFound;
      await request.response.close();
      return;
    }
    if (_sockets.length >= 1000) {
      request.response.statusCode = HttpStatus.serviceUnavailable;
      await request.response.close();
      return;
    }
    final WebSocket socket;
    try {
      socket = await WebSocketTransformer.upgrade(request);
    } on Object {
      try {
        await request.response.close();
      } on StateError {
        // The socket might have already been detached during the upgrade.
      }
      return;
    }
    _sockets.add(socket);
    socket.pingInterval = const Duration(seconds: 15);
    TableRoom? room;
    final handshakeTimeout = Timer(
      const Duration(seconds: 8),
      () => unawaited(socket.close(4003, 'Délai dépassé')),
    );
    void disconnected() {
      handshakeTimeout.cancel();
      _sockets.remove(socket);
      room?.handleClosed(socket);
    }

    socket.listen(
      (raw) {
        final joinedRoom = room;
        if (joinedRoom != null) {
          joinedRoom.handleData(socket, raw);
          return;
        }
        handshakeTimeout.cancel();
        try {
          if (raw is! String || raw.length > 4096) {
            throw const FormatException();
          }
          final message = NetworkMessage.fromJson(jsonDecode(raw));
          if (message.type == MessageType.createTable) {
            room = _create(message.payload);
            room!.attachCreator(socket);
          } else if (message.type == MessageType.joinTable) {
            room = _rooms[message.payload['tableId']];
            if (room == null) {
              throw const GameException('Table introuvable ou expirée.');
            }
            room!.handleData(socket, raw);
          } else {
            throw const FormatException();
          }
        } on GameException catch (error) {
          _reject(socket, error.message);
        } on FormatException {
          _reject(socket, 'Demande de connexion invalide.');
        }
      },
      onDone: disconnected,
      onError: (Object _) => disconnected(),
      cancelOnError: true,
    );
  }

  TableRoom _create(Map<String, Object?> payload) {
    if (_rooms.length >= 200) {
      throw const GameException('Le salon est plein. Réessayez plus tard.');
    }
    final name = payload['name'];
    final stack = payload['startingStack'];
    final small = payload['smallBlindAmount'];
    final big = payload['bigBlindAmount'];
    if (name is! String || stack is! int || small is! int || big is! int) {
      throw const FormatException();
    }
    var id = TableRoom.newTableId(8);
    while (_rooms.containsKey(id)) {
      id = TableRoom.newTableId(8);
    }
    final room = TableRoom.create(
      tableId: id,
      online: true,
      hostName: name,
      tableMode: TableMode.cardsAndChips,
      startingStack: stack,
      smallBlindAmount: small,
      bigBlindAmount: big,
    );
    room.onClosed = () => _rooms.remove(id);
    return _rooms[id] = room;
  }

  void _reject(WebSocket socket, String message) {
    socket.add(
      jsonEncode(
        NetworkMessage(MessageType.error, {'message': message}).toJson(),
      ),
    );
    unawaited(socket.close(4003, message));
  }

  Future<void> close() async {
    _cleanup.cancel();
    await _http.close(force: true);
    await Future.wait(_rooms.values.toList().map((room) => room.close()));
    await Future.wait(_sockets.toList().map((socket) => socket.close()));
  }
}
