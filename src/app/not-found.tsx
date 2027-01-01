import Link from "next/link";
import { ArrowLeft, PencilRuler } from "lucide-react";

export default function NotFound() {
  return (
    <div className="wrap flex flex-col items-center py-20 text-center md:py-28">
      <div className="dot-paper flex aspect-square w-full max-w-[220px] items-center justify-center rounded-[1.5rem] border border-line">
        <div className="flex w-[58%] rotate-[-3deg] items-center justify-center rounded-xl border border-line bg-card p-5 shadow-[0_20px_35px_-20px_rgba(31,28,25,0.45)]">
          <span className="font-display text-[3.4rem] font-semibold leading-none text-accent">?</span>
        </div>
      </div>
      <p className="eyebrow mt-10">Erreur 404</p>
      <h1 className="mt-3 max-w-xl font-display text-[clamp(2.1rem,5vw,3.4rem)] font-semibold leading-[1.04] tracking-[-0.025em]">
        Cette perle est introuvable.
      </h1>
      <p className="mt-4 max-w-md text-base leading-relaxed text-ink-soft">
        Le modèle demandé n&apos;existe pas, ou a été retiré de la galerie. Le reste de l&apos;atelier
        vous attend.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link href="/" className="btn btn-accent">
          <ArrowLeft aria-hidden className="h-3.5 w-3.5" /> Retour à la galerie
        </Link>
        <Link href="/atelier" className="btn btn-outline">
          <PencilRuler aria-hidden className="h-3.5 w-3.5" /> Composer un modèle
        </Link>
      </div>
    </div>
  );
}
