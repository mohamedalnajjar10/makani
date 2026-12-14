import {readdir, readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

/**
 * Executes non-transactional SQL migration files (e.g., CREATE INDEX CONCURRENTLY)
 * outside any BEGIN/COMMIT block, tracking applied files idempotently.
 * @param {import('pg').Pool} pool
 * @param {string} [folder]
 */
export async function applyConcurrentMigrations(
  pool,
  folder = fileURLToPath(new URL('./concurrent-migrations', import.meta.url)),
) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public.makani_concurrent_migrations (
      filename text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  const entries = (await readdir(folder)).filter(name => name.endsWith('.sql')).sort();
  const {rows: existing} = await pool.query('SELECT filename FROM public.makani_concurrent_migrations');
  const applied = new Set(existing.map(row => row.filename));

  for (const filename of entries) {
    if (applied.has(filename)) continue;
    const raw = await readFile(join(folder, filename), 'utf8');
    const statements = raw
      .split(';')
      .map(chunk => chunk.replace(/^\s*--.*$/gm, '').trim())
      .filter(Boolean);
    for (const statement of statements) {
      await pool.query(statement);
    }
    await pool.query(
      'INSERT INTO public.makani_concurrent_migrations (filename) VALUES ($1) ON CONFLICT DO NOTHING',
      [filename],
    );
  }
}
