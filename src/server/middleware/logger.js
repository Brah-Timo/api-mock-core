'use strict';

/**
 * logger.js — HTTP request access-log middleware.
 *
 * Wraps morgan with a custom color-coded format.
 * Each incoming request is printed to stdout as:
 *
 *   GET    /users           200  14ms
 *   POST   /users           201   5ms
 *   DELETE /users/abc123    404   2ms
 *
 * Timing is measured from first byte of request to last byte of response.
 */

const morgan = require('morgan');
const colors = require('../../utils/colors');

/**
 * Build the access-log middleware.
 *
 * @param {object} [opts]
 * @param {boolean} [opts.enabled=true]  — set false to suppress all access logs
 * @returns {Function|Function[]} Express middleware (array for disabled path)
 */
function buildLoggerMiddleware(opts = {}) {
  const enabled = opts.enabled !== false;

  if (!enabled) {
    // Return a no-op middleware
    return (_req, _res, next) => next();
  }

  return morgan((tokens, req, res) => {
    const method  = colors.method(tokens.method(req, res));
    const url     = colors.raw.white(tokens.url(req, res));
    const rawCode = tokens.status(req, res);
    const status  = colors.statusCode(rawCode);
    const ms      = tokens['response-time'](req, res);
    const time    = colors.muted(`${ms}ms`);
    const size    = tokens.res(req, res, 'content-length');
    const sizeStr = size ? colors.muted(` ${size}b`) : '';

    // Left-pad method to 8 chars for alignment
    const methodPadded = method + ' '.repeat(Math.max(0, 8 - (tokens.method(req, res) || '').length));

    return `  ${methodPadded} ${url.padEnd ? url : url}  →  ${status}  ${time}${sizeStr}`;
  });
}

module.exports = { buildLoggerMiddleware };


