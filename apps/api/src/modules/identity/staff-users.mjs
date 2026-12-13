import {BadRequestException, ConflictException, Controller, Delete, ForbiddenException, Get, Header, Patch, Req} from '@nestjs/common';
import {ApiBody,ApiOperation,ApiParam,ApiQuery,ApiResponse} from '@nestjs/swagger';
import {ForbiddenError} from '@casl/ability';
import {staffSessionRevoked,staffSessions,staffUser,staffUserPage,staffUserQuery,staffUserUpdate,viewingId} from '@makani/validation';
import {z} from 'zod';
import pg from 'pg';
import {authenticate} from './access.mjs';
import {defineAbilityFor} from './ability.mjs';
import {problemSchema} from './problems.mjs';
import {NotFoundException} from '@nestjs/common';

const pool=new pg.Pool({connectionTimeoutMillis:3000,max:8,statement_timeout:5000,allowExitOnIdle:true,connectionString:process.env.DATABASE_URL||'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev'});
const fields=`id,full_name AS name,email::text,right(phone_e164,4) AS "phoneSuffix",role,status,
  is_verified_badge AS verified,trusted_publisher AS trusted`;
/** @typedef {import('fastify').FastifyRequest<{Params:{id:string,sessionId:string},Querystring:{cursor?:string,q?:string}}> } Request */

/** @template T @param {z.ZodType<T>} schema @param {unknown} input */
function parse(schema,input) {
  const result=schema.safeParse(input);
  if(!result.success) throw new BadRequestException();
  return result.data;
}

/** @param {Request} request */
async function staff(request) {
  const actor=await authenticate(request.headers.authorization,pool);
  ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan('manage','StaffUser');
  return actor;
}

