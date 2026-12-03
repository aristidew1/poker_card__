import 'package:flutter/material.dart';

abstract final class Speakeasy {
  static const background = Color(0xFF090705);
  static const surface = Color(0xFF181510);
  static const paper = Color(0xFFF8EFE0);
  static const muted = Color(0xFFC6BBA6);
  static const gold = Color(0xFFEFC88D);
  static const felt = Color(0xFF10251D);
  static const mint = Color(0xFF8EE0B0);
  static const line = Color(0xFF574530);
  static const serif = 'Instrument Serif';
  static const sans = 'DM Sans';

  static ThemeData get theme {
    final colors = ColorScheme.fromSeed(
      seedColor: gold,
      brightness: Brightness.dark,
      primary: gold,
      onPrimary: background,
      secondary: mint,
      onSecondary: felt,
      surface: surface,
      onSurface: paper,
      onSurfaceVariant: muted,
      outline: line,
    );
    final base = ThemeData(colorScheme: colors, fontFamily: sans);
    final text = base.textTheme;
    final border = OutlineInputBorder(
      borderRadius: BorderRadius.circular(12),
      borderSide: const BorderSide(color: line),
    );
    final buttonShape = RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(12),
    );
    return base.copyWith(
      scaffoldBackgroundColor: background,
      textTheme: text.copyWith(
        displayLarge: text.displayLarge?.copyWith(fontFamily: serif),
        headlineMedium: text.headlineMedium?.copyWith(fontFamily: serif),
        titleLarge: text.titleLarge?.copyWith(fontFamily: serif, fontSize: 26),
      ),
      appBarTheme: const AppBarTheme(
        backgroundColor: background,
        foregroundColor: paper,
        centerTitle: true,
        scrolledUnderElevation: 0,
        titleTextStyle: TextStyle(
          fontFamily: serif,
          fontSize: 30,
          color: paper,
        ),
      ),
      cardTheme: CardThemeData(
        color: surface,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(18),
          side: const BorderSide(color: line),
        ),
      ),
      inputDecorationTheme: InputDecorationThemeData(
        filled: true,
        fillColor: surface,
        border: border,
        enabledBorder: border,
        focusedBorder: border.copyWith(
          borderSide: const BorderSide(color: gold, width: 1.5),
        ),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: gold,
          foregroundColor: background,
          minimumSize: const Size.fromHeight(54),
          shape: buttonShape,
          textStyle: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(shape: buttonShape),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          shape: buttonShape,
          side: const BorderSide(color: line),
        ),
      ),
    );
  }
}

class SalonWidth extends StatelessWidget {
  const SalonWidth({required this.child, this.maxWidth = 640, super.key});

  final Widget child;
  final double maxWidth;

  @override
  Widget build(BuildContext context) => Align(
    alignment: Alignment.topCenter,
    heightFactor: 1,
    child: ConstrainedBox(
      constraints: BoxConstraints(maxWidth: maxWidth),
      child: child,
    ),
  );
}
