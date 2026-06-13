'use strict';

/**
 * proFeatures.js — Central Pro feature gate.
 *
 * Reads the license key (from --license flag, APIMOCK_LICENSE env var, or
 * a local .apimock-license file), verifies it, and returns a ProStatus object
 * that all other modules use to decide whether Pro features are active.
 *
 * Pro feature matrix:
 * ─────────────────────────────────────────────────────────────────────────
 *  Feature              Free   Pro
 * ─────────────────────────────────────────────────────────────────────────
 *  Delay simulation     ≤500ms  Unlimited
 *  API key auth         ✓       ✓  (same, but shown as Pro in docs)
 *  Team share (tunnel)  ✗       ✓
 *  Request body validation ✗    ✓
 *  Custom status code   ✗       ✓
 *  Snapshot / export    ✗       ✓
 * ─────────────────────────────────────────────────────────────────────────
 *
 * The gate is intentionally lightweight — all features work in free tier
 * except where noted above. The goal is to give maximum value to all users
 * while having a clear, honest upgrade path.
 */

const fs     = require('fs');
const path   = require('path');
const chalk  = require('chalk');
const { checkLicense } = require('./licenseChecker');

/**
 * @typedef {object} ProStatus
 * @property {boolean} active           — true if Pro features are unlocked
 * @property {string}  tier             — 'free', 'dev', 'pro', 'team', 'enterprise'
 * @property {string|null} subject      — licensee email (Pro only)
 * @property {Date|null}   expiresAt    — expiry date (null if perpetual / free)
 * @property {object}  features         — map of feature name → boolean
 */

/**
 * Determine Pro status from CLI options and environment.
 *
 * @param {import('../cli/options').ParsedOptions} options
 * @returns {ProStatus}
 */
function checkProFeatures(options) {
  const key = resolveKey(options);

  if (!key) {
    return buildStatus(false, 'free', null, null);
  }

  const result = checkLicense(key);

  if (!result.valid) {
    // Don't crash — just log a warning and continue in free mode
    console.warn(
      chalk.yellow(`  ⚠  License key invalid: ${result.error}`) +
      chalk.gray(' — running in free mode.')
    );
    return buildStatus(false, 'free', null, null);
  }

  // Expiry warning (last 30 days)
  if (result.expiresAt) {
    const daysLeft = Math.ceil((result.expiresAt - Date.now()) / 86_400_000);
    if (daysLeft <= 30) {
      console.warn(
        chalk.yellow(
          `  ⚠  Pro license expires in ${daysLeft} day(s) (${result.expiresAt.toISOString().split('T')[0]}). ` +
          `Renew at https://api-mock-core.dev/pro`
        )
      );
    }
  }

  // Pro activated — print confirmation
  if (!options.quiet) {
    const tierLabel = result.tier === 'dev' ? 'Dev (unlocked)' : `Pro (${result.tier})`;
    console.log(chalk.magenta(`  ✦  api-mock-core ${tierLabel} — Thank you for supporting the project!`));
  }

  return buildStatus(true, result.tier, result.subject, result.expiresAt);
}

/**
 * Resolve the license key from multiple sources (in priority order):
 *  1. --license <key> CLI flag
 *  2. APIMOCK_LICENSE environment variable
 *  3. .apimock-license file in current directory
 *  4. .apimock-license file in home directory
 *
 * @param {object} options
 * @returns {string|null}
 */
function resolveKey(options) {
  // 1. CLI flag
  if (options && options.license) return options.license;

  // 2. Environment variable
  if (process.env.APIMOCK_LICENSE) return process.env.APIMOCK_LICENSE;

  // 3. .apimock-license file in cwd
  const cwdFile = path.join(process.cwd(), '.apimock-license');
  if (fs.existsSync(cwdFile)) {
    try {
      return fs.readFileSync(cwdFile, 'utf8').trim();
    } catch (_) { /* ignore */ }
  }

  // 4. .apimock-license file in home directory
  const homeFile = path.join(
    process.env.HOME || process.env.USERPROFILE || '',
    '.apimock-license'
  );
  if (fs.existsSync(homeFile)) {
    try {
      return fs.readFileSync(homeFile, 'utf8').trim();
    } catch (_) { /* ignore */ }
  }

  return null;
}

/**
 * Build a ProStatus object.
 */
function buildStatus(active, tier, subject, expiresAt) {
  return {
    active,
    tier,
    subject:   subject   || null,
    expiresAt: expiresAt || null,
    features: {
      unlimitedDelay:    active,
      teamShare:         active,
      bodyValidation:    active,
      customStatusCode:  active,
      snapshots:         active,
    },
  };
}

/**
 * Print a concise Pro upgrade prompt for a specific feature.
 *
 * @param {string} featureName
 */
function showProPrompt(featureName) {
  console.log(
    chalk.yellow(`  ⚠  "${featureName}" requires api-mock-core Pro.`) +
    chalk.gray(' https://api-mock-core.dev/pro')
  );
}

module.exports = { checkProFeatures, resolveKey, showProPrompt };


