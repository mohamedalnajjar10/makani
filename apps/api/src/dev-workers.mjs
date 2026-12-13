import {spawn} from 'node:child_process';

const commands = [
  ['property-worker.mjs'],
  ['search-worker.mjs'],
  ['engagement-worker.mjs'],
  ['commerce-expiry.mjs', '--watch'],
];

const workers = commands.map(([command, ...args]) =>
  spawn(process.execPath, ['src/' + command, ...args], {stdio: 'inherit'}),
);

let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  for (const worker of workers) worker.kill();
}

for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, stop);
for (const [index, worker] of workers.entries()) {
  const fail = () => {
    if (stopping) return;
    process.stderr.write(`Local worker ${commands[index][0]} stopped unexpectedly\n`);
    process.exitCode = 1;
    stop();
  };
  worker.on('error', fail);
  worker.on('exit', fail);
}
