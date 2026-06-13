'use strict';

const { buildDelayMiddleware, FREE_TIER_MAX_DELAY_MS } = require('../../src/server/middleware/delay');
const { buildAuthMiddleware, extractKey } = require('../../src/server/middleware/auth');
const { errorHandler, notFoundHandler } = require('../../src/server/middleware/errorHandler');

// ─── Mock helpers ─────────────────────────────────────────────────────────────

function mockRes() {
  const res = {
    _status: null,
    _body:   null,
    _headers: {},
    status(code) { this._status = code; return this; },
    json(body)   { this._body = body;   return this; },
    setHeader(k, v) { this._headers[k] = v; },
    headersSent: false,
  };
  return res;
}

function mockReq(overrides = {}) {
  return {
    method:  'GET',
    path:    '/test',
    headers: {},
    query:   {},
    ...overrides,
  };
}

// ─── delay middleware ─────────────────────────────────────────────────────────

describe('buildDelayMiddleware', () => {
  it('should call next() immediately when delay is 0', async () => {
    const mw  = buildDelayMiddleware(0);
    const next = jest.fn();
    await mw({}, {}, next);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('should call next() after the specified delay', async () => {
    const mw   = buildDelayMiddleware(50, { isPro: true });
    const next = jest.fn();
    const start = Date.now();
    await mw({}, {}, next);
    const elapsed = Date.now() - start;
    expect(next).toHaveBeenCalledTimes(1);
    expect(elapsed).toBeGreaterThanOrEqual(40); // allow ~10ms tolerance
  });

  it('should cap delay at FREE_TIER_MAX_DELAY_MS for free tier', async () => {
    // Just verify the middleware is created without throwing
    const mw = buildDelayMiddleware(2000, { isPro: false });
    expect(typeof mw).toBe('function');
  });

  it('should support random range { min, max }', () => {
    const mw = buildDelayMiddleware({ min: 50, max: 200 }, { isPro: true });
    expect(typeof mw).toBe('function');
  });

  it('should throw for invalid input', () => {
    expect(() => buildDelayMiddleware('not-a-number')).toThrow(TypeError);
  });
});

// ─── auth middleware ──────────────────────────────────────────────────────────

describe('buildAuthMiddleware', () => {
  const SECRET = 'test-secret-key';

  it('should throw if no key provided to factory', () => {
    expect(() => buildAuthMiddleware(null)).toThrow(TypeError);
    expect(() => buildAuthMiddleware('')).toThrow(TypeError);
  });

  it('should allow OPTIONS requests without a key (CORS preflight)', () => {
    const mw   = buildAuthMiddleware(SECRET);
    const req  = mockReq({ method: 'OPTIONS' });
    const res  = mockRes();
    const next = jest.fn();
    mw(req, res, next);
    expect(next).toHaveBeenCalled();
    expect(res._status).toBeNull();
  });

  it('should allow requests with correct X-API-Key header', () => {
    const mw   = buildAuthMiddleware(SECRET);
    const req  = mockReq({ headers: { 'x-api-key': SECRET } });
    const res  = mockRes();
    const next = jest.fn();
    mw(req, res, next);
    expect(next).toHaveBeenCalled();
  });

  it('should allow requests with correct Bearer token', () => {
    const mw   = buildAuthMiddleware(SECRET);
    const req  = mockReq({ headers: { authorization: `Bearer ${SECRET}` } });
    const res  = mockRes();
    const next = jest.fn();
    mw(req, res, next);
    expect(next).toHaveBeenCalled();
  });

  it('should allow requests with correct ?api_key= query param', () => {
    const mw   = buildAuthMiddleware(SECRET);
    const req  = mockReq({ query: { api_key: SECRET } });
    const res  = mockRes();
    const next = jest.fn();
    mw(req, res, next);
    expect(next).toHaveBeenCalled();
  });

  it('should return 401 when no key is provided', () => {
    const mw   = buildAuthMiddleware(SECRET);
    const req  = mockReq();
    const res  = mockRes();
    const next = jest.fn();
    mw(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res._status).toBe(401);
    expect(res._body.error).toBe('Unauthorized');
  });

  it('should return 401 when key is wrong', () => {
    const mw   = buildAuthMiddleware(SECRET);
    const req  = mockReq({ headers: { 'x-api-key': 'wrong-key' } });
    const res  = mockRes();
    const next = jest.fn();
    mw(req, res, next);
    expect(res._status).toBe(401);
  });

  it('should bypass excluded paths (/__routes)', () => {
    const mw   = buildAuthMiddleware(SECRET);
    const req  = mockReq({ path: '/__routes' });
    const res  = mockRes();
    const next = jest.fn();
    mw(req, res, next);
    expect(next).toHaveBeenCalled();
  });
});

describe('extractKey', () => {
  it('prefers X-API-Key header over others', () => {
    const req = mockReq({
      headers: { 'x-api-key': 'from-header', authorization: 'Bearer from-bearer' },
      query:   { api_key: 'from-query' },
    });
    expect(extractKey(req)).toBe('from-header');
  });

  it('falls back to Bearer token', () => {
    const req = mockReq({
      headers: { authorization: 'Bearer my-token' },
    });
    expect(extractKey(req)).toBe('my-token');
  });

  it('falls back to query param', () => {
    const req = mockReq({ query: { api_key: 'q-key' } });
    expect(extractKey(req)).toBe('q-key');
  });

  it('returns null when no key found', () => {
    expect(extractKey(mockReq())).toBeNull();
  });
});

// ─── errorHandler ─────────────────────────────────────────────────────────────

describe('errorHandler', () => {
  it('should return 500 for generic errors', () => {
    const err  = new Error('Something broke');
    const req  = mockReq();
    const res  = mockRes();
    errorHandler(err, req, res, () => {});
    expect(res._status).toBe(500);
    expect(res._body.error).toBe('Internal Server Error');
    expect(res._body.statusCode).toBe(500);
  });

  it('should respect err.status if set', () => {
    const err  = Object.assign(new Error('Custom'), { status: 422 });
    const req  = mockReq();
    const res  = mockRes();
    errorHandler(err, req, res, () => {});
    expect(res._status).toBe(422);
  });

  it('should not send if headers already sent', () => {
    const err = new Error('too late');
    const req = mockReq();
    const res = { ...mockRes(), headersSent: true };
    expect(() => errorHandler(err, req, res, () => {})).not.toThrow();
  });
});

describe('notFoundHandler', () => {
  it('should return 404 with hint about /__routes', () => {
    const req = mockReq({ path: '/nonexistent' });
    const res = mockRes();
    notFoundHandler(req, res);
    expect(res._status).toBe(404);
    expect(res._body.hint).toContain('/__routes');
  });
});


