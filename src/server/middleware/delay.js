'use strict';

/**
 * delay.js — Artificial latency middleware.
 *
 * Simulates a slow network or slow backend by adding a configurable delay
 * (in milliseconds) before every response. Useful for:
 *
 *   - Testing loading spinners and skeleton screens
 *   - Verifying debounce/throttle logic in the frontend
 *   - Catching race conditions caused by response ordering assumptions
 *
 * Usage:
 *   app.use(buildDelayMiddleware(500))   // every response delayed 500 ms
 *   app.use(buildDelayMiddleware({ min: 100, max: 800 }))  // random range
 *
 * This is a Pro feature gate: if delay > 0 and no Pro license is active,
 * a warning is printed but the delay is still applied in free tier (capped
 * at 500 ms). Unlimited delay requires a Pro license.
 */

const { sleep } = require('../../utils/helpers');
const colors    = require('../../utils/colors');

const FREE_TIER_MAX_DELAY_MS = 500;

/**
 * Build a delay middleware.
 *
 * @param {number | { min: number, max: number }} delayMs
 *   - number: fixed delay in milliseconds
 *   - object: random delay between `min` and `max` milliseconds
 * @param {object} [opts]
 * @param {boolean} [opts.isPro=false] — if false, cap at FREE_TIER_MAX_DELAY_MS
 * @returns {Function} Express middleware
 */
function buildDelayMiddleware(delayMs, opts = {}) {
  const isPro = !!opts.isPro;

  if (!delayMs || delayMs === 0) {
    return (_req, _res, next) => next(); // no-op
  }

  // Validate and normalise input
  let fixedMs  = null;
  let minMs    = null;
  let maxMs    = null;
  let isRandom = false;

  if (typeof delayMs === 'number') {
    fixedMs = Math.max(0, Math.round(delayMs));
  } else if (typeof delayMs === 'object' && delayMs !== null) {
    minMs    = Math.max(0, Math.round(delayMs.min || 0));
    maxMs    = Math.max(minMs, Math.round(delayMs.max || minMs));
    isRandom = true;
  } else {
    throw new TypeError(
      `buildDelayMiddleware: delayMs must be a number or { min, max } object. Got: ${typeof delayMs}`
    );
  }

  // Cap for free tier
  if (!isPro) {
    if (fixedMs !== null && fixedMs > FREE_TIER_MAX_DELAY_MS) {
      console.warn(
        colors.warning(
          `  ⚠  Delay capped at ${FREE_TIER_MAX_DELAY_MS}ms on free tier. ` +
          `Upgrade to Pro for unlimited delay simulation.`
        )
      );
      fixedMs = FREE_TIER_MAX_DELAY_MS;
    }
    if (isRandom && maxMs > FREE_TIER_MAX_DELAY_MS) {
      maxMs = FREE_TIER_MAX_DELAY_MS;
    }
  }

  /**
   * Compute the actual delay for this request.
   * @returns {number} milliseconds
   */
  function computeDelay() {
    if (isRandom) {
      return minMs + Math.floor(Math.random() * (maxMs - minMs + 1));
    }
    return fixedMs;
  }

  return async function delayMiddleware(req, res, next) {
    const ms = computeDelay();
    if (ms > 0) await sleep(ms);
    next();
  };
}

module.exports = { buildDelayMiddleware, FREE_TIER_MAX_DELAY_MS };


