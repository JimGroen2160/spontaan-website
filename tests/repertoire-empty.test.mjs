import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

import {
  normalizeRepertoireContent,
  validateRepertoireContent,
  renderRepertoirePage
} from '../scripts/build-site.mjs';

const fixture = JSON.parse(readFileSync(
  'tests/fixtures/repertoire-cms.json', 'utf8'
)).result;

function emptyContent() {
  const data = structuredClone(fixture);

  data.items = [];
  data.page.heroTitle = 'Muziek en repertoire';
  data.page.heroSubtitle = 'Muziek die verbindt';
  data.page.repertoirePending = true;
  data.page.featuredItemId = '';
  data.page.selectionItemIds = [];
  data.page.worlds.forEach(world => world.itemIds = []);

  return normalizeRepertoireContent(data);
}

test('Expliciet leeg repertoire is geldig', () => {
  const content = emptyContent();
  assert.equal(validateRepertoireContent(content).featured, null);
});

test('Ontbrekend repertoire zonder expliciete status wordt geweigerd', () => {
  const content = emptyContent();
  content.page.repertoirePending = false;
  assert.throws(() => validateRepertoireContent(content));
});

test('Leeg repertoire met verwijzingen wordt geweigerd', () => {
  const content = emptyContent();
  content.page.featuredItemId = 'test-item';
  assert.throws(() => validateRepertoireContent(content));
});

test('Lege repertoirepagina bevat geen fictieve audio', () => {
  const template = readFileSync(
    'build/repertoire.template.html', 'utf8'
  );

  const html = renderRepertoirePage(template, emptyContent(), 'cms');

  assert.match(html, /nog geen repertoirefragmenten gepubliceerd/);
  assert.doesNotMatch(html, /data-audio-url=/);
  assert.doesNotMatch(html, /\[TEST\]/);
});

test('Bestaand gevuld repertoire blijft geldig', () => {
  assert.doesNotThrow(() =>
    validateRepertoireContent(normalizeRepertoireContent(fixture))
  );
});
