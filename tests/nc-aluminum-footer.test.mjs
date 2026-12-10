import test from 'node:test';
import assert from 'node:assert/strict';
import {parseNcAluminumWorkbook} from '../src/domain/nc-aluminum-importer.js';

const headers=['Consecutivo','Estado','Referencia','Creación','Reserva','Peso Kg','Semana Prog'];
const nc={Consecutivo:1000001,Estado:'Consultada',Referencia:'PERFIL-001',Reserva:8000001};
const total={Consecutivo:'Total',Reserva:8000001,'Peso Kg':2.18};
const filters={Consecutivo:'Filtros aplicados: \nubicacion_bodega es esw3'};
function parse(rows,columns=headers){
 const sheet=Object.fromEntries(columns.map((v,i)=>['0:'+i,{v}]));
 sheet['!ref']='A1:G8';
 const xlsx={utils:{decode_range:()=>({s:{r:0,c:0},e:{r:7,c:columns.length-1}}),
  encode_cell:({r,c})=>[r,c].join(':'),sheet_to_json:()=>rows}};
 return parseNcAluminumWorkbook(xlsx,{SheetNames:['Export'],Sheets:{Export:sheet}});
}

test('descarta solo el pie de Nova+ y conserva idénticas las NC reales',()=>{
 assert.deepEqual(parse([nc,total,{},filters]),parse([nc]));
 assert.deepEqual(parse([nc,total]),parse([nc]));
 assert.deepEqual(parse([nc,filters]),parse([nc]));
});
test('mantiene las filas dudosas para que el servidor pueda rechazarlas',()=>{
 const rows=[nc,total,{Consecutivo:'Total',Estado:'Consultada',Referencia:'X'},
  {Consecutivo:1000002,Estado:''},{Consecutivo:'Filtros aplicados: texto',Referencia:'X'},
  {Consecutivo:'Total',Reserva:'no numérico'}];
 assert.equal(parse(rows).length,rows.length);
 assert.equal(parse([nc,total,nc]).length,3);
});
test('rechaza Vidrio o un formato mezclado aunque termine con ese pie',()=>{
 assert.throws(()=>parse([total,filters],['Consecutivo','estado_nc','Semana Prog','fecha_generacion_nc','Orden']),/Vidrio/);
 assert.throws(()=>parse([nc,total,filters],[...headers,'estado_nc']),/Vidrio/);
});
