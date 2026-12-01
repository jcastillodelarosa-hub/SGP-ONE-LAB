import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../planner-operations-v326.js',import.meta.url),'utf8');
const start=source.indexOf('const calendarOpen=new Set();');
const end=source.indexOf('function renderViews(){',start);
assert.ok(start>=0&&end>start);
function fixture(){
 const el=tag=>({tag,dataset:{},children:[],textContent:'',open:false,append(...nodes){this.children.push(...nodes)},insertAdjacentHTML(){}});
 let groupEls=[];
 const context=vm.createContext({document:{createElement:el,addEventListener(){}},viewContent:{querySelectorAll:()=>groupEls},sum:(items,key)=>items.reduce((s,x)=>s+Number(x[key]||0),0),
 escape:String,alertMarkup:()=>'',window:{SGPLP01ReadContext:{forKey:key=>key==='A'?{reserve:'91001',glass:{parte:'2.1'}}:null}}});
 vm.runInContext(source.slice(start,end),context);
 return {context,cell:()=>el('section'),setGroups:els=>{groupEls=els}};
}
test('same reserve/part becomes a reusable hierarchy with accurate quantity and intact order cards',()=>{
 const {context,cell,setGroups}=fixture(),target=cell();
 const rows=[{key_produccion:'A',id:'A-1',cantidad:3,prioridad:1},{key_produccion:'B',id:'B-1',reserva:'91001',parte:'2.1',cantidad:1,prioridad:2},{key_produccion:'C',id:'C-1',reserva:'91001',parte:'3',cantidad:1,prioridad:3},{key_produccion:'D',id:'D-1',cantidad:2,prioridad:4}];
 const orderMeta=new Map([['A',{reserva_al:'91001'}],['D',{reserva_al:'91001, 91002'}]]);
 const scope=['PANELES_2','2026-12-03',1];
 context.renderCalendarAssignments(target,rows,orderMeta,scope);
 const [reserve,unknown]=target.children;assert.equal(reserve.tag,'details');assert.equal(reserve.open,false);assert.equal(unknown.dataset.lpAssignment,'D-1');
 assert.equal(reserve.children[0].children[0].textContent,'Reserva 91001');
 assert.equal(reserve.children[0].children[1].textContent,'3 órdenes · 5 und.');
 const part=reserve.children[1];assert.equal(part.children[0].children[0].textContent,'Parte 2.1');assert.equal(part.children[0].children[1].textContent,'2 órdenes · 4 und.');
 assert.deepEqual(part.children.slice(1).map(c=>c.dataset.lpAssignment),['A-1','B-1']);assert.ok(part.children.slice(1).every(c=>c.draggable));
 reserve.open=true;part.open=true;setGroups([reserve,part]);context.saveCalendarGroupState();
 const redraw=cell();context.renderCalendarAssignments(redraw,rows,orderMeta,scope);
 assert.equal(redraw.children[0].open,true);assert.equal(redraw.children[0].children[1].open,true);assert.equal(redraw.children[0].children[2].open,false);
 const otherShift=cell();context.renderCalendarAssignments(otherShift,rows,orderMeta,['PANELES_2','2026-12-03',2]);assert.equal(otherShift.children[0].open,false);
});
test('no guessed part or duplicate across shared reserves; saved reserve wins over conflicting current context',()=>{
 const {context}=fixture(),r=(a,b,c)=>JSON.parse(JSON.stringify(context.calendarGrouping(a,b,c)));
 assert.equal(r({reserva:'91001,91002'},{reserva:'91001'},{reserve:'91001',glass:{parte:'3'}}),null);
 assert.deepEqual(r({reserva:'91001'},{reserva:'91002'},{reserve:'91002',glass:{parte:'3'}}),{reserve:'91001',part:''});
 assert.deepEqual(r({reserva:'91001'},{reserva:'91001'},{reserve:'91001',glass:{parte:'2.1,3'}}),{reserve:'91001',part:''});
});
test('capacity compares the true assembly remainder to the target, not 99 original units',()=>{
 const {context}=fixture();
 const cell=JSON.stringify(['2026-12-03',1]);
 const rows=[{id:'A1',fecha:'2026-12-03',turno:1,key_produccion:'A',cantidad:99,ejecutado:12,estado:'ABIERTA'},
 {id:'A1',fecha:'2026-12-03',turno:1,key_produccion:'A',cantidad:99,ejecutado:12,estado:'ABIERTA'},
 {id:'B1',fecha:'2026-12-03',turno:1,key_produccion:'B',cantidad:20,ejecutado:0,estado:'CANCELADA'},
 {id:'C1',fecha:'2026-12-03',turno:1,key_produccion:'C',cantidad:6,ejecutado:6,estado:'ABIERTA'}];
 const orders=new Map([['A',{saldo_ensamble:80}],['B',{saldo_ensamble:20}]]);
 const balance=context.calendarPendingByTurn(rows,orders).get(cell);
 assert.deepEqual(JSON.parse(JSON.stringify(balance)),{units:80,unknown:0});
 assert.equal(balance.units>90,false);
});
test('cross-shift excess and absent balance are partial instead of double counting or zero',()=>{
 const {context}=fixture();
 const orders=new Map([['A',{saldo_ensamble:8}],['B',{saldo_ensamble:null}],['C',{saldo_ensamble:3}]]);
 const rows=[['A',1,7,0],['A',2,7,0],['B',1,2,0],['C',1,3,0]].map(([key_produccion,turno,cantidad,ejecutado],i)=>({id:'row'+i,key_produccion,fecha:'2026-12-03',turno,cantidad,ejecutado,estado:'ABIERTA'}));
 const balances=context.calendarPendingByTurn(rows,orders);
 assert.deepEqual(JSON.parse(JSON.stringify(balances.get(JSON.stringify(['2026-12-03',1])))),{units:3,unknown:2});
 assert.deepEqual(JSON.parse(JSON.stringify(balances.get(JSON.stringify(['2026-12-03',2])))),{units:0,unknown:1});
});
test('option B uses a prominent right badge without changing the programmed amount',()=>{
 const {context}=fixture(), card=context.calendarAssignmentCard({id:'A-1',produccion:'Alpha',sistema:'ES-EL400',prioridad:1,cantidad:3});
 assert.match(card.innerHTML,/<strong>Alpha<\/strong><span class="lp-week-order-qty" aria-label="3 unidades programadas">3<\/span>/);
 assert.equal(card.draggable,true);
});
