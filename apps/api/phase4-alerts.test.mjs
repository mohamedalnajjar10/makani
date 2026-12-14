import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {consumePublication, deliverSavedSearchMail, mailpitTransport} from './src/modules/engagement/index.mjs';
import {propertyPool, transaction} from './src/modules/properties/index.mjs';

const mailpit = process.env.MAILPIT_URL;
const origin = 'http://127.0.0.1:4300';

test('New matches, Daily digest, Price drop, and Provider crash recovery against Mailpit', {skip: !mailpit}, async () => {
  if (!mailpit) return;
  const transport = mailpitTransport(mailpit);
  const stamp = randomUUID();
  const marker = 'fixture'+stamp.replaceAll('-','');
  const properties = /** @type {string[]} */ ([]);
  const searches = /** @type {string[]} */ ([]);
  const users = /** @type {string[]} */ ([]);
  async function account() {
    const email = `${randomUUID()}@example.test`;
    const {rows: [user]} = await propertyPool.query(
      "INSERT INTO users (email, full_name) VALUES ($1,'Synthetic alert test') RETURNING id", [email]);
    users.push(user.id);
    return {id: user.id, email};
  }
  const lister = await account();
  /** @param {string} frequency @param {Record<string, unknown>} filters */
  async function subscribe(frequency, filters) {
    const user = await account();
    const {rows: [saved]} = await propertyPool.query(`
      INSERT INTO saved_searches (user_id,name,filters,filters_hash,locale,frequency)
      VALUES ($1,$2,$3,$4,'en',$5) RETURNING id
    `, [user.id, stamp, filters, randomUUID(), frequency]);
    searches.push(saved.id);
    return {...user, search: saved.id};
  }

  /** @param {string} price @param {{id: string, ref: string} | undefined} [property] @param {string} [title] */
  async function approve(price, property, title = 'Synthetic Cairo apartment') {
    title += ' '+marker;
    return transaction(async db => {
      const current = property ?? (await db.query(
        "INSERT INTO properties (owner_id,category_id,purpose) VALUES ($1,1,'SALE') RETURNING id,ref", [lister.id])).rows[0];
      if (!property) properties.push(current.id);
      const location = {precision: 'AREA_ONLY', areaIds: [1, 17], point: null};
      const {rows: [revision]} = await db.query(`
        INSERT INTO property_revisions (property_id,state,content,public_location,price_egp)
        VALUES ($1,'APPROVED',$2,$3,$4) RETURNING id
      `, [current.id, {title, description: 'Synthetic property'}, location, price]);
      const {rows: [published]} = await db.query(`
        UPDATE properties SET status='PUBLISHED',live_revision_id=$2,version=version+1,
          expires_at=now()+interval '12 hours' WHERE id=$1 RETURNING version,expires_at
      `, [current.id, revision.id]);
      const eventId = randomUUID();
      const type = property ? 'property.updated' : 'property.published';
      const payload = {schemaVersion: 1, eventId, type, occurredAt: new Date().toISOString(),
        propertyId: current.id, version: published.version, projection: {
          propertyId: current.id, ref: current.ref, revisionId: revision.id, version: published.version,
          title, description: 'Synthetic property', purpose: 'SALE', categoryId: 1, location, priceEgp: price,
          rentPeriod: null, images: [], expiresAt: published.expires_at.toISOString(),
          canonicalPath: {ar: '/ar/property/' + current.ref, en: '/en/property/' + current.ref},
        }};
      await db.query('INSERT INTO outbox_events (id,event,aggregate_id,payload) VALUES ($1,$2,$3,$4)',
        [eventId, type, current.id, payload]);
      return {...current, payload, eventId};
    });
  }

  /** @param {string} id */
  async function count(id) {
    const url = new URL('/api/v1/search', mailpit);
    url.searchParams.set('query', 'message-id:' + id + '@alerts.makani.test');
    const response = await fetch(url, {signal: AbortSignal.timeout(5000)});
    assert.equal(response.ok, true);
    const {messages} = await response.json();
    return messages.length;
  }

  /** @param {string} search */
  async function listMail(search) {
    return (await propertyPool.query(`
      SELECT m.id,m.status,m.provider_message_id,m.group_key,count(d.id)::int AS items
      FROM saved_search_mail m JOIN saved_search_deliveries d ON d.mail_id=m.id
      WHERE m.saved_search_id=$1 GROUP BY m.id ORDER BY m.id
    `, [search])).rows;
  }

  try {
    const instant = await subscribe('INSTANT', {purpose: 'SALE', q: marker});
    const daily = await subscribe('DAILY', {purpose: 'SALE', q: marker});
    const unrelated = await subscribe('INSTANT', {purpose: 'RENT'});
    const paused = await subscribe('INSTANT', {purpose: 'SALE'});
    const bulk=await account();
    const {rows:batch}=await propertyPool.query(`
      INSERT INTO saved_searches(user_id,name,filters,filters_hash,locale,frequency)
      SELECT $1,'batch-'||n,$2,uuidv7()::text,'en','INSTANT' FROM generate_series(1,201) n RETURNING id
    `,[bulk.id,{purpose:'SALE',q:marker}]);
    searches.push(...batch.map(row=>row.id));
    const first = await approve('1000000');
    await Promise.all([consumePublication(first.id), consumePublication(first.id)]);
    while(await consumePublication(first.id)) { /* resume remaining pages */ }
    const progress=await propertyPool.query('SELECT match_cursor FROM outbox_events WHERE aggregate_id=$1 AND match_cursor IS NOT NULL',[first.id]);
    assert.ok(progress.rowCount);
    const deliveries=await propertyPool.query('SELECT count(*)::int AS n FROM saved_search_deliveries WHERE user_id=$1',[bulk.id]);
    assert.equal(deliveries.rows[0].n,201);
    await propertyPool.query('UPDATE saved_searches SET is_active=false WHERE user_id=$1',[bulk.id]);
    const replayId = randomUUID();
    await propertyPool.query("INSERT INTO outbox_events (id,event,aggregate_id,payload) VALUES ($1,'property.published',$2,$3)",
      [replayId, first.id, {...first.payload, eventId: replayId}]);
    await consumePublication(first.id);
    let [message] = await listMail(instant.search);
    assert.equal((await listMail(instant.search)).length, 1);
    assert.equal(message.items, 1);
    assert.equal((await listMail(unrelated.search)).length, 0);
    await propertyPool.query('UPDATE saved_searches SET is_active=false WHERE id=$1', [paused.search]);
    assert.equal(await deliverSavedSearchMail(transport, {origin, savedSearchId: paused.search}), true);
    const [suppressed] = await listMail(paused.search);
    assert.equal(suppressed.status, 'SKIPPED');
    assert.equal(await count(suppressed.id), 0);

    const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
      import {deliverSavedSearchMail,mailpitTransport} from './src/modules/engagement/index.mjs';
      await deliverSavedSearchMail(mailpitTransport(process.env.MAILPIT_URL), {
        origin: 'http://127.0.0.1:4300', savedSearchId: process.env.ALERT_TEST_SEARCH_ID,
        afterAcceptance: () => process.exit(77),
      });
    `], {
      cwd: new URL('.', import.meta.url),
      env: {...process.env, ALERT_TEST_SEARCH_ID: instant.search},
      timeout: 25000, encoding: 'utf8',
    });
    assert.equal(child.status, 77, child.stderr);
    [message] = await listMail(instant.search);
    assert.equal(message.status, 'SENDING');
    assert.equal(message.provider_message_id, null);
    assert.equal(await count(message.id), 1);
    await propertyPool.query('UPDATE saved_search_mail SET available_at=now() WHERE id=$1', [message.id]);
    assert.equal(await deliverSavedSearchMail(transport, {origin, savedSearchId: instant.search}), true);
    [message] = await listMail(instant.search);
    assert.equal(message.status, 'SENT');
    assert.equal(await count(message.id), 1);

    const second = await approve('2100000', undefined, 'Synthetic Cairo villa');
    await consumePublication(second.id);
    assert.equal(await deliverSavedSearchMail(transport, {origin, savedSearchId: daily.search}), false);
    const [digest] = await listMail(daily.search);
    assert.equal(digest.items, 2);
    assert.match(digest.group_key, /^daily:\d{4}-\d{2}-\d{2}$/);
    await propertyPool.query('UPDATE saved_search_mail SET available_at=now() WHERE id=$1', [digest.id]);
    assert.equal(await deliverSavedSearchMail(transport, {origin, savedSearchId: daily.search}), true);
    assert.equal(await count(digest.id), 1);

    await approve('950100', first);
    await consumePublication(first.id);
    assert.equal((await listMail(instant.search)).length, 2);
    await approve('950000', first);
    await consumePublication(first.id);
    assert.equal((await listMail(instant.search)).length, 3);
    while (await deliverSavedSearchMail(transport, {origin, savedSearchId: instant.search})) { /* drain affected inbox */ }
    await approve('950000', first, 'Synthetic Cairo apartment, edited description');
    await consumePublication(first.id);
    assert.equal((await listMail(instant.search)).length, 3);
    const last = (await listMail(instant.search)).at(-1);
    assert.equal(last?.status, 'SENT');
    assert.equal(await count(last?.id), 1);
  } finally {
    await propertyPool.query('DELETE FROM outbox_events WHERE aggregate_id=ANY($1::uuid[])', [[...properties,...searches]]);
    await propertyPool.query("UPDATE properties SET status='ARCHIVED',live_revision_id=NULL WHERE id=ANY($1::uuid[])", [properties]);
    await propertyPool.query('DELETE FROM property_revisions WHERE property_id=ANY($1::uuid[])', [properties]);
    await propertyPool.query('DELETE FROM properties WHERE id=ANY($1::uuid[])', [properties]);
    await propertyPool.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [users]);
  }
});
