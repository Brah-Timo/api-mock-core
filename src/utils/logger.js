'use strict';

/**
 * logger.js — Unified logging system for api-mock-core
 * Provides leveled logging with timestamps, prefixes, and color support.
 * All internal logs should use this — never raw console.log.
 */

const colors = require('./colors');

// Log levels ranked by severity
const LEVELS = { silent: 0, error: 1, warn: 2, info: 3, debug: 4 };

class Logger {
  constructor(options = {}) {
    this.prefix = options.prefix || 'api-mock-core';
    this.level = LEVELS[process.env.LOG_LEVEL] ?? LEVELS.info;
    this.timestamps = options.timestamps !== false;
  }

  _timestamp() {
    if (!this.timestamps) return '';
    return colors.muted(`[${new Date().toISOString()}] `);
  }

  _prefix(icon, colorFn) {
    return colorFn(`  ${icon} `);
  }

  /**
   * Log at INFO level — general status updates
   */
  info(message, ...args) {
    if (this.level < LEVELS.info) return;
    console.log(
      this._timestamp() +
      this._prefix('ℹ', colors.info.bind(colors)) +
      colors.raw.white(message),
      ...args
    );
  }

  /**
   * Log at SUCCESS level — positive outcomes
   */
  success(message, ...args) {
    if (this.level < LEVELS.info) return;
    console.log(
      this._timestamp() +
      this._prefix('✔', colors.success.bind(colors)) +
      colors.success(message),
      ...args
    );
  }

  /**
   * Log at WARN level — non-fatal issues
   */
  warn(message, ...args) {
    if (this.level < LEVELS.warn) return;
    console.warn(
      this._timestamp() +
      this._prefix('⚠', colors.warning.bind(colors)) +
      colors.warning(message),
      ...args
    );
  }

  /**
   * Log at ERROR level — fatal or important issues
   */
  error(message, ...args) {
    if (this.level < LEVELS.error) return;
    console.error(
      this._timestamp() +
      this._prefix('✖', colors.error.bind(colors)) +
      colors.error(message),
      ...args
    );
  }

  /**
   * Log at DEBUG level — verbose internal state
   */
  debug(message, ...args) {
    if (this.level < LEVELS.debug) return;
    console.log(
      this._timestamp() +
      this._prefix('⚙', colors.muted.bind(colors)) +
      colors.muted(message),
      ...args
    );
  }

  /**
   * Print a blank separator line
   */
  br() {
    console.log('');
  }

  /**
   * Print a horizontal rule
   */
  hr(char = '─', length = 60) {
    console.log(colors.muted(char.repeat(length)));
  }

  /**
   * Print a titled section header
   */
  section(title) {
    this.br();
    console.log(colors.boldInfo(`  ── ${title} ──`));
    this.br();
  }

  /**
   * Print a key-value pair in a pretty format
   */
  kv(key, value) {
    console.log(
      '  ' +
      colors.muted(key.padEnd(16, ' ')) +
      colors.raw.white(value)
    );
  }

  /**
   * Print an indented bullet point
   */
  bullet(message, icon = '●') {
    console.log(`  ${colors.info(icon)} ${colors.raw.white(message)}`);
  }

  /**
   * Print a route entry (method + path)
   */
  route(method, path) {
    console.log(
      `  ${colors.success('●')} ` +
      colors.method(method).padEnd(8) +
      colors.raw.cyan(path)
    );
  }
}

// Export a shared singleton instance
const logger = new Logger();

module.exports = logger;
module.exports.Logger = Logger;


