'use strict';

/**
 * licenseChecker.js — Pro license validation.
 *
 * api-mock-core uses a simple HMAC-based license key scheme:
 *
 *   License key format:  APIMOCK-PRO-<BASE64_PAYLOAD>.<BASE64_SIGNATURE>
 *
 *   Payload (JSON):      { sub: "user@example.com", tier: "pro", exp: <timestamp>, iat: <timestamp> }
 *   Signature:           HMAC-SHA256(payload, SECRET_KEY), base64url-encoded
 *
 * In a real product, license validation would call a licensing server.
 * Here we provide the full local-validation algorithm so the package
 * works fully offline after the license is issued.
 *
 * For development / testing the special key "APIMOCK-DEV-UNLOCKED" always
 * activates Pro without signature verification (only in non-production NODE_ENV).
 */

const crypto = require('crypto');

// The signing secret used to issue and verify license keys.
// In production this would be loaded from an environment variable or
// a separate secrets file. Here it's embedded as a constant for demo purposes.
const LICENSE_SIGNING_SECRET = process.env.APIMOCK_LICENSE_SECRET || 'api-mock-core-pro-secret-v1';

const LICENSE_PREFIX = 'APIMOCK-PRO-';
const DEV_LICENSE    = 'APIMOCK-DEV-UNLOCKED';

/**
 * @typedef {object} LicenseInfo
 * @property {boolean} valid        — true if the key is genuine and not expired
 * @property {boolean} expired      — true if the key has passed its `exp` date
 * @property {string}  [tier]       — 'pro', 'team', 'enterprise'
 * @property {string}  [subject]    — email or identifier of the licensee
 * @property {Date}    [expiresAt]  — expiry date (null if perpetual)
 * @property {string}  [error]      — reason string if valid === false
 */

/**
 * Verify a license key and return structured license information.
 *
 * @param {string} key
 * @returns {LicenseInfo}
 */
function checkLicense(key) {
  if (!key || typeof key !== 'string') {
    return { valid: false, error: 'No license key provided.' };
  }

  const trimmed = key.trim();

  // ── Developer/test license ─────────────────────────────────────────────────
  if (trimmed === DEV_LICENSE) {
    if (process.env.NODE_ENV === 'production') {
      return { valid: false, error: 'Dev license keys are not valid in production.' };
    }
    return {
      valid:     true,
      expired:   false,
      tier:      'dev',
      subject:   'developer',
      expiresAt: null,
    };
  }

  // ── Production license ─────────────────────────────────────────────────────
  if (!trimmed.startsWith(LICENSE_PREFIX)) {
    return {
      valid: false,
      error: `Invalid key format. Expected key starting with "${LICENSE_PREFIX}".`,
    };
  }

  const body = trimmed.slice(LICENSE_PREFIX.length);
  const lastDot = body.lastIndexOf('.');

  if (lastDot === -1) {
    return { valid: false, error: 'Malformed license key: missing signature.' };
  }

  const encodedPayload = body.slice(0, lastDot);
  const encodedSig     = body.slice(lastDot + 1);

  // ── Verify signature ───────────────────────────────────────────────────────
  const expectedSig = crypto
    .createHmac('sha256', LICENSE_SIGNING_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  // Constant-time comparison to prevent timing attacks
  let sigValid;
  try {
    sigValid = crypto.timingSafeEqual(
      Buffer.from(encodedSig,  'base64url'),
      Buffer.from(expectedSig, 'base64url')
    );
  } catch (_) {
    sigValid = false;
  }

  if (!sigValid) {
    return { valid: false, error: 'License signature is invalid.' };
  }

  // ── Decode payload ─────────────────────────────────────────────────────────
  let payload;
  try {
    payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
  } catch (_) {
    return { valid: false, error: 'License payload could not be decoded.' };
  }

  // ── Check expiry ───────────────────────────────────────────────────────────
  const now = Date.now();
  let expiresAt = null;
  let expired   = false;

  if (payload.exp) {
    expiresAt = new Date(payload.exp * 1000);
    if (now > payload.exp * 1000) {
      expired = true;
      return {
        valid:    false,
        expired:  true,
        tier:     payload.tier,
        subject:  payload.sub,
        expiresAt,
        error:    `License expired on ${expiresAt.toISOString().split('T')[0]}.`,
      };
    }
  }

  return {
    valid:     true,
    expired:   false,
    tier:      payload.tier || 'pro',
    subject:   payload.sub  || 'unknown',
    expiresAt,
  };
}

/**
 * Generate a signed license key (used by the licensing server / admin tooling).
 * Not exposed to end users — included here for completeness and testing.
 *
 * @param {object} opts
 * @param {string} opts.sub      — subject (email)
 * @param {string} [opts.tier='pro']
 * @param {number} [opts.daysValid=365]  — 0 = perpetual
 * @returns {string} the license key string
 */
function generateLicenseKey(opts) {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    sub:  opts.sub,
    tier: opts.tier || 'pro',
    iat:  now,
    exp:  opts.daysValid ? now + (opts.daysValid * 86400) : undefined,
  };

  // Remove undefined fields
  Object.keys(payload).forEach((k) => {
    if (payload[k] === undefined) delete payload[k];
  });

  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', LICENSE_SIGNING_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  return `${LICENSE_PREFIX}${encodedPayload}.${sig}`;
}

module.exports = { checkLicense, generateLicenseKey, DEV_LICENSE, LICENSE_PREFIX };


