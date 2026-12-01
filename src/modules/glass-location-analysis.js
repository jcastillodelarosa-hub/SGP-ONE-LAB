import {buildGlassLocationAnalysis} from '../domain/glass-location-analysis.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>Number(v||0).toLocaleString('es-CO',{maximumFractionDigits:1});
const pct=(a,b)=>b?num(a/b*100)+'%':'No aplica';
const weekLabel=v=>v?v.split('-').reverse().join(' · '):'Sin semana';
const csvCell=v=>'"'+String(v??'').replace(/^[=+@\-]/,"'$&").replaceAll('"','""')+'"';
export function mountGlassLocationAnalysis({host,stats,bindFilters,exportButton}){
 let input=null,model=null,view='productions',sort={key:null,dir:1};const filters={};let current=[];
 const columns={
  productions:[['weekLabel','Semana'],['reservationLabel','Reserva principal'],['part','Parte'],['name','Producción'],['qty','Vidrios ubicados'],['rackCount','Burros'],['sharedRackCount','Compartidos (físico)'],['concentrationLabel','En burro principal'],['distribution','Distribución']],
  racks:[['id','Burro'],['selectedReservationCount','Reservas seleccionadas'],['selectedPartCount','Partes seleccionadas'],['selectedProductionCount','Producciones seleccionadas'],['selectedQty','Vidrios seleccionados'],['otherSelectedWeekQty','Resto de la semana'],['otherWeekQty','Otras semanas'],['unknownWeekQty','Sin semana'],['statusLabel','Mezcla física']],
  groups:[['reservation','Reserva'],['part','Parte'],['productionCount','Producciones'],['qty','Vidrios ubicados'],['rackCount','Burros'],['sharedRackCount','Burros compartidos']]
 };
 function contents(rack){
  const table=(entries,qty)=>'<div class="table-wrap"><table><thead><tr><th>Semana</th><th>Reserva principal / parte</th><th>Producción</th><th>Vidrios</th></tr></thead><tbody>'+entries.map(c=>'<tr><td>'+esc(weekLabel(c.week))+'</td><td>'+esc(c.reservation||'Sin reserva')+' / '+esc(c.part||'Sin parte')+'</td><td>'+esc(c.name||c.key||'Sin identificar')+'</td><td>'+num(qty(c))+'</td></tr>').join('')+'</tbody></table></div>';
  const entries=rack.contents||[],selected=entries.filter(c=>c.selectedQty>0),rest=entries.filter(c=>c.qty>c.selectedQty);
  return '<div class="glass-analysis-detail"><strong>'+esc(rack.id)+' · '+num(rack.selectedQty)+' seleccionados / '+num(rack.totalQty)+' en el burro</strong>'
   +(selected.length?'<p>Vidrios de la selección</p>'+table(selected,c=>c.selectedQty):'')
   +(rest.length?'<p>Otros vidrios en el mismo burro (no suman a la selección)</p>'+table(rest,c=>c.qty-c.selectedQty):'')
   +(rack.unknownIdentity?'<p>Hay contenido sin identificar.</p>':'')
   +(rack.completenessUnknown?'<p>No se pudo contrastar el total del burro.</p>':'')
   +(rack.unknownReservation||rack.unknownPart?'<p>Hay vidrios sin asignación exacta de reserva o parte. Las reservas asociadas no se cuentan como ubicaciones separadas.</p>':'')
   +(rack.completenessWarning?'<p>'+esc(rack.completenessWarning)+'</p>':'')+'</div>';
 }
 function detail(row){
  if(view==='racks')return contents(row);
  if(view==='groups')return '<div class="glass-analysis-detail">'+(row.productions||[]).map(p=>'<p><strong>'+esc(p.name)+'</strong> · '+num(p.qty)+' vidrios · '+p.rackCount+' burros</p>').join('')+'</div>';
  return '<div class="glass-analysis-detail"><strong>'+esc(row.name)+'</strong> · '+num(row.windows)+' ventanas · '+num(row.qty)+' vidrios ubicados<p>Concentración = vidrio en el burro principal / vidrio ubicado de esta producción. No mide daños ni capacidad del burro.</p>'+(row.racks||[]).map(r=>{const full=model.racks.find(x=>x.id===r.id);return '<details><summary>'+esc(r.id)+' · <b>'+num(r.qty)+' vidrios de esta producción</b> · '+(r.completenessUnknown?'Contenido no contrastado':r.unknownIdentity?'Identidad incompleta':r.shared?'Compartido':'Exclusivo')+'</summary>'+(full?contents(full):'')+'</details>';}).join('')+'</div>';
 }
 function download(){
  const cols=columns[view],lines=[cols.map(x=>x[1]),...current.map(r=>cols.map(([key])=>r[key]))];
  lines.push([],['Detalle físico de los burros visibles'],['Burro','Semana','Reserva principal','Parte','Producción','Vidrios seleccionados','Otros vidrios en el burro']);
  const ids=new Set(view==='racks'?current.map(r=>r.id):current.flatMap(r=>r.rackIds||(r.racks||[]).map(x=>typeof x==='string'?x:x.id)));
  model.racks.filter(r=>ids.has(r.id)).forEach(r=>(r.contents||[]).forEach(c=>lines.push([r.id,weekLabel(c.week),c.reservation,c.part,c.name||c.key||'Sin identificar',c.selectedQty,c.qty-c.selectedQty])));
  const blob=new Blob(['\uFEFF'+lines.map(r=>r.map(csvCell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='SGP-ubicaciones-'+view+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 function render(){
  if(!model)return;
  const ps=model.productions,rs=model.racks;
  const {dispersedCount:dispersed,mixedSelectedRackCount:mixed,mixedRackCount:physical,multiReservationRackCount,multiPartRackCount}=model.summary;
  stats.innerHTML='<span>Producciones con ubicación<b>'+ps.length+'</b></span><span>En 2+ burros<b>'+dispersed+' / '+ps.length+' · '+pct(dispersed,ps.length)+'</b></span><span>Burros con 2+ producciones seleccionadas<b>'+mixed+' / '+rs.length+' · '+pct(mixed,rs.length)+'</b><small>'+physical+' con mezcla física total</small></span><span>Burros con varias reservas seleccionadas<b>'+multiReservationRackCount+'</b><small>'+multiPartRackCount+' con varias partes seleccionadas</small></span>';
  const base=(model[view]||[]).map(r=>({...r,weekLabel:weekLabel(r.week),reservationLabel:r.reservation||'',concentrationLabel:r.concentration==null?'No aplica':num(r.concentration*100)+'%',statusLabel:r.completenessUnknown?'Contenido no contrastado':r.unknownIdentity?'Identidad incompleta':r.shared?'Compartido':'Exclusivo'}));
  current=base.filter(r=>Object.entries(filters).every(([k,v])=>!v?.length||v.includes(String(r[k]??''))));
  if(sort.key)current.sort((a,b)=>{const av=a[sort.key],bv=b[sort.key];return (typeof av==='number'&&typeof bv==='number'?av-bv:String(av??'').localeCompare(String(bv??''),undefined,{numeric:true}))*sort.dir});
  const cols=columns[view];
  host.innerHTML='<div class="glass-analysis-notice">Los totales respetan los filtros. La mezcla física incluye otros vidrios del mismo burro, sin sumarlos a la selección.</div><div class="glass-analysis-views">'+[['productions','Por producción'],['racks','Por burro'],['groups','Por reserva / parte']].map(([key,label])=>'<button type="button" data-analysis-view="'+key+'" class="'+(key===view?'active':'')+'">'+label+'</button>').join('')+'<button type="button" data-analysis-clear>Limpiar columnas</button></div><p class="glass-analysis-caption">'+current.length+' de '+base.length+' filas. Indicadores: filtros de semana, estado y búsqueda; filtros de columna: tabla y exportación.</p><div class="table-wrap"><table class="glass-analysis-table"><thead><tr>'+cols.map(([key,label])=>'<th><button type="button" class="sheet-filter-btn" data-sheet-filter="'+key+'"><span>'+label+(sort.key===key?(sort.dir>0?' ▲':' ▼'):'')+'</span><span>▾</span></button></th>').join('')+'<th>Detalle</th></tr></thead><tbody>'+current.map((r,i)=>'<tr>'+cols.map(([key])=>'<td>'+esc(typeof r[key]==='number'?num(r[key]):r[key])+'</td>').join('')+'<td><button type="button" data-analysis-detail="'+i+'" aria-expanded="false">Ver detalle</button></td></tr><tr hidden data-analysis-expanded="'+i+'"><td colspan="'+(cols.length+1)+'">'+detail(r)+'</td></tr>').join('')+(current.length?'':'<tr><td colspan="'+(cols.length+1)+'">Sin ubicaciones para estos filtros.</td></tr>')+'</tbody></table></div>';
  bindFilters(host.querySelector('table'),()=>base,cols.map(([key,label])=>({key,label})),filters,(key,dir)=>{sort={key,dir};render()},render);
  host.querySelectorAll('[data-analysis-view]').forEach(b=>b.onclick=()=>{view=b.dataset.analysisView;Object.keys(filters).forEach(k=>delete filters[k]);sort={key:null,dir:1};render()});
  host.querySelector('[data-analysis-clear]').onclick=()=>{Object.keys(filters).forEach(k=>delete filters[k]);sort={key:null,dir:1};render()};
  host.querySelectorAll('[data-analysis-detail]').forEach(b=>b.onclick=()=>{const row=host.querySelector('[data-analysis-expanded="'+b.dataset.analysisDetail+'"]');row.hidden=!row.hidden;b.setAttribute('aria-expanded',String(!row.hidden));b.textContent=row.hidden?'Ver detalle':'Ocultar';});
  if(exportButton){exportButton.disabled=!current.length;exportButton.onclick=download;}
 }
 return {update(next){input=next;model=buildGlassLocationAnalysis(input);render();},export:download};
}
