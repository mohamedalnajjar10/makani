import {Catch, HttpException} from '@nestjs/common';
import messages from '@makani/i18n/messages.json' with {type: 'json'};

export class IdentityProblems {
  /** @param {unknown} error @param {import('@nestjs/common').ArgumentsHost} host */
  catch(error, host) {
    const context = host.switchToHttp();
    const request = context.getRequest();
    const locale = /^en\b/i.test(request.headers['accept-language'] ?? '') ? 'en' : 'ar';
    const status = error instanceof HttpException ? error.getStatus() : 500;
    const translations = /** @type {Record<string, string>} */ (messages[locale].apiProblems);
    const title = translations[status] ?? translations[500];
    context.getResponse().header('Content-Language', locale).header('Cache-Control', 'no-store')
      .type('application/problem+json').status(status).send({type: 'about:blank', title, status});
  }
}
Catch()(IdentityProblems);
