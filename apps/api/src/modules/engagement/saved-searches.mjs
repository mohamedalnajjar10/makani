import {ForbiddenError, subject} from '@casl/ability';
import {NotFoundException} from '@nestjs/common';
import {savedSearchPage, savedSearchResponse} from '@makani/validation';
import {defineAbilityFor} from '../identity/index.mjs';
import * as repository from './saved-search-repository.mjs';

/** @typedef {{id: string, role: string}} Actor */
/** @typedef {import('zod').infer<typeof import('@makani/validation').savedSearchSettings>} Settings */

/** @param {Actor} actor @param {string} action */
function checkPolicy(actor, action) {
  ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan(action, subject('SavedSearch', {userId: actor.id}));
}

/** @param {import('pg').QueryResultRow | undefined} row */
function present(row) {
  if (!row) throw new NotFoundException();
  return savedSearchResponse.parse({...row, createdAt: row.createdAt.toISOString()});
}

/** @param {Actor} actor @param {string | undefined} cursor */
export async function listSavedSearches(actor, cursor) {
  checkPolicy(actor, 'read');
  const {rows} = await repository.listSavedSearches(actor.id, cursor);
  const items = rows.slice(0, 20).map(present);
  return savedSearchPage.parse({items, next: rows.length > 20 ? items.at(-1)?.id : null});
}

/** @param {Actor} actor @param {string} id */
export async function getSavedSearch(actor, id) {
  checkPolicy(actor, 'read');
  return present((await repository.getSavedSearch(actor.id, id)).rows[0]);
}

/** @param {Actor} actor @param {Settings} settings @param {string} idempotencyKey */
export async function createSavedSearch(actor, settings, idempotencyKey) {
  checkPolicy(actor, 'create');
  return present(await repository.createSavedSearch(actor.id, settings, idempotencyKey));
}

/** @param {Actor} actor @param {string} id @param {Partial<Settings>} settings */
export async function patchSavedSearch(actor, id, settings) {
  checkPolicy(actor, 'update');
  return present((await repository.patchSavedSearch(actor.id, id, settings)).rows[0]);
}

/** @param {Actor} actor @param {string} id */
export async function deleteSavedSearch(actor, id) {
  checkPolicy(actor, 'delete');
  if (!(await repository.deleteSavedSearch(actor.id, id)).rowCount) throw new NotFoundException();
  return {deleted: true};
}
