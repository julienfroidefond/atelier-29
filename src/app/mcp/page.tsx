import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Eye,
  ImageUp,
  Layers,
  List,
  Palette,
  PencilRuler,
  Plus,
  ScanEye,
  Search,
  Trash2,
} from "lucide-react";
import { CodeBlock, McpSetup } from "@/components/McpSetup";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Serveur MCP & API",
  description:
    "Connectez un agent au serveur MCP d'Atelier 29 (HTTP Streamable ou stdio) pour lister, lire, créer, modifier et supprimer des modèles de perles à repasser, et convertir une image en grille pixel art.",
  path: "/mcp",
  keywords: ["serveur MCP", "API perles à repasser", "MCP pixel art", "agent IA pixel art"],
});

function buildExampleRows(): string[] {
  const rows = Array.from({ length: 29 }, () => Array.from({ length: 29 }, () => "."));
  const shape = [
    ".RR...RR.",
    "RRRR.RRRR",
    "RRRRRRRRR",
    "RRRRRRRRR",
    ".RRRRRRR.",
    "..RRRRR..",
    "...RRR...",
    "....R....",
  ];
  const startY = 11;
  const startX = 10;
  shape.forEach((line, dy) => {
    Array.from(line).forEach((char, dx) => {
      if (char === "R") rows[startY + dy][startX + dx] = "R";
    });
  });
  return rows.map((row) => row.join(""));
}

const EXAMPLE_PAYLOAD = JSON.stringify(
  {
    name: "Cœur vermillon",
    description: "Un petit cœur rouge vif, idéal pour une première plaque.",
    tags: ["classique", "coeur"],
    rows: buildExampleRows(),
    legend: { R: "#D63A2E" },
  },
  null,
  2,
);

const TOOLS = [
  {
    name: "list_palette",
    icon: Palette,
    description:
      "Renvoie les 40 teintes de l'atelier : code à deux chiffres, nom français et code hexadécimal. À consulter avant de composer une grille.",
    params: "aucun paramètre",
    kind: "lecture",
  },
  {
    name: "list_patterns",
    icon: List,
    description:
      "Liste les modèles de la galerie avec leur slug, description, tags, nombre de perles et de teintes, et URL de la fiche.",
    params: "tag? · q?",
    kind: "lecture",
  },
  {
    name: "get_pattern",
    icon: Eye,
    description:
      "Relit un modèle complet. Renvoie la grille ré-exportée sous forme de lignes de symboles (rows, une ligne par rangée) et sa légende (legend), pratique pour vérifier un dessin.",
    params: "slug",
    kind: "lecture",
  },
  {
    name: "create_pattern",
    icon: Plus,
    description:
      "Ajoute un modèle à la galerie. Fournissez rows (lignes de symboles de même longueur, 1 à 256 lignes et colonnes, « . » pour le vide) + legend (symbole → code de perle ou hexadécimal), ou directement cells. Les grilles peuvent dépasser 29 × 29. Le slug est dérivé du nom s'il est omis.",
    params: "name · rows + legend | cells · description? · tags? · slug?",
    kind: "écriture",
  },
  {
    name: "update_pattern",
    icon: PencilRuler,
    description:
      "Met à jour un modèle désigné par son slug : nom, description, tags et/ou nouvelle grille. Le slug ne change pas.",
    params: "slug · name? · description? · tags? · rows + legend? | cells?",
    kind: "écriture",
  },
  {
    name: "delete_pattern",
    icon: Trash2,
    description: "Supprime définitivement un modèle de la galerie. À réserver aux modèles créés par erreur.",
    params: "slug",
    kind: "suppression",
  },
  {
    name: "convert_image",
    icon: ImageUp,
    description:
      "Convertit une image (URL http(s) publique, data URL ou base64 brut) en grille de perles : redimensionnement, détourage optionnel du fond, quantification vers les 40 teintes, dithering et recadrage. Renvoie un aperçu PNG (bloc image MCP) et la grille rows + legend prête pour create_pattern.",
    params:
      "source · width? · height? · fit? · background? · backgroundTolerance? · maxColors? · dithering? · trim?",
    kind: "image",
  },
  {
    name: "preview_pattern",
    icon: ScanEye,
    description:
      "Génère un aperçu PNG d'un modèle existant (slug), d'une grille proposée (cells) ou d'une grille symbols + légende (rows + legend). Pratique pour contrôler un dessin sans rien publier.",
    params: "slug | cells | rows + legend · scale?",
    kind: "image",
  },
];

