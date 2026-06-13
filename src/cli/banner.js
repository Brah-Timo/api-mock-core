'use strict';

/**
 * banner.js — ASCII art banner displayed on CLI startup.
 * Prints the api-mock-core logo, version, and tagline in the terminal.
 */

const chalk = require('chalk');
const { version } = require('../../package.json');

/**
 * Print the full startup banner.
 * Called once at the beginning of every CLI invocation.
 */
function showBanner() {
  const art = [
    '',
    chalk.cyan('   █████╗ ██████╗ ██╗      ███╗   ███╗ ██████╗  ██████╗██╗  ██╗'),
    chalk.cyan('  ██╔══██╗██╔══██╗██║      ████╗ ████║██╔═══██╗██╔════╝██║ ██╔╝'),
    chalk.cyan('  ███████║██████╔╝██║█████╗██╔████╔██║██║   ██║██║     █████╔╝ '),
    chalk.cyan('  ██╔══██║██╔═══╝ ██║╚════╝██║╚██╔╝██║██║   ██║██║     ██╔═██╗ '),
    chalk.cyan('  ██║  ██║██║     ██║      ██║ ╚═╝ ██║╚██████╔╝╚██████╗██║  ██╗'),
    chalk.cyan('  ╚═╝  ╚═╝╚═╝     ╚═╝      ╚═╝     ╚═╝ ╚═════╝  ╚═════╝╚═╝  ╚═╝'),
    '',
  ].join('\n');

  const tagline = chalk.gray(
    '  Instant mock REST server from a JSON file.'
  );
  const versionLine = chalk.gray(`  v${version}`);
  const divider = chalk.gray('  ' + '─'.repeat(62));

  console.log(art);
  console.log(divider);
  console.log(`${tagline}   ${versionLine}`);
  console.log(divider);
  console.log('');
}

/**
 * Print a minimal one-line header (used for sub-commands like validate).
 */
function showMiniBanner() {
  console.log(
    chalk.bold.cyan('  api-mock-core') +
    chalk.gray(` v${version}`) +
    chalk.gray(' — Instant mock REST server')
  );
  console.log('');
}

/**
 * Print the shutdown message.
 */
function showGoodbye() {
  console.log('');
  console.log(chalk.yellow('  👋  api-mock-core stopped. Goodbye!'));
  console.log('');
}

module.exports = { showBanner, showMiniBanner, showGoodbye };


