# Local Poker

Application Flutter pour jouer au Texas Hold’em en ligne sur invitation.
Sur mobile, elle sert aussi de croupier de Poker ou de Tarot sur le Wi-Fi local.

## Jouer à la coinche

Depuis la rubrique « Les jeux » du site ou l’accueil de l’app, ouvrez
« Jouer à la coinche ». Vous formez une équipe avec un joueur virtuel, face
à deux autres joueurs virtuels. Le jeu suit le
[règlement détaillé de la Fédération française de Belote](https://www.ffbelote.org/documents/REGLES-DE-LA-BELOTE-COINCHEE.pdf).
Le score cible et les contrats Sans Atout et Tout Atout se règlent avant la partie.

## Jouer en ligne

Créez une table privée de Texas Hold’em depuis l’app ou sur
[poker.aristidew.com/app/](https://poker.aristidew.com/app/). Choisissez votre
pseudo, le tapis initial et les blinds, puis partagez le code ou le lien.
L’hôte lance la partie dès que deux joueurs sont connectés. Le serveur
distribue les cartes, contrôle les mises, avance au flop, à la turn puis à
la river, et calcule les gains. L’hôte lance la main suivante.

Une coupure réseau laisse le joueur revenir avec les mêmes identifiants de
session. Pour retrouver sa place après avoir fermé l’app, saisissez à nouveau
le même pseudo et le même code sur le même appareil. Une table vide est
conservée environ 30 minutes. Les tables existent en mémoire et prennent fin
si le service redémarre.

## Fonctionnalités

- choix du jeu à la création : Texas Hold'em ou Tarot français ;
- Host joueur ou uniquement croupier, sans cartes dans ce second mode ;
- Hold'em de 2 à 10 joueurs et Tarot de 3 à 5 joueurs ;
- table privée en ligne de 2 à 10 joueurs avec code et lien d’invitation ;
- connexion par QR code ou adresse manuelle en Wi-Fi ;
- serveur WebSocket central en ligne et serveur embarqué en Wi-Fi ;
- deck de 52 cartes, distribution, burn cards, flop, turn et river ;
- deck de Tarot de 78 cartes, donne par paquets de trois et chien de 3 ou 6 cartes ;
- Dealer aléatoire puis rotation automatique, avec correction manuelle ;
- positions Small Blind et Big Blind affichées automatiquement, y compris en heads-up ;
- trois modes au Hold'em : cartes seules, jetons seuls, ou cartes + jetons ;
- gestion facultative des jetons : tapis initial et blinds configurables ;
- tours de mise autoritaires avec check, call, raise, fold et all-in ;
- calcul des pots principal/secondaires et des gains ;
- évaluation automatique des mains et partage des pots en mode cartes + jetons ;
- déclaration individuelle des gagnants en mode jetons seuls, sans attribution par le Host ;
- état personnalisé par client : aucune carte privée adverse n'est transmise ;
- cartes personnelles masquées par défaut, remasquage manuel, à chaque main et en arrière-plan ;
- révélation volontaire et révélation globale uniquement au showdown ;
- reconnexion par `playerId` et `sessionToken` persistants ;
- suppression différée d'un joueur déconnecté pendant une main ;
- interface sombre adaptée au portrait, Android et iOS préparés.

En mode **cartes + jetons**, le serveur calcule automatiquement la meilleure main
de cinq cartes parmi les sept disponibles, départage les égalités et verse les
pots principal et secondaires. En mode **jetons seuls**, les cartes restent
physiques : chaque joueur éligible indique sur son téléphone s'il gagne le pot,
puis le serveur le partage automatiquement entre les déclarants.

## Mélange et ordre de distribution

Avant chaque main, le serveur de table recrée le paquet complet puis utilise
`List.shuffle(Random.secure())`. Lui seul conserve le paquet. Au Hold'em, la
donne commence au premier joueur assis à gauche du Dealer et continue dans
l'ordre des sièges : une carte par joueur, puis un deuxième tour identique. Le
flop, la turn et la river brûlent chacun une carte avant de tirer respectivement
3, 1 et 1 cartes. `draw()` retire toujours la carte du paquet, ce qui empêche
tout doublon.

Au Tarot, la donne commence également à gauche du donneur, par paquets de trois,
avec les cartes du chien intercalées régulièrement (6 cartes à 3/4 joueurs,
3 cartes à 5 joueurs).

## Lancer le projet

Flutter stable 3.44 ou plus récent est recommandé.

```sh
flutter pub get
flutter run
```

Pour lancer la cible Web localement :

```sh
flutter run -d chrome
```

Pour prévisualiser localement la vitrine 3D (`demo/`) et le client `/app/` avec le même routage qu'en production :

```sh
node scripts/dev-preview.mjs
```

Pour une table Wi-Fi, utilisez **Créer une table Wi-Fi** sur un mobile. Sur les
autres appareils du même réseau, scannez son QR code, saisissez son adresse sous
la forme `192.168.1.42:8765/A7F4` ou ouvrez `http://<ip-du-host>:8765/` dans le
navigateur pour accéder au client servi directement en HTTP, sans Internet.

Pour tester le service en local, lancez `dart run bin/table_server.dart` puis
démarrez un client avec `--dart-define=POKER_ONLINE_WS=ws://127.0.0.1:8766/online/ws`.
Joignez la table de test avec son code depuis un autre profil de navigateur.

## Vérifications

```sh
flutter analyze
flutter test
flutter build apk --debug
```

Les tests couvrent notamment les decks de 52 et 78 cartes, les distributions
Tarot à 3, 4 et 5 joueurs, le mode croupier seul, la distribution à 10 joueurs,
le board, les trois burn cards, les blinds, les relances, les folds, les all-ins,
les side pots, l'évaluation des mains, les transitions, la rotation du Dealer, la
confidentialité des états, les sessions de reconnexion et une connexion
WebSocket réelle sur loopback.

## Architecture

```text
bin/table_server.dart  serveur de tables en ligne
lib/
  core/network/       protocole typé
  models/             cartes, joueurs, snapshots et connexion QR
  services/           deck, moteur partagé, salons WebSocket et client
  screens/            accueil, création, connexion, scan et session
  widgets/            cartes, board, joueurs et état réseau
```

Le `GameService` détient l'état complet. Le serveur ne sérialise jamais cet
état brut : il appelle `snapshotFor(playerId)` pour produire une vue contenant
uniquement les cartes privées du destinataire et les cartes explicitement
révélées.

## Déploiement sur le VPS

Sur `poker.aristidew.com`, l’accueil présente un duel de démonstration en 3D.
Le lien « Jouer en ligne » ouvre Flutter sous `/app/`. Caddy sert les deux
interfaces et relaie `/online/ws` vers le service Dart sur `127.0.0.1:8766`.

Depuis `/root/Project/Aris/poker_card__` sur le VPS :

```sh
git pull --ff-only
npm ci --prefix demo-app
npm run build --prefix demo-app
bash scripts/vercel-build.sh
sudo bash scripts/vps-deploy.sh
```

Le script de compilation historique est également utilisable sans Vercel :
il installe Flutter 3.44.8 dans `/tmp/flutter-3.44.8` si nécessaire et compile
le client dans `build/web`. La publication assemble le client et `demo/` dans
`/srv/aris-poker/releases/`, puis bascule atomiquement le lien `current`.
La précédente version statique est conservée via le lien `previous`.
Le script compile et installe aussi `aris-poker-online.service`. Il vérifie
que le service répond avant de publier les fichiers.

La vitrine 3D propose un duel de Texas Hold’em avec blindes tournantes et tapis
reportés entre les mains. La logique du jeu et les calculs d’équité résident
dans `demo-app/src/lib/game-engine.js`.

Pour reconstruire la vitrine à partir des sources, lancer depuis la racine :

```sh
npm ci --prefix demo-app
npm run build --prefix demo-app
```

Le résultat est écrit dans `demo/`, que le serveur de prévisualisation et le
script de déploiement utilisent directement.

Installation et mise à jour de la configuration Caddy :

```sh
sudo install -m 0644 deploy/poker.caddy /etc/caddy/aris-poker.caddy
```

Lors de la première installation, ajouter `import /etc/caddy/aris-poker.caddy` à
`/etc/caddy/Caddyfile`. Après chaque modification de `deploy/poker.caddy`,
réinstaller le fichier avec la commande ci-dessus, puis valider et recharger Caddy :

```sh
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

Chez Porkbun, le CNAME `poker` pointe vers `aristidew.com` (TTL 600), en remplacement
de `61741b6a41b816af.vercel-dns-017.com`. Le domaine racine pointe vers le VPS,
à l’adresse `13.140.145.178`. Caddy a obtenu le certificat HTTPS via HTTP-01,
sans utiliser les anciens TXT `_acme-challenge` du domaine racine.

Pour revenir à la version précédente après une mise à jour :

```sh
sudo bash -c 'cd /srv/aris-poker && ln -s "$(readlink previous)" .rollback && mv -Tf .rollback current'
```

Le moteur CanvasKit est chargé depuis les fichiers du VPS via
`web/flutter_bootstrap.js`. Les clients utilisent par défaut
`wss://poker.aristidew.com/online/ws` pour les tables en ligne.

## Hébergement statique Vercel

`vercel.json` publie le client Flutter Web. Le serveur de tables reste sur le
VPS. Pour cibler un autre serveur, compilez Flutter Web en définissant
`POKER_ONLINE_WS` avec son URL WebSocket sécurisée.
