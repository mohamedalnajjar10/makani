import {expirePlans,SponsorMetrics} from './modules/commerce/index.mjs';
import {propertyPool} from './modules/properties/index.mjs';

const sponsors=new SponsorMetrics();
try {
  while (await expirePlans()) { /* finish due assignments in bounded transactions */ }
  await sponsors.flush();
} finally {
  sponsors.onModuleDestroy();
  await propertyPool.end();
}
