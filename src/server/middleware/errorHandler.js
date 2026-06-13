'use strict';

/**
 * errorHandler.js — Global Express error-handling middleware.
 *
 * Express calls this when:
 *   - next(err) is invoked anywhere in the middleware chain
 *   - An async route handler throws or rejects
 *
 * Signature: (err, req, res, next) — four arguments are REQUIRED by Express
 * to recognise a function as an error handler (do not remove `next`).
 *
 * The middleware:
 *  1. Normalises the error into a consistent JSON shape
 *  2. Picks an appropriate HTTP status code
 *  3. Logs the stack trace in development
 *  4. Never leaks internal stack traces to API consumers in production
 */

const colors = require('../../utils/colors');

/**
 * Standard error response shape returned to clients.
 *
 * @typedef {object} ApiError
 * @property {string}  error       — short machine-readable category
 * @property {string}  message     — human-readable explanation
 * @property {number}  statusCode  — mirrors the HTTP status
 * @property {string}  [path]      — the request path that failed
 * @property {string}  [method]    — the HTTP method
 * @property {string}  [timestamp] — ISO 8601 timestamp
 * @property {string}  [stack]     — only in NODE_ENV=development
 */

/**
 * Determine a sensible HTTP status code from an error object.
 *
 * @param {Error} err
 * @returns {number}
 */
function resolveStatusCode(err) {
  // Explicit status set by router / middleware
  if (err.status  && err.status  >= 100 && err.status  < 600) return err.status;
  if (err.statusCode && err.statusCode >= 100 && err.statusCode < 600) return err.statusCode;

  // Well-known error types
  if (err.name === 'SyntaxError' && err.type === 'entity.parse.failed') return 400;  // Bad JSON body
  if (err.name === 'ValidationError') return 422;
  if (err.name === 'UnauthorizedError') return 401;
  if (err.name === 'ForbiddenError') return 403;
  if (err.name === 'NotFoundError') return 404;

  return 500;
}

/**
 * Map an HTTP status code to a short category string.
 *
 * @param {number} status
 * @returns {string}
 */
function resolveErrorCategory(status) {
  if (status === 400) return 'Bad Request';
  if (status === 401) return 'Unauthorized';
  if (status === 403) return 'Forbidden';
  if (status === 404) return 'Not Found';
  if (status === 405) return 'Method Not Allowed';
  if (status === 409) return 'Conflict';
  if (status === 422) return 'Unprocessable Entity';
  if (status === 429) return 'Too Many Requests';
  if (status >= 500)  return 'Internal Server Error';
  return 'Error';
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const status   = resolveStatusCode(err);
  const category = resolveErrorCategory(status);
  const isDev    = process.env.NODE_ENV !== 'production';

  // Log to terminal (only for 500-level — 4xx are client errors, not server errors)
  if (status >= 500) {
    console.error(
      colors.error(`\n  ✖  [${status}] ${req.method} ${req.path}`) +
      '\n' +
      colors.muted(err.stack || err.message) +
      '\n'
    );
  }

  /** @type {ApiError} */
  const body = {
    error:      category,
    message:    err.message || 'An unexpected error occurred.',
    statusCode: status,
    path:       req.path,
    method:     req.method,
    timestamp:  new Date().toISOString(),
  };

  // Expose stack trace in development for faster debugging
  if (isDev && err.stack) {
    body.stack = err.stack;
  }

  // Prevent double-send if headers already written (streaming scenario)
  if (res.headersSent) return;

  res.status(status).json(body);
}

/**
 * 404 handler — catches requests that matched no route.
 * Must be registered AFTER all other routes.
 *
 * @type {import('express').RequestHandler}
 */
function notFoundHandler(req, res) {
  res.status(404).json({
    error:      'Not Found',
    message:    `No route matches ${req.method} ${req.path}`,
    statusCode: 404,
    path:       req.path,
    method:     req.method,
    timestamp:  new Date().toISOString(),
    hint:       'Call GET /__routes to see all available endpoints.',
  });
}

module.exports = { errorHandler, notFoundHandler };


