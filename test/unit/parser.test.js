'use strict';

const path = require('path');
const { parseJsonFile, parseJsonFileSync } = require('../../src/parser/jsonParser');
const { validateDefinition } = require('../../src/parser/validator');
const { inferRouteSchema, schemaToString, levenshtein } = require('../../src/parser/schemaInference');

const FIXTURE = path.resolve(__dirname, '../fixtures/sample.api.json');

// ─── jsonParser ───────────────────────────────────────────────────────────────

describe('jsonParser', () => {
  describe('parseJsonFile', () => {
    it('should parse the fixture file successfully', async () => {
      const def = await parseJsonFile(FIXTURE);
      expect(typeof def).toBe('object');
      expect(Object.keys(def).length).toBeGreaterThan(0);
    });

    it('should normalise route paths to start with /', async () => {
      const def = await parseJsonFile(FIXTURE);
      for (const key of Object.keys(def)) {
        expect(key.startsWith('/')).toBe(true);
      }
    });

    it('should coerce array values correctly', async () => {
      const def = await parseJsonFile(FIXTURE);
      expect(Array.isArray(def['/users'])).toBe(true);
      expect(def['/users'].length).toBe(3);
    });

    it('should throw a descriptive error for a missing file', async () => {
      await expect(parseJsonFile('/nonexistent/path/api.json'))
        .rejects.toThrow('File not found');
    });

    it('should throw a descriptive error for invalid JSON', async () => {
      const tmp = require('os').tmpdir();
      const bad = path.join(tmp, 'bad.api.json');
      require('fs').writeFileSync(bad, '{ "broken": [');
      await expect(parseJsonFile(bad)).rejects.toThrow(/JSON syntax error/);
      require('fs').unlinkSync(bad);
    });

    it('should throw when top-level value is an array', async () => {
      const tmp = require('os').tmpdir();
      const arr = path.join(tmp, 'arr.api.json');
      require('fs').writeFileSync(arr, JSON.stringify([1, 2, 3]));
      await expect(parseJsonFile(arr)).rejects.toThrow(/top-level/);
      require('fs').unlinkSync(arr);
    });
  });

  describe('parseJsonFileSync', () => {
    it('should produce the same result as async version', () => {
      const def = parseJsonFileSync(FIXTURE);
      expect(Object.keys(def)).toEqual(
        expect.arrayContaining(['/users', '/posts'])
      );
    });
  });
});

// ─── validator ────────────────────────────────────────────────────────────────

describe('validator', () => {
  let definition;
  beforeAll(async () => {
    definition = await parseJsonFile(FIXTURE);
  });

  it('should pass the sample fixture without errors', () => {
    const result = validateDefinition(definition);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('should report EMPTY_DEFINITION for an empty object', () => {
    const result = validateDefinition({});
    expect(result.valid).toBe(false);
    expect(result.errors[0].code).toBe('EMPTY_DEFINITION');
  });

  it('should report INVALID_ROOT for non-objects', () => {
    expect(validateDefinition(null).errors[0].code).toBe('INVALID_ROOT');
    expect(validateDefinition([]).errors[0].code).toBe('INVALID_ROOT');
  });

  it('should report DATA_NOT_ARRAY when value is not an array', () => {
    const result = validateDefinition({ '/test': 'not-an-array' });
    expect(result.errors.some((e) => e.code === 'DATA_NOT_ARRAY')).toBe(true);
  });

  it('should report DUPLICATE_ID for items with duplicate ids', () => {
    const result = validateDefinition({
      '/items': [
        { id: 1, name: 'A' },
        { id: 1, name: 'B' },
      ],
    });
    expect(result.errors.some((e) => e.code === 'DUPLICATE_ID')).toBe(true);
  });

  it('should warn MISSING_ID when items lack the id field', () => {
    const result = validateDefinition({
      '/items': [{ name: 'No ID here' }],
    });
    expect(result.warnings.some((w) => w.code === 'MISSING_ID')).toBe(true);
  });

  it('should warn EMPTY_ARRAY for empty data arrays', () => {
    const result = validateDefinition({ '/empty': [] });
    expect(result.warnings.some((w) => w.code === 'EMPTY_ARRAY')).toBe(true);
  });

  it('should report RESERVED_ROUTE for /__routes', () => {
    const result = validateDefinition({ '/__routes': [{ id: 1 }] });
    expect(result.errors.some((e) => e.code === 'RESERVED_ROUTE')).toBe(true);
  });

  it('should count routes and items correctly', () => {
    const result = validateDefinition(definition);
    expect(result.routes.length).toBeGreaterThan(0);
    expect(result.itemCount).toBeGreaterThan(0);
  });

  it('strict mode: warnings become errors', () => {
    const result = validateDefinition(
      { '/items': [{ name: 'No ID' }] },
      { strict: true }
    );
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === 'MISSING_ID')).toBe(true);
  });
});

// ─── schemaInference ─────────────────────────────────────────────────────────

describe('schemaInference', () => {
  it('should infer field types from an array of items', async () => {
    const def = await parseJsonFile(FIXTURE);
    const schema = inferRouteSchema(def['/users'], 'id');

    expect(schema.id).toBeDefined();
    expect(schema.name.type).toBe('string');
    expect(schema.active.type).toBe('boolean');
    expect(schema.id.isId).toBe(true);
  });

  it('should mark fields present in every item as required', async () => {
    const def = await parseJsonFile(FIXTURE);
    const schema = inferRouteSchema(def['/users'], 'id');
    expect(schema.name.required).toBe(true);
    expect(schema.email.required).toBe(true);
  });

  it('should return empty schema for empty array', () => {
    const schema = inferRouteSchema([]);
    expect(Object.keys(schema)).toHaveLength(0);
  });

  it('schemaToString should produce a compact summary', async () => {
    const def = await parseJsonFile(FIXTURE);
    const schema = inferRouteSchema(def['/users'], 'id');
    const str = schemaToString(schema);
    expect(typeof str).toBe('string');
    expect(str).toContain('name');
    expect(str).toContain('string');
  });

  it('levenshtein should compute correct edit distances', () => {
    expect(levenshtein('', '')).toBe(0);
    expect(levenshtein('abc', 'abc')).toBe(0);
    expect(levenshtein('abc', 'ab')).toBe(1);
    expect(levenshtein('kitten', 'sitting')).toBe(3);
    expect(levenshtein('colour', 'color')).toBe(1);
  });
});


