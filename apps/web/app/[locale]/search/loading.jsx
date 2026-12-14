export default function SearchLoading() {
  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-4 py-10" aria-busy="true">
      <div className="h-10 w-56 animate-pulse rounded-[var(--radius-md)] bg-[var(--muted)]" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[1, 2, 3].map(item => (
          <div key={item} className="h-56 animate-pulse rounded-[var(--radius-lg)] bg-[var(--muted)]" />
        ))}
      </div>
    </main>
  );
}
