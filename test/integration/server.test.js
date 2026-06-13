'use strict';

/**
 * integration/server.test.js — End-to-end HTTP tests.
 *
 * We use supertest to spin up a real Express app (no listening port needed)
 * and test every CRUD endpoint, filter, sort, pagination, and utility route.
 */

const path      = require('path');
const request   = require('supertest');
const express   = require('express');
const { buildRouter } = require('../../src/server/router');
const { parseJsonFile } = require('../../src/parser/jsonParser');
const { buildCorsMiddleware } = require('../../src/server/middleware/cors');
const { errorHandler, notFoundHandler } = require('../../src/server/middleware/errorHandler');

const FIXTURE = path.resolve(__dirname, '../fixtures/sample.api.json');

// ─── Test App Factory ─────────────────────────────────────────────────────────

async function buildTestApp(opts = {}) {
  const definition = await parseJsonFile(FIXTURE);
  const app = express();
  app.use(express.json());
  app.use(buildCorsMiddleware(true));

  const { router } = buildRouter(definition, {
    idField:  opts.idField  || 'id',
    readOnly: opts.readOnly || false,
  });

  app.use('/', router);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

// ─── Test Suite ───────────────────────────────────────────────────────────────

describe('REST API — CRUD', () => {
  let app;
  beforeAll(async () => { app = await buildTestApp(); });

  // ── GET /users ─────────────────────────────────────────────────────────────
  describe('GET /users', () => {
    it('returns 200 with array of users', async () => {
      const res = await request(app).get('/users');
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBe(3);
    });

    it('filters by query param ?role=admin', async () => {
      const res = await request(app).get('/users?role=admin');
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0].role).toBe('admin');
    });

    it('filters by partial name ?name=ali (case-insensitive)', async () => {
      const res = await request(app).get('/users?name=ali');
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0].name).toBe('Alice Johnson');
    });

    it('supports full-text search with ?_q=', async () => {
      const res = await request(app).get('/users?_q=charlie');
      expect(res.status).toBe(200);
      expect(res.body.length).toBeGreaterThan(0);
    });

    it('sorts ascending with ?_sort=name&_order=asc', async () => {
      const res = await request(app).get('/users?_sort=name&_order=asc');
      expect(res.status).toBe(200);
      const names = res.body.map((u) => u.name);
      expect(names).toEqual([...names].sort());
    });

    it('sorts descending with ?_sort=name&_order=desc', async () => {
      const res = await request(app).get('/users?_sort=name&_order=desc');
      const names = res.body.map((u) => u.name);
      expect(names).toEqual([...names].sort().reverse());
    });

    it('paginates with ?_page=1&_limit=2', async () => {
      const res = await request(app).get('/users?_page=1&_limit=2');
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(2);
      expect(res.headers['x-total-count']).toBe('3');
      expect(res.headers['x-page']).toBe('1');
      expect(res.headers['x-limit']).toBe('2');
    });

    it('paginates page 2 correctly', async () => {
      const res = await request(app).get('/users?_page=2&_limit=2');
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1); // 3 items, page 2 of limit 2 = 1 item
    });
  });

  // ── GET /users/:id ─────────────────────────────────────────────────────────
  describe('GET /users/:id', () => {
    it('returns 200 with the specific user', async () => {
      const res = await request(app).get('/users/1');
      expect(res.status).toBe(200);
      expect(res.body.id).toBe(1);
      expect(res.body.name).toBe('Alice Johnson');
    });

    it('returns 404 for non-existent id', async () => {
      const res = await request(app).get('/users/9999');
      expect(res.status).toBe(404);
      expect(res.body.error).toBe('Not Found');
    });
  });

  // ── POST /users ────────────────────────────────────────────────────────────
  describe('POST /users', () => {
    it('creates a new user and returns 201', async () => {
      const res = await request(app)
        .post('/users')
        .send({ name: 'Dave New', email: 'dave@example.com', role: 'user' });
      expect(res.status).toBe(201);
      expect(res.body.name).toBe('Dave New');
      expect(res.body.id).toBeTruthy();
      expect(res.body.createdAt).toBeTruthy();
    });

    it('returns 400 for non-object body', async () => {
      const res = await request(app)
        .post('/users')
        .send([1, 2, 3]); // array, not object
      expect(res.status).toBe(400);
    });
  });

  // ── PUT /users/:id ─────────────────────────────────────────────────────────
  describe('PUT /users/:id', () => {
    it('replaces a user fully and returns 200', async () => {
      const res = await request(app)
        .put('/users/2')
        .send({ name: 'Bob Replaced', email: 'bob2@example.com', role: 'admin' });
      expect(res.status).toBe(200);
      expect(res.body.name).toBe('Bob Replaced');
      expect(res.body.id).toBe(2);
    });

    it('returns 404 for non-existent id', async () => {
      const res = await request(app)
        .put('/users/9999')
        .send({ name: 'Ghost' });
      expect(res.status).toBe(404);
    });
  });

  // ── PATCH /users/:id ───────────────────────────────────────────────────────
  describe('PATCH /users/:id', () => {
    it('partially updates a user', async () => {
      const res = await request(app)
        .patch('/users/3')
        .send({ active: true });
      expect(res.status).toBe(200);
      expect(res.body.active).toBe(true);
      expect(res.body.name).toBe('Charlie Brown'); // preserved
    });

    it('returns 404 for non-existent id', async () => {
      const res = await request(app)
        .patch('/users/9999')
        .send({ active: true });
      expect(res.status).toBe(404);
    });
  });

  // ── DELETE /users/:id ──────────────────────────────────────────────────────
  describe('DELETE /users/:id', () => {
    it('deletes a user and returns 200', async () => {
      // First create one to delete
      const created = await request(app)
        .post('/users')
        .send({ name: 'Delete Me', email: 'd@ex.com', role: 'user' });
      const id = created.body.id;

      const res = await request(app).delete(`/users/${id}`);
      expect(res.status).toBe(200);
      expect(res.body.message).toBe('Deleted successfully');
      expect(res.body.deleted.id).toBe(id);
    });

    it('returns 404 for non-existent id', async () => {
      const res = await request(app).delete('/users/does-not-exist');
      expect(res.status).toBe(404);
    });
  });
});

