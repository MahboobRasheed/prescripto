import pg from 'pg';
import { config } from './env.js';

// BIGINT and NUMERIC come back as strings by default; the API has always returned numbers.
pg.types.setTypeParser(20, (value) => parseInt(value, 10));
pg.types.setTypeParser(1700, (value) => parseFloat(value));

const useExplicitSsl = config.databaseSsl && !/sslmode=/i.test(config.databaseUrl);

export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  ssl: useExplicitSsl ? { rejectUnauthorized: false } : undefined,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
});

pool.on('error', (error) => {
  console.error('Unexpected PostgreSQL pool error:', error.message);
});

export const query = (text, params) => pool.query(text, params);

export const withTransaction = async (work) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
};
