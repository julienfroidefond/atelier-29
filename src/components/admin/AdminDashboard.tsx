import type { ReactNode } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Camera,
  Database,
  ExternalLink,
  Eye,
  Globe,
  Images,
  LayoutGrid,
  MessageSquare,
  Minus,
  MousePointerClick,
  Pencil,
  Plus,
  RefreshCw,
  Server,
  Sparkles,
  Users,
} from "lucide-react";
import type { DashboardStats } from "@/lib/analytics";
import {
  formatBytes,
  formatCount,
  formatDateTime,
  formatDayLong,
  formatDelta,
  formatIsoDate,
  formatPercent,
  type DeltaSummary,
} from "@/lib/stats-format";
import { LogoutButton } from "./LogoutButton";
import { PageBreakdown } from "./PageBreakdown";
import { TrafficChart } from "./TrafficChart";

interface AdminDashboardProps {
  stats: DashboardStats;
}

const PERIOD_OPTIONS = [7, 30, 90] as const;

function ratioText(numerator: number, denominator: number): string {
  if (denominator <= 0) return "—";
  const value = numerator / denominator;
  return value.toFixed(1).replace(".", ",");
}

function averageText(total: number, days: number): string {
  const average = total / Math.max(1, days);
  if (average >= 10 || average === 0) return formatCount(Math.round(average));
  return average.toFixed(1).replace(".", ",");
}

function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return count > 1 ? pluralForm : singular;
}

function DeltaBadge({ delta }: { delta: DeltaSummary }) {
  const styles: Record<DeltaSummary["direction"], string> = {
    up: "border-green/25 bg-green/10 text-green",
    down: "border-accent/25 bg-accent/10 text-accent-deep",
    flat: "border-line bg-paper text-ink-soft",
    new: "border-gold/30 bg-gold/10 text-gold",
  };
  const Icon = delta.direction === "up" ? ArrowUp : delta.direction === "down" ? ArrowDown : Minus;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[0.66rem] font-medium tabular-nums ${styles[delta.direction]}`}
    >
      <Icon aria-hidden className="h-3 w-3" />
      {delta.label}
    </span>
  );
}

interface KpiCardProps {
  label: string;
  value: string;
  icon: ReactNode;
  iconClassName: string;
  delta?: DeltaSummary;
  comparison?: string;
  footer: ReactNode;
}

function KpiCard({ label, value, icon, iconClassName, delta, comparison, footer }: KpiCardProps) {
  return (
    <article className="panel relative overflow-hidden p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <p className="eyebrow pt-1">{label}</p>
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line/70 ${iconClassName}`}
        >
          {icon}
        </span>
      </div>
      <p className="mt-4 font-display text-[2.45rem] font-semibold leading-none tracking-[-0.035em] tabular-nums">
        {value}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1.5">
        {delta ? <DeltaBadge delta={delta} /> : null}
        {comparison ? (
          <span className="text-xs text-ink-faint">{comparison}</span>
        ) : null}
      </div>
      <div className="mt-2 text-xs leading-relaxed text-ink-soft">{footer}</div>
    </article>
  );
}

function PanelHeading({
  eyebrow,
  title,
  aside,
}: {
  eyebrow: string;
  title: string;
  aside?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h2 className="mt-1 font-display text-[1.5rem] font-semibold leading-tight tracking-[-0.015em]">
          {title}
        </h2>
      </div>
      {aside}
    </div>
  );
}

