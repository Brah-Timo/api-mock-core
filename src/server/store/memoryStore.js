'use strict';

/**
 * memoryStore.js — In-memory database for a single REST resource.
 *
 * Each route gets its own MemoryStore instance.
 * The store holds an array of objects and exposes classic CRUD operations:
 *   getAll, getById, add, update (full replace), patch (partial), delete
 *
 * Data persists only as long as the process is running.
 * Restarting the server resets all stores to the initial data from api.json.
 *
 * Thread safety: Node.js is single-threaded — no locking needed.
 */

const { deepClone, generateId, normalizeId, shallowMerge, nowISO } = require('../../utils/helpers');

class MemoryStore {
  /**
   * @param {object[]} initialData — array of objects from api.json (will be deep-cloned)
   * @param {object}   [opts]
   * @param {string}   [opts.idField='id'] — name of the primary key field
   */
  constructor(initialData = [], opts = {}) {
    this.idField    = opts.idField || 'id';
    this._initial   = deepClone(Array.isArray(initialData) ? initialData : [initialData]);
    this._data      = deepClone(this._initial);  // working copy
    this._listeners = [];                        // change event subscribers
  }

  // ─── Read Operations ────────────────────────────────────────────────────────

  /**
   * Return all items. Returns a fresh shallow copy of the internal array
   * so callers cannot mutate store state directly.
   *
   * @returns {object[]}
   */
  getAll() {
    return this._data.map((item) => ({ ...item }));
  }

  /**
   * Return the item whose `idField` equals `id` (string comparison).
   * Returns null if not found.
   *
   * @param {string|number} id
   * @returns {object|null}
   */
  getById(id) {
    const item = this._data.find(
      (i) => normalizeId(i[this.idField]) === normalizeId(id)
    );
    return item ? { ...item } : null;
  }

  /**
   * Return the internal index for a given id.
   *
   * @param {string|number} id
   * @returns {number} index or -1
   */
  _indexById(id) {
    return this._data.findIndex(
      (i) => normalizeId(i[this.idField]) === normalizeId(id)
    );
  }

  // ─── Write Operations ───────────────────────────────────────────────────────

  /**
   * Add a new item to the store.
   * If the item lacks an id, one is generated automatically (UUID v4).
   *
   * @param {object} item
   * @returns {object} the stored item (with id and timestamps added)
   */
  add(item) {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) {
      throw new TypeError('MemoryStore.add: item must be a plain object.');
    }

    const newItem = {
      [this.idField]: item[this.idField] !== undefined
        ? item[this.idField]
        : generateId(),
      ...item,
      createdAt: nowISO(),
      updatedAt: nowISO(),
    };

    this._data.push(newItem);
    this._emit('add', newItem);
    return { ...newItem };
  }

  /**
   * Fully replace an item by id (PUT semantics).
   * The id field is preserved from the URL param, not the body.
   * Returns the updated item, or null if not found.
   *
   * @param {string|number} id
   * @param {object}        body
   * @returns {object|null}
   */
  update(id, body) {
    const idx = this._indexById(id);
    if (idx === -1) return null;

    const updated = {
      ...body,
      [this.idField]: this._data[idx][this.idField], // preserve original id
      createdAt: this._data[idx].createdAt || nowISO(),
      updatedAt: nowISO(),
    };

    this._data[idx] = updated;
    this._emit('update', updated);
    return { ...updated };
  }

  /**
   * Partially update an item by id (PATCH semantics).
   * Only provided fields are overwritten; other fields are preserved.
   * Returns the patched item, or null if not found.
   *
   * @param {string|number} id
   * @param {object}        patch
   * @returns {object|null}
   */
  patch(id, patchData) {
    const idx = this._indexById(id);
    if (idx === -1) return null;

    const patched = shallowMerge(this._data[idx], {
      ...patchData,
      [this.idField]: this._data[idx][this.idField], // id is immutable
      updatedAt: nowISO(),
    });

    this._data[idx] = patched;
    this._emit('patch', patched);
    return { ...patched };
  }

  /**
   * Remove an item by id.
   * Returns the deleted item, or null if not found.
   *
   * @param {string|number} id
   * @returns {object|null}
   */
  delete(id) {
    const idx = this._indexById(id);
    if (idx === -1) return null;

    const [deleted] = this._data.splice(idx, 1);
    this._emit('delete', deleted);
    return { ...deleted };
  }

  // ─── Bulk Operations ────────────────────────────────────────────────────────

  /**
   * Replace the entire dataset in one operation (used by hot-reload).
   *
   * @param {object[]} newData
   */
  reset(newData) {
    this._data = deepClone(Array.isArray(newData) ? newData : [newData]);
    this._emit('reset', this._data);
  }

  /**
   * Restore the store to the original data loaded at construction time.
   */
  restore() {
    this._data = deepClone(this._initial);
    this._emit('restore', this._data);
  }

  /**
   * Return the count of stored items.
   *
   * @returns {number}
   */
  count() {
    return this._data.length;
  }

  // ─── Filtering Helpers (used by router for query params) ────────────────────

  /**
   * Filter items by a map of { field: value } predicates.
   * Case-insensitive substring match for strings; strict equality for others.
   *
   * @param {object} filters  e.g. { name: 'alice', role: 'admin' }
   * @returns {object[]}
   */
  filter(filters) {
    return this._data.filter((item) =>
      Object.entries(filters).every(([key, val]) => {
        if (!(key in item)) return false;
        if (typeof item[key] === 'string') {
          return item[key].toLowerCase().includes(String(val).toLowerCase());
        }
        return String(item[key]) === String(val);
      })
    ).map((i) => ({ ...i }));
  }

  // ─── Change Events (lightweight pub/sub) ─────────────────────────────────────

  /**
   * Subscribe to store change events.
   *
   * @param {Function} listener  — called with (event: string, data: any)
   * @returns {Function} unsubscribe function
   */
  onChange(listener) {
    this._listeners.push(listener);
    return () => {
      this._listeners = this._listeners.filter((l) => l !== listener);
    };
  }

  _emit(event, data) {
    this._listeners.forEach((fn) => {
      try { fn(event, data); } catch (_) { /* ignore listener errors */ }
    });
  }

  // ─── Serialization ──────────────────────────────────────────────────────────

  /**
   * Serialize current store state to a JSON string.
   * Useful for debugging or snapshot testing.
   *
   * @returns {string}
   */
  toJSON() {
    return JSON.stringify(this._data, null, 2);
  }
}

module.exports = { MemoryStore };