// ─── Utility Endpoints ────────────────────────────────────────────────────────

describe('Utility endpoints', () => {
  let app;
  beforeAll(async () => { app = await buildTestApp(); });

  it('GET /__routes returns route list', async () => {
    const res = await request(app).get('/__routes');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.routes)).toBe(true);
    expect(res.body.server).toBe('api-mock-core');
    expect(res.body.total).toBeGreaterThan(0);
  });

  it('GET /__health returns status ok', async () => {
    const res = await request(app).get('/__health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(typeof res.body.uptime).toBe('number');
  });

  it('GET /__version returns version info', async () => {
    const res = await request(app).get('/__version');
    expect(res.status).toBe(200);
    expect(res.body.server).toBe('api-mock-core');
    expect(res.body.version).toBeTruthy();
  });

  it('GET /nonexistent returns 404', async () => {
    const res = await request(app).get('/this-route-does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.hint).toContain('/__routes');
  });
});

// ─── Read-Only Mode ───────────────────────────────────────────────────────────

describe('Read-only mode', () => {
  let app;
  beforeAll(async () => { app = await buildTestApp({ readOnly: true }); });

  it('GET still works', async () => {
    const res = await request(app).get('/users');
    expect(res.status).toBe(200);
  });

  it('POST returns 405', async () => {
    const res = await request(app).post('/users').send({ name: 'X' });
    expect(res.status).toBe(405);
  });

  it('DELETE returns 405', async () => {
    const res = await request(app).delete('/users/1');
    expect(res.status).toBe(405);
  });
});

// ─── CORS Headers ─────────────────────────────────────────────────────────────

describe('CORS headers', () => {
  let app;
  beforeAll(async () => { app = await buildTestApp(); });

  it('includes Access-Control-Allow-Origin: *', async () => {
    const res = await request(app).get('/users');
    expect(res.headers['access-control-allow-origin']).toBe('*');
  });
});


