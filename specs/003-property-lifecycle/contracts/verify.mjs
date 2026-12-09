import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {propertyEventV1} from '../../../packages/validation/property-public.mjs';

const [publish, update, hide] = propertyEventV1.array().length(3).parse(
  JSON.parse(await readFile(new URL('./events.json', import.meta.url), 'utf8')),
);
const state = new Map();
function apply(event) {
  const previous = state.get(event.propertyId);
  if (!previous || event.version > previous.version) state.set(event.propertyId, event);
}
for (const event of [publish, publish, update, publish, hide, update, hide]) apply(event);
assert.equal(state.get(publish.propertyId), hide);
assert.equal(hide.projection, null);
assert.equal(propertyEventV1.safeParse({...update, version: 999}).success, false);
assert.equal(propertyEventV1.safeParse({
  ...publish, projection: {...publish.projection, locationExact: publish.projection.location.point},
}).success, false);
process.stdout.write('Phase 3 public event fixtures and replay passed\n');
