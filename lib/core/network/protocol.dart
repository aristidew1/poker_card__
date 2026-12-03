/// Code de fermeture WebSocket applicatif envoyé lorsque le Host ferme
/// volontairement la table (distinct de 1001 `goingAway`, aussi émis par
/// `dart:io` lors d’une perte de pong).
const int hostClosedCloseCode = 4002;
const int sessionReplacedCloseCode = 4001;

enum TableCommand {
  startGame,
  revealFlop,
  revealTurn,
  revealRiver,
  finishHand,
  newHand,
  revealAllCards,
  changeDealer,
  returnToLobby,
  removePlayer,
  revealKitty,
  finishTarotRound,
}

enum MessageType {
  createTable('CREATE_TABLE'),
  hostAction('HOST_ACTION'),
  joinTable('JOIN_TABLE'),
  joinAccepted('JOIN_ACCEPTED'),
  gameState('GAME_STATE'),
  revealCards('REVEAL_CARDS'),
  betAction('BET_ACTION'),
  declarePotResult('DECLARE_POT_RESULT'),
  leaveTable('LEAVE_TABLE'),
  ping('PING'),
  pong('PONG'),
  error('ERROR');

  const MessageType(this.wireName);
  final String wireName;

  static MessageType? tryParse(Object? value) {
    if (value is! String) return null;
    for (final type in values) {
      if (type.wireName == value) return type;
    }
    return null;
  }
}

class NetworkMessage {
  const NetworkMessage(this.type, [this.payload = const <String, Object?>{}]);

  final MessageType type;
  final Map<String, Object?> payload;

  Map<String, Object?> toJson() => <String, Object?>{
    'type': type.wireName,
    'payload': payload,
  };

  factory NetworkMessage.fromJson(Object? json) {
    if (json is! Map) throw const FormatException('Message invalide');
    final type = MessageType.tryParse(json['type']);
    final payload = json['payload'];
    if (type == null || payload is! Map) {
      throw const FormatException('Message réseau inconnu');
    }
    return NetworkMessage(
      type,
      payload.map((key, value) => MapEntry(key.toString(), value)),
    );
  }
}
