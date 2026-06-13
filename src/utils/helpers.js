'use strict';

/**
 * helpers.js — General-purpose utility functions used across the codebase.
 * Pure functions only — no side effects, no I/O.
 */

const { v4: uuidv4 } = require('uuid');

// ─── String Utilities ─────────────────────────────────────────────────────────

/**
 * Normalize a route path: ensure it starts with `/` and strip trailing `/`
 * unless it's the root itself.
 *
 * @param {string} path
 * @returns {string}
 */
function normalizePath(path) {
  let p = String(path).trim();
  if (!p.startsWith('/')) p = '/' + p;
  if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
  return p;
}

/**
 * Convert a string to kebab-case.
 * Example: "UserProfile" → "user-profile"
 *
 * @param {string} str
 * @returns {string}
 */
function toKebabCase(str) {
  return str
    .replace(/([a-z])([A-Z])/g, '$1-$2')
    .replace(/[\s_]+/g, '-')
    .toLowerCase();
}

/**
 * Pad a string to a given length, for aligned CLI output.
 *
 * @param {string} str
 * @param {number} len
 * @param {string} [padChar=' ']
 * @returns {string}
 */
function padEnd(str, len, padChar = ' ') {
  return String(str).padEnd(len, padChar);
}

// ─── Object Utilities ─────────────────────────────────────────────────────────

/**
 * Deep clone a plain object or array via JSON round-trip.
 * Sufficient for JSON-safe data (strings, numbers, booleans, null, objects, arrays).
 *
 * @param {*} value
 * @returns {*}
 */
function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

/**
 * Shallow merge: spread `patch` fields onto `base`, returning a new object.
 *
 * @param {object} base
 * @param {object} patch
 * @returns {object}
 */
function shallowMerge(base, patch) {
  return Object.assign({}, base, patch);
}

/**
 * Pick only the listed keys from an object.
 *
 * @param {object} obj
 * @param {string[]} keys
 * @returns {object}
 */
function pick(obj, keys) {
  return keys.reduce((acc, k) => {
    if (Object.prototype.hasOwnProperty.call(obj, k)) {
      acc[k] = obj[k];
    }
    return acc;
  }, {});
}

/**
 * Omit listed keys from an object.
 *
 * @param {object} obj
 * @param {string[]} keys
 * @returns {object}
 */
function omit(obj, keys) {
  return Object.fromEntries(
    Object.entries(obj).filter(([k]) => !keys.includes(k))
  );
}

// ─── ID / UUID Utilities ──────────────────────────────────────────────────────

/**
 * Generate a new UUID v4 string.
 *
 * @returns {string}
 */
function generateId() {
  return uuidv4();
}

/**
 * Coerce an ID to a string for consistent comparison.
 *
 * @param {*} id
 * @returns {string}
 */
function normalizeId(id) {
  return String(id);
}

// ─── Array Utilities ──────────────────────────────────────────────────────────

/**
 * Chunk an array into pages of `size` items.
 *
 * @param {Array} arr
 * @param {number} page  (1-indexed)
 * @param {number} size
 * @returns {{ items: Array, total: number, page: number, totalPages: number }}
 */
function paginate(arr, page, size) {
  const total = arr.length;
  const totalPages = Math.ceil(total / size);
  const safePage = Math.max(1, Math.min(page, totalPages || 1));
  const start = (safePage - 1) * size;
  return {
    items: arr.slice(start, start + size),
    total,
    page: safePage,
    totalPages,
    hasNext: safePage < totalPages,
    hasPrev: safePage > 1,
  };
}

/**
 * Sort an array of objects by a key.
 *
 * @param {object[]} arr
 * @param {string} key
 * @param {'asc'|'desc'} [order='asc']
 * @returns {object[]}
 */
function sortBy(arr, key, order = 'asc') {
  const dir = order === 'desc' ? -1 : 1;
  return [...arr].sort((a, b) => {
    const av = a[key];
    const bv = b[key];
    if (av === undefined) return 1;
    if (bv === undefined) return -1;
    if (av < bv) return -1 * dir;
    if (av > bv) return 1 * dir;
    return 0;
  });
}

// ─── Time Utilities ───────────────────────────────────────────────────────────

/**
 * Return current ISO timestamp string.
 *
 * @returns {string}
 */
function nowISO() {
  return new Date().toISOString();
}

/**
 * Sleep for `ms` milliseconds (returns a Promise).
 *
 * @param {number} ms
 * @returns {Promise<void>}
 */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ─── Exports ──────────────────────────────────────────────────────────────────

module.exports = {
  normalizePath,
  toKebabCase,
  padEnd,
  deepClone,
  shallowMerge,
  pick,
  omit,
  generateId,
  normalizeId,
  paginate,
  sortBy,
  nowISO,
  sleep,
};


