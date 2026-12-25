// Postgres drayverlari. Adapter faqat `PgDriver` interfeysini biladi.
import type { PgDriver, SqlClient } from './postgresRepository.ts';

/** Haqiqiy Postgres (Netlify DB / Neon va boshqalar) — `pg` paketi orqali. */
export async function createPgDriver(connectionString: string): Promise<PgDriver> {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({
    connectionString,
    // Serverless funksiyada ulanishlar kam bo'lsin; Neon SSL talab qiladi.
    max: Number(process.env.PG_POOL_MAX ?? 5),
    idleTimeoutMillis: 10_000,
    // Neon uxlab qolgan bazani uyg'otishi bir necha soniya oladi; undan uzoq kutmaymiz.
    connectionTimeoutMillis: 8_000,
    // Tashqi baza (Neon va h.k.) — SSL majburiy, sertifikat tekshiriladi. Manzildagi sslmode ustun turadi.
    ssl: /localhost|127\.0\.0\.1/.test(connectionString) ? undefined : true,
  });
  // Bo'sh turgan ulanishni baza uzsa (Neon uxlaganda), pool xato e'lon qiladi — tinglovchisiz butun jarayon yiqilardi.
  pool.on('error', (err) => console.error(`Baza ulanishi uzildi: ${err.message}`));

  /** Uzilgan ulanish bilan boshlangan, hali hech narsa yozmagan ish bir marta qayta urinadi (funksiya uyg'onganda eski ulanish o'lik bo'ladi). */
  const once = async <T>(run: () => Promise<T>): Promise<T> => {
    try {
      return await run();
    } catch (err) {
      if (!isConnectionLost(err)) throw err;
      return run();
    }
  };
  const begin = async () => {
    const client = await pool.connect();
    try {
      // Cheksiz kutish bo'lmasin: qulf 15 soniyada, bitta so'rov 25 soniyada bekor bo'ladi.
      await client.query("BEGIN; SET LOCAL lock_timeout = '15s'; SET LOCAL statement_timeout = '25s'; SET LOCAL idle_in_transaction_session_timeout = '60s'");
      return client;
    } catch (err) {
      client.release(err as Error);
      throw err;
    }
  };
  return {
    query: (sql, params) => {
      const run = () => pool.query(sql, params as unknown[]) as unknown as Promise<{ rows: never[] }>;
      return /^\s*SELECT\b/i.test(sql) ? once(run) : run();
    },
    async transaction(fn) {
      const client = await once(begin);
      let broken: Error | undefined;
      try {
        const tx: SqlClient = { query: (sql, params) => client.query(sql, params as unknown[]) as unknown as Promise<{ rows: never[] }> };
        const result = await fn(tx);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK').catch((e: Error) => {
          broken = e;
        });
        throw err;
      } finally {
        client.release(broken);
      }
    },
    close: () => pool.end(),
  };
}

function isConnectionLost(err: unknown): boolean {
  const { code, message } = (err ?? {}) as { code?: string; message?: string };
  return /^(ECONNRESET|EPIPE|57P01|57P02|57P03|08003|08006)$/.test(code ?? '') || /connection (terminated|ended|closed)|not queryable/i.test(message ?? '');
}
