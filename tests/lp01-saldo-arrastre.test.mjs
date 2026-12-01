import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../src/modules/lp01-workspace-e3.js',import.meta.url),'utf8');
const start=source.indexOf('  let dropSelection = null;');
const end=source.indexOf('  const makeDraggable',start);
assert.ok(start>=0&&end>start);
const section=source.slice(start,end);
const target={dataset:{lpDate:'2026-12-03',lpShift:'2'}};

function fixture({groupError=false}={}){
 const rows=new Map(Object.entries({A:3,B:'1',C:0,D:null,E:1.5,F:'',G:1}).map(([key,saldo_ensamble])=>[key,{saldo_ensamble,produccion:key}]));
 const el=()=>({children:[],events:{},value:'1',hidden:false,disabled:false,textContent:'',
  addEventListener(name,fn){this.events[name]=fn},append(node){this.children.push(node)},
  replaceChildren(){this.children=[]},closest(){return this.label??=el()}});
 const els=new Map();
 const get=id=>{if(!els.has(id))els.set(id,el());return els.get(id)};
 const confirmation=Object.assign(el(),{open:false,querySelector:id=>get(id.replace(/^#/,'')),showModal(){this.open=true},close(){this.open=false;this.events.close?.()}});
 const calls=[],selectedStatus=el();
 const context=vm.createContext({confirmation,selectedStatus,document:{createElement:el,getElementById:get},rowFor:key=>rows.get(key),crypto:{randomUUID:()=> 'group-1'},
  window:{SGPLinePlanner:{
   programGroup:async args=>{calls.push(['group',args]);return {aceptadas:args.items.slice(0,groupError?2:3),rechazadas:groupError?[{key_produccion:'G',motivo:'Saldo ya asignado'}]:[],ventanas_programadas:groupError?4:5}},
   programDirect:async args=>calls.push(['single',args]),
   moveDirect:async args=>calls.push(['move',args])
  }}
 });
 vm.runInContext(section,context);
 return {get,confirmation,calls,selectedStatus,open:selection=>context.openDrop(selection,target),
  submit:()=>get('form').events.submit({preventDefault(){}})};
}
const group={kind:'group',keys:['A','B','C','D','E','F','G','G'],label:'Parte 2.1'};
test('drop part or reserve: only positive assembly balances, no quantity fields or writes before confirmation',async()=>{
 const f=fixture();f.open(group);
 assert.equal(f.get('lp01QuantityLabel').hidden,true);
 assert.equal(f.get('lp01DropQuantity').required,false);
 assert.equal(f.get('lp01DropQuantity').disabled,true);
 assert.match(f.get('lp01DropWarning').textContent,/5 unidades.*3 órdenes/);
 assert.equal(f.get('lp01DropMessage').textContent,'1 sin saldo · 3 sin saldo válido');
 assert.deepEqual(f.get('lp01DropGroup').children[0].children.map(n=>n.textContent),['A · 3','B · 1','G · 1']);
 assert.equal(f.calls.length,0);await f.submit();
 assert.deepEqual(JSON.parse(JSON.stringify(f.calls)),[['group',{requestId:'group-1',day:'2026-12-03',shift:'2',items:[
  {key_produccion:'A',cantidad:3,prioridad:1},{key_produccion:'B',cantidad:1,prioridad:1},{key_produccion:'G',cantidad:1,prioridad:1}],reason:'Programación inicial'}]]);
 assert.equal(f.confirmation.open,false);
});
test('single uses its balance and does not send a zero/missing-balance order',async()=>{
 const f=fixture();f.open('C');assert.equal(f.get('lp01DropSubmit').hidden,true);await f.submit();assert.equal(f.calls.length,0);
 f.get('lp01DropCancel').onclick();f.open('D');await f.submit();assert.equal(f.calls.length,0);
 f.get('lp01DropCancel').onclick();f.open('A');assert.match(f.get('lp01DropWarning').textContent,/3 unidades/);
 await f.submit();assert.deepEqual(JSON.parse(JSON.stringify(f.calls)),[['single',{key:'A',day:'2026-12-03',shift:'2',quantity:3,priority:1,reason:'Programación inicial'}]]);
});
test('partial success identifies unconfirmed orders without enabling another submission',async()=>{
 const f=fixture({groupError:true});f.open(group);await f.submit();
 assert.equal(f.confirmation.open,true);
 assert.equal(f.get('lp01DropSubmit').hidden,true);
 assert.match(f.get('lp01DropMessage').textContent,/2 órdenes guardadas.*G: Saldo ya asignado/);
 await f.submit();assert.equal(f.calls.length,1);
});
test('move keeps optional split by quantity and existing audit path',async()=>{
 const f=fixture();f.open({kind:'move',assignment:{id:'ID1',fecha:'2026-12-02',turno:1,cantidad:8,prioridad:2}});
 assert.equal(f.get('lp01QuantityLabel').hidden,false);
 assert.equal(f.get('lp01DropQuantity').disabled,false);assert.equal(f.get('lp01DropQuantity').value,'8');
 f.get('lp01DropQuantity').value='3';await f.submit();
 assert.deepEqual(JSON.parse(JSON.stringify(f.calls)),[['move',{assignment:'ID1',day:'2026-12-03',shift:'2',quantity:3,priority:2}]]);
});
