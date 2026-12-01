import test from 'node:test';import assert from 'node:assert/strict';
import {createPlannerWriter} from '../../src/services/lp01-planner-write.js';
const name='sgp_linea_plan_programar',params={p_key_produccion:'QA',p_fecha:'2026-11-12',p_turno:1,p_cantidad:4,p_prioridad:1};
function setup(){const m=new Map();let n=0;return {m,storage:{getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)},uuid:()=>`00000000-0000-4000-8000-${String(++n).padStart(12,'0')}`,promptReason:()=> 'Prioridad solicitada'};}
const ok=async(n,p)=>({data:{requestId:p.p_request_id,result:{assignmentId:'a'},planVersions:[]}});
test('durable request retains reason and UUID after uncertain transport; no token stored',async()=>{const env=setup();let id;let w=createPlannerWriter(env);await assert.rejects(w({name,params,send:async(n,p)=>{id=p.p_request_id;throw Error('network')}}));assert.equal(env.m.size,1);w=createPlannerWriter(env);await w({name,params,send:async(n,p)=>{assert.equal(p.p_request_id,id);assert.equal(p.p_motivo,'Prioridad solicitada');return ok(n,p)}});assert.equal(env.m.size,0);});
test('changed payload blocked while receipt uncertain; no legacy fallback',async()=>{const env=setup(),w=createPlannerWriter(env);await assert.rejects(w({name,params,send:async()=>{throw Error('network')}}));let sent=false;await assert.rejects(w({name,params:{...params,p_cantidad:5},send:async()=>{sent=true}}),/mismos datos/);assert.equal(sent,false);});
test('group replay retains per-production UUID and returns only server authenticated receipt',async()=>{const env=setup(),w=createPlannerWriter(env),ids=[];const send=async(n,p)=>{ids.push(p.p_request_id);return ok(n,p)};await w({name,params,send,requestScope:'batch|QA'});await w({name,params,send,requestScope:'batch|QA'});assert.equal(ids.length,2);assert.equal(ids[0],ids[1]);});
test('SQL rollback allows corrected request; invalid receipt remains pending',async()=>{const env=setup(),w=createPlannerWriter(env);await assert.rejects(w({name,params,send:async()=>({error:{code:'P0001',message:'invalid'}})}));assert.equal(env.m.size,0);await assert.rejects(w({name,params,send:async()=>({data:{}})}),/no confirmada/);assert.equal(env.m.size,1);});
test('cancelled or empty motive never calls RPC',async()=>{for(const value of [null,'']){let sent=false;const env=setup();await assert.rejects(createPlannerWriter({...env,promptReason:()=>value})({name,params,send:async()=>{sent=true}}));assert.equal(sent,false);assert.equal(env.m.size,0);}});
test('initial drop writes the automatic audit reason without prompting; moves still prompt',async()=>{
 const env=setup();let prompts=0;
 const write=createPlannerWriter({...env,promptReason:()=>{prompts++;return 'Reorganizar turno'}});
 await write({name,params,reason:'Programación inicial',send:async(n,p)=>{assert.equal(p.p_motivo,'Programación inicial');return ok(n,p)}});
 assert.equal(prompts,0);
 await write({name:'sgp_linea_plan_mover',params:{p_asignacion:'QA'},reason:'Programación inicial',send:async(n,p)=>{assert.equal(p.p_motivo,'Reorganizar turno');return ok(n,p)}});
 assert.equal(prompts,1);
});
