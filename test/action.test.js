'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { removedExceptions, run } = require('../index.js');
const before = require('./fixtures/before.json');
const removed = require('./fixtures/removed.json');
const renamed = require('./fixtures/renamed.json');

function runAction(inputs = {}) {
  const env = {
    INPUT_BEFORE: join(__dirname, 'fixtures/before.json'),
    INPUT_AFTER: join(__dirname, 'fixtures/removed.json'),
    ...inputs
  };
  let log = '';
  const code = run(env, line => { log += line + '\n'; });
  return { code, log };
}

test('match by tagId with reordered tags and firing IDs, including an omitted blocking list', () => {
  assert.deepEqual(removedExceptions(before, removed), [
    { tagId: '41', triggerId: '91', location: 'containerVersion.tag[0].blockingTriggerId[1]' },
    { tagId: '52', triggerId: '92', location: 'containerVersion.tag[1].blockingTriggerId[0]' }
  ]);
});

test('a protected removal fails and the next unprotected removal still warns', () => {
  const { code, log } = runAction({ INPUT_FAIL_ON_TAG_IDS: '13, 41' });
  assert.equal(code, 1);
  assert.equal(log,
    '::error::Removed GTM exception at containerVersion.tag[0].blockingTriggerId[1] in before.\n' +
    '::warning::Removed GTM exception at containerVersion.tag[1].blockingTriggerId[0] in before.\n');
});

test('empty selection warns only and does not print names or IDs', () => {
  const { code, log } = runAction();
  assert.equal(code, 0);
  assert.equal(log.match(/::warning::/g).length, 2);
  assert.doesNotMatch(log, /41|52|90|91|92|Demo|::error::/);
});

test('only exact selected tag IDs block the build', () => {
  const { code, log } = runAction({ INPUT_FAIL_ON_TAG_IDS: '4, 152, 91' });
  assert.equal(code, 0);
  assert.equal(log.match(/::warning::/g).length, 2);
});

test('renaming a selected tag with unchanged IDs passes without annotations', () => {
  const { code, log } = runAction({
    INPUT_AFTER: join(__dirname, 'fixtures/renamed.json'),
    INPUT_FAIL_ON_TAG_IDS: '41'
  });
  assert.equal(code, 0);
  assert.doesNotMatch(log, /::/);
});

function withTags(...tag) {
  return { containerVersion: { tag } };
}

const original = before.containerVersion.tag[0];
const baseline = withTags(original);

test('a changed, expanded, reduced or missing firing set suppresses the finding', () => {
  for (const firingTriggerId of [['7', '9'], ['7', '8', '9'], ['7'], [], undefined]) {
    const after = withTags({ tagId: '41', firingTriggerId });
    assert.deepEqual(removedExceptions(baseline, after), []);
  }
});

test('no firing trigger in either version is outside the check', () => {
  const inactive = withTags({ tagId: '41', blockingTriggerId: ['9'] });
  assert.deepEqual(removedExceptions(inactive, withTags({ tagId: '41' })), []);
});

test('adding or reordering exceptions and repeating IDs do not count as removals', () => {
  const after = withTags({ ...original, blockingTriggerId: ['91', '90', '95', '91'] });
  assert.deepEqual(removedExceptions(baseline, after), []);
});

test('renaming cannot hide a replacement and each removed ID is reported once', () => {
  const old = withTags({ ...original, blockingTriggerId: ['90', '90', '91'] });
  const after = withTags({ ...original, name: 'Different', blockingTriggerId: ['93'] });
  assert.deepEqual(removedExceptions(old, after).map(item => item.triggerId), ['90', '91']);
});

test('added and deleted tags are ignored even when names match', () => {
  const replacement = withTags({ ...original, tagId: '42', blockingTriggerId: [] });
  assert.deepEqual(removedExceptions(baseline, replacement), []);
  assert.deepEqual(removedExceptions(baseline, withTags()), []);
  assert.deepEqual(removedExceptions(withTags(), baseline), []);
});

test('ambiguous and malformed exports never produce a clean comparison', () => {
  for (const bad of [
    {}, withTags(original, original), withTags(null), withTags({}),
    withTags({ ...original, firingTriggerId: '7' }),
    withTags({ ...original, blockingTriggerId: null }),
    withTags({ ...original, blockingTriggerId: ['91\n::warning::private'] })
  ]) {
    assert.throws(() => removedExceptions(baseline, bad), /in after/);
    assert.throws(() => removedExceptions(bad, baseline), /in before/);
  }
});

test('unreadable paths and parser errors are sanitized', () => {
  for (const path of ['', 'private-missing.json', join(__dirname, '../LICENSE'), join(__dirname, '../package.json')]) {
    const { code, log } = runAction({ INPUT_AFTER: path });
    assert.equal(code, 2);
    assert.match(log, /^::error::.*after/);
    assert.doesNotMatch(log, /private|LICENSE|MIT|package|Nam Tran|SyntaxError/);
  }
});

test('invalid selection cannot silently disable protection', () => {
  const { code, log } = runAction({ INPUT_FAIL_ON_TAG_IDS: '41,,52' });
  assert.equal(code, 2);
  assert.match(log, /^::error::.*fail_on_tag_ids/);
});
