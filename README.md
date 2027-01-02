# Atelier 29

Galerie, éditeur et serveur MCP de modèles de perles à repasser en pixel art, sur des grilles de **dimensions libres** (de 1 × 1 à **256 × 256 perles**, 65 536 cellules au maximum ; 29 × 29 par défaut dans l'éditeur) et une palette maison de **40 teintes** numérotées de `01` à `40`.

Chaque modèle est publié avec une fiche publique : aperçu, grille de pose numérotée (repères de 5), légende des couleurs avec comptage, impression A4 et export PNG. Un éditeur en ligne permet de dessiner, redimensionner, retoucher, importer une image convertie en grille et publier ses propres modèles, et un serveur MCP (HTTP ou stdio) donne aux agents la possibilité de les gérer et de convertir une image en grille pixel art.

## Démarrage

```bash
npm install
npm run dev
```

Ouvrir [http://localhost:3000](http://localhost:3000). La base SQLite locale `data/atelier29.db` est créée automatiquement au premier accès et initialisée avec les 33 modèles de départ si elle est vide.

En production :

```bash
npm run build
npm start
```

## Configuration

Copier `.env.example` en `.env.local` si besoin. En production, `MCP_AUTH_TOKEN` est obligatoire pour activer l'endpoint MCP ; les autres variables sont optionnelles et ont des valeurs par défaut sûres.

| Variable | Rôle |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | URL publique de référence (défaut : `https://atelier29.julienfroidefond.com`) utilisée pour les canonical, `sitemap.xml`, `robots.txt`, Open Graph/Twitter et le JSON-LD. À définir au build. |
| `ATELIER29_DB_PATH` | Chemin du fichier SQLite local (défaut : `data/atelier29.db`, `:memory:` accepté pour les tests). |
| `ATELIER29_UPLOAD_DIR` | Dossier de stockage des photos de réalisations (défaut : `uploads` à côté de la base SQLite). |
| `TURSO_DATABASE_URL` | URL libSQL/Turso distante ; prioritaire sur le fichier local. |
| `TURSO_AUTH_TOKEN` | Jeton d'authentification Turso. |
| `MCP_AUTH_TOKEN` | Obligatoire en production : protège `POST /api/mcp` par `Authorization: Bearer <jeton>` ; sans jeton, l'endpoint répond `503` (fail-closed). En développement, l'accès reste ouvert si la variable est vide. |
| `ATELIER29_ADMIN_PASSWORD` | Mot de passe de l'administration (`/admin`). Sans cette variable, la page reste verrouillée (fail-closed). |
| `ATELIER29_SESSION_SECRET` | Clé de signature des sessions admin (optionnelle ; dérivée du mot de passe par défaut). La définir permet de changer le mot de passe sans invalider les sessions en cours. |
| `ATELIER29_MAX_PATTERNS` | Nombre maximal de modèles (défaut `500`, erreur `507` au-delà). |
| `ATELIER29_MAX_COMMENTS` | Nombre maximal de commentaires enregistrés (défaut `10000`, erreur `507`). |
| `ATELIER29_MAX_PHOTOS` | Nombre maximal de photos stockées (défaut `5000`, erreur `507`). |
| `ATELIER29_MAX_UPLOAD_BYTES` | Taille totale maximale des photos stockées en octets (défaut `268435456`, soit 256 Mo, erreur `507`). |
| `ATELIER29_IMAGE_CONCURRENCY` | Conversions `sharp` simultanées (défaut `1`, erreur `429` au-delà). |
| `ATELIER29_MAX_UPLOAD_REQUESTS` | Requêtes lourdes simultanées (`convert-image`, commentaires photo, défaut `2`, erreur `429`). |
| `ATELIER29_MAX_MCP_REQUESTS` | Requêtes MCP simultanées (défaut `3`, erreur `429`). |
| `ATELIER29_MAX_MUTATION_REQUESTS` | Mutations REST simultanées (défaut `4`, erreur `429`). |

Limites de protection : corps JSON REST plafonné à 2 Mo, corps MCP à 16 Mo, formulaire de conversion à 11 Mo, formulaire de commentaire à 33 Mo (lecture streamée, y compris en `Transfer-Encoding: chunked`, avec délai maximal de 30 s). Limitation de débit en mémoire par IP et globale par route (`429` + `Retry-After`) : 30 req/min par IP pour la conversion d'image, 20 req/10 min par IP pour l'envoi de commentaires, 60 req/min par IP pour les mutations de modèles, 120 req/min par IP pour MCP. En-têtes de sécurité globaux (CSP, `X-Frame-Options: DENY`, `nosniff`, HSTS en production, `Permissions-Policy`) et photos servies en bac à sable CSP.

## Fonctionnalités

- **Galerie** (`/`) : recherche plein texte, filtre par tags, cartes avec aperçu, dimensions et compteurs de perles/couleurs.
- **Fiche modèle** (`/modeles/[slug]`) : onglets « Aperçu » et « Grille de pose », légende et comptage des perles, taille estimée de la pièce finie (perles de 5 mm), impression A4 (ajustée à une seule page), export PNG et section « Vos réalisations » pour commenter et partager jusqu'à 4 photos de modèles terminés.
- **Éditeur** (`/atelier`, `/atelier/[slug]`) : crayon, gomme, pot de peinture, pipette, redimensionnement des colonnes et des lignes (avec annuler/rétablir), annuler/rétablir, palette de 40 perles, import d'une image convertie en grille (aperçu, réglages et application annulable), fiche (nom, description, tags) et publication immédiate.
- **Page MCP** (`/mcp`) : aide et exemples de configuration prêts à copier.
- **Conversion d'image** : l'éditeur propose « Importer une image » (envoi à `/api/convert-image`, aperçu PNG et réglages, puis chargement de la grille dans l'éditeur) ; un agent peut aussi transformer une image (URL, data URL ou base64) en grille de perles via MCP, inspecter un aperçu PNG et publier le modèle.
- **Administration** (`/admin`, `noindex`) : protégée par mot de passe (`ATELIER29_ADMIN_PASSWORD`, session signée HMAC-SHA256 en cookie `httpOnly` de 7 jours, 10 essais par 5 minutes et par IP). Tableau de bord : pages vues et visiteurs uniques (comparaison avec la période précédente), courbe de fréquentation interactive, répartition par espace, top modèles, provenance, réalisations et modèles récents, quotas de stockage et actions rapides (périodes 7 / 30 / 90 jours).
- **Statistiques de fréquentation** : mesure maison sans outil tiers ni cookie publicitaire. Chaque page publique envoie un événement léger à `POST /api/track` (chemin, référent réduit à son hôte, pays éventuel fourni par le proxy, identifiant visiteur aléatoire dans un cookie `httpOnly` `atelier29_vid`). Ni IP ni user-agent ne sont stockés ; robots et pages internes exclus ; événements conservés 365 jours maximum.
- **API REST** et **serveur MCP** partageant la même base et les mêmes règles de validation.

## Palette et formats

- Grille : `cells` = autant de lignes que nécessaire, toutes de même largeur ; chaque cellule contient un code de perle (`"10"`) ou `null` pour une case vide. Les dimensions (`width` × `height`) sont déduites de la matrice, sans migration de base : les modèles historiques restent en 29 × 29.
- Palette : codes `01` à `40` dans `src/lib/palette.ts`. Un code hexadécimal inconnu est rapproché de la perle la plus proche par distance Lab (CIE76).
- Formats d'écriture acceptés : `cells`, ou bien `rows` (autant de lignes que nécessaire, toutes de même largeur, symboles, `.` pour le vide) accompagné de `legend` (symbole → code de perle ou hexadécimal). Toute grille rectangulaire est acceptée.
- Limites : largeur et hauteur de 1 à 256 perles, 65 536 cellules au maximum ; nom ≤ 80 caractères, description ≤ 600, 8 tags maximum de 24 caractères ; une grille vide ou des lignes de largeurs différentes sont refusées.
- Le slug est dérivé du nom, avec suffixe automatique en cas de collision.
- Commentaires et photos : sans compte, pseudo optionnel ≤ 50 caractères, message ≤ 1000 caractères, jusqu'à 4 photos par commentaire (8 Mo et 32 Mo maximum). Formats acceptés : JPG, PNG, GIF, WebP et AVIF ; les images sont compressées côté navigateur et leurs octets d'en-tête vérifiés côté serveur. Les photos sont stockées dans `ATELIER29_UPLOAD_DIR` (par défaut `uploads` à côté de la base) et servies par `/api/photos/[id]`. La suppression d'un modèle efface ses commentaires, ses photos et leurs fichiers.
- Conversion d'image (éditeur et MCP) : même pipeline `sharp` et mêmes règles ; sources MCP acceptées : URL `http(s)` publique, data URL `data:image/…;base64,…` ou chaîne base64 brute ; formats décodés : JPEG, PNG, GIF, WebP, AVIF/HEIF et TIFF. Redimensionnement avec largeur par défaut 48 (max 256, hauteur déduite du ratio), `fit` contain/cover/fill, détourage optionnel du fond (`keep`, `auto` par détection des bords ou `#RRGGBB`, remplissage 4-connexe depuis les bords avec tolérance Lab), quantification vers les 40 teintes par distance Lab, `maxColors` (défaut 16), dithering Floyd–Steinberg optionnel et recadrage des marges vides (`trim`, activé par défaut). Transparence (alpha < 128) → case vide. Les URL distantes sont protégées contre le SSRF (http/https uniquement, adresses privées/locales/réservées bloquées après résolution DNS et à chaque redirection, 4 redirections, 10 Mo et 15 s maximum).

## Serveur MCP

Huit outils : `list_palette`, `list_patterns`, `get_pattern`, `create_pattern`, `update_pattern`, `delete_pattern`, `convert_image`, `preview_pattern`.

### Conversion d'image

`convert_image` reçoit une image dans `source` (URL `http(s)` publique, data URL ou base64 brut), la redimensionne à la taille de grille voulue, la détoure éventuellement, la quantifie vers la palette et renvoie :

- un bloc image MCP `image/png` (aperçu des perles, cases vides sur fond neutre, 16 px par perle par défaut, 1024 px de côté au maximum) ;
- la grille au format `rows` + `legend`, réutilisable directement avec `create_pattern` ou `preview_pattern` ;
- les statistiques (perles, teintes, usage de la palette), les paramètres retenus et des notes (fond retiré, palette réduite, marges recadrées, etc.).

Paramètres : `source` (obligatoire), `width` (défaut 48, 1 à 256), `height` (optionnelle ; déduite du ratio de l'image si omise), `fit` (`contain` par défaut, `cover`, `fill`), `background` (`keep` par défaut, `auto`, `#RRGGBB`), `backgroundTolerance` (0 à 50, défaut 12), `maxColors` (1 à 40, défaut 16), `dithering` (défaut `false`), `trim` (défaut `true`).

`preview_pattern` génère le même type d'aperçu PNG pour un modèle existant (`slug`), une grille proposée (`cells`) ou une grille au format symboles (`rows` + `legend`), avec une échelle optionnelle (`scale`, 1 à 32, plafonnée pour que l'aperçu ne dépasse jamais 1024 px de côté).

Limite importante : les pièces jointes d'une conversation agent ne sont pas transmises automatiquement au serveur MCP. L'agent doit lire l'image et fournir son URL, sa data URL ou son base64 dans `source` (par exemple en encodant un fichier local).

### HTTP Streamable (sans état)

Endpoint : `POST /api/mcp` (JSON-RPC, en-têtes `Content-Type: application/json` et `Accept: application/json, text/event-stream`). En production, `MCP_AUTH_TOKEN` est obligatoire — sans lui, le serveur répond `503` — et chaque requête doit porter `Authorization: Bearer <jeton>` (`401` sinon, comparaison à temps constant).

Configuration client (Claude Desktop, Cursor, Codex…) :

```json
{
  "mcpServers": {
    "atelier-29": {
      "type": "http",
      "url": "http://localhost:3000/api/mcp",
      "headers": { "Authorization": "Bearer VOTRE_JETON" }
    }
  }
}
```

### stdio (sous-processus local)

```bash
npm run mcp
```

```json
{
  "mcpServers": {
    "atelier-29": {
      "command": "npx",
      "args": ["tsx", "/chemin/vers/atelier-29/mcp/server.ts"]
    }
  }
}
```

Le serveur stdio partage la même base que le site (`data/atelier29.db` ou Turso). `npm run dev` n'est pas nécessaire pour l'utiliser.

## API REST

| Méthode | Route | Description |
| --- | --- | --- |
| `GET` | `/api/patterns?q=&tag=` | Liste des modèles (résumés). |
| `POST` | `/api/patterns` | Crée un modèle (`201`). |
| `GET` | `/api/patterns/[slug]` | Modèle complet + résumé. |
| `PUT` / `PATCH` | `/api/patterns/[slug]` | Met à jour un modèle (partiel accepté). |
| `DELETE` | `/api/patterns/[slug]` | Supprime un modèle (`204`). |
| `GET` | `/api/patterns/[slug]/comments` | Commentaires et photos du modèle. |
| `POST` | `/api/patterns/[slug]/comments` | Ajoute un commentaire et/ou des photos (`multipart/form-data`, `201`). |
| `GET` | `/api/photos/[id]` | Sert une photo de réalisation (cache immuable). |

Exemple de création par motif et légende :

```bash
curl -X POST http://localhost:3000/api/patterns \
  -H 'Content-Type: application/json' \
  -d '{
    "name": "Cœur rouge",
    "description": "Un petit cœur sur fond vide.",
    "tags": ["classique", "amour"],
    "rows": [
      ".............................",
      ".............................",
      ".............................",
      ".............................",
      ".............................",
      ".............................",
      ".............................",
      ".............................",
      ".............................",
      ".............................",
      "..........RR.....RR..........",
      ".........RRRR...RRRR.........",
      ".........RRRRRRRRRRR.........",
      "..........RRRRRRRRR..........",
      "...........RRRRRRR...........",
      "............RRRRR............",
      ".............RRR.............",
      "..............R..............",
      ".............................",
      ".............................",
      ".............................",
      ".............................",
      ".............................",
      ".............................",
      ".............................",
      ".............................",
      ".............................",
      ".............................",
      "............................."
    ],
    "legend": { "R": "10" }
  }'
```

Les erreurs sont renvoyées au format `{ "error": "…", "issues": ["…"] }`.

## Tests et qualité

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

Les tests Vitest couvrent la grille (compilation, analyse, conversions), la validation, le dépôt, les commentaires/photos (base SQLite et dossier d'uploads temporaires), la conversion d'image (détourage, quantification, dithering, aperçu PNG, garde SSRF, pipeline `sharp`, route `/api/convert-image`), les outils MCP via un transport en mémoire, l'administration (session signée, cookies, agrégation des statistiques, collecte `/api/track`, formatage français) et les garde-fous de sécurité (limites de corps, rate limiting, auth MCP fail-closed, quotas, plafond d'aperçu), dans `src/lib/__tests__/`.

## Docker

Construire et lancer l'application localement :

```bash
docker build -t atelier-29 .
docker run --rm -p 3000:3000 -v atelier-29-data:/app/data atelier-29
```

Le volume `/app/data` contient la base SQLite `/app/data/atelier29.db` (créée et initialisée au premier accès) ainsi que les photos de réalisations dans `/app/data/uploads`. Sans volume, les modèles créés dans l'éditeur et les photos sont perdus à l'arrêt du conteneur.

## Déploiement

Un push sur `main` déclenche `.github/workflows/deploy.yml` :

1. l'image Docker est construite pour `linux/amd64` ;
2. elle est publiée sur Docker Hub (`julienfroidefond32/atelier-29`) avec les tags `latest`, version et commit ;
3. l'image passe le contrôle de vulnérabilités CRITICAL (Trivy) ;
4. le runner self-hosted du Mac mini récupère la nouvelle image ;
5. le service `atelier-29` est redéployé via le stack Docker de production (`/Users/julienfroidefond/Sites/docker-stack`), puis Sablier est redémarré.

Le déploiement nécessite les secrets GitHub `DOCKERHUB_USERNAME` et `DOCKERHUB_TOKEN`, ainsi qu'un runner self-hosted sur le Mac mini avec le label `mac-mini`. Les données persistantes (base SQLite et dossier `uploads`) vivent dans un volume de l'hôte, jamais uniquement dans le conteneur. Le service de production doit recevoir `MCP_AUTH_TOKEN` dans son environnement (défini dans le stack Docker) ; les actions GitHub sont épinglées par SHA de commit.

L'instance de production est disponible à l'adresse [atelier29.julienfroidefond.com](https://atelier29.julienfroidefond.com) et l'endpoint MCP à `https://atelier29.julienfroidefond.com/api/mcp`.

## Structure

```text
src/
  app/
    page.tsx                  Galerie
    modeles/[slug]/page.tsx   Fiche modèle
    atelier/                  Éditeur (nouveau / édition)
    mcp/                      Documentation MCP
    api/patterns/             API REST (modèles, commentaires)
    api/convert-image/        Conversion d'image de l'éditeur (multipart → grille + aperçu)
    api/photos/               Service des photos de réalisations
    api/mcp/                  Endpoint MCP HTTP Streamable
  components/                 Galerie, grille, aperçu, éditeur, impression, MCP, réalisations
  lib/
    db.ts                     Accès libSQL (local ou Turso), schéma et seed
    comments.ts               Commentaires, validation et stockage des photos
    palette.ts                Palette des 40 perles
    grid.ts                   Compilation et analyse de grille
    validation.ts             Schémas Zod partagés REST/MCP
    pattern-service.ts        Création, mise à jour, suppression
    repository.ts             Lectures et résumés
    image-conversion.ts       Conversion RGBA → cellules, détourage, quantification, rendu d'aperçu
    image-pipeline.ts         Chargement d'image (SSRF), redimensionnement sharp, PNG
    mcp.ts                    Définition des 8 outils MCP
    seeds.ts                  Modèles de départ
mcp/server.ts                 Entrée du serveur MCP stdio
data/atelier29.db             Base SQLite locale (générée)
data/uploads/                 Photos de réalisations locales (générées)
```

## Modèles manga et crédits

Les modèles manga publiés dans la galerie sont adaptés de patrons existants et convertis vers la palette de l'atelier. Ils conservent en général les dimensions d'origine, y compris au-delà de 29 × 29 ; quelques grilles ont été détourées et recadrées pour retirer de larges marges vides (précisé dans la description de chaque fiche). La source exacte est rappelée dans la description de chaque fiche :

- **Naruto** : [Uzumaki Clan Symbol](https://makebead.com/patterns/p/uzumaki-clan-symbol-ab95593a60f94751) (MakeBead). **Naruto Uzumaki** 41 × 50 (grille source 52 × 52 détourée et recadrée, quelques perles retouchées pour les marques de moustache), d'après « Naruto Perler Bead Pattern » de Pattern Importer (2 avril 2026) : [source Fusebeadmaker](https://fusebeadmaker.com/perler-bead-patterns/naruto-perler-bead-pattern-92c81b2b). **Kakashi Hatake** 34 × 68, d'après « 卡卡西 » de 雷锋 : [source Pindou](https://pindou.art/en/pattern/227ba004-7987-4765-b813-780f78309809). **Itachi Uchiha** 29 × 69, d'après « Itachi Uchiha Perler Bead Pattern – Akatsuki Cloak » : [source Pindou](https://pindou.art/en/pattern/3030da2b-67c6-48c8-a424-e02df46bcb8f). **Nuage de l'Akatsuki** 23 × 33 (grille source 52 × 52 recadrée), d'après « Akatsuki Red Cloud » de Keith Dantas : [source MakeBead](https://makebead.com/patterns/p/akatsuki-red-cloud-457b024acd6c49e6). **Emblème du village de Konoha** 58 × 48 (grille d'origine 29 × 24 redessinée à partir du symbole vectoriel « Simbolo konoha.svg » de Wikimedia Commons pour des courbes régulières), d'après « Hidden Leaf Village Symbol & Insignia - Naruto » de tornadoguy3000 (5 novembre 2026) : [source Kandi Pad](https://kandipad.com/pattern/hidden-leaf-village-symbol-insignia-naruto-12460512). **Sharingan Mangekyō** 48 × 48 (contour circulaire, centre et pales redessinés, tons de rouge parasites supprimés, deux teintes), d'après « Mangekyou-Sharingan » de PixelFuse Team : [source BeadsCanvas](https://www.beadscanvas.com/patterns/mangekyou-sharingan).
- **Demon Slayer** : [Shinobu Kocho](https://pindou.art/en/pattern/5dfc35a1-86f0-4a12-b687-c49edde36732) (Pindou). **Tanjiro Kamado** 53 × 53, d'après « tanjiro kun » de ale : [source MakeBead](https://makebead.com/patterns/p/tanjiro-kun-a8496c6a09e144a3). **Inosuke Hashibira** 80 × 80 (grille source 160 × 160 au fond bleu pétrole retiré, réduite en 80 × 80 et 4 perles isolées retirées), d'après le pixel art « Inosuke Hashibira ( Demon Slayer) » de 2932201 (22 mars 2021) : [source DinoPixel](https://dinopixel.com/inosuke-hashibira-demon-slayer-pixel-art-5490). **Kyojuro Rengoku** 27 × 37, d'après « Demon Slayer Rengoku Kyojuro Sprite » de citrineocean : [source Kandi Pad](https://kandipad.com/pattern/demon-slayer-rengoku-kyojuro-13721813).
- **One Piece** : **Monkey D. Luffy** 34 × 58, d'après le pixel art « Monkey. D Luffy » d'alicia.goncalves.santos : [source SimplePixelArt](https://simplepixelart.com/art/monkey-d-luffy-4931). **Tony Tony Chopper** 20 × 22, d'après « Tony Tony Chopper Perler Bead Pattern from One Piece » : [source Pindou](https://pindou.art/en/pattern/2d28e274-c305-40c4-94d3-8eefae8878c5). **Jolly Roger du Chapeau de paille** 41 × 37 (grille source 43 × 57 recadrée), d'après « One Piece Straw Hat Pirates Jolly Roger Perler Bead Pattern » : [source Pindou](https://pindou.art/en/pattern/9654d4a7-91e3-4de2-b5e6-0324dc7d8917).
- **Dragon Ball** : **Vegeta Super Saiyan Blue** 36 × 50, d'après « 龙珠贝吉塔超蓝形态 » de 龙珠拼豆 : [source Pindou](https://pindou.art/en/pattern/0115d179-f3ab-4fd0-9c6b-07d3df3847f4). **Beerus** 35 × 61, d'après « 比鲁斯（龙珠） » de 龙珠拼豆 : [source Pindou](https://pindou.art/en/pattern/1e7fcdb8-c6de-43ae-949f-6ef34032dc54). **Goku Ultra Instinct — Kamehameha** 62 × 68, d'après « 七龙珠 自在极意孙悟空龟派气功 » de 龙珠拼豆 : [source Pindou](https://pindou.art/en/pattern/d720265c-b8a8-4cce-b00e-efbc01cbe432). **Goku Super Saiyan** 32 × 53, d'après « Goku Sjj » de F4B14N CR7Z G4RC14 : [source MakeBead](https://makebead.com/patterns/p/goku-sjj-45c6ec4430cc4183). **Piccolo** 31 × 54, d'après « Piccolo from Dragon Ball perler bead pattern » : [source Pindou](https://pindou.art/en/pattern/be526630-6420-41d6-9073-c2245cc58d96). **Krillin** 27 × 36, d'après « Krillin Dragon Ball Perler Bead Pattern » : [source Pindou](https://pindou.art/en/pattern/89831f0d-3138-4084-ab70-4ffebcb7b0a9). **Les sept boules de cristal** 58 × 60, d'après « Dragon Ball: Seven Dragon Balls Perler Bead Pattern » : [source Pindou](https://pindou.art/en/pattern/1ea5b5c1-ec7f-4f61-a2db-dc0ff8e04d35).
- **My Hero Academia** : **Izuku Midoriya** 24 × 36 (grille source 36 × 36 recadrée), d'après « Izuku Midoriya » de comficker : [source EasyBeadPattern](https://easybeadpattern.com/patterns/izuku-midoriya). **Katsuki Bakugo** 46 × 58, d'après « Bakugo » de greek_nerd : [source Kandi Pad](https://kandipad.com/pattern/bakugo-11182711).
- **Hunter × Hunter** : **Gon Freecss** 43 × 48 (grille source 48 × 48 détourée et recadrée), d'après « gon hxh » de @sudachi : [source MakeBead](https://makebead.com/patterns/p/gon-hxh-dc51e1fdb51c4be1).
- **Chainsaw Man** : **Pochita** 31 × 23, d'après « Pochita » de @agustin : [source MakeBead](https://makebead.com/patterns/p/pochita-1dc399292441410c).
- **Pokémon** : **Pikachu** 41 × 49, d'après « Pikachu Perler Bead Pattern from Pokémon » de 拼拼拼 : [source Pindou](https://pindou.art/en/pattern/149d5264-8cb1-4684-ae0b-004c541685e4).
- **L'Attaque des Titans** : **Mikasa Ackerman** 31 × 38, d'après « Mikasa Ackerman Perler Bead Pattern » : [source Pindou](https://pindou.art/en/pattern/20f3232f-5ee6-4cd6-80ca-2f68eb6545c4).
