'use strict';

/**
 * server/index.js — Main server orchestrator.
 *
 * Responsibilities:
 *  1. Parse the api.json file
 *  2. Validate the parsed definition
 *  3. Assemble the Express app with all middleware
 *  4. Build and mount the dynamic router
 *  5. Start listening on the configured host:port
 *  6. Print the startup dashboard to the terminal
 *  7. Optionally set up file watching for hot-reload
 *  8. Handle graceful shutdown on SIGINT / SIGTERM
 *
 * This module exports `startServer()` — the single entry point used by the CLI.
 */

const express = require('express');
const ora     = require('ora');
const chalk   = require('chalk');
const path    = require('path');

const { parseJsonFile }         = require('../parser/jsonParser');
const { validateDefinition }    = require('../parser/validator');
const { buildRouter }           = require('./router');
const { buildCorsMiddleware }   = require('./middleware/cors');
const { buildLoggerMiddleware } = require('./middleware/logger');
const { buildDelayMiddleware }  = require('./middleware/delay');
const { buildAuthMiddleware }   = require('./middleware/auth');
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler');
const { setupFileWatcher }      = require('../watcher/fileWatcher');
const { checkProFeatures }      = require('../pro/proFeatures');
const { isPortAvailable, validatePort } = require('../utils/portChecker');
const { inferAllSchemas, schemaToString } = require('../parser/schemaInference');
const colors  = require('../utils/colors');
const logger  = require('../utils/logger');
const { version } = require('../../package.json');

// ─── startServer ─────────────────────────────────────────────────────────────

/**
 * Parse, validate, and start the mock server.
 *
 * @param {string} filePath    — absolute path to api.json
 * @param {import('../cli/options').ParsedOptions} options
 * @returns {Promise<import('http').Server>}
 */
async function startServer(filePath, options) {
  const spinner = ora({ text: 'Loading API definition...', color: 'cyan' }).start();

  // ── 1. Parse ────────────────────────────────────────────────────────────────
  let definition;
  try {
    definition = await parseJsonFile(filePath);
    spinner.succeed(
      chalk.green(`Parsed `) +
      chalk.bold.white(path.basename(filePath)) +
      chalk.green(` — `) +
      chalk.cyan.bold(Object.keys(definition).length) +
      chalk.green(` route(s) found`)
    );
  } catch (err) {
    spinner.fail(chalk.red(err.message));
    process.exit(1);
  }

  // ── 2. Validate ─────────────────────────────────────────────────────────────
  const validation = validateDefinition(definition, {
    idField: options.idField,
    strict:  false,
  });

  if (!validation.valid) {
    console.error('');
    validation.errors.forEach((e) => logger.error(`[${e.code}] ${e.message}`));
    console.error('');
    process.exit(1);
  }

  if (validation.warnings.length > 0) {
    validation.warnings.forEach((w) => logger.warn(`[${w.code}] ${w.message}`));
  }

  // ── 3. Pro features check ────────────────────────────────────────────────────
  const pro = checkProFeatures(options);

  // ── 4. Check port availability ──────────────────────────────────────────────
  let port;
  try {
    port = validatePort(options.port);
  } catch (err) {
    logger.error(err.message);
    process.exit(1);
  }

  const portFree = await isPortAvailable(port, options.host);
  if (!portFree) {
    logger.error(
      `Port ${port} is already in use.\n` +
      `  Try: npx api-mock-core --port ${port + 1}`
    );
    process.exit(1);
  }

  // ── 5. Build Express app ─────────────────────────────────────────────────────
  const app = express();

  // Body parsers
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // CORS
  if (options.cors) {
    app.use(buildCorsMiddleware(true));
  }

  // HTTP access logger
  if (options.log && !options.quiet) {
    app.use(buildLoggerMiddleware({ enabled: true }));
  }

  // Artificial delay (Pro)
  if (options.delay > 0) {
    app.use(buildDelayMiddleware(options.delay, { isPro: pro.active }));
  }

  // API key auth (Pro)
  if (options.auth) {
    app.use(buildAuthMiddleware(options.auth));
  }

  // ── 6. Build and mount dynamic router ────────────────────────────────────────
  let { router } = buildRouter(definition, {
    idField:    options.idField,
    readOnly:   options.readOnly,
    statusCode: options.statusCode,
    isPro:      pro.active,
  });
  app.use('/', router);

  // ── 7. Fallthrough handlers ──────────────────────────────────────────────────
  app.use(notFoundHandler);
  app.use(errorHandler);

  // ── 8. Start listening ───────────────────────────────────────────────────────
  const server = await new Promise((resolve, reject) => {
    const s = app.listen(port, options.host, () => resolve(s));
    s.once('error', reject);
  });

  // ── 9. Print startup dashboard ───────────────────────────────────────────────
  if (!options.quiet) {
    printDashboard(filePath, options, port, definition, validation, pro);
  }

  // ── 10. Open browser (optional) ──────────────────────────────────────────────
  if (options.open) {
    try {
      const { default: open } = require('open');
      await open(`http://localhost:${port}`);
    } catch (_) { /* open is optional */ }
  }

  // ── 11. File watcher (--watch) ────────────────────────────────────────────────
  if (options.watch) {
    setupFileWatcher(filePath, async (newDefinition) => {
      if (!options.quiet) {
        console.log('\n' + colors.warning('  🔄  File changed — hot-reloading routes...'));
      }
      try {
        // Rebuild the router and swap it in without restarting Express
        const built = buildRouter(newDefinition, {
          idField:    options.idField,
          readOnly:   options.readOnly,
          statusCode: options.statusCode,
          isPro:      pro.active,
        });
        // Remove old api-mock-core routes and add new ones
        // We do this by replacing the layer stack that corresponds to our router
        const stack = app._router.stack;
        // Remove all Route layers (keep built-ins like query parser)
        app._router.stack = stack.filter(
          (layer) => !(layer.handle && layer.handle.stack)
        );
        app.use('/', built.router);
        app.use(notFoundHandler);
        app.use(errorHandler);

        if (!options.quiet) {
          console.log(
            colors.success(
              `  ✔  Routes reloaded — ` +
              chalk.cyan.bold(Object.keys(newDefinition).length) +
              ` route(s) active\n`
            )
          );
        }
      } catch (err) {
        console.error(colors.error(`  ✖  Hot-reload failed: ${err.message}`));
      }
    });
  }

  // ── 12. Graceful shutdown ────────────────────────────────────────────────────
  const shutdown = (signal) => {
    if (!options.quiet) {
      console.log(
        '\n' + chalk.yellow(`  👋  Received ${signal} — shutting down api-mock-core...`)
      );
    }
    server.close(() => {
      if (!options.quiet) {
        console.log(chalk.green('  ✔  Server stopped cleanly.\n'));
      }
      process.exit(0);
    });
    // Force kill after 5 seconds
    setTimeout(() => process.exit(1), 5000).unref();
  };

  process.once('SIGINT',  () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));

  return server;
}

