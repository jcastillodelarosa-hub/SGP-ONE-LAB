import test from 'node:test';
import assert from 'node:assert/strict';
import {assertNcWorkbookType,ncWorksheetRows} from '../src/domain/nc-workbook-type.js';

const al=['Consecutivo','Estado','Referencia','Creación','Reserva','Producción','Semana','No.Cortes','Proyecto'];
const glass=['consecutivo','estado_nc','Semana Prog','fecha_generacion_nc','Orden','OVES','Semana prod','Proyecto'];
test('valida el formato esperado y rechaza cada cruce',()=>{
 assert.doesNotThrow(()=>assertNcWorkbookType('aluminio',al));
 assert.doesNotThrow(()=>assertNcWorkbookType('vidrio',glass));
 assert.throws(()=>assertNcWorkbookType('vidrio',al),/columnas de NC de Aluminio/);
 assert.throws(()=>assertNcWorkbookType('aluminio',glass),/columnas de NC de Vidrio/);
});
test('una semana programada adicional no convierte un Excel de Aluminio en Vidrio',()=>{
 const actual=[...al,' Semana Prog. '];
 assert.doesNotThrow(()=>assertNcWorkbookType('aluminio',actual));
 assert.throws(()=>assertNcWorkbookType('vidrio',actual),/columnas de NC de Aluminio/);
 assert.throws(()=>assertNcWorkbookType('aluminio',['Consecutivo','Semana Prog.']),/Faltan columnas/);
 assert.throws(()=>assertNcWorkbookType('aluminio',[...actual,'estado_nc']),/columnas de NC de Vidrio \(estado nc\)/);
});
test('no confía en encabezados comunes, mezclados o duplicados',()=>{
 for(const type of ['aluminio','vidrio']){
  assert.throws(()=>assertNcWorkbookType(type,['Consecutivo','Proyecto','Semana']),/Faltan columnas/);
  assert.throws(()=>assertNcWorkbookType(type,[...al,...glass]),/El archivo trae columnas/);
 }
 assert.throws(()=>assertNcWorkbookType('vidrio',[...glass,' ESTADO NC ']),/duplicadas/);
});
test('lee y valida la cabecera antes de convertir filas del Excel',()=>{
 let read=0;
 const xlsx={utils:{decode_range:()=>({s:{r:3,c:2},e:{r:5,c:2+glass.length-1}}),
  encode_cell:({r,c})=>[r,c].join(':'),sheet_to_json:()=>{read++;return [{consecutivo:1}];}}};
 const sheet=Object.fromEntries(glass.map((v,i)=>['3:'+(i+2),{v}]));sheet['!ref']='C4:J6';
 const wb={SheetNames:['Reporte'],Sheets:{Reporte:sheet}};
 assert.throws(()=>ncWorksheetRows(xlsx,wb,'aluminio'),/Vidrio/);
 assert.equal(read,0);
 assert.deepEqual(ncWorksheetRows(xlsx,wb,'vidrio'),[{consecutivo:1}]);
 assert.equal(read,1);
 assert.throws(()=>ncWorksheetRows(xlsx,{SheetNames:[],Sheets:{}},'vidrio'),/primera hoja/);
});
