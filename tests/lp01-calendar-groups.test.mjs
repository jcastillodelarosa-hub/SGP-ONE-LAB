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