export function AdminDashboard({ stats }: AdminDashboardProps) {
  const { kpis, period, daily, topPatterns, pageBreakdown, referrers, allTime, catalogue, limits, storage } = stats;
  const id = "admin-top";

  return (
    <div id={id} className="wrap py-8 md:py-10">
      {/* En-tête */}
      <header className="border-b border-line pb-7">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="eyebrow flex items-center gap-2">
              <span className="inline-block h-px w-7 bg-accent" />
              Administration · Atelier 29
            </p>
            <h1 className="mt-3 font-display text-[clamp(2rem,4.4vw,2.9rem)] font-semibold leading-[1.02] tracking-[-0.025em]">
              Pilotage de l&apos;atelier
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">
              Fréquentation, modèles consultés, réalisations et capacité de l&apos;hébergement, sans outil tiers.
              {allTime.since ? (
                <>
                  {" "}Collecte active depuis le {formatIsoDate(allTime.since)}.
                </>
              ) : null}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link href="/atelier" className="btn btn-accent btn-sm">
              <Plus aria-hidden className="h-3.5 w-3.5" /> Nouveau modèle
            </Link>
            <Link href="/" className="btn btn-outline btn-sm">
              <LayoutGrid aria-hidden className="h-3.5 w-3.5" /> Galerie
            </Link>
            <Link
              href={`/admin?period=${period.days}`}
              prefetch={false}
              scroll={false}
              className="btn btn-outline btn-sm btn-icon"
              aria-label="Recharger les statistiques"
              title="Recharger les statistiques"
            >
              <RefreshCw aria-hidden className="h-3.5 w-3.5" />
            </Link>
            <LogoutButton />
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-mono text-[0.68rem] uppercase tracking-[0.1em] text-ink-soft">
              Du {formatDayLong(period.startDate)} au {formatDayLong(period.endDate)}
            </p>
            <p className="mt-1 text-xs text-ink-faint">
              Comparaison avec les {period.days} jours précédents · {period.days} jours affichés
            </p>
          </div>
          <nav
            aria-label="Période d'analyse"
            className="inline-flex w-fit rounded-xl border border-line bg-paper p-1"
          >
            {PERIOD_OPTIONS.map((option) => {
              const active = option === period.days;
              return (
                <Link
                  key={option}
                  href={`/admin?period=${option}`}
                  prefetch={false}
                  scroll={false}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-lg px-3.5 py-1.5 font-mono text-[0.66rem] uppercase tracking-[0.1em] transition-colors ${
                    active
                      ? "bg-ink text-card shadow-[0_4px_10px_-6px_rgba(31,28,25,0.7)]"
                      : "text-ink-soft hover:text-ink"
                  }`}
                >
                  {option} jours
                </Link>
              );
            })}
          </nav>
        </div>
      </header>

      {allTime.pageViews === 0 ? (
        <div className="mt-6 flex items-start gap-3 rounded-xl border border-line bg-card/70 px-4 py-3.5 text-sm leading-relaxed text-ink-soft">
          <Sparkles aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
          <p>
            La collecte de fréquentation est prête : les premières visites publiques apparaîtront ici dans
            quelques instants. Seules les pages publiques sont comptées, jamais l&apos;administration ni l&apos;API.
          </p>
        </div>
      ) : null}

      {/* Indicateurs clés */}
      <section aria-label="Indicateurs clés" className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Pages vues"
          value={formatCount(kpis.pageViews)}
          icon={<MousePointerClick aria-hidden className="h-4 w-4" />}
          iconClassName="bg-accent/10 text-accent"
          delta={formatDelta(kpis.pageViews, kpis.pageViewsPrevious)}
          comparison={`vs ${period.days} j précédents`}
          footer={
            <>
              Moyenne de <strong className="font-medium text-ink">{averageText(kpis.pageViews, period.days)}</strong>{" "}
              {kpis.pageViews > 1 ? "pages vues" : "page vue"} par jour
            </>
          }
        />
        <KpiCard
          label="Visiteurs uniques"
          value={formatCount(kpis.uniqueVisitors)}
          icon={<Users aria-hidden className="h-4 w-4" />}
          iconClassName="bg-green/10 text-green"
          delta={formatDelta(kpis.uniqueVisitors, kpis.uniqueVisitorsPrevious)}
          comparison={`vs ${period.days} j précédents`}
          footer={
            <>
              <strong className="font-medium text-ink">{ratioText(kpis.pageViews, kpis.uniqueVisitors)}</strong>{" "}
              page{kpis.pageViews > 1 ? "s" : ""} vue{kpis.pageViews > 1 ? "s" : ""} par visiteur
            </>
          }
        />
        <KpiCard
          label="Vues de modèles"
          value={formatCount(kpis.patternViews)}
          icon={<Eye aria-hidden className="h-4 w-4" />}
          iconClassName="bg-gold/10 text-gold"
          delta={formatDelta(kpis.patternViews, kpis.patternViewsPrevious)}
          comparison={`vs ${period.days} j précédents`}
          footer={
            <>
              <strong className="font-medium text-ink">{formatCount(kpis.patternsViewed)}</strong>{" "}
              {plural(kpis.patternsViewed, "modèle différent")} consulté{kpis.patternsViewed > 1 ? "s" : ""} sur{" "}
              {formatCount(catalogue.totalPatterns)} au catalogue
            </>
          }
        />
        <KpiCard
          label="Modèles au catalogue"
          value={formatCount(catalogue.totalPatterns)}
          icon={<LayoutGrid aria-hidden className="h-4 w-4" />}
          iconClassName="bg-paper-deep text-ink-soft"
          footer={
            <>
              <strong className="font-medium text-ink">{formatCount(catalogue.commentsInPeriod)}</strong>{" "}
              {plural(catalogue.commentsInPeriod, "réalisation")} sur la période ·{" "}
              {formatCount(catalogue.totalComments)} au total
            </>
          }
        />
      </section>

      {/* Fréquentation + répartition */}
      <section className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <div className="panel p-5 sm:p-6">
          <PanelHeading
            eyebrow="Fréquentation"
            title="Pages vues et visiteurs"
            aside={
              kpis.pageViews > 0 ? (
                <div className="text-right font-mono text-[0.64rem] uppercase tracking-[0.08em] text-ink-faint">
                  <p>
                    Moyenne{" "}
                    <span className="text-ink-soft">{averageText(kpis.pageViews, period.days)}</span> / jour
                  </p>
                  <p className="mt-1">
                    Pic{" "}
                    <span className="text-ink-soft">
                      {formatCount(Math.max(...daily.map((point) => point.pageViews)))}
                    </span>
                  </p>
                </div>
              ) : undefined
            }
          />
          <div className="mt-5">
            <TrafficChart data={daily} />
          </div>
        </div>

        <div className="panel flex flex-col p-5 sm:p-6">
          <PanelHeading eyebrow="Audience" title="Répartition par espace" />
          <div className="mt-6 flex flex-1 flex-col justify-center">
            <PageBreakdown items={pageBreakdown} total={kpis.pageViews} />
          </div>
          <p className="mt-5 border-t border-line/70 pt-3 text-xs leading-relaxed text-ink-faint">
            Fiches modèles, accueil, atelier et serveur MCP. L&apos;administration et l&apos;API ne sont pas comptées.
          </p>
        </div>
      </section>

      {/* Top modèles + provenance */}
      <section className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="panel p-5 sm:p-6">
          <PanelHeading
            eyebrow="Modèles"
            title="Les plus consultés"
            aside={
              <span className="tag">
                <Eye aria-hidden className="h-3 w-3" /> {formatCount(kpis.patternViews)} vues
              </span>
            }
          />
          {topPatterns.length === 0 ? (
            <div className="dot-paper mt-5 flex flex-col items-center justify-center rounded-xl border border-dashed border-line-strong px-5 py-10 text-center">
              <Eye aria-hidden className="h-5 w-5 text-ink-faint" />
              <p className="mt-3 font-display text-lg text-ink-soft">Aucun modèle consulté sur la période</p>
              <p className="mt-1 max-w-xs text-xs leading-relaxed text-ink-faint">
                Les vues des fiches modèles s&apos;afficheront ici dès les prochaines visites.
              </p>
            </div>
          ) : (
            <ol className="mt-5 space-y-4">
              {topPatterns.map((pattern, index) => {
                const width = topPatterns[0] ? (pattern.views / Math.max(1, topPatterns[0].views)) * 100 : 0;
                return (
                  <li key={pattern.slug} className="flex gap-3.5">
                    <span className="mt-0.5 w-6 shrink-0 font-mono text-[0.66rem] tabular-nums text-ink-faint">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-3">
                        <Link
                          href={`/modeles/${pattern.slug}`}
                          className="truncate text-sm font-medium transition-colors hover:text-accent"
                        >
                          {pattern.name}
                        </Link>
                        <span className="shrink-0 font-mono text-[0.7rem] tabular-nums text-ink">
                          {formatCount(pattern.views)}
                          <span className="ml-1 text-ink-faint">vues</span>
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-paper-deep">
                        <span
                          className={`block h-full rounded-full ${index === 0 ? "bg-accent" : "bg-ink"}`}
                          style={{ width: `${Math.max(4, width)}%` }}
                        />
                      </div>
                      <p className="mt-1.5 font-mono text-[0.62rem] uppercase tracking-[0.06em] text-ink-faint">
                        {formatCount(pattern.visitors)} {plural(pattern.visitors, "visiteur")} ·{" "}
                        {formatPercent(pattern.share, 1)} des vues de modèles
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        <div className="panel flex flex-col p-5 sm:p-6">
          <PanelHeading
            eyebrow="Acquisition"
            title="Provenance des visites"
            aside={
              <span className="tag">
                <Globe aria-hidden className="h-3 w-3" /> {formatCount(kpis.pageViews)}
              </span>
            }
          />
          {referrers.length === 0 ? (
            <div className="dot-paper mt-5 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-line-strong px-5 py-10 text-center">
              <Globe aria-hidden className="h-5 w-5 text-ink-faint" />
              <p className="mt-3 font-display text-lg text-ink-soft">Pas encore de provenance</p>
              <p className="mt-1 max-w-xs text-xs leading-relaxed text-ink-faint">
                Accès directs, moteurs de recherche et réseaux sociaux seront détaillés ici.
              </p>
            </div>
          ) : (
            <ul className="mt-5 space-y-4">
              {referrers.map((referrer, index) => {
                const width = (referrer.views / Math.max(1, referrers[0]?.views ?? 1)) * 100;
                const SourceIcon = referrer.label === "Accès direct" ? MousePointerClick : Globe;
                return (
                  <li key={referrer.source}>
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="flex min-w-0 items-center gap-2">
                        <SourceIcon aria-hidden className="h-3.5 w-3.5 shrink-0 text-ink-faint" />
                        <span className="truncate">{referrer.label}</span>
                      </span>
                      <span className="shrink-0 font-mono text-[0.7rem] tabular-nums text-ink">
                        {formatCount(referrer.views)}
                        <span className="ml-1.5 text-ink-faint">{formatPercent(referrer.share, 0)}</span>
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-paper-deep">
                      <span
                        className={`block h-full rounded-full ${index === 0 ? "bg-accent" : "bg-ink-soft"}`}
                        style={{ width: `${Math.max(4, width)}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-auto border-t border-line/70 pt-3 text-xs leading-relaxed text-ink-faint">
            Seul le nom d&apos;hôte référent est conservé, sans URL complète ni paramètres de suivi.
          </p>
        </div>
      </section>

      {/* Réalisations + derniers modèles */}
      <section className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="panel p-5 sm:p-6">
          <PanelHeading
            eyebrow="Communauté"
            title="Dernières réalisations"
            aside={
              <Link
                href="/"
                className="inline-flex items-center gap-1 font-mono text-[0.64rem] uppercase tracking-[0.1em] text-ink-soft transition-colors hover:text-accent"
              >
                Galerie <ArrowUpRight aria-hidden className="h-3 w-3" />
              </Link>
            }
          />
          {catalogue.recentComments.length === 0 ? (
            <div className="dot-paper mt-5 flex flex-col items-center justify-center rounded-xl border border-dashed border-line-strong px-5 py-10 text-center">
              <Images aria-hidden className="h-5 w-5 text-ink-faint" />
              <p className="mt-3 font-display text-lg text-ink-soft">Aucune réalisation pour l&apos;instant</p>
              <p className="mt-1 max-w-xs text-xs leading-relaxed text-ink-faint">
                Les commentaires et photos partagés sous les modèles apparaîtront ici.
              </p>
            </div>
          ) : (
            <ul className="mt-5 space-y-4">
              {catalogue.recentComments.map((comment) => (
                <li key={comment.id} className="flex gap-3.5 border-t border-line/70 pt-4 first:border-t-0 first:pt-0">
                  <span
                    aria-hidden
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-paper font-display text-base font-semibold text-ink-soft"
                  >
                    {(comment.author.trim()[0] ?? "A").toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <p className="min-w-0 text-sm">
                        <span className="font-medium">{comment.author || "Anonyme"}</span>
                        <span className="text-ink-faint"> sur </span>
                        <Link
                          href={`/modeles/${comment.patternSlug}#realisations`}
                          className="text-ink-soft underline decoration-line-strong underline-offset-2 transition-colors hover:text-accent"
                        >
                          {comment.patternName}
                        </Link>
                      </p>
                      <time className="shrink-0 font-mono text-[0.62rem] uppercase tracking-[0.06em] text-ink-faint">
                        {formatDateTime(comment.createdAt)}
                      </time>
                    </div>
                    {comment.message ? (
                      <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-ink-soft [overflow-wrap:anywhere]">
                        {comment.message}
                      </p>
                    ) : null}
                    {comment.photoCount > 0 ? (
                      <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-line bg-paper px-2.5 py-1 font-mono text-[0.62rem] text-ink-soft">
                        <Camera aria-hidden className="h-3 w-3" />
                        {formatCount(comment.photoCount)} {plural(comment.photoCount, "photo")}
                      </p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-5 border-t border-line/70 pt-3 font-mono text-[0.62rem] uppercase tracking-[0.08em] text-ink-faint">
            {formatCount(catalogue.totalComments)} réalisations · {formatCount(catalogue.totalPhotos)} photos ·{" "}
            {formatBytes(catalogue.photoBytes)}
          </p>
        </div>

        <div className="flex flex-col gap-5">
          <div className="panel p-5 sm:p-6">
            <PanelHeading eyebrow="Catalogue" title="Derniers modèles" />
            <ul className="mt-5 space-y-3.5">
              {catalogue.recentPatterns.map((pattern) => (
                <li
                  key={pattern.slug}
                  className="flex items-center justify-between gap-3 border-t border-line/70 pt-3.5 first:border-t-0 first:pt-0"
                >
                  <div className="min-w-0">
                    <Link
                      href={`/modeles/${pattern.slug}`}
                      className="block truncate text-sm font-medium transition-colors hover:text-accent"
                    >
                      {pattern.name}
                    </Link>
                    <p className="mt-0.5 font-mono text-[0.62rem] uppercase tracking-[0.06em] text-ink-faint">
                      {pattern.width} × {pattern.height} · {formatCount(pattern.beads)} perles ·{" "}
                      {formatIsoDate(pattern.updatedAt)}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <span
                      className={`font-display text-lg font-semibold leading-none tabular-nums ${
                        pattern.views > 0 ? "text-ink" : "text-ink-faint"
                      }`}
                    >
                      {formatCount(pattern.views)}
                    </span>
                    <span className="mt-1 block font-mono text-[0.56rem] uppercase tracking-[0.08em] text-ink-faint">
                      vues période
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="panel p-5 sm:p-6">
            <PanelHeading
              eyebrow="Hébergement"
              title="Santé & quotas"
              aside={
                <span className="tag">
                  <span
                    aria-hidden
                    className={`h-1.5 w-1.5 rounded-full ${storage.database === "local" ? "bg-green" : "bg-gold"}`}
                  />
                  <Database aria-hidden className="h-3 w-3" /> {storage.label}
                </span>
              }
            />
            <div className="mt-5 space-y-4">
              {[
                {
                  label: "Modèles",
                  value: catalogue.totalPatterns,
                  max: limits.maxPatterns,
                  display: `${formatCount(catalogue.totalPatterns)} / ${formatCount(limits.maxPatterns)}`,
                },
                {
                  label: "Commentaires",
                  value: catalogue.totalComments,
                  max: limits.maxComments,
                  display: `${formatCount(catalogue.totalComments)} / ${formatCount(limits.maxComments)}`,
                },
                {
                  label: "Photos",
                  value: catalogue.totalPhotos,
                  max: limits.maxPhotos,
                  display: `${formatCount(catalogue.totalPhotos)} / ${formatCount(limits.maxPhotos)}`,
                },
                {
                  label: "Stockage photos",
                  value: catalogue.photoBytes,
                  max: limits.maxUploadBytes,
                  display: `${formatBytes(catalogue.photoBytes)} / ${formatBytes(limits.maxUploadBytes)}`,
                },
              ].map((row) => {
                const ratio = row.max > 0 ? Math.min(1, row.value / row.max) : 0;
                const tone = ratio >= 0.9 ? "bg-accent" : ratio >= 0.7 ? "bg-gold" : "bg-green";
                return (
                  <div key={row.label}>
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="text-ink-soft">{row.label}</span>
                      <span className="font-mono text-[0.66rem] tabular-nums text-ink">{row.display}</span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-paper-deep">
                      <span
                        className={`block h-full rounded-full ${tone}`}
                        style={{ width: `${ratio > 0 ? Math.max(3, ratio * 100) : 0}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <dl className="mt-5 grid grid-cols-3 gap-3 border-t border-line/70 pt-4">
              <div>
                <dt className="font-mono text-[0.56rem] uppercase tracking-[0.08em] text-ink-faint">Vues cumulées</dt>
                <dd className="mt-1 font-display text-lg font-semibold tabular-nums">
                  {formatCount(allTime.pageViews)}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[0.56rem] uppercase tracking-[0.08em] text-ink-faint">Visiteurs</dt>
                <dd className="mt-1 font-display text-lg font-semibold tabular-nums">
                  {formatCount(allTime.uniqueVisitors)}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[0.56rem] uppercase tracking-[0.08em] text-ink-faint">Rétention</dt>
                <dd className="mt-1 font-display text-lg font-semibold tabular-nums">365 j</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {/* Actions rapides */}
      <section aria-label="Actions rapides" className="panel mt-5 p-5 sm:p-6">
        <PanelHeading eyebrow="Raccourcis" title="Actions rapides" />
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            {
              href: "/atelier",
              label: "Composer un modèle",
              description: "Dessiner une grille et la publier",
              icon: Pencil,
              external: false,
            },
            {
              href: "/",
              label: "Voir la galerie",
              description: "Contrôler le site côté public",
              icon: LayoutGrid,
              external: false,
            },
            {
              href: "/mcp",
              label: "Serveur MCP & API",
              description: "Connecter un agent ou un script",
              icon: Server,
              external: false,
            },
            {
              href: "/sitemap.xml",
              label: "Sitemap",
              description: "Vérifier les pages référencées",
              icon: ExternalLink,
              external: true,
            },
          ].map((action) => {
            const Icon = action.icon;
            const className =
              "group flex items-start gap-3 rounded-xl border border-line bg-paper/55 p-4 transition-colors hover:border-ink hover:bg-card";
            const content = (
              <>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-card text-ink-soft transition-colors group-hover:border-ink group-hover:text-accent">
                  <Icon aria-hidden className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-1 text-sm font-medium">
                    {action.label}
                    <ArrowUpRight
                      aria-hidden
                      className="h-3.5 w-3.5 text-ink-faint transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent"
                    />
                  </span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-ink-soft">{action.description}</span>
                </span>
              </>
            );
            return action.external ? (
              <a
                key={action.href}
                href={action.href}
                target="_blank"
                rel="noreferrer"
                className={className}
              >
                {content}
              </a>
            ) : (
              <Link key={action.href} href={action.href} className={className}>
                {content}
              </Link>
            );
          })}
        </div>
        <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-ink-faint">
          <MessageSquare aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Les statistiques sont collectées sans IP ni user-agent, avec un identifiant de visiteur aléatoire
          stocké dans un cookie httpOnly et purgé automatiquement au-delà de 365 jours.
        </p>
      </section>
    </div>
  );
}
