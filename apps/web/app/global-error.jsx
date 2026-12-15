'use client';

/** @param {{error: Error & {digest?: string}, reset: () => void}} props */
export default function GlobalError({reset}) {
  return (
    <html lang="ar" dir="rtl">
      <body className="flex min-h-screen items-center justify-center bg-[#f5f5f0] p-6 text-[#193831]">
        <main className="grid max-w-md gap-4 rounded-2xl bg-white p-8 text-center shadow">
          <h1 className="text-xl font-bold">حدث خطأ غير متوقع / Unexpected error</h1>
          <p className="text-sm text-neutral-600">
            يرجى إعادة المحاولة. / Please try reloading the page.
          </p>
          <button
            type="button"
            onClick={reset}
            className="mx-auto cursor-pointer rounded-lg bg-[#193831] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#132b26] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#193831] focus-visible:ring-offset-2"
          >
            إعادة المحاولة / Retry
          </button>
        </main>
      </body>
    </html>
  );
}
