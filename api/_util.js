// Shared helpers for the api/ serverless functions. The leading underscore
// keeps Vercel from exposing this file as an endpoint.
const { neon } = require('@neondatabase/serverless');

// Lazy so a missing DATABASE_URL fails per-request (500, and the game falls
// back to its local leaderboard) instead of crashing the function at load.
let _sql = null;
function db() {
  if (!_sql) _sql = neon(process.env.DATABASE_URL);
  return _sql;
}

// Client IP, used only as a rate-limit key. x-vercel-forwarded-for and
// x-real-ip are set by Vercel's edge and, unlike x-forwarded-for, are not
// rewritten by a proxy placed in front of the deployment, so they are
// preferred: a caller that could set x-forwarded-for itself would otherwise
// get a fresh rate-limit bucket per request.
const IP_HEADERS = ['x-vercel-forwarded-for', 'x-real-ip', 'x-forwarded-for'];
function clientIp(req) {
  for (const header of IP_HEADERS) {
    const value = req.headers[header];
    if (typeof value === 'string' && value.length) {
      const ip = value.split(',')[0].trim();
      if (ip) return ip;
    }
  }
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

// Rows older than this are pruned. Must stay well above the 2 h token
// validity in api/scores.js, so a still-usable token is never deleted.
const DEFAULT_PRUNE_MS = 86_400_000;

// Deletes sessions older than maxAgeMs (measured from Date.now()), never the
// just-issued token (keepToken). Resolves to the deleted row count. Takes the sql client so
// scripts/cleanup-test.js can point it at a test DB.
async function pruneSessions(sql, keepToken, maxAgeMs = DEFAULT_PRUNE_MS) {
  const cutoff = new Date(Date.now() - maxAgeMs).toISOString();
  const deleted = await sql`
    DELETE FROM sessions
    WHERE created_at < ${cutoff}::timestamptz
      AND token <> ${keepToken}
    RETURNING token`;
  return Array.isArray(deleted) ? deleted.length : 0;
}

module.exports = { db, clientIp, pruneSessions };
