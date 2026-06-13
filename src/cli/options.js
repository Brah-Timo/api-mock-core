'use strict';

/**
 * options.js — CLI option definitions, defaults, and parsed-options validation.
 * Used by commander to configure all accepted flags and their semantics.
 */

const DEFAULT_PORT = 3000;
const DEFAULT_DELAY = 0;
const DEFAULT_FILE = 'api.json';

/**
 * Register all global CLI options on a commander Command instance.
 *
 * @param {import('commander').Command} command
 * @returns {import('commander').Command}
 */
function registerOptions(command) {
  return command
    // ─── Core ──────────────────────────────────────────────────────────────
    .option(
      '-p, --port <number>',
      'Port to listen on (default: 3000)',
      String(DEFAULT_PORT)
    )
    .option(
      '-w, --watch',
      'Watch api.json for changes and hot-reload routes without restarting',
      false
    )
    .option(
      '--no-cors',
      'Disable CORS headers (CORS is enabled by default)'
    )
    .option(
      '--open',
      'Open http://localhost:<port> in the default browser after starting',
      false
    )
    // ─── Logging ────────────────────────────────────────────────────────────
    .option(
      '--no-log',
      'Suppress per-request HTTP access logs in the terminal'
    )
    .option(
      '--quiet',
      'Suppress all non-error output (banner, route list, etc.)',
      false
    )
    // ─── Response Behaviour ─────────────────────────────────────────────────
    .option(
      '--delay <ms>',
      'Add artificial delay (in ms) to every response — simulates slow network',
      String(DEFAULT_DELAY)
    )
    .option(
      '--status-code <code>',
      'Override every response to return this HTTP status code (e.g. 503)'
    )
    // ─── Pro Features ───────────────────────────────────────────────────────
    .option(
      '--auth <key>',
      '[Pro] Require X-API-Key header matching <key> on every request'
    )
    .option(
      '--share',
      '[Pro] Expose local server to the internet via a public tunnel URL',
      false
    )
    .option(
      '--license <key>',
      '[Pro] Activate Pro features using your license key'
    )
    // ─── Advanced ───────────────────────────────────────────────────────────
    .option(
      '--host <host>',
      'Hostname / IP to bind on (default: 0.0.0.0)',
      '0.0.0.0'
    )
    .option(
      '--id-field <field>',
      'Name of the primary key field in your data (default: id)',
      'id'
    )
    .option(
      '--read-only',
      'Disallow POST/PUT/PATCH/DELETE — serve GET only',
      false
    );
}

/**
 * Parse and coerce raw commander option values into typed options object.
 * Throws descriptive errors for invalid values.
 *
 * @param {object} rawOptions — options object from commander
 * @returns {ParsedOptions}
 *
 * @typedef {object} ParsedOptions
 * @property {number} port
 * @property {boolean} watch
 * @property {boolean} cors
 * @property {boolean} open
 * @property {boolean} log
 * @property {boolean} quiet
 * @property {number} delay
 * @property {number|null} statusCode
 * @property {string|null} auth
 * @property {boolean} share
 * @property {string|null} license
 * @property {string} host
 * @property {string} idField
 * @property {boolean} readOnly
 */
function parseOptions(rawOptions) {
  const port = parseInt(rawOptions.port, 10);
  if (isNaN(port) || port < 1 || port > 65535) {
    throw new Error(
      `Invalid --port "${rawOptions.port}". Must be an integer between 1 and 65535.`
    );
  }

  const delay = parseInt(rawOptions.delay, 10);
  if (isNaN(delay) || delay < 0) {
    throw new Error(
      `Invalid --delay "${rawOptions.delay}". Must be a non-negative integer (milliseconds).`
    );
  }

  let statusCode = null;
  if (rawOptions.statusCode !== undefined) {
    statusCode = parseInt(rawOptions.statusCode, 10);
    if (isNaN(statusCode) || statusCode < 100 || statusCode > 599) {
      throw new Error(
        `Invalid --status-code "${rawOptions.statusCode}". Must be an HTTP status code (100–599).`
      );
    }
  }

  return {
    port,
    watch:       !!rawOptions.watch,
    cors:        rawOptions.cors !== false,     // default true; --no-cors sets false
    open:        !!rawOptions.open,
    log:         rawOptions.log !== false,      // default true; --no-log sets false
    quiet:       !!rawOptions.quiet,
    delay,
    statusCode,
    auth:        rawOptions.auth    || null,
    share:       !!rawOptions.share,
    license:     rawOptions.license || null,
    host:        rawOptions.host    || '0.0.0.0',
    idField:     rawOptions.idField || 'id',
    readOnly:    !!rawOptions.readOnly,
  };
}

module.exports = {
  DEFAULT_PORT,
  DEFAULT_DELAY,
  DEFAULT_FILE,
  registerOptions,
  parseOptions,
};


