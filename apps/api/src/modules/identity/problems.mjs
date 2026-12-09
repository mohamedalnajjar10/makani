import {Catch, HttpException} from '@nestjs/common';
import {ForbiddenError} from '@casl/ability';
import {z} from 'zod';
import messages from '@makani/i18n/messages.json' with {type: 'json'};
import {problemDetails} from '@makani/validation';

const statusCodes = /** @type {Record<number, string>} */ ({
  400: 'INVALID_INPUT',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  405: 'METHOD_NOT_ALLOWED',
  409: 'CONFLICT',
  410: 'GONE',
  429: 'RATE_LIMITED',
  500: 'INTERNAL_ERROR',
  503: 'SERVICE_UNAVAILABLE',
});

/** @param {string | undefined} header */
export function preferredLocale(header) {
  if (!header) return 'ar';
  for (const part of header.split(',')) {
    const tag = part.trim().split(';')[0]?.toLowerCase() ?? '';
    if (tag === 'en' || tag.startsWith('en-')) return 'en';
    if (tag === 'ar' || tag.startsWith('ar-')) return 'ar';
  }
  return 'ar';
}

const {$schema, ...problemSchemaObject} = z.toJSONSchema(problemDetails, {target: 'openapi-3.0'});
export const problemSchema = /** @type {import('@nestjs/swagger').SchemaObject} */ (problemSchemaObject);

export class IdentityProblems {
  /** @param {unknown} error @param {import('@nestjs/common').ArgumentsHost} host */
  catch(error, host) {
    const context = host.switchToHttp();
    const request = context.getRequest();
    const locale = preferredLocale(request.headers?.['accept-language']);
    let status = 500;
    let code = statusCodes[500];
    if (error instanceof ForbiddenError) {
      status = 403;
      code = statusCodes[403];
    } else if (error instanceof HttpException) {
      status = error.getStatus();
      const response = error.getResponse();
      const customCode = response && typeof response === 'object' && 'code' in response && typeof response.code === 'string'
        ? response.code : null;
      code = customCode ?? statusCodes[status] ?? statusCodes[500];
    } else if (error && typeof error === 'object' && 'statusCode' in error && typeof error.statusCode === 'number') {
      status = error.statusCode;
      code = statusCodes[status] ?? statusCodes[500];
    }
    const translations = /** @type {Record<string, string>} */ (messages[locale].apiProblems);
    const title = translations[status] ?? translations[500];
    context.getResponse()
      .header('Content-Language', locale)
      .header('Cache-Control', 'no-store')
      .type('application/problem+json')
      .status(status)
      .send({type: 'about:blank', title, status, code});
  }
}
Catch()(IdentityProblems);