/** @template T @param {(client:import('pg').PoolClient)=>Promise<T>} execute */
async function transaction(execute) {
  const client=await pool.connect();
  try {
    await client.query('BEGIN');
    const response=await execute(client);
    await client.query('COMMIT');
    return response;
  } catch(error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {client.release();}
}

/** @param {import('pg').QueryResultRow[]} rows */
function page(rows) {
  return {items:rows.slice(0,20),next:rows.length>20?rows[19].id:null};
}

export class StaffUsersController {
  /** @param {Request} request */
  async list(request) {
    await staff(request);
    const {cursor,q}=parse(staffUserQuery,request.query);
    const {rows}=await pool.query(`SELECT ${fields} FROM users WHERE deleted_at IS NULL AND ($1::uuid IS NULL OR id<$1)
      AND ($2::text IS NULL OR email::text ILIKE $2||'%' OR phone_e164=$2 OR id::text=$2)
      ORDER BY id DESC LIMIT 21`,[cursor??null,q||null]);
    return staffUserPage.parse(page(rows));
  }

  /** @param {Request} request */
  async update(request) {
    const actor=await staff(request);
    const id=parse(viewingId,request.params.id), input=parse(staffUserUpdate,request.body);
    if(id===actor.id) throw new ForbiddenException();
    return transaction(async db=>{
      const {rows:[previous]}=await db.query(`SELECT ${fields} FROM users WHERE id=$1 AND deleted_at IS NULL FOR UPDATE`,[id]);
      if(!previous) throw new NotFoundException();
      if(previous.role==='ADMIN' || input.role==='ADMIN') throw new ForbiddenException();
      if(previous.status==='PENDING_DELETION') throw new ConflictException();
      const changedAccess=previous.role!==input.role||previous.status!==input.status;
      const {rows:[row]}=await db.query(`UPDATE users SET role=$2,status=$3,is_verified_badge=$4,trusted_publisher=$5,
        token_version=token_version+$6,updated_at=now() WHERE id=$1 RETURNING ${fields}`,
      [id,input.role,input.status,input.verified,input.trusted,Number(changedAccess)]);
      if(changedAccess) await db.query('UPDATE refresh_tokens SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL',[id]);
      if(changedAccess||previous.verified!==input.verified) await db.query(`
        INSERT INTO outbox_events(event,aggregate_id,payload)
        SELECT 'property.owner_changed',id,jsonb_build_object('schemaVersion',1,'version',version)
        FROM properties WHERE owner_id=$1 AND status='PUBLISHED'`,[id]);
      await db.query("INSERT INTO audit_logs(actor_id,event,resource_id,changes) VALUES ($1,'staff.user_updated',$2,$3)",[actor.id,id,{
        before:{role:previous.role,status:previous.status,verified:previous.verified,trusted:previous.trusted},after:input,
      }]);
      return staffUser.parse(row);
    });
  }

  /** @param {Request} request */
  async sessions(request) {
    await staff(request);
    const id=parse(viewingId,request.params.id), cursor=parse(viewingId.optional(),request.query.cursor);
    const {rows}=await pool.query(`SELECT family_id AS id,platform,created_at AS "lastSeen" FROM refresh_tokens
      WHERE user_id=$1 AND revoked_at IS NULL AND expires_at>now() AND ($2::uuid IS NULL OR family_id<$2)
      ORDER BY family_id DESC LIMIT 21`,[id,cursor??null]);
    const entries=page(rows);
    return staffSessions.parse({...entries,items:entries.items.map(row=>({...row,lastSeen:row.lastSeen.toISOString()}))});
  }

  /** @param {Request} request */
  async revoke(request) {
    const actor=await staff(request);
    const id=parse(viewingId,request.params.id), sessionId=parse(viewingId,request.params.sessionId);
    if(id===actor.id) throw new ForbiddenException();
    return transaction(async db=>{
      const {rows:[owner]}=await db.query('SELECT role FROM users WHERE id=$1 AND deleted_at IS NULL FOR UPDATE',[id]);
      if(!owner) throw new NotFoundException();
      if(owner.role==='ADMIN') throw new ForbiddenException();
      const revoked=await db.query(`UPDATE refresh_tokens SET revoked_at=now()
        WHERE user_id=$1 AND family_id=$2 AND revoked_at IS NULL`,[id,sessionId]);
      if(!revoked.rowCount) throw new NotFoundException();
      await db.query("INSERT INTO audit_logs(actor_id,event,resource_id) VALUES ($1,'staff.session_revoked',$2)",[actor.id,sessionId]);
      return staffSessionRevoked.parse({revoked:true});
    });
  }
}
Controller('v1/admin/users')(StaffUsersController);

/** @param {keyof StaffUsersController} key @param {typeof Get} method @param {string} path @param {string} operation
 * @param {z.ZodType} result */
function route(key,method,path,operation,result) {
  const target=StaffUsersController.prototype;
  const descriptor=Object.getOwnPropertyDescriptor(target,key);
  if(!descriptor) throw new Error('Missing staff user route');
  method(path)(target,key,descriptor);
  Req()(target,key,0);
  Header('Cache-Control','private, no-store')(target,key,descriptor);
  ApiOperation({operationId:operation})(target,key,descriptor);
  const {$schema,...schema}=z.toJSONSchema(result,{target:'openapi-3.0'});
  ApiResponse({status:200,schema:/** @type {import('@nestjs/swagger').SchemaObject} */(schema)})(target,key,descriptor);
  if(path.includes(':id')) ApiParam({name:'id',type:String})(target,key,descriptor);
  if(path.includes(':sessionId')) ApiParam({name:'sessionId',type:String})(target,key,descriptor);
  if(key==='list'||key==='sessions') ApiQuery({name:'cursor',type:String,required:false})(target,key,descriptor);
  if(key==='list') ApiQuery({name:'q',type:String,required:false})(target,key,descriptor);
  if(key==='update') {
    const {$schema:unused,...body}=z.toJSONSchema(staffUserUpdate,{target:'openapi-3.0'});
    void unused;
    ApiBody({schema:/** @type {import('@nestjs/swagger').SchemaObject} */(body)})(target,key,descriptor);
  }
  for(const status of [400,401,403,404,409]) {
    ApiResponse({status,content:{'application/problem+json':{schema:problemSchema}}})(target,key,descriptor);
  }
}
route('list',Get,'','listStaffUsers',staffUserPage);
route('update',Patch,':id','updateStaffUser',staffUser);
route('sessions',Get,':id/sessions','listStaffUserSessions',staffSessions);
route('revoke',Delete,':id/sessions/:sessionId','revokeStaffUserSession',staffSessionRevoked);
