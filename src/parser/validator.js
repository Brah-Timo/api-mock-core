'use strict';

/**
 * validator.js — Structural and semantic validation of an ApiDefinition.
 *
 * Responsibilities:
 *  - Verify that route keys are valid path strings
 *  - Verify that each route's data is an array of objects
 *  - Warn about common issues (missing id field, duplicate ids, empty arrays)
 *  - Return a detailed ValidationResult with errors + warnings
 *
 * This module operates on an already-parsed ApiDefinition (output of jsonParser),
 * not raw JSON. It is pure (no I/O, no side-effects).
 */

const { normalizeId } = require('../utils/helpers');

// ─── Constants ────────────────────────────────────────────────────────────────

/** Route paths that are reserved for internal use */
const RESERVED_ROUTES = new Set(['/__routes', '/__health', '/__version']);

/** Valid HTTP path segment characters */
const VALID_PATH_RE = /^\/[a-zA-Z0-9\-._~!$&'()*+,;=:@%/]*$/;

// ─── Types ────────────────────────────────────────────────────────────────────

/**
 * @typedef {object} ValidationIssue
 * @property {'error'|'warning'} level
 * @property {string} code       — machine-readable identifier
 * @property {string} message    — human-readable description
 * @property {string} [route]    — which route triggered the issue (if applicable)
 * @property {number} [index]    — which item index triggered the issue (if applicable)
 */

/**
 * @typedef {object} ValidationResult
 * @property {boolean}           valid     — true only if there are zero errors
 * @property {ValidationIssue[]} errors
 * @property {ValidationIssue[]} warnings
 * @property {string[]}          routes    — all route keys that passed validation
 * @property {number}            itemCount — total number of data items across all routes
 */

// ─── Core Validator ───────────────────────────────────────────────────────────

/**
 * Validate an ApiDefinition object.
 *
 * @param {import('./jsonParser').ApiDefinition} definition
 * @param {object}  [opts]
 * @param {string}  [opts.idField='id']    — name of the primary key field
 * @param {boolean} [opts.strict=false]    — treat warnings as errors
 * @returns {ValidationResult}
 */
function validateDefinition(definition, opts = {}) {
  const idField = opts.idField || 'id';
  const strict  = !!opts.strict;

  /** @type {ValidationIssue[]} */
  const errors   = [];
  /** @type {ValidationIssue[]} */
  const warnings = [];
  const validRoutes = [];
  let itemCount = 0;

  // ── 1. Top-level sanity ────────────────────────────────────────────────────
  if (typeof definition !== 'object' || definition === null || Array.isArray(definition)) {
    errors.push({
      level: 'error',
      code:  'INVALID_ROOT',
      message: 'ApiDefinition must be a plain object mapping routes to data arrays.',
    });
    return buildResult(errors, warnings, validRoutes, itemCount, strict);
  }

  const keys = Object.keys(definition);

  if (keys.length === 0) {
    errors.push({
      level: 'error',
      code:  'EMPTY_DEFINITION',
      message:
        'Your api.json defines no routes. Add at least one route to get started.\n' +
        '  Example: { "/users": [{ "id": 1, "name": "Alice" }] }',
    });
    return buildResult(errors, warnings, validRoutes, itemCount, strict);
  }

  // ── 2. Validate each route ─────────────────────────────────────────────────
  for (const route of keys) {
    const data = definition[route];
    let routeOk = true;

    // 2a. Route key format
    if (!route.startsWith('/')) {
      errors.push({
        level: 'error', code: 'INVALID_ROUTE_KEY', route,
        message: `Route "${route}" must start with a forward slash "/".`,
      });
      routeOk = false;
    } else if (!VALID_PATH_RE.test(route)) {
      warnings.push({
        level: 'warning', code: 'UNUSUAL_ROUTE_CHARS', route,
        message:
          `Route "${route}" contains unusual characters. ` +
          `Only URL-safe characters are recommended.`,
      });
    }

    // 2b. Reserved route conflict
    if (RESERVED_ROUTES.has(route)) {
      errors.push({
        level: 'error', code: 'RESERVED_ROUTE', route,
        message:
          `Route "${route}" is reserved for internal use by api-mock-core. ` +
          `Please choose a different name.`,
      });
      routeOk = false;
    }

    // 2c. Data must be an array
    if (!Array.isArray(data)) {
      errors.push({
        level: 'error', code: 'DATA_NOT_ARRAY', route,
        message:
          `Route "${route}" must map to an array of objects. Got: ${typeof data}.\n` +
          `  Example: "${route}": [{ "id": 1, "name": "Example" }]`,
      });
      routeOk = false;
      continue; // can't validate items if not an array
    }

    // 2d. Empty array — warning, not error
    if (data.length === 0) {
      warnings.push({
        level: 'warning', code: 'EMPTY_ARRAY', route,
        message:
          `Route "${route}" has an empty array. The GET endpoint will return [] ` +
          `until items are added via POST requests.`,
      });
    }

    // 2e. Validate each item
    const seenIds = new Map(); // id → first-seen index

    data.forEach((item, idx) => {
      // Items must be plain objects
      if (typeof item !== 'object' || item === null || Array.isArray(item)) {
        errors.push({
          level: 'error', code: 'ITEM_NOT_OBJECT', route, index: idx,
          message:
            `Route "${route}" item at index ${idx} must be a plain object. ` +
            `Got: ${Array.isArray(item) ? 'array' : typeof item}.`,
        });
        routeOk = false;
        return;
      }

      // ID field check
      if (!Object.prototype.hasOwnProperty.call(item, idField)) {
        warnings.push({
          level: 'warning', code: 'MISSING_ID', route, index: idx,
          message:
            `Route "${route}" item at index ${idx} is missing the "${idField}" field. ` +
            `GET /${route.slice(1)}/:id lookups will not work for this item until it has an id.`,
        });
      } else {
        const normalId = normalizeId(item[idField]);
        if (seenIds.has(normalId)) {
          errors.push({
            level: 'error', code: 'DUPLICATE_ID', route, index: idx,
            message:
              `Route "${route}" has duplicate ${idField} "${item[idField]}" ` +
              `at indices ${seenIds.get(normalId)} and ${idx}. IDs must be unique.`,
          });
          routeOk = false;
        } else {
          seenIds.set(normalId, idx);
        }
      }
    });

    itemCount += data.length;
    if (routeOk) validRoutes.push(route);
  }

  // ── 3. Cross-route checks ──────────────────────────────────────────────────
  // Warn about very large datasets (may cause slow startup)
  if (itemCount > 10_000) {
    warnings.push({
      level: 'warning', code: 'LARGE_DATASET',
      message:
        `Your api.json contains ${itemCount.toLocaleString()} total items. ` +
        `Very large datasets may slow down the in-memory store. ` +
        `Consider splitting into multiple files.`,
    });
  }

  return buildResult(errors, warnings, validRoutes, itemCount, strict);
}

// ─── Helper ───────────────────────────────────────────────────────────────────

function buildResult(errors, warnings, routes, itemCount, strict) {
  const effectiveErrors = strict
    ? [...errors, ...warnings.map((w) => ({ ...w, level: 'error' }))]
    : errors;

  return {
    valid:     effectiveErrors.length === 0,
    errors:    effectiveErrors.filter((i) => i.level === 'error'),
    warnings:  strict ? [] : warnings,
    routes,
    itemCount,
  };
}

/**
 * Quick boolean check — returns true only if definition is error-free.
 *
 * @param {import('./jsonParser').ApiDefinition} definition
 * @param {object} [opts]
 * @returns {boolean}
 */
function isValid(definition, opts) {
  return validateDefinition(definition, opts).valid;
}

module.exports = { validateDefinition, isValid, RESERVED_ROUTES };


