'use strict';

/**
 * teamShare.js — Expose the local mock server to the internet via a tunnel.
 *
 * When `--share` is passed, api-mock-core uses the `localtunnel` npm package
 * (optional peer dependency) to create a public HTTPS URL pointing to
 * `http://localhost:<port>`.
 *
 * This is a Pro feature. Free tier users see a message explaining how to
 * upgrade.
 *
 * The tunnel URL is printed to the terminal and can be shared with teammates
 * so they can hit the mock API from their own machines or devices.
 *
 * IMPORTANT: localtunnel is listed as an OPTIONAL peer dependency.
 * If it's not installed, this module prints a helpful install instruction
 * rather than crashing.
 *
 * Installation: npm install --save-dev localtunnel
 */

const chalk = require('chalk');
const logger = require('../utils/logger');

/**
 * Start a public tunnel for the given local port.
 *
 * @param {number} port       — local port the mock server is listening on
 * @param {object} [opts]
 * @param {string} [opts.subdomain]  — requested subdomain (best-effort, may be ignored)
 * @returns {Promise<{ url: string, close: Function }>}
 */
async function startTunnel(port, opts = {}) {
  // Check for localtunnel availability
  let localtunnel;
  try {
    localtunnel = require('localtunnel');
  } catch (_) {
    throw new Error(
      'localtunnel is not installed.\n' +
      '  Install it with: npm install --save-dev localtunnel\n' +
      '  Then retry with --share flag.'
    );
  }

  const tunnelOpts = { port };
  if (opts.subdomain) tunnelOpts.subdomain = opts.subdomain;

  const tunnel = await localtunnel(tunnelOpts);

  console.log('');
  console.log(chalk.bold.magenta('  🌐  Team Share (Pro) — Your public URL:'));
  console.log('');
  console.log(`     ${chalk.cyan.bold.underline(tunnel.url)}`);
  console.log('');
  console.log(chalk.gray('  Share this URL with your team to access the mock API from anywhere.'));
  console.log(chalk.gray('  The URL is active as long as this terminal session is running.'));
  console.log('');

  tunnel.on('close', () => {
    logger.warn('Team Share tunnel was closed.');
  });

  tunnel.on('error', (err) => {
    logger.error(`Team Share tunnel error: ${err.message}`);
  });

  return {
    url:   tunnel.url,
    close: () => tunnel.close(),
  };
}

/**
 * Print an upgrade message for free-tier users who pass --share.
 */
function showShareUpgradePrompt() {
  console.log('');
  console.log(chalk.bold.yellow('  🔒  Team Share is a Pro feature'));
  console.log('');
  console.log(
    chalk.white('  With api-mock-core Pro you can share your local mock server\n') +
    chalk.white('  with your entire team via a public HTTPS URL — no VPN needed.\n')
  );
  console.log(chalk.cyan('  Upgrade: https://api-mock-core.dev/pro'));
  console.log('');
}

module.exports = { startTunnel, showShareUpgradePrompt };


