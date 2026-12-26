import test from 'node:test';
import assert from 'node:assert/strict';
import {receptionAluminumSummary,receptionQuantitySummary} from '../src/domain/reception-table.js';

const warehouse='PENDIENTE_BODEGA',supply='PENDIENTE_ABASTECIMIENTO',delivered='ALUMINIO_ENTREGADO';
const rows=[
 {reserva:'RECEIVED-W1',cantidad:100,estado:'RECIBIDA',legalizada:false,completa:false},
 {reserva:'RECEIVED-W2',cantidad:200,estado:'RECIBIDA',legalizada:false,completa:false},
 {reserva:'PENDING-W',cantidad:30,estado:'PENDIENTE_POR_RECIBIR'},
 {reserva:'PENDING-S',cantidad:400,estado:'PENDIENTE_POR_RECIBIR'},
 {reserva:'RECEIVED-D',cantidad:500,estado:'RECIBIDA',legalizada:false}
];
const states=new Map([['RECEIVED-W1',warehouse],['RECEIVED-W2',warehouse],['PENDING-W',warehouse],['PENDING-S',supply],['RECEIVED-D',delivered]]);
test('Recepción: separa total semanal, recibidas SGP y pendientes, sin descontar dos veces la legalización',()=>{
 const before=structuredClone(rows),summary=receptionQuantitySummary(rows,states);
 assert.equal(summary.total.windows,1230);assert.equal(summary.received.windows,800);assert.equal(summary.pending.windows,430);
 assert.equal(summary.warehouse.windows,30);assert.equal(summary.supply.windows,400);
 assert.equal(summary.total.windows,summary.received.windows+summary.pending.windows);
 const tracking=receptionAluminumSummary(rows,states);
 assert.equal(tracking.cards[warehouse].windows,330);assert.equal(tracking.cards[supply].windows,400);
 assert.deepEqual(rows,before);
});
test('Recepción: deduplica reserva y mantiene cero sin inventar cantidad',()=>{
 const summary=receptionQuantitySummary([...rows,rows[0],{...rows[0],reserva:' RECEIVED-W1 ',cantidad:'100'},{reserva:'ZERO',cantidad:0,estado:'PENDIENTE'}],new Map([...states,['ZERO',warehouse]]));
 assert.equal(summary.total.windows,1230);assert.equal(summary.received.windows,800);assert.equal(summary.pending.windows,430);
 assert.equal(summary.total.reservations,6);assert.equal(summary.pending.reservations,3);
 assert.equal(receptionQuantitySummary([],new Map()).total.windows,0);
});
test('Recepción: cantidades desconocidas invalidan solo los totales afectados',()=>{
 for(const cantidad of [null,undefined,'',NaN,-1]){
  const summary=receptionQuantitySummary([...rows,{reserva:'UNKNOWN',cantidad,estado:'PENDIENTE'}],new Map([...states,['UNKNOWN',warehouse]]));
  assert.equal(summary.total.windows,null);assert.equal(summary.pending.windows,null);assert.equal(summary.received.windows,800);
  assert.equal(summary.warehouse.windows,null);assert.equal(summary.total.unknownQuantities,1);
 }
 const conflict=receptionQuantitySummary([...rows,{...rows[0],cantidad:101}],states);
 assert.equal(conflict.total.windows,null);assert.equal(conflict.received.windows,null);assert.equal(conflict.pending.windows,430);
});
test('Recepción: una identidad con estados físicos contradictorios no se asigna a un grupo',()=>{
 const summary=receptionQuantitySummary([...rows,{...rows[0],estado:'PENDIENTE'}],states);
 assert.equal(summary.total.windows,1230);assert.equal(summary.received.windows,null);assert.equal(summary.pending.windows,null);assert.equal(summary.conflictingReception,1);
});
test('Recepción: Seguimiento ausente o mixto no borra recepción ni pendientes físicos',()=>{
 for(const state of [undefined,'CONFLICTO','SIN_DATO']){
  const index=new Map(states);if(state)index.set('PENDING-W',state);else index.delete('PENDING-W');
  const summary=receptionQuantitySummary(rows,index);
  assert.equal(summary.pending.windows,430);assert.equal(summary.unclassifiedPending,1);assert.equal(summary.warehouse.windows,0);assert.equal(summary.supply.windows,400);
 }
 const failed=receptionQuantitySummary(rows,new Map());assert.equal(failed.received.windows,800);assert.equal(failed.pending.windows,430);assert.equal(failed.unclassifiedPending,2);
});
test('Recepción: entregada en Seguimiento sin recepción se mantiene pendiente con advertencia',()=>{
 const summary=receptionQuantitySummary([{reserva:'INCONSISTENT',cantidad:5,estado:'PENDIENTE'}],new Map([['INCONSISTENT',delivered]]));
 assert.equal(summary.total.windows,5);assert.equal(summary.received.windows,0);assert.equal(summary.pending.windows,5);assert.equal(summary.deliveredWithoutReception,1);
});
test('Recepción: sin identidad no ofrece conciliación numérica falsa',()=>{
 const summary=receptionQuantitySummary([...rows,{reserva:' ',cantidad:4,estado:'RECIBIDA'}],states);
 assert.equal(summary.unidentified,1);assert.equal(summary.total.windows,null);assert.equal(summary.received.windows,null);assert.equal(summary.pending.windows,null);
});

