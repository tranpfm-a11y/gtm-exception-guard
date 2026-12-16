'use strict';

const { readFileSync } = require('node:fs');

class InputError extends Error {}

function readExport(path, input) {
  if (!path?.trim() || /^(?:[a-z]+:\/\/|[\\/]{2})/i.test(path)) {
    throw new InputError(`Provide a local file path for ${input}.`);
  }
  let json;
  try {
    json = readFileSync(path, 'utf8');
  } catch {
    throw new InputError(`Cannot read the ${input} export.`);
  }
  try {
    return JSON.parse(json.replace(/^\uFEFF/, ''));
  } catch {
    // Parser errors can include excerpts of the private export.
    throw new InputError(`Invalid JSON in the ${input} export.`);
  }
}

function isId(value) {
  return typeof value === 'string' && /^[^,\s]+$/.test(value);
}

function selectedTags(value = '') {
  if (!value.trim()) return new Set();
  const ids = value.split(',').map(id => id.trim());
  if (!ids.every(isId)) {
    throw new InputError('Expected comma-separated IDs in fail_on_tag_ids.');
  }
  return new Set(ids);
}

function indexTags(data, input) {
  const tags = data?.containerVersion?.tag;
  if (!Array.isArray(tags)) {
    throw new InputError(`Expected containerVersion.tag array in ${input}.`);
  }
  const byId = new Map();
  for (const [position, tag] of tags.entries()) {
    if (!isId(tag?.tagId) || byId.has(tag.tagId)) {
      throw new InputError(`Invalid or duplicate tagId in ${input} at tag[${position}].`);
    }
    const { firingTriggerId = [], blockingTriggerId = [] } = tag;
    for (const ids of [firingTriggerId, blockingTriggerId]) {
      if (!Array.isArray(ids) || !ids.every(isId)) {
        throw new InputError(`Invalid trigger IDs in ${input} at tag[${position}].`);
      }
    }
    byId.set(tag.tagId, {
      position,
      firing: new Set(firingTriggerId),
      blocking: blockingTriggerId
    });
  }
  return byId;
}

function sameFiringTriggers(a, b) {
  return a.size > 0 && a.size === b.size && [...a].every(id => b.has(id));
}

function removedExceptions(before, after) {
  const baseline = indexTags(before, 'before');
  const proposed = indexTags(after, 'after');
  const findings = [];
  for (const [tagId, oldTag] of baseline) {
    const newTag = proposed.get(tagId);
    if (!newTag || !sameFiringTriggers(oldTag.firing, newTag.firing)) continue;

    const seen = new Set(newTag.blocking);
    for (const [position, triggerId] of oldTag.blocking.entries()) {
      if (seen.has(triggerId)) continue;
      seen.add(triggerId);
      findings.push({
        tagId,
        triggerId,
        location: `containerVersion.tag[${oldTag.position}].blockingTriggerId[${position}]`
      });
    }
  }
  return findings;
}

function run(env, log) {
  let selected, findings;
  try {
    selected = selectedTags(env.INPUT_FAIL_ON_TAG_IDS);
    const before = readExport(env.INPUT_BEFORE, 'before');
    const after = readExport(env.INPUT_AFTER, 'after');
    findings = removedExceptions(before, after);
  } catch (error) {
    log(`::error::${error instanceof InputError ? error.message : 'GTM comparison failed.'}`);
    return 2;
  }

  let exitCode = 0;
  for (const { tagId, location } of findings) {
    const fail = selected.has(tagId);
    // Only the baseline array indexes enter the GitHub log.
    log(`::${fail ? 'error' : 'warning'}::Removed GTM exception at ${location} in before.`);
    if (fail) exitCode = 1;
  }
  if (!findings.length) log('No removed GTM exceptions found for unchanged firing triggers.');
  return exitCode;
}

if (require.main === module) {
  process.exitCode = run(process.env, console.log);
}

module.exports = { removedExceptions, run };
