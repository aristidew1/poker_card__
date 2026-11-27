import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:poker_card/screens/create_game_screen.dart';

void main() {
  testWidgets('le formulaire refuse un tapis initial trop grand', (
    tester,
  ) async {
    await tester.pumpWidget(const MaterialApp(home: CreateGameScreen()));
    final chipsMode = find.text('Jetons uniquement');
    await tester.ensureVisible(chipsMode);
    await tester.tap(chipsMode);
    await tester.pumpAndSettle();

    final nameField = find.byType(TextFormField).first;
    await tester.ensureVisible(nameField);
    await tester.enterText(nameField, 'Host');
    final stackField = find.widgetWithText(
      TextFormField,
      'Tapis initial par joueur',
    );
    await tester.ensureVisible(stackField);
    await tester.enterText(stackField, '5000000000000000000');

    final form = tester.state<FormState>(find.byType(Form));
    expect(form.validate(), isFalse);
    await tester.pump();
    expect(find.textContaining('450359962737049'), findsOneWidget);

    await tester.enterText(stackField, '450359962737049');
    expect(form.validate(), isTrue);
  });
}
