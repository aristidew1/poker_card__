import 'package:flutter/material.dart';

abstract final class Speakeasy {
  static const background = Color(0xFF0A1410);
  static const surface = Color(0xFF14251D);
  static const paper = Color(0xFFF4EFE6);
  static const muted = Color(0xFFBDCBC1);
  static const felt = Color(0xFF143D2B);
  static const action = Color(0xFF245C47);
  static const mint = Color(0xFFA4D5B9);
  static const wine = Color(0xFF592936);
  static const rose = Color(0xFFEEAFB8);
  static const brass = Color(0xFFC2A678);
  static const redInk = Color(0xFFA02E3E);
  static const line = Color(0xFF405A4D);
  static const serif = 'Instrument Serif';
  static const sans = 'DM Sans';

  static ThemeData get theme {
    final colors = ColorScheme.fromSeed(
      seedColor: mint,
      brightness: Brightness.dark,
      primary: mint,
      onPrimary: background,
      primaryContainer: felt,
      onPrimaryContainer: paper,
      secondary: rose,
      onSecondary: wine,
      secondaryContainer: felt,
      onSecondaryContainer: paper,
      error: rose,
      onError: wine,
      errorContainer: wine,
      onErrorContainer: paper,
      surface: surface,
      surfaceContainerLow: surface,
      surfaceContainerHigh: const Color(0xFF1B3026),
      onSurface: paper,
      onSurfaceVariant: muted,
      outline: line,
      outlineVariant: line,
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
      scrollbarTheme: ScrollbarThemeData(
        thumbColor: WidgetStateProperty.resolveWith((states) {
          return states.contains(WidgetState.hovered) ||
                  states.contains(WidgetState.dragged)
              ? mint
              : brass;
        }),
        thickness: const WidgetStatePropertyAll(8),
        radius: const Radius.circular(999),
        crossAxisMargin: 2,
        trackVisibility: const WidgetStatePropertyAll(true),
        trackColor: const WidgetStatePropertyAll(background),
        trackBorderColor: const WidgetStatePropertyAll(Colors.transparent),
      ),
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
          borderSide: const BorderSide(color: mint, width: 1.5),
        ),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: action,
          foregroundColor: paper,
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
          foregroundColor: mint,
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
