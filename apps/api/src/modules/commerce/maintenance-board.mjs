import {HttpException} from '@nestjs/common';
import {ForbiddenError} from '@casl/ability';
import {createBullBoard} from '@bull-board/api';
import {BullMQAdapter} from '@bull-board/api/bullMQAdapter';
import {FastifyAdapter} from '@bull-board/fastify';
import {defineAbilityFor,requireStaffStepUp} from '../identity/index.mjs';
import {openMaintenanceQueue} from './maintenance-queue.mjs';

const path='/v1/admin/tools/bull-board';

/** @param {import('fastify').FastifyInstance} fastify */
export function attachMaintenanceBoard(fastify) {
  fastify.register(async scope=>{
    const serverAdapter=new FastifyAdapter();
    serverAdapter.setBasePath(path);
    const queue=openMaintenanceQueue();
    queue.on('error',()=>{});
    createBullBoard({queues:[new BullMQAdapter(queue,{readOnlyMode:true})],serverAdapter});
    scope.addHook('onClose',()=>queue.close());
    scope.addHook('onRequest',async (request,reply)=>{
      reply.header('Cache-Control','private, no-store');
      try {
        const actor=await requireStaffStepUp(request.headers.authorization);
        ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan('manage','StaffSettings');
      } catch(error) {
        return reply.code(error instanceof ForbiddenError?403:error instanceof HttpException?error.getStatus():503).send();
      }
      if(request.method!=='GET'&&request.method!=='HEAD') return reply.code(405).send();
    });
    await scope.register(serverAdapter.registerPlugin(),{prefix:path});
  });
}
