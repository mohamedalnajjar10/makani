export default function AdminLoading() {
  return (
    <main className="mx-auto grid max-w-5xl gap-5 px-4 py-10" aria-busy="true">
      <div className="h-9 w-48 animate-pulse rounded-[var(--radius-md)] bg-[var(--muted)]" />
      <div className="grid gap-4 sm:grid-cols-2">
        {[1, 2].map(item => (
          <div key={item} className="h-44 animate-pulse rounded-[var(--radius-lg)] bg-[var(--muted)]" />
        ))}
      </div>
    </main>
  );
}
