import 'package:flutter/material.dart';

import '../models/playing_card.dart';
import '../theme/speakeasy.dart';

class PokerCardWidget extends StatelessWidget {
  const PokerCardWidget({
    required this.card,
    this.compact = false,
    this.faceDown = false,
    super.key,
  });

  final PlayingCard? card;
  final bool compact;
  final bool faceDown;

  @override
  Widget build(BuildContext context) {
    final current = card;
    final width = compact ? 57.0 : 112.0;
    final height = compact ? 78.0 : 154.0;
    if (faceDown) {
      return Semantics(
        label: 'Carte masquée',
        child: Container(
          width: width,
          height: height,
          padding: EdgeInsets.all(compact ? 5 : 8),
          decoration: BoxDecoration(
            color: Speakeasy.felt,
            borderRadius: BorderRadius.circular(compact ? 9 : 14),
            border: Border.all(color: Speakeasy.gold, width: 2),
            boxShadow: const <BoxShadow>[
              BoxShadow(
                color: Colors.black38,
                blurRadius: 10,
                offset: Offset(0, 5),
              ),
            ],
          ),
          child: Container(
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(compact ? 6 : 10),
              border: Border.all(color: Colors.white24),
            ),
            child: Icon(
              Icons.lock_outline_rounded,
              color: Colors.white70,
              size: compact ? 20 : 34,
            ),
          ),
        ),
      );
    }
    if (current == null) {
      return Container(
        width: width,
        height: height,
        decoration: BoxDecoration(
          color: Colors.white.withValues(alpha: 0.05),
          borderRadius: BorderRadius.circular(compact ? 9 : 14),
          border: Border.all(color: Colors.white24),
        ),
        alignment: Alignment.center,
        child: Text(
          '?',
          style: TextStyle(
            color: Colors.white24,
            fontSize: compact ? 24 : 42,
            fontWeight: FontWeight.bold,
          ),
        ),
      );
    }
    final color = current.isTrump || current.isExcuse
        ? const Color(0xFF9A6B00)
        : current.isRed
        ? const Color(0xFFCB2839)
        : const Color(0xFF121514);
    return Container(
      width: width,
      height: height,
      padding: EdgeInsets.all(compact ? 6 : 10),
      decoration: BoxDecoration(
        color: Speakeasy.paper,
        borderRadius: BorderRadius.circular(compact ? 9 : 14),
        boxShadow: const <BoxShadow>[
          BoxShadow(
            color: Colors.black38,
            blurRadius: 10,
            offset: Offset(0, 5),
          ),
        ],
      ),
      child: compact
          ? Center(
              child: FittedBox(
                child: Text(
                  current.label,
                  style: TextStyle(
                    color: color,
                    fontSize: 23,
                    fontWeight: FontWeight.w900,
                  ),
                ),
              ),
            )
          : Stack(
              children: <Widget>[
                Align(
                  alignment: Alignment.topLeft,
                  child: Text(
                    current.label,
                    style: TextStyle(
                      color: color,
                      fontSize: 25,
                      height: 1,
                      fontWeight: FontWeight.w900,
                    ),
                  ),
                ),
                Align(
                  child: Text(
                    current.symbol,
                    style: TextStyle(color: color, fontSize: 52, height: 1),
                  ),
                ),
                Align(
                  alignment: Alignment.bottomRight,
                  child: RotatedBox(
                    quarterTurns: 2,
                    child: Text(
                      current.label,
                      style: TextStyle(
                        color: color,
                        fontSize: 25,
                        height: 1,
                        fontWeight: FontWeight.w900,
                      ),
                    ),
                  ),
                ),
              ],
            ),
    );
  }
}
