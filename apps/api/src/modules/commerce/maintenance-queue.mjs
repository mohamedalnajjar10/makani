import {Queue,Worker} from 'bullmq';
import {resolveValkeyUrl} from '../../config.mjs';

export const maintenanceQueueName='makani-commerce-maintenance';
function queueConnection() {
  const valkey=new URL(resolveValkeyUrl());
  return {
    host:valkey.hostname, port:Number(valkey.port||6379),
    ...(valkey.username?{username:decodeURIComponent(valkey.username)}:{}),
    ...(valkey.password?{password:decodeURIComponent(valkey.password)}:{}),
    ...(valkey.pathname.length>1?{db:Number(valkey.pathname.slice(1))}:{}),
    ...(valkey.protocol==='rediss:'?{tls:{}}:{}),
  };
}

export function openMaintenanceQueue() {
  return new Queue(maintenanceQueueName,{connection:queueConnection()});
}

/** @param {() => Promise<void>} expire @param {() => Promise<void>} reconcile */
export async function runCommerceScheduler(expire,reconcile) {
  const queue=openMaintenanceQueue();
  const logFailure=()=>process.stderr.write('Commerce maintenance queue unavailable or a job failed\n');
  queue.on('error',logFailure);
  const options={attempts:3,backoff:{type:'fixed',delay:15000},removeOnComplete:{count:100},removeOnFail:{count:100}};
  /** @type {Worker | undefined} */
  let worker;
  /** @type {(() => void) | undefined} */
  let stop;
  try {
    await queue.upsertJobScheduler('expire-commerce',{every:60000},{name:'expire-commerce',data:{},opts:options});
    await queue.upsertJobScheduler('reconcile-balances',{pattern:'0 0 * * *',tz:'Africa/Cairo'},
      {name:'reconcile-balances',data:{},opts:options});
    worker=new Worker(maintenanceQueueName,async job=>{
      if(job.name==='expire-commerce') await expire();
      else if(job.name==='reconcile-balances') await reconcile();
      else throw new Error('Unrecognized commerce maintenance job');
    },{connection:queueConnection()});
    worker.on('error',logFailure);
    worker.on('failed',logFailure);
    await new Promise(resolve=>{
      stop=()=>resolve(undefined);
      process.once('SIGTERM',stop);
      process.once('SIGINT',stop);
    });
  } finally {
    if(stop) {
      process.removeListener('SIGTERM',stop);
      process.removeListener('SIGINT',stop);
    }
    await worker?.close();
    await queue.close();
  }
}
