import {writeFile} from 'node:fs/promises';
import {SwaggerModule,DocumentBuilder} from '@nestjs/swagger';
import {createApp} from './app.mjs';
const app = await createApp();
try {
  const config = new DocumentBuilder().setTitle('Makani API').setVersion('0.1.0').build();
  const document = SwaggerModule.createDocument(app,config);
  await writeFile(new URL('../../../docs/api/openapi.json',import.meta.url),JSON.stringify(document,null,2)+'\n');
} finally { await app.close(); }
