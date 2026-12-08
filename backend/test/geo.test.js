import test from 'node:test';
import assert from 'node:assert/strict';
import { pointWkt, searchBoundsWkt, validCoordinates } from '../src/geo.js';

test('validates WGS84 coordinates and creates longitude-first WKT', () => {
  assert.equal(validCoordinates(-6.2, 106.8), true);
  assert.equal(validCoordinates(91, 0), false);
  assert.equal(pointWkt(-6.2, 106.8), 'POINT(106.8 -6.2)');
});

test('creates an indexed-search box and falls back around the dateline', () => {
  assert.match(searchBoundsWkt(-6.2, 106.8, 15), /^POLYGON\(\(/);
  assert.match(searchBoundsWkt(-2.1316, 106.1169, 50), /^POLYGON\(\(/);
  assert.equal(searchBoundsWkt(0, 179.9, 50), null);
});
