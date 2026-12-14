import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {once} from 'node:events';

test('public health route reports readiness', async () => {
  const api = spawn(process.execPath, [fileURLToPath(new URL('./src/main.mjs', import.meta.url))], {
    env: {...process.env, NODE_ENV: 'test', HOST: '127.0.0.1', PORT: '0'},
    stdio: ['ignore','pipe','inherit'], windowsHide: true
  });
  let output = '';
  api.stdout.on('data', chunk => { output += chunk; });
  try {
    for (let attempt = 0; attempt < 240; attempt++) {
      if (api.exitCode !== null) throw new Error('API exited: ' + output);
      const address = output.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
      if (address) {
        const response = await fetch(address + '/health');
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), {status:'ok'});
        return;
      }
      await delay(250);
    }
    throw new Error('Timed out waiting for API: ' + output);
  } finally {
    if (api.exitCode === null) {
      const exited = once(api, 'exit');
      api.kill();
      await exited;
    }
  }
});
