import {defineConfig} from 'drizzle-kit';
export default defineConfig({
  dialect: 'postgresql',
  schema: './schema/*.ts',
  out: './migrations',
  dbCredentials: {url:process.env.DATABASE_URL || 'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev'}
});
