'use strict';

/**
 * fileWatcher.js — Hot-reload watcher for api.json changes.
 *
 * Uses chokidar (cross-platform file-system watcher built on native APIs)
 * to detect when the user edits api.json and triggers a route rebuild
 * without restarting the Node.js process.
 *
 * Features:
 *  - Debounce: rapid saves (e.g. editor auto-save) are collapsed into one reload
 *  - Error tolerance: parse errors don't crash the server — a warning is shown
 *    and the previous routes remain active until the file is fixed
 *  - Handles renames and deletions gracefully
 */

const chokidar = require('chokidar');
const chalk    = require('chalk');
const { parseJsonFileSync } = require('../parser/jsonParser');
const { validateDefinition } = require('../parser/validator');
const logger   = require('../utils/logger');

/** Debounce delay in ms — prevents double-fires on rapid saves */
const DEBOUNCE_MS = 150;

/**
 * Start watching `filePath` for changes.
 * Calls `onReload(newDefinition)` when a valid change is detected.
 *
 * @param {string}   filePath   — absolute path to the api.json file
 * @param {Function} onReload   — callback(newDefinition: ApiDefinition)
 * @param {object}   [opts]
 * @param {number}   [opts.debounce=150]   — debounce window in ms
 * @param {boolean}  [opts.quiet=false]    — suppress watcher log messages
 * @returns {import('chokidar').FSWatcher}  the watcher instance (call .close() to stop)
 */
function setupFileWatcher(filePath, onReload, opts = {}) {
  const debounce = opts.debounce !== undefined ? opts.debounce : DEBOUNCE_MS;
  const quiet    = !!opts.quiet;

  let debounceTimer = null;

  const watcher = chokidar.watch(filePath, {
    persistent:        true,
    ignoreInitial:     true,   // don't fire for the initial read
    awaitWriteFinish: {        // wait for write to settle before firing
      stabilityThreshold: 100,
      pollInterval:       50,
    },
    usePolling: false,         // use native FS events (faster, lower CPU)
  });

  /**
   * Handle a detected file change (debounced).
   */
  function handleChange(event, changedPath) {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
    }

    debounceTimer = setTimeout(() => {
      debounceTimer = null;

      if (event === 'unlink') {
        if (!quiet) {
          logger.warn(`File "${changedPath}" was deleted. Routes remain unchanged until the file is restored.`);
        }
        return;
      }

      // Attempt to parse the changed file
      let newDefinition;
      try {
        newDefinition = parseJsonFileSync(filePath);
      } catch (err) {
        if (!quiet) {
          console.log('');
          logger.error(`Hot-reload FAILED — JSON parse error:\n    ${err.message}`);
          logger.warn('Previous routes remain active. Fix the file to trigger a reload.');
          console.log('');
        }
        return;
      }

      // Validate the new definition
      const result = validateDefinition(newDefinition);
      if (!result.valid) {
        if (!quiet) {
          console.log('');
          logger.error('Hot-reload FAILED — validation errors:');
          result.errors.forEach((e) => logger.error(`  [${e.code}] ${e.message}`));
          logger.warn('Previous routes remain active. Fix the file to trigger a reload.');
          console.log('');
        }
        return;
      }

      // Print warnings (non-fatal)
      if (result.warnings.length > 0 && !quiet) {
        result.warnings.forEach((w) => logger.warn(`[${w.code}] ${w.message}`));
      }

      // Trigger the reload callback
      try {
        onReload(newDefinition);
      } catch (err) {
        logger.error(`onReload callback threw: ${err.message}`);
      }
    }, debounce);
  }

  watcher
    .on('change', (p) => handleChange('change', p))
    .on('unlink', (p) => handleChange('unlink', p))
    .on('error',  (err) => {
      logger.error(`File watcher error: ${err.message}`);
    });

  if (!quiet) {
    console.log(
      chalk.cyan(`  👁   Watching `) +
      chalk.yellow(filePath) +
      chalk.cyan(' for changes...')
    );
  }

  return watcher;
}

module.exports = { setupFileWatcher, DEBOUNCE_MS };


