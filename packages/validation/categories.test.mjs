import assert from 'node:assert/strict';
import {test} from 'node:test';
import {categorySubmissionSchema, propertyAmenities, propertyCategories} from './categories.mjs';

test('all eleven categories have strict draft and purpose-specific submission schemas', () => {
  const validAttributes = [
    {bedrooms: 2}, {bedrooms: 4}, {bedrooms: 3}, {bedrooms: 0}, {bedrooms: 2},
    {bedrooms: 5}, {frontage_m: 3}, {rooms: 4}, {rooms: 2},
    {ceiling_height_m: 8}, {land_use: 'RESIDENTIAL'},
  ];

  assert.equal(propertyCategories.length, 11);
  assert.equal(new Set(propertyCategories.map(item => item.metadata.slug)).size, 11);
  for (const [index, {metadata, draftSchema, submitSchema}] of propertyCategories.entries()) {
    const attributes = validAttributes[index];
    assert(draftSchema.safeParse({}).success, metadata.slug);
    assert.equal(draftSchema.safeParse({unexpected: true}).success, false, metadata.slug);
    assert(submitSchema.safeParse(attributes).success, metadata.slug);
    const sale = categorySubmissionSchema(metadata.slug, 'SALE');
    const rent = categorySubmissionSchema(metadata.slug, 'RENT');
    assert(sale && rent);
    assert(sale.safeParse({attributes}).success, metadata.slug);
    assert.equal(sale.safeParse({attributes, rentPeriod: 'MONTHLY'}).success, false, metadata.slug);
    assert.equal(rent.safeParse({attributes}).success, false, metadata.slug);
    assert(rent.safeParse({attributes, rentPeriod: 'MONTHLY'}).success, metadata.slug);
    assert.equal(rent.safeParse({attributes, rentPeriod: 'DAILY'}).success, metadata.slug === 'chalets');
  }
  assert.equal(categorySubmissionSchema('lands', 'SALE')?.safeParse({attributes: {}}).success, false);
  assert.equal(categorySubmissionSchema('apartments', 'SALE')?.safeParse({attributes: {bedrooms: '3'}}).success, false);
});

test('all amenity references target seeded categories', () => {
  const ids = new Set(propertyCategories.map(item => item.metadata.id));
  for (const item of propertyAmenities) {
    assert(item.categoryIds.length > 0);
    assert(item.categoryIds.every(id => ids.has(id)));
  }
});
