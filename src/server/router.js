'use strict';

/**
 * router.js — Dynamic REST router builder.
 *
 * Converts an ApiDefinition into a fully functional Express router with
 * complete CRUD support for every defined route:
 *
 *   GET    /{route}        → list all (with filter, sort, paginate)
 *   GET    /{route}/:id    → get one by id
 *   POST   /{route}        → create new item
 *   PUT    /{route}/:id    → full replace
 *   PATCH  /{route}/:id    → partial update
 *   DELETE /{route}/:id    → delete one
 *
 * Also registers internal utility endpoints:
 *   GET /__routes    → list all registered endpoints
 *   GET /__health    → server health check
 *   GET /__version   → version info
 *
 * All routes are built at startup from a pre-parsed ApiDefinition.
 * Hot-reload (--watch) calls buildRouter() again and swaps the router
 * into the Express app without restarting the process.
 */

const express = require('express');
const { MemoryStore }        = require('./store/memoryStore');
const { inferRouteSchema, schemaToString } = require('../parser/schemaInference');
const { generateId, paginate, sortBy, nowISO } = require('../utils/helpers');
const { version }            = require('../../package.json');

// ─── Constants ────────────────────────────────────────────────────────────────

/** Query params reserved for list-control — not treated as filter fields */
const RESERVED_QUERY_PARAMS = new Set([
  '_page', '_limit', '_sort', '_order', '_q',
]);

// ─── Router Builder ───────────────────────────────────────────────────────────

/**
 * Build a fresh Express Router from an ApiDefinition.
 *
 * @param {import('../parser/jsonParser').ApiDefinition} definition
 * @param {object}  [opts]
 * @param {string}  [opts.idField='id']    — primary key field name
 * @param {boolean} [opts.readOnly=false]  — disable write operations
 * @param {number|null} [opts.statusCode]  — override all response status codes
 * @param {boolean} [opts.isPro=false]     — enable Pro-only behaviours
 * @returns {{ router: express.Router, stores: Object.<string, MemoryStore> }}
 */
