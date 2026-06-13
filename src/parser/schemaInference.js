'use strict';

/**
 * schemaInference.js — Automatically infer the shape (schema) of each resource.
 *
 * Purpose: understand the fields, types, and cardinality of items stored in a
 * route so that the server can:
 *   - Auto-generate better 404 error messages ("unknown field: colour — did you mean color?")
 *   - Display a rich route table in the terminal on startup
 *   - (Pro) Validate POST/PUT/PATCH request bodies against the inferred schema
 *
 * This is pure — no I/O, no side effects.
 */

// ─── Type Detection ───────────────────────────────────────────────────────────

/**
 * Detect the JSON type of a value.
 *
 * @param {*} value
 * @returns {'string'|'number'|'boolean'|'null'|'array'|'object'|'date'}
 */
function detectType(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (value instanceof Date) return 'date';
  if (typeof value === 'string') {
    // Detect ISO 8601 date strings
    if (/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2})?/.test(value)) return 'date';
    return 'string';
  }
  return typeof value; // 'number', 'boolean', 'object'
}

/**
 * Merge two type strings into a union or 'mixed'.
 *
 * @param {string} typeA
 * @param {string} typeB
 * @returns {string}
 */
function mergeTypes(typeA, typeB) {
  if (typeA === typeB) return typeA;
  if (!typeA) return typeB;
  // null + anything → nullable<type>
  if (typeA === 'null') return `${typeB}|null`;
  if (typeB === 'null') return `${typeA}|null`;
  return 'mixed';
}

// ─── Field Descriptor ─────────────────────────────────────────────────────────

/**
 * @typedef {object} FieldDescriptor
 * @property {string}   name       — field name
 * @property {string}   type       — inferred type string
 * @property {boolean}  required   — true if present in every item
 * @property {boolean}  nullable   — true if any item has null for this field
 * @property {number}   count      — how many items have this field
 * @property {*}        example    — a non-null example value (if any)
 */

/**
 * @typedef {Object.<string, FieldDescriptor>} RouteSchema
 */

// ─── Schema Inference ─────────────────────────────────────────────────────────

/**
 * Infer the schema of a single route's data array.
 *
 * @param {object[]} items
 * @param {string}   [idField='id']
 * @returns {RouteSchema}
 */
function inferRouteSchema(items, idField = 'id') {
  if (!Array.isArray(items) || items.length === 0) return {};

  /** @type {Object.<string, { types: string[], count: number, examples: any[] }>} */
  const fieldStats = {};

  for (const item of items) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) continue;

    for (const [key, value] of Object.entries(item)) {
      if (!fieldStats[key]) {
        fieldStats[key] = { types: [], count: 0, examples: [] };
      }
      const stat = fieldStats[key];
      const t = detectType(value);
      stat.types.push(t);
      stat.count += 1;
      if (value !== null && value !== undefined && stat.examples.length < 3) {
        stat.examples.push(value);
      }
    }
  }

  const total = items.length;
  const schema = {};

  for (const [field, stat] of Object.entries(fieldStats)) {
    // Compute the dominant type via merge
    let resolvedType = stat.types.reduce((acc, t) => mergeTypes(acc, t), '');

    const nullable = stat.types.includes('null');
    const required = stat.count === total;
    const example  = stat.examples[0] !== undefined ? stat.examples[0] : null;

    schema[field] = {
      name:     field,
      type:     resolvedType,
      required,
      nullable,
      count:    stat.count,
      example,
      isId:     field === idField,
    };
  }

  return schema;
}

/**
 * Infer schemas for every route in an ApiDefinition.
 *
 * @param {import('./jsonParser').ApiDefinition} definition
 * @param {string} [idField='id']
 * @returns {Object.<string, RouteSchema>}
 */
function inferAllSchemas(definition, idField = 'id') {
  const result = {};
  for (const [route, items] of Object.entries(definition)) {
    result[route] = inferRouteSchema(items, idField);
  }
  return result;
}

/**
 * Produce a concise human-readable summary of a RouteSchema.
 * Used in the terminal route table.
 *
 * @param {RouteSchema} schema
 * @returns {string}   e.g. "id:number, name:string, email:string|null, createdAt:date"
 */
function schemaToString(schema) {
  return Object.values(schema)
    .map(({ name, type, required }) => {
      const suffix = required ? '' : '?';
      return `${name}${suffix}:${type}`;
    })
    .join(', ');
}

/**
 * Check if a body object is broadly compatible with a RouteSchema.
 * Returns an array of issue strings (empty = compatible).
 * Used for request-body validation warnings in Pro mode.
 *
 * @param {object}       body
 * @param {RouteSchema}  schema
 * @returns {string[]}
 */
function checkBodyAgainstSchema(body, schema) {
  const issues = [];
  if (typeof body !== 'object' || body === null) {
    issues.push('Request body must be a JSON object.');
    return issues;
  }

  // Warn about unknown fields (possible typos)
  const knownFields = new Set(Object.keys(schema));
  for (const key of Object.keys(body)) {
    if (!knownFields.has(key)) {
      // Simple Levenshtein-distance check for "did you mean X?"
      const closest = findClosest(key, [...knownFields]);
      const hint = closest ? ` Did you mean "${closest}"?` : '';
      issues.push(`Unknown field "${key}".${hint}`);
    }
  }

  return issues;
}

/**
 * Find the closest string to `target` in `candidates` by edit distance.
 * Returns null if no candidate is within distance 3.
 *
 * @param {string}   target
 * @param {string[]} candidates
 * @returns {string|null}
 */
function findClosest(target, candidates) {
  let best = null;
  let bestDist = Infinity;
  for (const c of candidates) {
    const d = levenshtein(target.toLowerCase(), c.toLowerCase());
    if (d < bestDist && d <= 3) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

/**
 * Classic iterative Levenshtein distance.
 *
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function levenshtein(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
  );
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

module.exports = {
  detectType,
  inferRouteSchema,
  inferAllSchemas,
  schemaToString,
  checkBodyAgainstSchema,
  findClosest,
  levenshtein,
};


