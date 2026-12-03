import 'package:flutter/material.dart';

import '../theme/speakeasy.dart';

import '../models/player.dart';

class PlayerList extends StatelessWidget {
  const PlayerList({
    required this.players,
    required this.dealerPlayerId,
    this.smallBlindPlayerId,
    this.bigBlindPlayerId,
    this.actingPlayerId,
    this.bettingEnabled = false,
    this.recipientPlayerId,
    this.hideRecipientRevealedCards = false,
    super.key,
  });

  final List<PlayerView> players;
  final String? dealerPlayerId;
  final String? smallBlindPlayerId;
  final String? bigBlindPlayerId;
  final String? actingPlayerId;
  final bool bettingEnabled;
  final String? recipientPlayerId;
  final bool hideRecipientRevealedCards;

  @override
  Widget build(BuildContext context) => Column(
    children: <Widget>[
      for (final player in players)
        Opacity(
          opacity: player.removed ? 0.45 : 1,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 9),
            decoration: BoxDecoration(
              color: player.id == actingPlayerId
                  ? Speakeasy.mint.withValues(alpha: 0.08)
                  : Colors.transparent,
              borderRadius: BorderRadius.circular(10),
              border: player.id == actingPlayerId
                  ? Border.all(color: Speakeasy.mint.withValues(alpha: .48))
                  : null,
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Container(
                    width: 9,
                    height: 9,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: player.connected ? Speakeasy.mint : Colors.grey,
                    ),
                  ),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Wrap(
                        crossAxisAlignment: WrapCrossAlignment.center,
                        spacing: 7,
                        children: <Widget>[
                          Text(
                            '${player.name}${player.id == recipientPlayerId ? ' (vous)' : ''}',
                            style: const TextStyle(fontWeight: FontWeight.w700),
                          ),
                          if (player.isHost)
                            const Text(
                              'HOST',
                              style: TextStyle(
                                fontSize: 10,
                                color: Colors.white54,
                              ),
                            ),
                          if (player.isDealerOnly)
                            const Text(
                              'CROUPIER',
                              style: TextStyle(
                                fontSize: 10,
                                color: Speakeasy.muted,
                              ),
                            ),
                        ],
                      ),
                      if (bettingEnabled && !player.isDealerOnly)
                        Padding(
                          padding: const EdgeInsets.only(top: 3),
                          child: Text(
                            [
                              '${player.stack} jetons',
                              if (player.committedThisStreet > 0)
                                'mise ${player.committedThisStreet}',
                              if (player.folded) 'fold',
                              if (player.allIn) 'all-in',
                              if (!player.inHand && player.stack == 0)
                                'éliminé',
                            ].join(' · '),
                            style: TextStyle(
                              color: player.folded
                                  ? Colors.white38
                                  : Colors.white60,
                              fontSize: 12,
                            ),
                          ),
                        ),
                      if (player.removed)
                        const Text(
                          'Quittera la table à la prochaine main',
                          style: TextStyle(color: Colors.white54),
                        )
                      else if (player.revealedCards.isNotEmpty &&
                          !(hideRecipientRevealedCards &&
                              player.id == recipientPlayerId)) ...<Widget>[
                        const SizedBox(height: 6),
                        Wrap(
                          spacing: 6,
                          runSpacing: 4,
                          children: <Widget>[
                            for (final card in player.revealedCards)
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 6,
                                  vertical: 3,
                                ),
                                decoration: BoxDecoration(
                                  color: Colors.white10,
                                  borderRadius: BorderRadius.circular(6),
                                ),
                                child: Text(
                                  card.label,
                                  style: TextStyle(
                                    fontWeight: FontWeight.w900,
                                    color: card.isRed
                                        ? Speakeasy.rose
                                        : card.isTrump || card.isExcuse
                                        ? Speakeasy.brass
                                        : Colors.white,
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ],
                    ],
                  ),
                ),
                if (player.id == dealerPlayerId ||
                    player.id == smallBlindPlayerId ||
                    player.id == bigBlindPlayerId) ...<Widget>[
                  const SizedBox(width: 8),
                  Wrap(
                    direction: Axis.vertical,
                    spacing: 3,
                    children: <Widget>[
                      if (player.id == dealerPlayerId)
                        const _PositionBadge(label: 'D'),
                      if (player.id == smallBlindPlayerId)
                        const _PositionBadge(label: 'SB'),
                      if (player.id == bigBlindPlayerId)
                        const _PositionBadge(label: 'BB'),
                    ],
                  ),
                ],
              ],
            ),
          ),
        ),
    ],
  );
}

class _PositionBadge extends StatelessWidget {
  const _PositionBadge({required this.label});

  final String label;

  @override
  Widget build(BuildContext context) => Container(
    constraints: const BoxConstraints(minWidth: 30, minHeight: 24),
    padding: const EdgeInsets.symmetric(horizontal: 5),
    alignment: Alignment.center,
    decoration: BoxDecoration(
      color: Speakeasy.felt,
      border: Border.all(
        color: label == 'D' ? Speakeasy.brass : Speakeasy.line,
      ),
      borderRadius: BorderRadius.circular(12),
    ),
    child: Text(
      label,
      style: const TextStyle(
        color: Speakeasy.paper,
        fontSize: 11,
        fontWeight: FontWeight.w900,
      ),
    ),
  );
}
