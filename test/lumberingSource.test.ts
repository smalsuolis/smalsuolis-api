import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { LUMBERING_ZIP_URL, geojsonEntryName, ownershipLabel } from '../utils/lumberingSource';

describe('where felling permits are downloaded from', () => {
  it('uses the MVIS export, not the retired lkmp-data one', () => {
    assert.equal(LUMBERING_ZIP_URL, 'https://lkmp.alisas.lt/static/mvis-lk-data.geojson.zip');
  });

  it('looks inside the zip for the file named after it', () => {
    assert.equal(geojsonEntryName(LUMBERING_ZIP_URL), 'mvis-lk-data.geojson');
    assert.equal(
      geojsonEntryName('https://lkmp.alisas.lt/static/lkmp-data.geojson.zip'),
      'lkmp-data.geojson',
    );
  });

  it('refuses a URL that is not a zipped geojson', () => {
    assert.throws(() => geojsonEntryName('https://lkmp.alisas.lt/static/mvis-lk-data.gpkg'));
    assert.throws(() => geojsonEntryName('https://lkmp.alisas.lt/'));
  });
});

describe('who owns the forest a permit covers', () => {
  it('takes the ownership the export states, capitalised', () => {
    assert.equal(ownershipLabel({ id: '22632128', nuosavybes_forma: 'valstybinė' }), 'Valstybinė');
    assert.equal(ownershipLabel({ id: '22632128', nuosavybes_forma: 'privati' }), 'Privati');
  });

  it('trusts the stated value over the id digit when they disagree', () => {
    // 12407523 starts with 1 (= private by the old rule) but is state forest.
    assert.equal(ownershipLabel({ id: '12407523', nuosavybes_forma: 'valstybinė' }), 'Valstybinė');
  });

  it('falls back to the first id digit when ownership is not stated', () => {
    assert.equal(ownershipLabel({ id: 12400001 }), 'Privati');
    assert.equal(ownershipLabel({ id: '22632128', nuosavybes_forma: null }), 'Valstybinė');
    assert.equal(ownershipLabel({ id: '32632128', nuosavybes_forma: '  ' }), 'Privati');
    assert.equal(ownershipLabel({ id: '92632128' }), '-');
  });
});