test('sumatoria local: 97 -> 86 y combinación por tipo; grupos no duplican reservas', async()=>{
 const {receptionFilteredSummary,filterReceptionRows}=await import('../src/domain/reception-table.js');
 const rows=[9,9,10,8,29,5,4,12,2,9].map((cantidad,i)=>({reserva:'QA'+i,cantidad,semana_prog:52,sistema:i<8?'A':i===8?'B':'C',tipo_reserva:[2,3,4,9].includes(i)?'RETAIL':'PROYECTO',estado:'PENDIENTE',acabado:i<5?'BLANCO':'NEGRO'}));
 const states=new Map(),all=receptionFilteredSummary(rows,rows,states);
 assert.equal(all.windows,97);assert.equal(all.reservations,10);
 const filtered=filterReceptionRows(rows,{filters:{system:['"A"']},sort:null},states);
 const result=receptionFilteredSummary(filtered,rows,states);
 assert.equal(result.windows,86);assert.equal(result.reservations,8);
 assert.deepEqual(result.groups.map(g=>[g.label,g.windows,g.reservations]),[['PROYECTO',39,5],['RETAIL',47,3]]);
 const combined=filterReceptionRows(rows,{filters:{system:['"A"'],type:['"RETAIL"']},sort:'quantity',direction:'desc'},states);
 assert.equal(receptionFilteredSummary(combined,rows,states).windows,47);
 assert.equal(receptionFilteredSummary([],rows,states).windows,0);
 assert.equal(receptionFilteredSummary(rows,rows,states,'system').groups.reduce((n,g)=>n+g.windows,0),97);
});
test('sumatoria no oculta conflictos ni cuenta una reserva repetida dos veces',async()=>{
 const {receptionFilteredSummary}=await import('../src/domain/reception-table.js');
 const a={reserva:'QA',cantidad:8,sistema:'A',tipo_reserva:'RETAIL',estado:'PENDIENTE'};
 const b={...a,sistema:'B'};
 const c={reserva:'QB',cantidad:3,sistema:'C',estado:'PENDIENTE'};
 let source=[a,b,c];
 const r=receptionFilteredSummary([a,b,c],source,new Map(),'system');
 assert.equal(r.windows,11);assert.equal(r.reservations,2);
 assert.deepEqual(r.groups.map(g=>[g.label,g.windows]),[['C',3],['MIXTO / por confirmar',8]]);
 assert.equal(receptionFilteredSummary([a],[a,{...b,cantidad:12}],new Map()).windows,null);
 assert.equal(receptionFilteredSummary([a],[a,{...a,estado:'RECIBIDA'}],new Map()).windows,null);
 assert.equal(receptionFilteredSummary([{reserva:'',cantidad:4}],[{reserva:'',cantidad:4}],new Map()).windows,null);
});
