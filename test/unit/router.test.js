'use strict';

const { MemoryStore } = require('../../src/server/store/memoryStore');
const { buildRouter }  = require('../../src/server/router');

// ─── MemoryStore ──────────────────────────────────────────────────────────────

describe('MemoryStore', () => {
  const initial = [
    { id: 1, name: 'Alice', role: 'admin' },
    { id: 2, name: 'Bob',   role: 'user' },
    { id: 3, name: 'Carol', role: 'user' },
  ];

  let store;
  beforeEach(() => {
    store = new MemoryStore(initial, { idField: 'id' });
  });

  // ── getAll ─────────────────────────────────────────────────────────────────
  describe('getAll', () => {
    it('returns all items', () => {
      expect(store.getAll()).toHaveLength(3);
    });

    it('returns a copy (mutations do not affect store)', () => {
      const items = store.getAll();
      items[0].name = 'MUTATED';
      expect(store.getAll()[0].name).toBe('Alice');
    });
  });

  // ── getById ────────────────────────────────────────────────────────────────
  describe('getById', () => {
    it('returns item by numeric id', () => {
      expect(store.getById(1).name).toBe('Alice');
    });

    it('returns item when id is passed as string', () => {
      expect(store.getById('2').name).toBe('Bob');
    });

    it('returns null for non-existent id', () => {
      expect(store.getById(999)).toBeNull();
    });
  });

  // ── add ────────────────────────────────────────────────────────────────────
  describe('add', () => {
    it('adds a new item with provided id', () => {
      const item = store.add({ id: 4, name: 'Dave', role: 'mod' });
      expect(item.id).toBe(4);
      expect(store.count()).toBe(4);
    });

    it('auto-generates an id if none provided', () => {
      const item = store.add({ name: 'Eve', role: 'user' });
      expect(item.id).toBeTruthy();
      expect(typeof item.id).toBe('string'); // UUID
    });

    it('adds createdAt and updatedAt timestamps', () => {
      const item = store.add({ name: 'Frank', role: 'user' });
      expect(item.createdAt).toBeTruthy();
      expect(item.updatedAt).toBeTruthy();
    });

    it('throws if item is not a plain object', () => {
      expect(() => store.add('not-an-object')).toThrow(TypeError);
      expect(() => store.add(null)).toThrow(TypeError);
      expect(() => store.add([1, 2])).toThrow(TypeError);
    });
  });

  // ── update ─────────────────────────────────────────────────────────────────
  describe('update', () => {
    it('fully replaces item fields', () => {
      const updated = store.update(1, { name: 'Alice Updated', role: 'superadmin', extra: 'x' });
      expect(updated.name).toBe('Alice Updated');
      expect(updated.extra).toBe('x');
      expect(updated.id).toBe(1); // id preserved
    });

    it('returns null for non-existent id', () => {
      expect(store.update(999, { name: 'Ghost' })).toBeNull();
    });

    it('preserves the id from the existing record', () => {
      const updated = store.update(2, { id: 9999, name: 'Bob Renamed' });
      expect(updated.id).toBe(2); // original id, not 9999
    });
  });

  // ── patch ──────────────────────────────────────────────────────────────────
  describe('patch', () => {
    it('only updates provided fields', () => {
      const patched = store.patch(1, { role: 'moderator' });
      expect(patched.role).toBe('moderator');
      expect(patched.name).toBe('Alice'); // preserved
    });

    it('returns null for non-existent id', () => {
      expect(store.patch(999, { name: 'Ghost' })).toBeNull();
    });
  });

  // ── delete ─────────────────────────────────────────────────────────────────
  describe('delete', () => {
    it('removes item and returns it', () => {
      const deleted = store.delete(2);
      expect(deleted.name).toBe('Bob');
      expect(store.count()).toBe(2);
      expect(store.getById(2)).toBeNull();
    });

    it('returns null for non-existent id', () => {
      expect(store.delete(999)).toBeNull();
    });
  });

  // ── filter ─────────────────────────────────────────────────────────────────
  describe('filter', () => {
    it('filters by exact match for non-strings', () => {
      const results = store.filter({ role: 'admin' });
      expect(results).toHaveLength(1);
      expect(results[0].name).toBe('Alice');
    });

    it('filters by substring for strings', () => {
      const results = store.filter({ name: 'ob' }); // "Bob" contains "ob"
      expect(results).toHaveLength(1);
      expect(results[0].name).toBe('Bob');
    });

    it('returns empty array if no matches', () => {
      expect(store.filter({ role: 'supervillain' })).toHaveLength(0);
    });
  });

  // ── reset / restore ────────────────────────────────────────────────────────
  describe('reset and restore', () => {
    it('reset replaces data', () => {
      store.reset([{ id: 99, name: 'Neo' }]);
      expect(store.count()).toBe(1);
      expect(store.getById(99).name).toBe('Neo');
    });

    it('restore returns to initial data', () => {
      store.add({ name: 'Extra' });
      store.restore();
      expect(store.count()).toBe(3);
    });
  });

  // ── onChange ───────────────────────────────────────────────────────────────
  describe('onChange', () => {
    it('fires on add', () => {
      const fn = jest.fn();
      store.onChange(fn);
      store.add({ name: 'Listener Test' });
      expect(fn).toHaveBeenCalledWith('add', expect.objectContaining({ name: 'Listener Test' }));
    });

    it('returns unsubscribe function', () => {
      const fn  = jest.fn();
      const off = store.onChange(fn);
      off();
      store.add({ name: 'After unsub' });
      expect(fn).not.toHaveBeenCalled();
    });
  });
});

// ─── buildRouter ─────────────────────────────────────────────────────────────

describe('buildRouter', () => {
  it('returns a router and a stores map', () => {
    const { router, stores } = buildRouter({ '/items': [{ id: 1, name: 'A' }] });
    expect(router).toBeDefined();
    expect(stores['/items']).toBeInstanceOf(MemoryStore);
  });

  it('creates a store for each route', () => {
    const { stores } = buildRouter({
      '/cats': [{ id: 1, name: 'Felix' }],
      '/dogs': [{ id: 1, name: 'Rex' }],
    });
    expect(Object.keys(stores)).toHaveLength(2);
  });
});


