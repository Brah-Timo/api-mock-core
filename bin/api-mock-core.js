#!/usr/bin/env node

'use strict';

/**
 * bin/api-mock-core.js — CLI entry point.
 *
 * This is the file pointed to by `"bin": { "api-mock-core": "./bin/api-mock-core.js" }` in
 * package.json. It is executed directly when the user runs:
 *
 *   npx api-mock-core
 *   npx api-mock-core my-api.json --port 4000 --watch
 *   npx api-mock-core init
 *   npx api-mock-core validate api.json
 *   npx api-mock-core list api.json
 *
 * The shebang on line 1 tells the OS shell to run this file with the system's
 * `node` binary regardless of how the user invoked it (npm scripts, npx, global
 * install, etc.). It is mandatory for all CLI packages.
 */

const { program } = require('commander');
const path = require('path');
const { version }         = require('../package.json');
const { showBanner, showMiniBanner } = require('../src/cli/banner');
const { registerOptions, parseOptions, DEFAULT_FILE } = require('../src/cli/options');
const { startServer }     = require('../src/server/index');

// ─── Unhandled rejection guard ────────────────────────────────────────────────
// Ensures stack traces are visible instead of silently swallowed.
process.on('unhandledRejection', (reason) => {
  const chalk = require('chalk');
  console.error(chalk.red('\n  ✖  Unhandled error: ') + String(reason));
  if (reason && reason.stack) {
    console.error(chalk.gray(reason.stack));
  }
  process.exit(1);
});

// ─── Program meta ─────────────────────────────────────────────────────────────
program
  .name('api-mock-core')
  .description(
    'Instant mock REST server from a JSON file.\n' +
    'Zero config, zero wait — built for frontend developers.\n\n' +
    'Examples:\n' +
    '  $ npx api-mock-core                     # serve ./api.json on port 3000\n' +
    '  $ npx api-mock-core data.json -p 4000   # custom file + port\n' +
    '  $ npx api-mock-core --watch             # hot-reload on file changes\n' +
    '  $ npx api-mock-core init                # scaffold a sample api.json\n' +
    '  $ npx api-mock-core validate api.json   # validate file structure'
  )
  .version(version, '-v, --version', 'Output the current version number');

// ─── Default command: start server ───────────────────────────────────────────
const mainCmd = program
  .argument(
    '[file]',
    'Path to the JSON file that defines your mock API',
    DEFAULT_FILE
  );

registerOptions(mainCmd);

mainCmd.action(async (file, rawOptions) => {
  if (!rawOptions.quiet) showBanner();

  let options;
  try {
    options = parseOptions(rawOptions);
  } catch (err) {
    const chalk = require('chalk');
    console.error(chalk.red(`\n  ✖  ${err.message}\n`));
    program.help();
  }

  // Resolve to absolute path so error messages are always unambiguous
  const absoluteFile = path.resolve(process.cwd(), file);

  await startServer(absoluteFile, options);
});

// ─── Sub-command: init ────────────────────────────────────────────────────────
program
  .command('init')
  .description('Scaffold a sample api.json file in the current directory')
  .option('--force', 'Overwrite existing api.json without prompting', false)
  .option('-o, --output <file>', 'Output filename', 'api.json')
  .action(async (cmdOptions) => {
    showMiniBanner();
    const { initProject } = require('../src/cli/commands');
    await initProject(cmdOptions);
  });

// ─── Sub-command: validate ────────────────────────────────────────────────────
program
  .command('validate <file>')
  .description('Validate the structure and schema of an api.json file')
  .option('--strict', 'Treat warnings as errors', false)
  .action(async (file, cmdOptions) => {
    showMiniBanner();
    const { validateFile } = require('../src/cli/commands');
    const absoluteFile = path.resolve(process.cwd(), file);
    await validateFile(absoluteFile, cmdOptions);
  });

// ─── Sub-command: list ────────────────────────────────────────────────────────
program
  .command('list [file]')
  .description('List all endpoints defined in an api.json file')
  .action(async (file) => {
    showMiniBanner();
    const { listRoutes } = require('../src/cli/commands');
    const target = path.resolve(process.cwd(), file || DEFAULT_FILE);
    await listRoutes(target);
  });

// ─── Parse argv ──────────────────────────────────────────────────────────────
program.parse(process.argv);


