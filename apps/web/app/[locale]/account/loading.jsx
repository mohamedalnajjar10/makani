export default function AccountLoading() {
  return (
    <main className="mx-auto grid max-w-3xl gap-5 px-4 py-10" aria-busy="true">
      <div className="h-9 w-48 animate-pulse rounded-[var(--radius-md)] bg-[var(--muted)]" />
      <div className="h-44 animate-pulse rounded-[var(--radius-lg)] bg-[var(--muted)]" />
    </main>
  );
}
