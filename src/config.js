'use strict';

/**
 * Load runtime config from environment variables.
 * Secrets are required in production. In local dev, placeholders are used
 * with a warning so `npm start` works with one command.
 */
function loadConfig(env = process.env) {
  const isProd = env.NODE_ENV === 'production';
  const warnings = [];

  let toolToken = env.SAKHI_TOOL_TOKEN;
  if (!toolToken) {
    if (isProd) throw new Error('SAKHI_TOOL_TOKEN must be set in production');
    toolToken = 'dev-tool-token-local';
    warnings.push('SAKHI_TOOL_TOKEN is not set. Using local dev placeholder.');
  }

  let webhookSecret = env.SARVAM_WEBHOOK_SECRET;
  if (!webhookSecret) {
    if (isProd) throw new Error('SARVAM_WEBHOOK_SECRET must be set in production');
    webhookSecret = 'whsec_dev_local_placeholder';
    warnings.push('SARVAM_WEBHOOK_SECRET is not set. Using local dev placeholder.');
  }

  return {
    port: Number(env.PORT || 3000),
    dbPath: env.DB_PATH || './data/sakhi.db',
    toolToken,
    webhookSecret,
    dashboardToken: env.DASHBOARD_TOKEN || null,
    webhookToleranceSeconds: Number(env.WEBHOOK_TOLERANCE_SECONDS || 300),
    warnings,
  };
}

module.exports = { loadConfig };