const REST_ROUTES = [
  { method: "GET", path: "/api/patterns", text: "Liste des modèles (filtres ?tag= et ?q=)." },
  { method: "POST", path: "/api/patterns", text: "Crée un modèle (même charge utile que create_pattern)." },
  { method: "GET", path: "/api/patterns/[slug]", text: "Modèle complet et statistiques." },
  { method: "PUT", path: "/api/patterns/[slug]", text: "Met à jour un modèle ; PATCH est accepté aussi." },
  { method: "DELETE", path: "/api/patterns/[slug]", text: "Supprime un modèle (204 sans contenu)." },
];

const ENV_VARS = [
  {
    name: "ATELIER29_DB_PATH",
    text: "Chemin du fichier SQLite local. Par défaut data/atelier29.db, creatable automatiquement.",
  },
  {
    name: "TURSO_DATABASE_URL",
    text: "URL libSQL distante (Turso). Prioritaire sur le fichier local.",
  },
  {
    name: "TURSO_AUTH_TOKEN",
    text: "Jeton d'authentification associé à la base Turso.",
  },
  {
    name: "MCP_AUTH_TOKEN",
    text: "Obligatoire en production : protège /api/mcp par Authorization: Bearer <jeton> (503 sans jeton configuré). Optionnel en développement.",
  },
  {
    name: "ATELIER29_MAX_PATTERNS",
    text: "Nombre maximal de modèles enregistrés (défaut 500). Au-delà, la création renvoie 507.",
  },
  {
    name: "ATELIER29_MAX_COMMENTS",
    text: "Nombre maximal de commentaires enregistrés (défaut 10 000).",
  },
  {
    name: "ATELIER29_MAX_PHOTOS",
    text: "Nombre maximal de photos de réalisations stockées (défaut 5 000).",
  },
  {
    name: "ATELIER29_MAX_UPLOAD_BYTES",
    text: "Taille totale maximale des photos stockées, en octets (défaut 256 Mo).",
  },
  {
    name: "ATELIER29_IMAGE_CONCURRENCY",
    text: "Conversions sharp simultanées (défaut 1). Les suivantes reçoivent une erreur 429.",
  },
];

const CURL_CREATE = `curl -X POST http://localhost:3000/api/patterns \\
  -H "Content-Type: application/json" \\
  -d '{"name":"Mon modèle","rows":[...],"legend":{"R":"10"}}'`;

const CONVERT_IMAGE_PAYLOAD = JSON.stringify(
  {
    source: "https://exemple.fr/mon-image.png",
    width: 48,
    background: "auto",
    maxColors: 16,
    dithering: false,
    trim: true,
  },
  null,
  2,
);

