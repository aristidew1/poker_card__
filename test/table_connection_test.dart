import 'package:flutter_test/flutter_test.dart';
import 'package:poker_card/models/table_connection.dart';

void main() {
  test('encode et relit un QR Local Poker versionné', () {
    const info = TableConnectionInfo(
      host: '192.168.1.42',
      port: 8765,
      tableId: 'A7F4',
    );

    final parsed = TableConnectionInfo.parse(info.toQrData());

    expect(parsed.host, info.host);
    expect(parsed.port, info.port);
    expect(parsed.tableId, info.tableId);
  });

  test('relit le code manuel et rejette les formats dangereux', () {
    final parsed = TableConnectionInfo.parse('10.0.0.2:9000/abcd');

    expect(parsed.manualCode, '10.0.0.2:9000/ABCD');
    expect(
      () => TableConnectionInfo.parse('https://serveur.example/table'),
      throwsFormatException,
    );
    expect(
      () => TableConnectionInfo.parse(
        '{"protocol":"autre","version":1,"host":"x","port":1,"tableId":"TEST"}',
      ),
      throwsFormatException,
    );
  });

  test('distingue les liens Wi-Fi des invitations en ligne en HTTP', () {
    const local = TableConnectionInfo(
      host: '192.168.1.42',
      port: 80,
      tableId: 'ABCDEFGH',
    );
    final parsed = TableConnectionInfo.parse(local.localWebUrl);

    expect(parsed.isOnline, isFalse);
    expect(parsed.manualCode, local.manualCode);
    expect(
      TableConnectionInfo.parse(
        'http://127.0.0.1:8766/app/?table=ABCDEFGH',
      ).isOnline,
      isTrue,
    );
  });
}
