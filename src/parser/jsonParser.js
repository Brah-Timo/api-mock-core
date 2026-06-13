'use strict';

/**
 * jsonParser.js — Read, parse, and lightly pre-process an api.json file.
 *
 * Responsibilities:
 *  1. Read the file from disk (async, UTF-8).
 *  2. Parse JSON, producing actionable error messages with line hints.
 *  3. Normalize route keys (leading slash, no trailing slash).
 *  4. Return a clean ApiDefinition map: { [route]: Array<object> }
 *
 * This module does NOT validate schema — that's the validator's job.
 */

const fs   = require('fs').promises;
const path = require('path');
const { normalizePath, deepClone } = require('../utils/helpers');

/**
 * @typedef {Object.<string, object[]>} ApiDefinition
 * A mapping from route paths to arrays of resource objects.
 * Example:
 *   {
 *     "/users":    [ { id: 1, name: "Alice" }, ... ],
 *     "/products": [ { id: "p1", title: "Widget" }, ... ]
 *   }
 */

/**
 * Parse an api.json file and return an ApiDefinition.
 *
 * @param {string} filePath — absolute or relative path to the JSON file
 * @returns {Promise<ApiDefinition>}
 * @throws {Error} with a user-friendly message if the file cannot be read or parsed
 */
async function parseJsonFile(filePath) {
  const absolutePath = path.resolve(process.cwd(), filePath);

  // ── 1. Read the file ───────────────────────────────────────────────────────
  let raw;
  try {
    raw = await fs.readFile(absolutePath, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') {
      throw new Error(
        `File not found: "${absolutePath}"\n` +
        `  Tip: Run "npx api-mock-core init" to create a sample api.json in the current directory.`
      );
    }
    if (err.code === 'EACCES') {
      throw new Error(
        `Permission denied reading file: "${absolutePath}"\n` +
        `  Tip: Check file permissions with "ls -la ${absolutePath}".`
      );
    }
    throw new Error(`Could not read file "${absolutePath}": ${err.message}`);
  }

  // ── 2. Trim BOM (Byte Order Mark) that some editors add silently ────────────
  const cleaned = raw.charCodeAt(0) === 0xFEFF ? raw.slice(1) : raw;

  // ── 3. Parse JSON with friendly error messages ─────────────────────────────
  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    // Extract line/column info from the native SyntaxError message
    const lineMatch = err.message.match(/line (\d+)/i);
    const colMatch  = err.message.match(/column (\d+)/i);
    const hint = lineMatch
      ? `  at line ${lineMatch[1]}${colMatch ? ', column ' + colMatch[1] : ''}`
      : '';
    throw new Error(
      `JSON syntax error in "${path.basename(absolutePath)}"${hint ? '\n' + hint : ''}.\n` +
      `  Original error: ${err.message}\n` +
      `  Tip: Paste your file into https://jsonlint.com to find the exact issue.`
    );
  }

  // ── 4. Top-level must be a plain object ────────────────────────────────────
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(
      `Invalid api.json: top-level value must be an object mapping routes to data arrays.\n` +
      `  Got: ${Array.isArray(parsed) ? 'array' : typeof parsed}\n` +
      `  Example: { "/users": [{ "id": 1, "name": "Alice" }] }`
    );
  }

  // ── 5. Normalize and coerce each route entry ───────────────────────────────
  const definition = {};

  for (const [rawKey, value] of Object.entries(parsed)) {
    const route = normalizePath(rawKey);

    // Coerce bare objects to single-item arrays so the store always deals with arrays
    let data;
    if (Array.isArray(value)) {
      data = deepClone(value);
    } else if (typeof value === 'object' && value !== null) {
      // Single resource object → wrap in array
      data = [deepClone(value)];
    } else {
      // Primitive value → wrap in array as { value }
      data = [{ value: deepClone(value) }];
    }

    definition[route] = data;
  }

  return definition;
}

/**
 * Synchronous variant of parseJsonFile — useful in watcher callbacks
 * where async is inconvenient. Uses fs.readFileSync.
 *
 * @param {string} filePath
 * @returns {ApiDefinition}
 */
function parseJsonFileSync(filePath) {
  const fs2 = require('fs');
  const absolutePath = path.resolve(process.cwd(), filePath);

  let raw;
  try {
    raw = fs2.readFileSync(absolutePath, 'utf8');
  } catch (err) {
    throw new Error(`Could not read file "${absolutePath}": ${err.message}`);
  }

  const cleaned = raw.charCodeAt(0) === 0xFEFF ? raw.slice(1) : raw;
  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    throw new Error(`JSON parse error in "${path.basename(absolutePath)}": ${err.message}`);
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`api.json must have a plain object at the top level.`);
  }

  const definition = {};
  for (const [rawKey, value] of Object.entries(parsed)) {
    const route = normalizePath(rawKey);
    definition[route] = Array.isArray(value)
      ? deepClone(value)
      : [deepClone(value)];
  }
  return definition;
}

module.exports = { parseJsonFile, parseJsonFileSync };


