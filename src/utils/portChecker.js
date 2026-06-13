'use strict';

/**
 * portChecker.js — Verify a TCP port is free before binding the HTTP server.
 * Returns a Promise<boolean>: true = available, false = in use.
 * Also provides a helper to find the next available port automatically.
 */

const net = require('net');

/**
 * Check if a specific port is available on the given host.
 *
 * @param {number} port
 * @param {string} [host='0.0.0.0']
 * @returns {Promise<boolean>}
 */
function isPortAvailable(port, host = '0.0.0.0') {
  return new Promise((resolve) => {
    const server = net.createServer();

    server.once('error', (err) => {
      if (err.code === 'EADDRINUSE' || err.code === 'EACCES') {
        resolve(false);
      } else {
        // Unexpected error — treat as unavailable to be safe
        resolve(false);
      }
    });

    server.once('listening', () => {
      server.close(() => resolve(true));
    });

    server.listen(port, host);
  });
}

/**
 * Find the next available port starting from `startPort`.
 * Searches up to `maxAttempts` ports.
 *
 * @param {number} startPort
 * @param {number} [maxAttempts=20]
 * @returns {Promise<number>} The first available port found
 */
async function findAvailablePort(startPort, maxAttempts = 20) {
  for (let i = 0; i < maxAttempts; i++) {
    const port = startPort + i;
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(
    `No available port found in range ${startPort}–${startPort + maxAttempts - 1}. ` +
    `Please specify a port explicitly with --port.`
  );
}

/**
 * Validate that port is a sensible number in 1–65535 range.
 *
 * @param {number|string} port
 * @returns {number} Validated integer port
 */
function validatePort(port) {
  const n = parseInt(port, 10);
  if (isNaN(n) || n < 1 || n > 65535) {
    throw new Error(
      `Invalid port "${port}". Port must be an integer between 1 and 65535.`
    );
  }
  return n;
}

module.exports = {
  isPortAvailable,
  findAvailablePort,
  validatePort,
};


