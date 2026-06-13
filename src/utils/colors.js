'use strict';

/**
 * colors.js — Unified chalk wrapper for consistent terminal styling
 * All terminal color usage across the project flows through here.
 * This makes it trivial to swap chalk or add NO_COLOR support later.
 */

const chalk = require('chalk');

// Detect if colors should be disabled (CI environments, --no-color flag)
const noColor = process.env.NO_COLOR || process.env.CI_NO_COLOR;

if (noColor) {
  chalk.level = 0;
}

const colors = {
  // ─── Primary Palette ───────────────────────────────────────────────────────
  success: (text) => chalk.green(text),
  error: (text) => chalk.red(text),
  warning: (text) => chalk.yellow(text),
  info: (text) => chalk.cyan(text),
  muted: (text) => chalk.gray(text),
  highlight: (text) => chalk.magenta(text),

  // ─── Emphasis ──────────────────────────────────────────────────────────────
  bold: (text) => chalk.bold(text),
  boldSuccess: (text) => chalk.bold.green(text),
  boldError: (text) => chalk.bold.red(text),
  boldInfo: (text) => chalk.bold.cyan(text),
  boldWarning: (text) => chalk.bold.yellow(text),
  boldMagenta: (text) => chalk.bold.magenta(text),
  boldWhite: (text) => chalk.bold.white(text),

  // ─── HTTP Methods ──────────────────────────────────────────────────────────
  httpGet: (text) => chalk.bold.green(text),
  httpPost: (text) => chalk.bold.yellow(text),
  httpPut: (text) => chalk.bold.blue(text),
  httpPatch: (text) => chalk.bold.cyan(text),
  httpDelete: (text) => chalk.bold.red(text),

  // ─── Status Codes ──────────────────────────────────────────────────────────
  status2xx: (code) => chalk.green(String(code)),
  status3xx: (code) => chalk.cyan(String(code)),
  status4xx: (code) => chalk.yellow(String(code)),
  status5xx: (code) => chalk.red(String(code)),

  statusCode(code) {
    const n = parseInt(code, 10);
    if (n >= 500) return this.status5xx(code);
    if (n >= 400) return this.status4xx(code);
    if (n >= 300) return this.status3xx(code);
    return this.status2xx(code);
  },

  // ─── Method colorizer ──────────────────────────────────────────────────────
  method(verb) {
    const v = (verb || '').toUpperCase();
    const map = {
      GET: this.httpGet,
      POST: this.httpPost,
      PUT: this.httpPut,
      PATCH: this.httpPatch,
      DELETE: this.httpDelete,
    };
    const fn = map[v];
    return fn ? fn.call(this, v) : chalk.white(v);
  },

  // ─── Raw chalk (escape hatch) ──────────────────────────────────────────────
  raw: chalk,
};

module.exports = colors;


