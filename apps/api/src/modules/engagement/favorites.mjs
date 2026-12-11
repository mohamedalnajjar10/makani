import {ForbiddenError, subject} from '@casl/ability';
import {NotFoundException} from '@nestjs/common';
import {favoritePage} from '@makani/validation';
import {defineAbilityFor} from '../identity/index.mjs';
import * as repository from './favorites-repository.mjs';

/** @typedef {{id: string, role: string}} Actor */

/** @param {Actor} actor @param {string} action */
function checkPolicy(actor, action) {
  ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan(action, subject('Favorite', {userId: actor.id}));
}

/** @param {Actor} actor @param {string | undefined} cursor */
export async function listFavorites(actor, cursor) {
  checkPolicy(actor, 'read');
  const {rows} = await repository.listFavorites(actor.id, cursor);
  const items = rows.slice(0, 20);
  return favoritePage.parse({items, next: rows.length > 20 ? items.at(-1)?.propertyId : null});
}

/** @param {Actor} actor @param {string} propertyId */
export async function getFavorite(actor, propertyId) {
  checkPolicy(actor, 'read');
  const {rowCount} = await repository.getFavorite(actor.id, propertyId);
  return {saved: rowCount === 1};
}

/** @param {Actor} actor @param {string} propertyId */
export async function putFavorite(actor, propertyId) {
  checkPolicy(actor, 'update');
  const {rowCount} = await repository.putFavorite(actor.id, propertyId);
  if (!rowCount) throw new NotFoundException();
  return {saved: true};
}

/** @param {Actor} actor @param {string} propertyId */
export async function deleteFavorite(actor, propertyId) {
  checkPolicy(actor, 'delete');
  await repository.deleteFavorite(actor.id, propertyId);
  return {saved: false};
}
