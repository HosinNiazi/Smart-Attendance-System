import pg from 'pg';

const { Pool } = pg;

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' && !process.env.DATABASE_URL?.includes('localhost')
    ? { rejectUnauthorized: false }
    : false,
  max: 12,
  idleTimeoutMillis: 30_000,
  // Detect half-open sockets after network drops or a laptop resuming from
  // sleep instead of waiting for the next query to fail.
  keepAlive: true,
  // A dead host should fail the request quickly rather than hanging it.
  connectionTimeoutMillis: 5_000,
});

// pg-pool emits `error` when it discards a client whose socket died (for
// example after the machine wakes from sleep). Without a listener Node treats
// that event as an uncaught exception and the whole API exits. The pool has
// already removed the broken client, so logging is enough: the next query
// opens a fresh connection.
pool.on('error', (error) => {
  console.error('Unexpected PostgreSQL pool error:', error.message);
});

export async function withTransaction(callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    // If the connection itself died, ROLLBACK fails too; the original error is
    // the useful one, so it must not be replaced by the rollback failure.
    try {
      await client.query('ROLLBACK');
    } catch {
      // The broken client was already discarded by the pool.
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function audit(client, organizationId, actorId, action, entityType, entityId, metadata = {}) {
  await client.query(
    `INSERT INTO audit_logs (organization_id, actor_id, action, entity_type, entity_id, metadata)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [organizationId, actorId || null, action, entityType, entityId || null, metadata],
  );
}
