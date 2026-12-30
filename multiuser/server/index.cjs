// Starts the Prodi sync server from environment settings. See README.md.
'use strict';
const path = require('node:path');
const { createApp } = require('./src/app.cjs');
const hardening = require('./src/serversec-config.cjs');
const { mailConfigFromEnv } = require('./src/mailer.cjs');

const env = process.env;
// A positive number from the environment, else the default.
const positive = (value, fallback) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : fallback);
const dataDir = env.DATA_DIR || path.join(__dirname, 'data');
const publicUrl = (env.PUBLIC_URL || `http://localhost:${env.PORT || 8080}`).replace(/\/+$/, '');
let mail;
try {
  mail = mailConfigFromEnv(env, publicUrl);
} catch (error) {
  console.error(`Mail settings: ${error.message}`);
  process.exit(1);
}
const app = createApp({
  dbFile: path.join(dataDir, 'prodi.sqlite'),
  dataDir,
  maxBlobMb: positive(env.MAX_BLOB_MB, 100),
  orgQuotaMb: positive(env.ORG_QUOTA_MB, 5120),
  blobGraceDays: positive(env.BLOB_GRACE_DAYS, 7),
  registration: env.REGISTRATION === 'open' ? 'open' : 'invite',
  mail,
  publicUrl,
  trustProxy: Boolean(env.TRUST_PROXY) && !['0', 'false', 'no', 'off'].includes(env.TRUST_PROXY.toLowerCase()),
  tlsCert: env.TLS_CERT || null,
  tlsKey: env.TLS_KEY || null,
  ...hardening.fromEnv(env) // audit retention, caps, retention, socket cap, CORS origins, password hashing: see README
});

app.listen(Number(env.PORT || 8080), env.HOST || '0.0.0.0').then((url) => console.log(`Prodi server listening on ${url}`));

const stop = () => app.close().then(() => process.exit(0));
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
