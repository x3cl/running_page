import test from 'node:test';
import assert from 'node:assert/strict';
import { CLIMBS, getClimbCategory } from '../src/utils/climbing.ts';

test('manual or watch labels are recognized independently of field and GPS', () => {
  for (const field of ['name', 'type', 'subtype']) {
    for (const label of [
      '攀岩',
      '密云区 Climbing',
      '野攀',
      'Climb',
      'ClimbOUTDOOR',
      'Rock Climbing',
      'ROCK_CLIMBING',
      'RockClimbing',
      'rock-climbing',
      '攀岩训练',
      'Climbing Wall',
      'Climate',
      'climate模式',
      'Trad climbing',
      'Climb multiple pitches',
    ]) {
      const row = { type: 'generic', distance: 0, [field]: label };
      assert.equal(
        getClimbCategory(row),
        'outdoor_climbing',
        field + ' ' + label
      );
    }
  }
  assert.equal(
    getClimbCategory({ type: 'mountaineering', name: 'Trad' }),
    'outdoor_climbing'
  );
  assert.equal(
    getClimbCategory({ name: '户外抱石', type: 'bouldering' }),
    'outdoor_climbing'
  );
});

test('explicit indoor labels override generic climbing even with GPS or historical dates', () => {
  for (const row of [
    { name: 'Climbing', type: 'indoor_climbing' },
    { type: 'rock_climbing', name: '室内攀岩', start_date_local: '2020-09-11' },
    { name: '室內攀岩', type: 'Rock Climbing' },
    { name: '攀岩', subtype: 'IndoorRockClimbing' },
    { type: 'climbing', name: '室内训练' },
    { name: 'Climbing Gym', type: 'other' },
    { name: '攀岩馆', type: 'generic' },
    { name: 'IN-DOOR CLIMBING' },
    { type: 'INDOORCLIMBING' },
    { name: 'Climb', subtype: 'indoor' },
  ])
    assert.equal(
      getClimbCategory({ ...row, summary_polyline: 'gps' }),
      'indoor_climbing'
    );
});

test('bouldering stays distinct from indoor rope climbing', () => {
  for (const row of [
    { name: 'Bouldering', type: 'other' },
    { name: 'Climbing', type: 'bouldering' },
    { type: 'indoor_climbing', name: '室内抱石' },
    { type: 'rock_climbing', subtype: 'indoor_bouldering' },
    { type: '抱石' },
  ])
    assert.equal(getClimbCategory(row), 'indoor_bouldering');
  assert.equal(new Set(Object.values(CLIMBS).map((c) => c.color)).size, 3);
});

test('unrelated sports and phrases do not become climbs', () => {
  for (const row of [
    {},
    { name: '室内训练' },
    { type: 'indoor_running' },
    { name: '射箭' },
    { type: 'floor_climbing' },
    { name: 'Stair Climbing' },
    { name: 'Hill Climb', type: 'cycling' },
    { type: 'hiking' },
    { name: 'Climate change' },
    { name: 'Rock garden' },
  ])
    assert.equal(getClimbCategory(row), null);
});
