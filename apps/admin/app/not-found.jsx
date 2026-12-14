import Link from 'next/link';

export default function AdminNotFound() {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center gap-4 px-4 py-16 text-center">
      <h1 className="text-2xl font-bold text-[var(--foreground)]">الصفحة غير موجودة · Page not found</h1>
      <Link href="/ar/commerce" className="underline">
        العودة للوحة الإدارة / Back to admin
      </Link>
    </main>
  );
}
