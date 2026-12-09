'use strict';
const CONSENT_VERSION = 'academy-meta-2026-12-08-v1';
function config(env = process.env) {
  const enabled = env.ACADEMY_MEASUREMENT_ENABLED === 'true';
  const mode = env.STRIPE_MODE || 'test';
  if (!['test', 'live'].includes(mode)) throw new Error('invalid_mode');
  const cohorts = JSON.parse(env.ACADEMY_PAYMENT_LINKS_JSON || '{}');
  const start = Date.parse(env.ACADEMY_MEASUREMENT_START_AT || '');
  if (enabled) {
    for (const key of ['DATABASE_URL', 'STRIPE_API_KEY', 'STRIPE_WEBHOOK_SECRET', 'STRIPE_ACCOUNT_ID', 'APP_ORIGIN', 'ACADEMY_MEASUREMENT_START_AT']) {
      if (!env[key]) throw new Error('missing_configuration');
    }
    if (!Number.isFinite(start)) throw new Error('invalid_start');
    if (!new RegExp(`^[rs]k_${mode}_`).test(env.STRIPE_API_KEY)) throw new Error('key_mode_mismatch');
    if (env.VERCEL_ENV === 'preview' && mode === 'live') throw new Error('live_key_in_preview');
    if (env.VERCEL_ENV === 'production' && mode !== 'live') throw new Error('test_mode_in_production');
    if (env.VERCEL_ENV) {
      const expectedRole = mode === 'live' ? 'academy_live_app' : 'academy_test_app';
      const databaseUser = decodeURIComponent(new URL(env.DATABASE_URL).username).split('.')[0];
      if (databaseUser !== expectedRole) throw new Error('database_role_mismatch');
      if (!env.DATABASE_CA_CERT) throw new Error('database_ca_required');
    }
    const origin = new URL(env.APP_ORIGIN);
    if (origin.protocol !== 'https:' || origin.origin !== env.APP_ORIGIN) throw new Error('invalid_origin');
    if (!Object.keys(cohorts).length) throw new Error('missing_cohorts');
    for (const [language, c] of Object.entries(cohorts)) {
      if (!['pt', 'en'].includes(language) || c.language !== language || !/^plink_/.test(c.linkId) || !/^price_/.test(c.priceId) || !c.cohort || !c.scheduleKey) throw new Error('invalid_cohort');
      const url = new URL(c.url);
      if (url.origin !== 'https://buy.stripe.com' || url.search || url.hash) throw new Error('invalid_payment_link');
      if (url.pathname.startsWith('/test_') !== (mode === 'test')) throw new Error('link_mode_mismatch');
    }
  }
  const metaEnabled = enabled && env.META_DELIVERY_ENABLED === 'true';
  if (metaEnabled && (!/^\d+$/.test(env.META_DATASET_ID || '') || !env.META_ACCESS_TOKEN || !/^v\d+\.\d+$/.test(env.META_API_VERSION || ''))) throw new Error('missing_meta_configuration');
  if (metaEnabled && mode === 'test' && !env.META_TEST_EVENT_CODE) throw new Error('test_code_required');
  if (metaEnabled && mode === 'live' && env.META_TEST_EVENT_CODE) throw new Error('test_code_in_live');
  return { enabled, metaEnabled, mode, livemode: mode === 'live', cohorts, start: start / 1000,
    origin: env.APP_ORIGIN, account: env.STRIPE_ACCOUNT_ID, consentVersion: CONSENT_VERSION,
    dataset: env.META_DATASET_ID, token: env.META_ACCESS_TOKEN, apiVersion: env.META_API_VERSION,
    testCode: env.META_TEST_EVENT_CODE, workerSecret: env.CONVERSION_WORKER_SECRET };
}
module.exports = { config, CONSENT_VERSION };
