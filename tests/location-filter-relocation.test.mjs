// tests/location-filter-relocation.test.mjs — relocation accepted per region,
// and the work mode kept in the pipeline.md location cell.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLocationFilter, formatPipelineOffer } from '../scan.mjs';

const filter = buildLocationFilter({
  block: ['Germany', 'United States', 'Poland'],
  block_hard: ['Poland'],
  allow_with_relocation: ['Germany', 'Poland'],
});

test('a listed place passes only when relocation is offered', () => {
  assert.equal(filter('Relocation offered · Berlin, Germany'), true);
  assert.equal(filter('Berlin, Germany', undefined, 'Artist (relocation assistance)'), true);
  assert.equal(filter('Berlin, Germany'), false);
  assert.equal(filter('Berlin, Germany, no relocation assistance'), false);
});

test('unlisted places and block_hard are unaffected', () => {
  assert.equal(filter('Relocation offered · Austin, United States'), false);
  assert.equal(filter('Relocation offered · Warsaw, Poland'), false);
});

test('a remote offer listed by country keeps its work mode', () => {
  const base = { url: 'https://example.com/1', company: 'A', title: 'T' };
  assert.match(formatPipelineOffer({ ...base, location: 'Argentina', isRemote: true }), /\| Remote · Argentina$/);
  assert.match(formatPipelineOffer({ ...base, location: 'Remote (worldwide)', isRemote: true }), /\| Remote \(worldwide\)$/);
  assert.match(formatPipelineOffer({ ...base, location: 'Argentina' }), /\| Argentina$/);
});
