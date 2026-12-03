import 'package:flutter/material.dart';

import 'screens/home_screen.dart';
import 'theme/speakeasy.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const LocalPokerApp());
}

class LocalPokerApp extends StatelessWidget {
  const LocalPokerApp({super.key});

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'Local Poker',
    debugShowCheckedModeBanner: false,
    theme: Speakeasy.theme,
    home: const HomeScreen(),
  );
}