export default function McpPage() {
  return (
    <div className="wrap py-10 md:py-14">
      {/* En-tête ---------------------------------------------------------- */}
      <header className="max-w-3xl">
        <p className="eyebrow flex items-center gap-2">
          <span className="inline-block h-px w-6 bg-accent" />
          Pour les agents · serveur MCP &amp; API
        </p>
        <h1 className="mt-4 font-display text-[clamp(2.3rem,5.4vw,4rem)] font-semibold leading-[1.02] tracking-[-0.028em]">
          Brancher un agent sur <span className="text-accent">l&apos;atelier.</span>
        </h1>
        <p className="mt-5 max-w-2xl text-base leading-relaxed text-ink-soft sm:text-[1.05rem]">
          Atelier 29 expose un serveur MCP (Model Context Protocol) qui permet à un agent de lire la
          palette, convertir une image en grille pixel art, composer une grille de perles de dimensions
          libres (29 × 29 par défaut, jusqu&apos;à 256 × 256), en prévisualiser l&apos;aperçu et publier le
          modèle directement dans la galerie du site. Même dépôt, même base, même validation que l&apos;éditeur.
        </p>
        <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 font-mono text-[0.66rem] uppercase tracking-[0.1em] text-ink-faint">
          <li>8 outils</li>
          <li aria-hidden className="h-1 w-1 self-center rounded-full bg-line-strong" />
          <li>Conversion d&apos;images</li>
          <li aria-hidden className="h-1 w-1 self-center rounded-full bg-line-strong" />
          <li>HTTP Streamable sans état</li>
          <li aria-hidden className="h-1 w-1 self-center rounded-full bg-line-strong" />
          <li>stdio local</li>
          <li aria-hidden className="h-1 w-1 self-center rounded-full bg-line-strong" />
          <li>API REST incluse</li>
        </ul>
      </header>

      {/* Connexion -------------------------------------------------------- */}
      <section className="mt-12" aria-labelledby="connexion">
        <div className="mb-5 flex items-end justify-between gap-4">
          <div>
            <p className="eyebrow">01 — Connexion</p>
            <h2 id="connexion" className="mt-1.5 font-display text-[clamp(1.7rem,3.2vw,2.3rem)] font-semibold tracking-[-0.02em]">
              Deux façons de se connecter
            </h2>
          </div>
        </div>
        <div className="panel p-5 sm:p-7">
          <McpSetup />
        </div>
      </section>

      {/* Outils ----------------------------------------------------------- */}
      <section className="mt-14" aria-labelledby="outils">
        <p className="eyebrow">02 — Les outils</p>
        <h2 id="outils" className="mt-1.5 font-display text-[clamp(1.7rem,3.2vw,2.3rem)] font-semibold tracking-[-0.02em]">
          Huit outils pour lire, composer et convertir
        </h2>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-soft">
          Les outils partagent les mêmes schémas de validation que l&apos;API REST. Une grille invalide
          renvoie une erreur explicite, liste des points à corriger à l&apos;appui. Les outils
          d&apos;image renvoient aussi un aperçu PNG dans un bloc image MCP, directement inspectable par
          l&apos;agent.
        </p>

        <ul className="mt-7 grid gap-4 md:grid-cols-2">
          {TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <li key={tool.name} className="panel flex flex-col p-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-paper text-ink-soft">
                      <Icon aria-hidden className="h-4 w-4" />
                    </span>
                    <code className="font-mono text-sm font-semibold text-ink">{tool.name}</code>
                  </div>
                  <span className="tag text-[0.58rem] uppercase tracking-[0.1em]">{tool.kind}</span>
                </div>
                <p className="mt-3.5 flex-1 text-sm leading-relaxed text-ink-soft">{tool.description}</p>
                <p className="mt-4 border-t border-line/70 pt-3 font-mono text-[0.66rem] leading-relaxed text-ink-faint">
                  <span className="uppercase tracking-[0.1em] text-ink-soft">Paramètres · </span>
                  {tool.params}
                </p>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Images ----------------------------------------------------------- */}
      <section className="mt-14" aria-labelledby="images">
        <p className="eyebrow">03 — Image → modèle</p>
        <h2 id="images" className="mt-1.5 font-display text-[clamp(1.7rem,3.2vw,2.3rem)] font-semibold tracking-[-0.02em]">
          Confier une image à l&apos;agent
        </h2>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-soft">
          La conversion est aussi disponible dans l&apos;éditeur du site (bouton « Importer une image ») ; pour
          confier une image à un agent, la conversion passe par le serveur MCP. L&apos;agent appelle <code className="font-mono text-xs text-ink">convert_image</code> avec une
          source d&apos;image, inspecte l&apos;aperçu PNG renvoyé, ajuste les paramètres si nécessaire, puis publie
          la grille avec <code className="font-mono text-xs text-ink">create_pattern</code>.
        </p>
        <div className="mt-7 grid items-start gap-6 lg:grid-cols-[0.9fr_1.1fr]">
          <div className="space-y-5">
            <div className="panel p-5">
              <h3 className="font-display text-xl font-semibold">D&apos;où vient l&apos;image ?</h3>
              <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-ink-soft">
                <li className="flex gap-2.5">
                  <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                  <span>
                    <strong className="font-medium text-ink">source</strong> accepte une URL{" "}
                    <code className="font-mono text-xs text-ink">http(s)</code> publique, une data URL{" "}
                    <code className="font-mono text-xs text-ink">data:image/…;base64,…</code> ou une chaîne
                    base64 brute du fichier image.
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                  <span>
                    Les pièces jointes d&apos;une conversation ne sont{" "}
                    <strong className="font-medium text-ink">pas transmises automatiquement</strong> au
                    serveur MCP : l&apos;agent doit lire l&apos;image et fournir son URL, sa data URL ou son
                    base64 dans <code className="font-mono text-xs text-ink">source</code>.
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                  <span>
                    Formats décodés : JPEG, PNG, GIF, WebP, AVIF/HEIF et TIFF. Les URL distantes sont
                    limitées aux adresses publiques (les adresses privées, locales et de métadonnées sont
                    refusées), avec 4 redirections, 10 Mo et 15 secondes maximum.
                  </span>
                </li>
              </ul>
            </div>
            <div className="panel p-5">
              <h3 className="font-display text-xl font-semibold">Réglages utiles</h3>
              <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-ink-soft">
                <li className="flex gap-2.5">
                  <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                  <span>
                    <strong className="font-medium text-ink">width</strong> (défaut 48, max 256) et{" "}
                    <code className="font-mono text-xs text-ink">height</code> (déduite du ratio si omise) ;{" "}
                    <code className="font-mono text-xs text-ink">fit</code> : contain, cover ou fill.
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                  <span>
                    <strong className="font-medium text-ink">background</strong> :{" "}
                    <code className="font-mono text-xs text-ink">keep</code> (défaut),{" "}
                    <code className="font-mono text-xs text-ink">auto</code> ou{" "}
                    <code className="font-mono text-xs text-ink">#RRGGBB</code> ; le détourage retire le
                    fond depuis les bords (remplissage 4-connexe) avec une tolérance Lab (défaut 12).
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                  <span>
                    <strong className="font-medium text-ink">maxColors</strong> (défaut 16, garde les teintes
                    les plus présentes), <code className="font-mono text-xs text-ink">dithering</code>{" "}
                    (Floyd–Steinberg, désactivé par défaut) et{" "}
                    <code className="font-mono text-xs text-ink">trim</code> (recadre les marges vides,
                    activé par défaut).
                  </span>
                </li>
              </ul>
            </div>
          </div>
          <div>
            <CodeBlock language="convert_image — arguments" code={CONVERT_IMAGE_PAYLOAD} />
            <p className="mt-3 text-xs leading-relaxed text-ink-soft">
              La réponse contient la grille <code className="font-mono text-ink">rows</code> +{" "}
              <code className="font-mono text-ink">legend</code>, ses statistiques, les paramètres retenus et
              un bloc image PNG. L&apos;agent peut rappeler{" "}
              <code className="font-mono text-ink">convert_image</code> avec d&apos;autres réglages, vérifier
              une grille ou un modèle avec <code className="font-mono text-ink">preview_pattern</code>, puis
              créer la fiche avec <code className="font-mono text-ink">create_pattern</code>.
            </p>
          </div>
        </div>
      </section>

      {/* Exemple ---------------------------------------------------------- */}
      <section className="mt-14" aria-labelledby="exemple">
        <p className="eyebrow">04 — Exemple</p>
        <h2 id="exemple" className="mt-1.5 font-display text-[clamp(1.7rem,3.2vw,2.3rem)] font-semibold tracking-[-0.02em]">
          Un modèle, de la consigne à la galerie
        </h2>
        <div className="mt-7 grid items-start gap-6 lg:grid-cols-[0.85fr_1.15fr]">
          <div className="space-y-5">
            <div className="panel p-5">
              <h3 className="font-display text-xl font-semibold">Ce que vous demandez à l&apos;agent</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                « Ajoute un petit cœur rouge vif sur la grille, avec les tags classique et coeur. »
              </p>
              <p className="mt-4 border-t border-line/70 pt-4 text-sm leading-relaxed text-ink-soft">
                L&apos;agent appelle <code className="font-mono text-xs text-ink">list_palette</code> si besoin,
                puis <code className="font-mono text-xs text-ink">create_pattern</code> avec la grille côte à
                côte et sa légende.
              </p>
            </div>
            <div className="panel p-5">
              <h3 className="font-display text-xl font-semibold">Règles du format</h3>
              <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-ink-soft">
                <li className="flex gap-2.5">
                  <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                  <span>
                    <strong className="font-medium text-ink">rows</strong> : une chaîne par rangée, toutes de même
                    longueur (1 à 256 lignes et colonnes, 65 536 cellules au maximum). Le point <code className="font-mono text-xs text-ink">.</code> marque une case vide.
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                  <span>
                    <strong className="font-medium text-ink">legend</strong> : un symbole par couleur, associé à un
                    code de perle (<code className="font-mono text-xs text-ink">&quot;10&quot;</code>) ou à un
                    hexadécimal (<code className="font-mono text-xs text-ink">&quot;#D63A2E&quot;</code>), rapproché
                    de la perle la plus proche par distance Lab.
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                  <span>
                    <strong className="font-medium text-ink">cells</strong> : alternative à rows + legend, matrice
                    rectangulaire de dimensions libres, avec des codes de perles ou <code className="font-mono text-xs text-ink">null</code>.
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                  <span>
                    Nom ≤ 80 caractères, description ≤ 600, 8 tags maximum (normalisés en minuscules, sans #).
                    Une grille vide est refusée.
                  </span>
                </li>
              </ul>
            </div>
          </div>

          <div>
            <CodeBlock language="create_pattern — arguments" code={EXAMPLE_PAYLOAD} />
            <p className="mt-3 text-xs leading-relaxed text-ink-soft">
              La réponse contient le modèle créé, son URL (<code className="font-mono text-ink">/modeles/coeur-vermillon</code>)
              et d&apos;éventuelles notes : par exemple lorsqu&apos;un hexadécimal a été remplacé par la perle la plus proche.
            </p>
          </div>
        </div>
      </section>

      {/* REST ------------------------------------------------------------- */}
      <section className="mt-14" aria-labelledby="rest">
        <p className="eyebrow">05 — Sans MCP</p>
        <h2 id="rest" className="mt-1.5 font-display text-[clamp(1.7rem,3.2vw,2.3rem)] font-semibold tracking-[-0.02em]">
          La même chose en REST
        </h2>
        <div className="mt-7 grid items-start gap-6 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] text-left text-sm">
                <thead>
                  <tr className="border-b border-line bg-paper/60 font-mono text-[0.62rem] uppercase tracking-[0.1em] text-ink-soft">
                    <th className="px-5 py-3 font-medium">Méthode</th>
                    <th className="px-5 py-3 font-medium">Chemin</th>
                    <th className="px-5 py-3 font-medium">Rôle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/70">
                  {REST_ROUTES.map((route) => (
                    <tr key={`${route.method}-${route.path}`} className="align-top">
                      <td className="px-5 py-3.5">
                        <span
                          className={`inline-block rounded-md px-2 py-1 font-mono text-[0.62rem] font-semibold uppercase tracking-[0.06em] ${
                            route.method === "DELETE"
                              ? "bg-accent/10 text-accent-deep"
                              : route.method === "GET"
                                ? "bg-paper-deep text-ink-soft"
                                : "bg-ink text-card"
                          }`}
                        >
                          {route.method}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs text-ink">{route.path}</td>
                      <td className="px-5 py-3.5 text-ink-soft">{route.text}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="border-t border-line bg-paper/50 px-5 py-3.5 text-xs leading-relaxed text-ink-soft">
              En cas d&apos;erreur, la réponse est un JSON <code className="font-mono text-ink">{`{ error, issues }`}</code>{" "}
              avec le code HTTP adapté : 400 pour une grille invalide, 404 pour un slug inconnu, 409 pour un slug déjà pris.
            </div>
          </div>
          <div>
            <CodeBlock language="curl — création" code={CURL_CREATE} />
            <div className="panel mt-5 p-5">
              <div className="flex items-center gap-2">
                <Search aria-hidden className="h-4 w-4 text-ink-soft" />
                <h3 className="font-display text-lg font-semibold">Explorer la galerie</h3>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                <code className="font-mono text-xs text-ink">GET /api/patterns</code> renvoie les résumés de tous les
                modèles et accepte les filtres <code className="font-mono text-xs text-ink">?tag=</code> et{" "}
                <code className="font-mono text-xs text-ink">?q=</code>.
              </p>
              <Link href="/" className="btn btn-outline btn-sm mt-4">
                Voir la galerie <ArrowRight aria-hidden className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Environnement ---------------------------------------------------- */}
      <section className="mt-14" aria-labelledby="environnement">
        <p className="eyebrow">06 — Configuration</p>
        <h2 id="environnement" className="mt-1.5 font-display text-[clamp(1.7rem,3.2vw,2.3rem)] font-semibold tracking-[-0.02em]">
          Variables d&apos;environnement
        </h2>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-soft">
          La base SQLite locale est créée et pré-remplie de 33 modèles au premier démarrage. En production,
          <code className="mx-1 font-mono text-xs text-ink">MCP_AUTH_TOKEN</code> est requis pour activer
          l&apos;endpoint MCP ; les autres variables ajustent la base et les quotas de protection de
          l&apos;hébergement.
        </p>
        <dl className="mt-6 grid gap-3 sm:grid-cols-2">
          {ENV_VARS.map((variable) => (
            <div key={variable.name} className="panel p-4">
              <dt className="font-mono text-xs font-semibold text-ink">{variable.name}</dt>
              <dd className="mt-1.5 text-sm leading-relaxed text-ink-soft">{variable.text}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-8 flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-line-strong bg-paper-deep/40 px-5 py-4">
          <Layers aria-hidden className="h-4 w-4 shrink-0 text-ink-soft" />
          <p className="flex-1 text-sm leading-relaxed text-ink-soft">
            Envie de tester tout de suite ? Ouvrez l&apos;éditeur, composez un modèle, puis relisez-le avec{" "}
            <code className="font-mono text-xs text-ink">get_pattern</code>.
          </p>
          <Link href="/atelier" className="btn btn-accent btn-sm">
            Ouvrir l&apos;atelier <ArrowRight aria-hidden className="h-3.5 w-3.5" />
          </Link>
        </div>
      </section>
    </div>
  );
}
