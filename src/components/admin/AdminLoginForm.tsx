"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Eye, EyeOff, Loader2, LockKeyhole, ShieldAlert, ShieldCheck } from "lucide-react";
import { loginAction } from "@/app/admin/actions";

interface AdminLoginFormProps {
  configured: boolean;
}

const INITIAL_STATE = { error: null as string | null };

export function AdminLoginForm({ configured }: AdminLoginFormProps) {
  const [state, formAction, pending] = useActionState(loginAction, INITIAL_STATE);
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="relative flex min-h-[calc(100svh-4rem)] items-center justify-center px-5 py-14 sm:py-20">
      <div
        aria-hidden
        className="pointer-events-none absolute -left-24 top-10 h-80 w-80 rounded-full bg-accent/10 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -right-20 bottom-6 h-72 w-72 rounded-full bg-gold/10 blur-3xl"
      />

      <div className="relative w-full max-w-[27rem]">
        <Link
          href="/"
          className="inline-flex items-center gap-2 font-mono text-[0.68rem] uppercase tracking-[0.12em] text-ink-soft transition-colors hover:text-accent"
        >
          <ArrowLeft aria-hidden className="h-3.5 w-3.5" /> Retour à la galerie
        </Link>

        <div className="panel mt-6 overflow-hidden">
          <div className="dot-paper relative border-b border-line px-6 py-7 sm:px-8">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-ink text-card shadow-[0_8px_16px_-8px_rgba(31,28,25,0.7)]">
              <LockKeyhole aria-hidden className="h-5 w-5" />
            </span>
            <p className="eyebrow mt-5 flex items-center gap-2">
              <span className="inline-block h-px w-6 bg-accent" />
              Administration
            </p>
            <h1 className="mt-2 font-display text-[2rem] font-semibold leading-[1.05] tracking-[-0.02em]">
              Pilotage de l&apos;atelier
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-ink-soft">
              Fréquentation, modèles vus, réalisations et santé du site, réunis sur un seul tableau de bord.
            </p>
          </div>

          <div className="px-6 py-7 sm:px-8">
            {!configured ? (
              <div
                role="status"
                className="flex gap-3 rounded-xl border border-line-strong bg-paper px-4 py-4 text-sm leading-relaxed text-ink-soft"
              >
                <ShieldAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
                <div>
                  <p className="font-medium text-ink">Administration désactivée</p>
                  <p className="mt-1">
                    Le mot de passe n&apos;est pas configuré sur le serveur. Renseignez la variable
                    d&apos;environnement <code className="font-mono text-[0.78rem] text-ink">ATELIER29_ADMIN_PASSWORD</code>{" "}
                    puis redémarrez l&apos;application pour ouvrir l&apos;accès.
                  </p>
                </div>
              </div>
            ) : (
              <form action={formAction} className="space-y-5">
                <div>
                  <label htmlFor="admin-password" className="field-label">
                    Mot de passe
                  </label>
                  <div className="relative mt-2">
                    <input
                      id="admin-password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      required
                      autoFocus
                      autoComplete="current-password"
                      maxLength={256}
                      disabled={pending}
                      placeholder="••••••••••••"
                      aria-invalid={state.error ? true : undefined}
                      aria-describedby={state.error ? "admin-password-error" : undefined}
                      className="field pr-12 font-mono tracking-[0.08em] placeholder:tracking-[0.2em]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((visible) => !visible)}
                      aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                      aria-pressed={showPassword}
                      className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-[0.6rem] text-ink-soft transition-colors hover:text-ink"
                    >
                      {showPassword ? (
                        <EyeOff aria-hidden className="h-4 w-4" />
                      ) : (
                        <Eye aria-hidden className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                {state.error ? (
                  <p
                    id="admin-password-error"
                    role="alert"
                    className="flex items-start gap-2 rounded-lg border border-accent/35 bg-accent/[0.07] px-3.5 py-3 text-sm leading-relaxed text-accent-deep"
                  >
                    <ShieldAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{state.error}</span>
                  </p>
                ) : null}

                <button type="submit" disabled={pending} className="btn btn-ink w-full">
                  {pending ? (
                    <>
                      <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> Vérification…
                    </>
                  ) : (
                    <>
                      <LockKeyhole aria-hidden className="h-4 w-4" /> Se connecter
                    </>
                  )}
                </button>

                <p className="flex items-center justify-center gap-1.5 font-mono text-[0.64rem] uppercase tracking-[0.1em] text-ink-faint">
                  <ShieldCheck aria-hidden className="h-3.5 w-3.5" />
                  Session signée · 7 jours · 10 essais par 5 minutes
                </p>
              </form>
            )}
          </div>
        </div>

        <p className="mt-5 text-center text-xs leading-relaxed text-ink-faint">
          Les statistiques sont collectées sans cookie publicitaire, sans adresse IP et sans user-agent.
        </p>
      </div>
    </div>
  );
}
