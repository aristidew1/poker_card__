import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:poker_card/core/network/protocol.dart';
import 'package:poker_card/models/game_state.dart';
import 'package:poker_card/models/table_connection.dart';

import '../bin/table_server.dart';

void main() {
  test('une invitation ouvre le même code sur mobile et navigateur', () {
    final connection = TableConnectionInfo.parse('k3v8pq7m');
    expect(connection.isOnline, isTrue);
    expect(connection.manualCode, 'K3V8PQ7M');
    expect(
      TableConnectionInfo.parse(connection.toQrData()).manualCode,
      'K3V8PQ7M',
    );
  });

  test(
    'deux invités jouent une main privée et retrouvent leur place',
    () async {
      final server = await OnlineTableServer.start(0);
      addTearDown(server.close);
      Future<_Seat> openSeat() async {
        final seat = await _Seat.connect(server.port);
        addTearDown(seat.close);
        return seat;
      }

      final host = await openSeat();
      host.send(MessageType.createTable, {
        'name': 'Hôte',
        'startingStack': 100,
        'smallBlindAmount': 5,
        'bigBlindAmount': 10,
      });
      final hostCredentials = await host.next(MessageType.joinAccepted);
      final tableId = hostCredentials['tableId'] as String;
      expect(tableId, matches(r'^[A-HJ-NP-Z2-9]{8}$'));

      final alice = await openSeat();
      alice.send(MessageType.joinTable, {'tableId': tableId, 'name': 'Alice'});
      final aliceCredentials = await alice.next(MessageType.joinAccepted);
      await alice.stateWhere((state) => state.players.length == 2);

      alice.send(MessageType.hostAction, {'command': 'startGame'});
      expect(
        (await alice.next(MessageType.error))['message'],
        'Action réservée à l’hôte.',
      );

      host.send(MessageType.hostAction, {'command': 'startGame'});
      final hostHand = await host.stateWhere(
        (state) => state.phase == GamePhase.preflop,
      );
      final aliceHand = await alice.stateWhere(
        (state) => state.phase == GamePhase.preflop,
      );
      expect(hostHand.privateCards, hasLength(2));
      expect(aliceHand.privateCards, hasLength(2));
      expect(
        hostHand.privateCards.toSet().intersection(
          aliceHand.privateCards.toSet(),
        ),
        isEmpty,
      );
      expect(
        aliceHand.players.expand((player) => player.revealedCards),
        isEmpty,
      );

      await alice.socket.close();
      await host.stateWhere(
        (state) =>
            state.playerById(aliceHand.recipientPlayerId)?.connected == false,
      );
      final resumed = await openSeat();
      resumed.send(MessageType.joinTable, {
        ...aliceCredentials,
        'name': 'Alice',
      });
      final resumedCredentials = await resumed.next(MessageType.joinAccepted);
      expect(resumedCredentials['playerId'], aliceCredentials['playerId']);
      final resumedHand = await resumed.stateWhere(
        (state) => state.phase == GamePhase.preflop,
      );
      expect(resumedHand.privateCards, aliceHand.privateCards);

      final hostActsFirst =
          hostHand.actingPlayerId == hostHand.recipientPlayerId;
      (hostActsFirst ? host : resumed).bet(hostHand, 'ALL_IN');
      final second = hostActsFirst ? resumed : host;
      final call = await second.stateWhere(
        (state) =>
            state.callAmount > 0 &&
            state.actingPlayerId == state.recipientPlayerId,
      );
      second.bet(call, 'CALL');
      final result = await resumed.stateWhere(
        (state) => state.phase == GamePhase.showdown,
      );
      expect(result.board, hasLength(5));
      expect(result.lastPayouts, isNotEmpty);
      expect(
        result.players.fold<int>(0, (total, player) => total + player.stack),
        200,
      );

      host.send(MessageType.leaveTable);
      await resumed.nextClose();
      expect(resumed.socket.closeCode, hostClosedCloseCode);
      final late = await openSeat();
      late.send(MessageType.joinTable, {'tableId': tableId, 'name': 'Paul'});
      expect(
        (await late.next(MessageType.error))['message'],
        contains('introuvable'),
      );
    },
  );
}

class _Seat {
  _Seat(this.socket) : messages = StreamIterator(socket);
  final WebSocket socket;
  final StreamIterator<Object?> messages;

  static Future<_Seat> connect(int port) async =>
      _Seat(await WebSocket.connect('ws://127.0.0.1:$port/online/ws'));

  void send(MessageType type, [Map<String, Object?> payload = const {}]) =>
      socket.add(jsonEncode(NetworkMessage(type, payload).toJson()));

  void bet(GameSnapshot state, String action) => send(MessageType.betAction, {
    'action': action,
    'phase': state.phase.wireName,
    'handId': state.handId,
  });

  Future<Map<String, Object?>> next(MessageType type) async {
    while (await messages.moveNext().timeout(const Duration(seconds: 6))) {
      final message = NetworkMessage.fromJson(
        jsonDecode(messages.current as String),
      );
      if (message.type == type) return message.payload;
    }
    throw StateError('Flux fermé avant ${type.wireName}');
  }

  Future<GameSnapshot> stateWhere(bool Function(GameSnapshot) predicate) async {
    while (true) {
      final state = GameSnapshot.fromJson(await next(MessageType.gameState));
      if (predicate(state)) return state;
    }
  }

  Future<void> nextClose() async {
    while (await messages.moveNext().timeout(const Duration(seconds: 6))) {}
  }

  Future<void> close() async {
    await messages.cancel();
    await socket.close();
  }
}
