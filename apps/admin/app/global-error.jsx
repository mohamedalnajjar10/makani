'use client';

/** @param {{error: Error & {digest?: string}, reset: () => void}} props */
export default function AdminGlobalError({reset}) {
  return (
    <html lang="ar" dir="rtl">
      <body className="flex min-h-screen items-center justify-center bg-[#f5f5f0] p-6 text-[#193831]">
        <main className="grid max-w-md gap-4 rounded-2xl bg-white p-8 text-center shadow">
          <h1 className="text-xl font-bold">خطأ في لوحة الإدارة / Admin error</h1>
          <button
            type="button"
            onClick={reset}
            className="mx-auto rounded-lg bg-[#193831] px-4 py-2 text-sm font-semibold text-white"
          >
            إعادة المحاولة / Retry
          </button>
        </main>
      </body>
    </html>
  );
}
