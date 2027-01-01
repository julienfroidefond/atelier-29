export default function Loading() {
  return (
    <div className="wrap py-16" role="status" aria-live="polite">
      <span className="sr-only">Chargement…</span>
      <div aria-hidden className="space-y-4">
        <div className="h-3 w-40 animate-pulse rounded bg-paper-deep" />
        <div className="h-12 w-3/4 max-w-xl animate-pulse rounded bg-paper-deep" />
        <div className="h-4 w-full max-w-lg animate-pulse rounded bg-paper-deep" />
      </div>
    </div>
  );
}
