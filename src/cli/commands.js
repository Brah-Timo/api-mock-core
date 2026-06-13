'use strict';

/**
 * commands.js — Implementations of all CLI sub-commands.
 *
 * Sub-commands (registered in bin/api-mock-core.js):
 *   init     — scaffold a sample api.json in the current directory
 *   validate — validate an existing api.json and report issues
 *   list     — pretty-print all endpoints in an api.json
 *
 * Each function is async and calls process.exit() with the appropriate
 * exit code so the CLI reports success/failure correctly to the shell.
 */

const fs      = require('fs').promises;
const fsSync  = require('fs');
const path    = require('path');
const chalk   = require('chalk');
const ora     = require('ora');

const { parseJsonFile }      = require('../parser/jsonParser');
const { validateDefinition } = require('../parser/validator');
const { inferAllSchemas, schemaToString } = require('../parser/schemaInference');
const logger = require('../utils/logger');

// ─── init ─────────────────────────────────────────────────────────────────────

/**
 * Scaffold a sample api.json file in the current working directory.
 *
 * @param {object} [opts]
 * @param {boolean} [opts.force=false]   — overwrite existing file
 * @param {string}  [opts.output='api.json'] — output filename
 */
async function initProject(opts = {}) {
  const outputName = opts.output || 'api.json';
  const outputPath = path.resolve(process.cwd(), outputName);
  const templatePath = path.resolve(__dirname, '../../templates/api.example.json');

  // Check if file already exists
  if (!opts.force && fsSync.existsSync(outputPath)) {
    logger.error(
      `"${outputName}" already exists in this directory.\n` +
      `  Run with --force to overwrite it.`
    );
    process.exit(1);
  }

  const spinner = ora(`Creating ${outputName}...`).start();

  try {
    // Read template
    const template = await fs.readFile(templatePath, 'utf8');
    await fs.writeFile(outputPath, template, 'utf8');
    spinner.succeed(chalk.green(`Created ${chalk.bold(outputName)}`));
  } catch (err) {
    spinner.fail(chalk.red(`Failed to create ${outputName}: ${err.message}`));
    process.exit(1);
  }

  console.log('');
  console.log(chalk.bold('  Next steps:'));
  logger.bullet(`Edit ${chalk.yellow(outputName)} to define your API resources`);
  logger.bullet(`Run ${chalk.cyan('npx api-mock-core')} to start the mock server`);
  logger.bullet(`Run ${chalk.cyan(`npx api-mock-core --watch`)} for hot-reload on changes`);
  console.log('');
}

// ─── validate ────────────────────────────────────────────────────────────────

/**
 * Validate the structure of an api.json file and report all errors/warnings.
 *
 * @param {string} filePath   — absolute path to the JSON file
 * @param {object} [opts]
 * @param {boolean} [opts.strict=false] — treat warnings as errors
 */
async function validateFile(filePath, opts = {}) {
  const spinner = ora(`Validating ${path.basename(filePath)}...`).start();

  let definition;
  try {
    definition = await parseJsonFile(filePath);
    spinner.succeed(chalk.green('File parsed successfully'));
  } catch (err) {
    spinner.fail(chalk.red('Parse error'));
    console.error('');
    console.error(chalk.red(`  ✖  ${err.message}`));
    console.error('');
    process.exit(1);
  }

  const result = validateDefinition(definition, {
    idField: 'id',
    strict:  !!opts.strict,
  });

  console.log('');

  // ── Print errors ────────────────────────────────────────────────────────────
  if (result.errors.length > 0) {
    console.log(chalk.bold.red(`  Errors (${result.errors.length}):`));
    result.errors.forEach((e) => {
      const route = e.route ? chalk.cyan(` [${e.route}]`) : '';
      const idx   = e.index !== undefined ? chalk.gray(` #${e.index}`) : '';
      console.log(`    ${chalk.red('✖')} ${chalk.gray(`[${e.code}]`)}${route}${idx} ${e.message}`);
    });
    console.log('');
  }

  // ── Print warnings ──────────────────────────────────────────────────────────
  if (result.warnings.length > 0) {
    console.log(chalk.bold.yellow(`  Warnings (${result.warnings.length}):`));
    result.warnings.forEach((w) => {
      const route = w.route ? chalk.cyan(` [${w.route}]`) : '';
      console.log(`    ${chalk.yellow('⚠')} ${chalk.gray(`[${w.code}]`)}${route} ${w.message}`);
    });
    console.log('');
  }

  // ── Summary ─────────────────────────────────────────────────────────────────
  if (result.valid) {
    console.log(
      chalk.bold.green('  ✔  Validation passed!') +
      chalk.gray(
        ` — ${result.routes.length} route(s), ` +
        `${result.itemCount} item(s)`
      )
    );
    if (result.warnings.length > 0) {
      console.log(chalk.yellow(`     ${result.warnings.length} warning(s) — review recommended`));
    }
  } else {
    console.log(
      chalk.bold.red(`  ✖  Validation failed — ${result.errors.length} error(s) must be fixed.`)
    );
  }

  console.log('');
  process.exit(result.valid ? 0 : 1);
}

