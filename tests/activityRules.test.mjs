import assert from 'node:assert/strict';
import test from 'node:test';
import polyline from '@mapbox/polyline';
import { getClimbCategory } from '../src/utils/climbing.ts';
import {
  deduplicate,
  garminPairs,
  metrics,
} from '../dashboard/activityRules.ts';

const sample = Object.freeze({
  run_id: 1,
  type: 'Run',
  subtype: '',
  name: '跑步',
  start_date_local: '2026-12-01 23:59:58',
  moving_time: '0:42:40.1',
  distance: 6304.12,
  elevation_gain: 39,
  average_heartrate: 145,
});
const fit = Object.freeze({
  ...sample,
  run_id: 2,
  subtype: 'generic',
  start_date_local: '2026-12-02 00:00:08',
  moving_time: '0:44:00',
  elevation_gain: 45,
});
const path = polyline.encode(
  Array.from({ length: 21 }, (_, i) => [i / 100, i / 300])
);

test('only recorded zeros on outdoor climbs are filled, independently and without writes', () => {
  for (const [
    gain,
    time,
    expectedGain,
    expectedSeconds,
    gainFlag,
    timeFlag,
  ] of [
    [0, '0:00:00', 100, 18000, true, true],
    [0, '0:00:04.732', 100, 4.732, true, false],
    [55, '00:00:00.000', 55, 18000, false, true],
    [22, '1 day, 01:00:02', 22, 90002, false, false],
    [100, '05:00:00', 100, 18000, false, false],
    [null, '', 0, 0, false, false],
  ]) {
    const row = Object.freeze({
      ...sample,
      type: 'other',
      name: 'Rock Climbing',
      elevation_gain: gain,
      moving_time: time,
    });
    assert.deepEqual(metrics(row, getClimbCategory(row)), {
      gain: expectedGain,
      sec: expectedSeconds,
      estimatedGain: gainFlag,
      estimatedTime: timeFlag,
    });
  }
});

test('indoor climbing, bouldering and unrelated sports keep zero metrics', () => {
  for (const type of ['indoor_climbing', 'bouldering', 'Run']) {
    const row = {
      ...sample,
      type,
      name: type,
      elevation_gain: 0,
      moving_time: '0:00:00',
    };
    assert.deepEqual(metrics(row, getClimbCategory(row)), {
      gain: 0,
      sec: 0,
      estimatedGain: false,
      estimatedTime: false,
    });
  }
});

test('each account is independent even with identical IDs, times and metrics', () => {
  for (const account of ['coros', 'garmin']) {
    assert.deepEqual(
      deduplicate([sample, sample, { ...sample, run_id: 7 }], account),
      [sample]
    );
    assert.deepEqual(deduplicate([sample], account), [sample]);
  }
  assert.deepEqual(deduplicate([sample, fit], 'coros'), [sample, fit]);
  assert.deepEqual(deduplicate([fit, sample], 'garmin'), [sample]);
  assert.deepEqual(deduplicate([sample, fit], 'garmin'), [sample]);
});

test('a kept summary can load the only GPS route by its original year and ID', () => {
  const other = {
    ...fit,
    start_date_local: '2027-01-01 00:00:02',
    hasRoute: true,
  };
  const saved = { ...sample, start_date_local: '2026-12-31 23:59:58' };
  const rows = deduplicate([saved, other], 'garmin');
  assert.deepEqual(rows, [
    {
      ...saved,
      hasRoute: true,
      routeId: 2,
      routeYear: '2027',
      summary_polyline: undefined,
    },
  ]);
  assert.deepEqual(deduplicate(rows, 'garmin'), rows);
  assert.equal(
    deduplicate([saved, { ...other, summary_polyline: path }], 'garmin')[0]
      .summary_polyline,
    path
  );
});

test('do not merge different sessions on the same day or identical trips a day apart', () => {
  const climb = {
    ...sample,
    type: 'rock_climbing',
    name: '野攀',
    distance: 0,
    moving_time: '00:00:00',
    elevation_gain: 0,
  };
  const second = {
    ...climb,
    run_id: 2,
    subtype: 'generic',
    start_date_local: '2026-12-01 23:58:18',
  };
  assert.equal(deduplicate([climb, second], 'garmin').length, 2);
  for (const variant of [
    { subtype: '' },
    { average_heartrate: 123 },
    { name: '另一项运动' },
    { start_date_local: '2026-12-03 00:00:08' },
    { start_date_local: '2026-12-01 04:05:06' },
  ])
    assert.equal(
      deduplicate([sample, { ...fit, ...variant }], 'garmin').length,
      2
    );
  assert.equal(
    deduplicate(
      [
        { ...sample, distance: 5000 },
        { ...fit, distance: 5000, start_date_local: '2026-12-01 23:20:00' },
      ],
      'garmin'
    ).length,
    2
  );
});

test('partial routes require ordered GPS evidence and an available counterpart', () => {
  const shorter = polyline.decode(path).filter((_, i) => i % 2 === 0);
  const a = { ...sample, hasRoute: true, summary_polyline: path };
  const b = {
    ...fit,
    hasRoute: true,
    distance: 3068,
    summary_polyline: polyline.encode(shorter),
  };
  assert.equal(garminPairs([a, b])[0].match, 'track');
  assert.deepEqual(deduplicate([a, b], 'garmin'), [a]);
  assert.equal(
    deduplicate(
      [a, { ...b, summary_polyline: polyline.encode(shorter.reverse()) }],
      'garmin'
    ).length,
    2
  );
  const archived = { ...b, summary_polyline: undefined, matchingTrack: 1 };
  assert.deepEqual(deduplicate([archived], 'garmin'), [archived]);
  assert.deepEqual(deduplicate([a, archived], 'garmin'), [a]);
  assert.equal(deduplicate([a, archived], 'coros').length, 2);
});

test('resolve ambiguous Garmin exports one to one and use the closest exact copy', () => {
  const later = { ...fit, run_id: 3, start_date_local: '2026-12-02 00:05:12' };
  assert.deepEqual(deduplicate([later, sample, fit], 'garmin'), [
    later,
    sample,
  ]);
  assert.deepEqual(deduplicate([sample, fit, later], 'garmin'), [
    sample,
    later,
  ]);
});

test('legacy pool swim keeps the swimming record only with a corroborating pulse and title', () => {
  const a = { ...sample, name: '泳池游泳' };
  const b = {
    ...fit,
    name: a.name,
    type: 'swimming',
    subtype: 'lap_swimming',
    distance: 2500,
  };
  assert.deepEqual(deduplicate([a, b], 'garmin'), [b]);
  assert.equal(
    deduplicate([a, { ...b, average_heartrate: 0 }], 'garmin').length,
    2
  );
});