// ─── Dashboard Printer ────────────────────────────────────────────────────────

function printDashboard(filePath, options, port, definition, validation, pro) {
  const schemas  = inferAllSchemas(definition, options.idField);
  const filename = path.basename(filePath);

  console.log('');
  console.log(chalk.bold.green('  🚀  api-mock-core is running!\n'));

  logger.kv('Local',    chalk.cyan.bold(`http://localhost:${port}`));
  logger.kv('File',     chalk.yellow(filename));
  logger.kv('Routes',   chalk.magenta(Object.keys(definition).length + ' endpoints'));
  if (options.watch)    logger.kv('Watch',    chalk.cyan('enabled (hot-reload on)'));
  if (options.delay)    logger.kv('Delay',    chalk.yellow(`${options.delay}ms`));
  if (options.auth)     logger.kv('Auth',     chalk.yellow('X-API-Key required'));
  if (options.readOnly) logger.kv('Mode',     chalk.yellow('read-only (GET only)'));
  if (pro.active)       logger.kv('License',  chalk.magenta('Pro ✓'));

  console.log('');
  console.log(chalk.bold('  Available endpoints:'));
  console.log('');

  for (const route of Object.keys(definition)) {
    const store   = definition[route];
    const schema  = schemas[route];
    const count   = Array.isArray(store) ? store.length : 1;
    const preview = schemaToString(schema);
    const countStr = chalk.gray(`(${count} item${count === 1 ? '' : 's'})`);

    console.log(
      `  ${chalk.green('●')}  ` +
      chalk.cyan.bold(route.padEnd(30)) +
      countStr
    );
    if (preview) {
      console.log(chalk.gray(`       Fields: ${preview}`));
    }
  }

  console.log('');
  console.log(chalk.gray(`  Internal: `) + chalk.gray.underline(`http://localhost:${port}/__routes`));
  console.log(chalk.gray(`  Health:   `) + chalk.gray.underline(`http://localhost:${port}/__health`));
  console.log('');
  console.log(chalk.gray('  Press Ctrl+C to stop'));
  console.log('');
}

module.exports = { startServer };