// ─── list ─────────────────────────────────────────────────────────────────────

/**
 * Pretty-print all endpoints defined in an api.json file.
 *
 * @param {string} filePath — absolute path to the JSON file
 */
async function listRoutes(filePath) {
  let definition;
  try {
    definition = await parseJsonFile(filePath);
  } catch (err) {
    logger.error(err.message);
    process.exit(1);
  }

  const schemas = inferAllSchemas(definition, 'id');
  const routes  = Object.keys(definition);

  console.log('');
  console.log(
    chalk.bold(`  ${routes.length} route(s) in `) +
    chalk.yellow(path.basename(filePath)) +
    '\n'
  );

  // Table header
  const colW = { route: 30, items: 8, schema: 50 };
  console.log(
    chalk.bold.gray(
      '  ' +
      'Route'.padEnd(colW.route) +
      'Items'.padEnd(colW.items) +
      'Fields'
    )
  );
  console.log(chalk.gray('  ' + '─'.repeat(colW.route + colW.items + colW.schema)));

  routes.forEach((route) => {
    const items  = definition[route];
    const count  = Array.isArray(items) ? items.length : 1;
    const schema = schemaToString(schemas[route] || {});

    console.log(
      '  ' +
      chalk.cyan(route.padEnd(colW.route)) +
      chalk.white(String(count).padEnd(colW.items)) +
      chalk.gray(schema.length > 50 ? schema.slice(0, 47) + '...' : schema)
    );

    // Print the full CRUD endpoints for this route
    const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
    const paths   = [route, `${route}/:id`];

    methods.forEach((m) => {
      const targetPath = (m === 'GET' || m === 'POST') ? route : `${route}/:id`;
      // Only show GET for both paths
      if (m === 'GET') {
        [route, `${route}/:id`].forEach((p) => {
          console.log(chalk.gray(`       ${colors_method(m).padEnd(9)} ${p}`));
        });
      } else {
        console.log(chalk.gray(`       ${colors_method(m).padEnd(9)} ${targetPath}`));
      }
    });

    console.log('');
  });

  // Utility routes
  console.log(chalk.bold.gray('  Internal routes:'));
  ['/__routes', '/__health', '/__version'].forEach((r) => {
    console.log(chalk.gray(`    GET  ${r}`));
  });
  console.log('');
}

/**
 * Inline color helper for method names inside list command.
 * (Avoids circular dep — uses chalk directly here)
 * @param {string} m
 * @returns {string}
 */
function colors_method(m) {
  const map = {
    GET:    chalk.bold.green(m),
    POST:   chalk.bold.yellow(m),
    PUT:    chalk.bold.blue(m),
    PATCH:  chalk.bold.cyan(m),
    DELETE: chalk.bold.red(m),
  };
  return map[m] || chalk.white(m);
}

module.exports = { initProject, validateFile, listRoutes };


