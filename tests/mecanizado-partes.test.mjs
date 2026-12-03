import test from 'node:test';
import assert from 'node:assert/strict';
import {proposeParts,validateParts,coverageAmount,partDeliveryStatus} from '../src/domain/mecanizado-partes.js';
import {normalizeCarry,operationalLoad,workloadTotals} from '../src/domain/mecanizado-operational-load.js';
import {receptionGroupKey,filterReceptionRows} from '../src/domain/picking-reception-weeks.js';
import {reportQuantityGroups,summarizeDeliveryEvents} from '../src/domain/picking-delivery-report.js';
test('288 = 90 + 90 + 90 + 18; configured capacity can differ',()=>{
 assert.deepEqual(proposeParts(288,90),[90,90,90,18]);
 assert.deepEqual(proposeParts(81,40),[40,40,1]);
});
test('reject invalid capacity, quantity, date, shift and an overcommitted proposal',()=>{
 for(const qty of [0,-1,1.5,NaN,null,''])assert.throws(()=>proposeParts(qty,90));
 for(const cap of [0,-1,2.5,null,''])assert.throws(()=>proposeParts(288,cap));
 const p={cantidad:90,fecha:'2026-10-30',turno:'TURNO 1',prioridad:1};
 assert.equal(validateParts([p],198)[0].cantidad,90);
 for(const row of [{...p,cantidad:199},{...p,fecha:'2026-02-30'},{...p,turno:''},{...p,prioridad:0}])assert.throws(()=>validateParts([row],198));
 assert.throws(()=>validateParts([p,p,p],198));
});
test('partial coverage is quantitative and legacy coverage retains its meaning',()=>{
 assert.equal(coverageAmount({cantidad:288,cantidad_programada:90,estado_orden:'PARCIAL'}),90);
 assert.equal(coverageAmount({cantidad:288,estado_orden:'PROGRAMADA'}),288);
 assert.equal(coverageAmount({cantidad:288,estado_orden:'REVISAR'}),0);
});
test('same production P2/P3 are independent carries; duplicate P2 is counted once',()=>{
 const p={reserva:'R',key_produccion:'8642595|PANELES_2',produccion:'8642595',sistema:'S',cantidad:90,estado:'SIN INICIAR'};
 const rows=normalizeCarry([{...p,parte_id:'p2',id_programacion_origen:'p2'},{...p,parte_id:'p3',id_programacion_origen:'p3'},{...p,parte_id:'p2',id_programacion_origen:'p2'}],'2026-10-30','TURNO 1');
 const model=operationalLoad([],rows,[],['2026-10-30']);
 assert.equal(model.rows.length,2);assert.equal(workloadTotals(model.rows).arrastre,180);
});
test('reports sum explicit windows; two parts remain one production',()=>{
 const a={id_programacion:'p1',parte_id:'p1',key_produccion_parte:'8642595|PANELES_2',produccion:'8642595',sistema:'S',cantidad_produccion:90};
 const rows=[{...a,id_entrega:'e1',cantidad_ventanas_entregadas:40},{...a,id_entrega:'e2',cantidad_ventanas_entregadas:50},{...a,id_programacion:'p2',parte_id:'p2',id_entrega:'e3',cantidad_ventanas_entregadas:18}];
 assert.deepEqual(reportQuantityGroups(rows).get('S'),{known:180,actual:108,unknown:0});
 assert.equal(summarizeDeliveryEvents(rows).produccionesUnicas,1);
});

test('90 ventanas registradas no ocultan una reposición de material pendiente',()=>{
 assert.deepEqual(partDeliveryStatus({cantidad_ventanas:90,cantidad_entregada:90,pdt_abiertos:1}),{remaining:0,materialPending:true,done:false});
 assert.equal(partDeliveryStatus({cantidad_ventanas:90,cantidad_entregada:90,pdt_abiertos:0}).done,true);
 assert.equal(partDeliveryStatus({cantidad_ventanas:90,cantidad_entregada:40,pdt_abiertos:0}).remaining,50);
});

test('Recepción separa P1/P2 aunque compartan prioridad semanal y permite buscar el distintivo',()=>{
 const p1={reserva:'R',parte:'1.1',parte_id:'P1-uuid',identificador_parte:'8642595-P1',semana:44};
 const p2={...p1,parte_id:'P2-uuid',identificador_parte:'8642595-P2'};
 assert.notEqual(receptionGroupKey(p1),receptionGroupKey(p2));
 assert.equal(receptionGroupKey(p1),receptionGroupKey({...p1,id_entrega:'otra entrega misma parte'}));
 assert.deepEqual(filterReceptionRows([p1,p2],{search:'8642595-P1'}),[p1]);
});

import {reservationPartsModel} from '../src/domain/mecanizado-partes.js';
test('el saldo y el historial corresponden sólo a la reserva activa',()=>{
const data={original:12,programada:6,disponible:6,por_reserva:{'QA-A':{original:6,programada:6,disponible:0},'QA-B':{original:6,programada:0,disponible:6}},partes:[{reserva:'QA-A',id:'a'},{reserva:'QA-B',id:'b'}]};
assert.deepEqual(reservationPartsModel(data,'QA-A').partes.map(x=>x.id),['a']);
const b=reservationPartsModel(data,'QA-B');
assert.deepEqual([b.original,b.programada,b.disponible,b.partes[0].id],[6,0,6,'b']);
const part=n=>[{cantidad:n,prioridad:1,fecha:'2026-01-12',turno:'TURNO 1'}];
assert.equal(validateParts(part(6),b.disponible)[0].cantidad,6);
assert.throws(()=>validateParts(part(7),b.disponible),/superan/);
assert.throws(()=>reservationPartsModel(data,'QA'),/verificado/);
assert.throws(()=>reservationPartsModel({...data,reparto_requiere_revision:true},'QA-B'),/revisión/);
const old={partes:[],original:10,disponible:4};
assert.equal(reservationPartsModel(old,'otra'),old);
});
