import {BadRequestException, Body, Controller, Header, Headers, HttpCode, Param, Post, Req} from '@nestjs/common';
import {ApiBody, ApiHeader, ApiOperation, ApiParam, ApiResponse} from '@nestjs/swagger';
import {z} from 'zod';
import {contactInput, contactResponse, favoritePropertyId, idempotencyKey} from '@makani/validation';
import {authenticate, problemSchema, resolveClientIp} from '../identity/index.mjs';
import {sharedPool as propertyPool} from '../../database.mjs';
import {revealContact} from './contact.mjs';

/** @template T @param {z.ZodType<T>} definition @param {unknown} input */
function parse(definition, input) {
  const result = definition.safeParse(input);
  if (!result.success) throw new BadRequestException();
  return result.data;
}

export class ContactController {
  /** @param {import('fastify').FastifyRequest} request @param {unknown} id @param {unknown} body @param {unknown} key */
  async reveal(request, id, body, key) {
    const actor = await authenticate(request.headers.authorization, propertyPool);
    return revealContact(actor, parse(favoritePropertyId, id), parse(contactInput, body),
      parse(idempotencyKey, key), resolveClientIp(request));
  }
}

Controller('v1/properties')(ContactController);
const proto = ContactController.prototype;
const descriptor = Object.getOwnPropertyDescriptor(proto, 'reveal');
if (!descriptor) throw new Error('Missing contact reveal operation');
Post(':id/contact-reveal')(proto, 'reveal', descriptor);
HttpCode(200)(proto, 'reveal', descriptor);
Header('Cache-Control', 'private, no-store')(proto, 'reveal', descriptor);
Req()(proto, 'reveal', 0);
Param('id')(proto, 'reveal', 1);
Body()(proto, 'reveal', 2);
Headers('idempotency-key')(proto, 'reveal', 3);
ApiOperation({operationId: 'revealContact'})(proto, 'reveal', descriptor);
ApiParam({name: 'id', schema: {type: 'string', format: 'uuid'}})(proto, 'reveal', descriptor);
ApiHeader({name: 'Idempotency-Key', required: true, schema: {type: 'string', minLength: 16, maxLength: 128}})(proto, 'reveal', descriptor);
/** @param {z.ZodType} definition */
function schema(definition) {
  const {$schema, ...rest} = z.toJSONSchema(definition, {target: 'openapi-3.0'});
  return /** @type {import('@nestjs/swagger').SchemaObject} */ (rest);
}
ApiBody({schema: schema(contactInput)})(proto, 'reveal', descriptor);
ApiResponse({status: 200, schema: schema(contactResponse)})(proto, 'reveal', descriptor);
for (const status of [400, 401, 403, 404, 409, 429, 503]) {
  ApiResponse({status, content: {'application/problem+json': {schema: problemSchema}}})(proto, 'reveal', descriptor);
}
