export default function App() {
  return (
    <main className="min-h-screen bg-velora-bg text-velora-text flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-2xl bg-velora-card border border-velora-border shadow-soft p-8 text-center">
        <span className="inline-block rounded-full bg-velora-sage text-velora-text text-xs font-semibold px-3 py-1 mb-4">
          Phase 1 Complete
        </span>
        <h1 className="text-3xl font-semibold tracking-tight text-velora-text">
          Velora
        </h1>
        <p className="mt-2 text-sm text-velora-muted">
          Minimal botanical skincare &amp; fragrance platform. Project setup and
          Mongoose models are ready.
        </p>
        <div className="mt-6 flex items-center justify-center gap-2">
          <span className="h-6 w-6 rounded-full bg-velora-sage border border-velora-border" title="Pale Sage" />
          <span className="h-6 w-6 rounded-full bg-velora-blush border border-velora-border" title="Blush" />
          <span className="h-6 w-6 rounded-full bg-velora-peach border border-velora-border" title="Peach" />
          <span className="h-6 w-6 rounded-full bg-velora-primary border border-velora-border" title="Primary" />
        </div>
      </div>
    </main>
  );
}
