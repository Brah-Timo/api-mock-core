'use strict';

/**
 * cors.js — CORS middleware factory.
 *
 * By default, api-mock-core is permissive: it allows any origin, all common methods,
 * and all headers — because mock servers are typically used in local dev where
 * strict CORS would only slow you down.
 *
 * Callers can pass a `corsOptions` object to restrict behaviour for more
 * realistic testing scenarios.
 */

const corsLib = require('cors');

/**
 * Build a CORS middleware configured for the given options.
 *
 * @param {object|boolean} [corsOptions]
 *   - `true` or `undefined`: fully permissive (allow all origins, all methods)
 *   - `false`: do not apply CORS (caller must not use this middleware at all)
 *   - object: passed directly to the `cors` package as CorsOptions
 * @returns {Function} Express middleware
 */
function buildCorsMiddleware(corsOptions) {
  // Permissive defaults for development
  const defaults = {
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-API-Key',
      'X-Requested-With',
      'Accept',
      'Origin',
    ],
    exposedHeaders: [
      'X-Total-Count',
      'X-Page',
      'X-Limit',
      'X-Total-Pages',
    ],
    credentials: false,
    maxAge: 86400, // 24 hours preflight cache
  };

  if (!corsOptions || corsOptions === true) {
    return corsLib(defaults);
  }

  // Merge caller options over defaults
  return corsLib({ ...defaults, ...corsOptions });
}

module.exports = { buildCorsMiddleware };


