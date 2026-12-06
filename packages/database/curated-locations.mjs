import curated from './data/curated-locations.json' with {type: 'json'};

export const locationSources = curated.sources;
/** @type {Record<string, {latitude: number, longitude: number, source: string, license: string}>} */
export const governorateCoordinates = curated.governorateCoordinates;
/** @type {Record<string, {latitude: number, longitude: number, source: string, license: string}>} */
export const cityCoordinates = curated.cityCoordinates;
/** @type {Record<string, string[]>} */
export const cityExtraAliases = curated.cityExtraAliases;
export const reclassifiedCities = curated.reclassifiedCities;
export const curatedCities = curated.curatedCities;
export const curatedDistricts = curated.curatedDistricts;
export const curatedCompounds = curated.curatedCompounds;

/** Computes verifiable counts per region and coordinate verification totals. */
export function curatedLocationSummary() {
  /** @type {Record<string, {districts: number, compounds: number, verifiedCoordinates: number, pendingCoordinates: number}>} */
  const byRegion = {};
  for (const [kind, list] of /** @type {const} */ ([['districts', curatedDistricts], ['compounds', curatedCompounds]])) {
    for (const item of list) {
      const bucket = byRegion[item.region] ??= {districts: 0, compounds: 0, verifiedCoordinates: 0, pendingCoordinates: 0};
      bucket[kind]++;
      if ('latitude' in item && typeof item.latitude === 'number') bucket.verifiedCoordinates++;
      else bucket.pendingCoordinates++;
    }
  }
  const curatedEntries = [...curatedDistricts, ...curatedCompounds];
  return {
    reclassifiedTechLabsCities: reclassifiedCities.length,
    curatedCities: curatedCities.length,
    curatedDistricts: curatedDistricts.length,
    curatedCompounds: curatedCompounds.length,
    totalCuratedDistrictsAndCompounds: curatedEntries.length,
    verifiedGovernorateCoordinates: Object.keys(governorateCoordinates).length,
    verifiedCityCoordinates: Object.keys(cityCoordinates).length + curatedCities.filter(c => 'latitude' in c).length,
    verifiedCuratedCoordinates: curatedEntries.filter(item => 'latitude' in item).length,
    pendingCuratedCoordinates: curatedEntries.filter(item => !('latitude' in item)).length,
    byRegion,
  };
}
