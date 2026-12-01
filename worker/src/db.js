// ... existing code ...
import { Pool } from '@neondatabase/serverless';

/**
 * Executa consultas SQL parametrizadas ($1, $2...) no Neon PostgreSQL via WebSocket serverless.
 * Compatível com todas as versões do @neondatabase/serverless no Cloudflare Workers.
 */
export async function query(env, text, params = []) {
  if (!env?.DATABASE_URL) {
    throw new Error('Variável DATABASE_URL não configurada no Cloudflare Worker.');
  }
  const pool = new Pool({ connectionString: env.DATABASE_URL });
  try {
    const result = await pool.query(text, params);
    return { rows: result.rows || [] };
  } finally {
    await pool.end();
  }
}