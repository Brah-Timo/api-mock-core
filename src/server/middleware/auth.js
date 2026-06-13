'use strict';

/**
 * auth.js — API key authentication middleware.
 *
 * When a key is configured (via --auth <key>), every request must include
 * a matching key in one of:
 *
 *   Header:        X-API-Key: <key>
 *   Query param:   ?api_key=<key>
 *   Bearer token:  Authorization: Bearer <key>
 *
 * Requests without a valid key receive HTTP 401 Unauthorized.
 * This is a Pro feature — it helps test auth-protected frontends without
 * standing up a real backend.
 *
 * Excluded paths: OPTIONS preflight requests always pass through (CORS).
 */

/**
 * Build an API key auth middleware.
 *
 * @param {string}  expectedKey  — the secret key that clients must supply
 * @param {object}  [opts]
 * @param {string[]} [opts.exclude] — route prefixes that bypass auth (e.g. ['/__routes'])
 * @returns {Function} Express middleware
 */
function buildAuthMiddleware(expectedKey, opts = {}) {
  if (!expectedKey || typeof expectedKey !== 'string') {
    throw new TypeError('buildAuthMiddleware: expectedKey must be a non-empty string.');
  }

  const excludedPrefixes = opts.exclude || ['/__'];

  return function authMiddleware(req, res, next) {
    // Always allow OPTIONS (CORS preflight)
    if (req.method === 'OPTIONS') return next();

    // Allow excluded paths
    for (const prefix of excludedPrefixes) {
      if (req.path.startsWith(prefix)) return next();
    }

    // Extract provided key from multiple locations (in priority order)
    const providedKey = extractKey(req);

    if (!providedKey) {
      return res.status(401).json({
        error:      'Unauthorized',
        message:    'This mock server requires an API key.',
        hint:       'Provide it via X-API-Key header, Authorization: Bearer <key>, or ?api_key= query parameter.',
        statusCode: 401,
      });
    }

    if (providedKey !== expectedKey) {
      return res.status(401).json({
        error:      'Unauthorized',
        message:    'Invalid API key.',
        statusCode: 401,
      });
    }

    // Key is valid — attach to request context for downstream use
    req.apiMockAuth = { authenticated: true };
    next();
  };
}

/**
 * Extract the API key from the request using multiple strategies.
 *
 * @param {import('express').Request} req
 * @returns {string|null}
 */
function extractKey(req) {
  // 1. X-API-Key header (most explicit)
  const headerKey = req.headers['x-api-key'];
  if (headerKey) return String(headerKey).trim();

  // 2. Authorization: Bearer <token>
  const authHeader = req.headers['authorization'];
  if (authHeader) {
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (match) return match[1].trim();
  }

  // 3. Query parameter ?api_key=<key>
  const queryKey = req.query && req.query.api_key;
  if (queryKey) return String(queryKey).trim();

  return null;
}

module.exports = { buildAuthMiddleware, extractKey };


