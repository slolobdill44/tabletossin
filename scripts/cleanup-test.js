// Verifies pruneSessions deletes sessions older than 24 h and keeps recent ones.
// Run: TEST_DATABASE_URL=postgres://... node scripts/cleanup-test.js
// Use a test database, never production; it only touches its own rows.
const { neon } = require('@neondatabase/serverless');
const { pruneSessions } = require('../api/_util');

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  console.error('Set TEST_DATABASE_URL to a test database URL.');
  process.exit(1);
}
const sql = neon(url);
const TEST_IP = 'cleanup-test';

(async () => {
  let failed = false;
  try {
    const old = await sql`
      INSERT INTO sessions (ip, created_at)
      VALUES (${TEST_IP}, now() - interval '25 hours') RETURNING token`;
    const recent = await sql`
      INSERT INTO sessions (ip) VALUES (${TEST_IP}) RETURNING token`;
    const oldToken = old[0].token;
    const recentToken = recent[0].token;

    await pruneSessions(sql, recentToken);

    const left = await sql`
      SELECT token FROM sessions WHERE token IN (${oldToken}, ${recentToken})`;
    const tokens = left.map((r) => r.token);
    if (tokens.includes(oldToken)) {
      console.error('FAIL: old session was not deleted');
      failed = true;
    }
    if (!tokens.includes(recentToken)) {
      console.error('FAIL: recent session was deleted');
      failed = true;
    }
    if (!failed) console.log('PASS: old session pruned, recent session kept');
  } catch (err) {
    console.error('cleanup-test error:', err);
    failed = true;
  } finally {
    try {
      await sql`DELETE FROM sessions WHERE ip = ${TEST_IP}`;
    } catch (err) {
      console.error('cleanup of test rows failed:', err);
      failed = true;
    }
  }
  process.exit(failed ? 1 : 0);
})();