function buildRouter(definition, opts = {}) {
  const idField   = opts.idField   || 'id';
  const readOnly  = !!opts.readOnly;
  const overrideStatus = opts.statusCode || null;
  const router    = express.Router();

  /** @type {Object.<string, MemoryStore>} */
  const stores  = {};
  /** @type {Object.<string, ReturnType<inferRouteSchema>>} */
  const schemas = {};

  // ─── Register each resource route ────────────────────────────────────────

  for (const [route, data] of Object.entries(definition)) {
    stores[route]  = new MemoryStore(data, { idField });
    schemas[route] = inferRouteSchema(data, idField);

    // ── GET /{route} — List all ────────────────────────────────────────────
    router.get(route, (req, res) => {
      let items = stores[route].getAll();

      // ── Full-text search: ?_q=searchTerm ──────────────────────────────
      if (req.query._q) {
        const q = String(req.query._q).toLowerCase();
        items = items.filter((item) =>
          Object.values(item).some((v) =>
            String(v).toLowerCase().includes(q)
          )
        );
      }

      // ── Field filters: ?name=Alice&role=admin ─────────────────────────
      const filterEntries = Object.entries(req.query).filter(
        ([k]) => !RESERVED_QUERY_PARAMS.has(k)
      );
      if (filterEntries.length > 0) {
        const filterMap = Object.fromEntries(filterEntries);
        items = items.filter((item) =>
          Object.entries(filterMap).every(([key, val]) => {
            if (!(key in item)) return false;
            if (typeof item[key] === 'string') {
              return item[key].toLowerCase().includes(String(val).toLowerCase());
            }
            return String(item[key]) === String(val);
          })
        );
      }

      // ── Sorting: ?_sort=name&_order=asc ───────────────────────────────
      if (req.query._sort) {
        items = sortBy(items, req.query._sort, req.query._order || 'asc');
      }

      // ── Pagination: ?_page=1&_limit=10 ────────────────────────────────
      if (req.query._page || req.query._limit) {
        const page  = parseInt(req.query._page  || '1',  10);
        const limit = parseInt(req.query._limit || '10', 10);
        const paged = paginate(items, page, limit);

        res.setHeader('X-Total-Count', paged.total);
        res.setHeader('X-Page',        paged.page);
        res.setHeader('X-Limit',       limit);
        res.setHeader('X-Total-Pages', paged.totalPages);
        res.setHeader('Access-Control-Expose-Headers',
          'X-Total-Count, X-Page, X-Limit, X-Total-Pages');

        return sendJson(res, paged.items, 200, overrideStatus);
      }

      sendJson(res, items, 200, overrideStatus);
    });

    // ── GET /{route}/:id — Get one ─────────────────────────────────────────
    router.get(`${route}/:id`, (req, res) => {
      const item = stores[route].getById(req.params.id);
      if (!item) {
        return sendJson(
          res,
          notFoundBody(route, req.params.id, idField),
          404,
          overrideStatus
        );
      }
      sendJson(res, item, 200, overrideStatus);
    });

    if (!readOnly) {
      // ── POST /{route} — Create ───────────────────────────────────────────
      router.post(route, (req, res) => {
        const body = req.body;
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          return sendJson(
            res,
            {
              error:      'Bad Request',
              message:    'Request body must be a JSON object.',
              statusCode: 400,
            },
            400,
            overrideStatus
          );
        }
        const newItem = stores[route].add(body);
        sendJson(res, newItem, 201, overrideStatus);
      });

      // ── PUT /{route}/:id — Full Replace ──────────────────────────────────
      router.put(`${route}/:id`, (req, res) => {
        const body = req.body;
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          return sendJson(
            res,
            { error: 'Bad Request', message: 'Request body must be a JSON object.', statusCode: 400 },
            400,
            overrideStatus
          );
        }
        const updated = stores[route].update(req.params.id, body);
        if (!updated) {
          return sendJson(
            res,
            notFoundBody(route, req.params.id, idField),
            404,
            overrideStatus
          );
        }
        sendJson(res, updated, 200, overrideStatus);
      });

      // ── PATCH /{route}/:id — Partial Update ──────────────────────────────
      router.patch(`${route}/:id`, (req, res) => {
        const body = req.body;
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          return sendJson(
            res,
            { error: 'Bad Request', message: 'Request body must be a JSON object.', statusCode: 400 },
            400,
            overrideStatus
          );
        }
        const patched = stores[route].patch(req.params.id, body);
        if (!patched) {
          return sendJson(
            res,
            notFoundBody(route, req.params.id, idField),
            404,
            overrideStatus
          );
        }
        sendJson(res, patched, 200, overrideStatus);
      });

      // ── DELETE /{route}/:id — Delete ─────────────────────────────────────
      router.delete(`${route}/:id`, (req, res) => {
        const deleted = stores[route].delete(req.params.id);
        if (!deleted) {
          return sendJson(
            res,
            notFoundBody(route, req.params.id, idField),
            404,
            overrideStatus
          );
        }
        sendJson(
          res,
          { message: 'Deleted successfully', deleted, timestamp: nowISO() },
          200,
          overrideStatus
        );
      });
    } else {
      // In read-only mode: return 405 for write methods
      const WRITE_METHODS = ['post', 'put', 'patch', 'delete'];
      WRITE_METHODS.forEach((method) => {
        const paths = method === 'post' ? [route] : [`${route}/:id`];
        paths.forEach((p) => {
          router[method](p, (_req, res) => {
            res.setHeader('Allow', 'GET, HEAD, OPTIONS');
            sendJson(
              res,
              {
                error:      'Method Not Allowed',
                message:    'This mock server is running in read-only mode.',
                statusCode: 405,
              },
              405,
              null
            );
          });
        });
      });
    }
  }

  // ─── Internal Utility Routes ──────────────────────────────────────────────

  // GET /__routes — enumerate all mock routes
  router.get('/__routes', (_req, res) => {
    const routes = Object.keys(definition).map((route) => ({
      path:        route,
      count:       stores[route] ? stores[route].count() : 0,
      schema:      schemaToString(schemas[route] || {}),
      endpoints: [
        { method: 'GET',    url: route },
        { method: 'GET',    url: `${route}/:id` },
        ...(readOnly ? [] : [
          { method: 'POST',   url: route },
          { method: 'PUT',    url: `${route}/:id` },
          { method: 'PATCH',  url: `${route}/:id` },
          { method: 'DELETE', url: `${route}/:id` },
        ]),
      ],
    }));

    res.json({
      server:    'api-mock-core',
      version,
      readOnly,
      idField,
      timestamp: nowISO(),
      total:     routes.length,
      routes,
    });
  });

  // GET /__health — liveness probe
  router.get('/__health', (_req, res) => {
    res.json({
      status:    'ok',
      timestamp: nowISO(),
      uptime:    Math.round(process.uptime()),
      memory:    process.memoryUsage(),
    });
  });

  // GET /__version — version info
  router.get('/__version', (_req, res) => {
    res.json({ server: 'api-mock-core', version, node: process.version });
  });

  return { router, stores };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Send a JSON response, optionally overriding the status code.
 *
 * @param {import('express').Response} res
 * @param {*}       body
 * @param {number}  defaultStatus
 * @param {number|null} overrideStatus
 */
function sendJson(res, body, defaultStatus, overrideStatus) {
  res.status(overrideStatus || defaultStatus).json(body);
}

/**
 * Build a standard 404 error body for a missing resource.
 *
 * @param {string}       route
 * @param {string}       id
 * @param {string}       idField
 * @returns {object}
 */
function notFoundBody(route, id, idField) {
  return {
    error:      'Not Found',
    message:    `No item with ${idField} "${id}" exists in ${route}.`,
    statusCode: 404,
    route,
    [idField]:  id,
    timestamp:  nowISO(),
  };
}

module.exports = { buildRouter };


