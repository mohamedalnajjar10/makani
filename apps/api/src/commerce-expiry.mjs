import {expirePlans} from './modules/commerce/index.mjs';
import {propertyPool} from './modules/properties/index.mjs';

try {
  while (await expirePlans()) { /* finish due assignments in bounded transactions */ }
} finally {
  await propertyPool.end();
}
