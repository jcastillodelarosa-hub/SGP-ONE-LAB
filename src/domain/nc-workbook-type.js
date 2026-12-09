const clean = value => value == null ? '' : String(value).trim();
export const ncHeaderKey = value => clean(value).normalize('NFD')
 .replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();

// Semana Prog identifies a planning week, not the NC material.
const signatures = {
 aluminio: {label:'Aluminio', required:['consecutivo','estado','referencia','creacion'], identity:['reserva','produccion'], foreign:['estado nc','fecha generacion nc']},
 vidrio: {label:'Vidrio', required:['consecutivo','estado nc','semana prog','fecha generacion nc'], identity:['orden','oves','orden sap'], foreign:['estado','referencia','creacion']},
};

export function assertNcWorkbookType(type, headers) {
 const signature=signatures[type];
 if(!signature)throw new Error('Tipo de NC no admitido.');
 const keys=headers.map(ncHeaderKey).filter(Boolean), observed=new Set(keys);
 const foreign=signature.foreign.filter(key=>observed.has(key));
 if(foreign.length){
  const other=type==='aluminio'?'Vidrio':'Aluminio';
  throw new Error(`El archivo trae columnas de NC de ${other} (${foreign.join(', ')}). Carga el Excel de NC de ${signature.label} en esta ventana.`);
 }
 const missing=signature.required.filter(key=>!observed.has(key));
 if(!signature.identity.some(key=>observed.has(key)))missing.push(signature.identity.join(' / '));
 if(missing.length)throw new Error(`El archivo no corresponde al formato de NC de ${signature.label}. Faltan columnas: ${missing.join(', ')}.`);
 const relevant=new Set([...signature.required,...signature.identity]);
 if(keys.some((key,index)=>relevant.has(key)&&keys.indexOf(key)!==index))
  throw new Error(`El Excel de NC de ${signature.label} contiene columnas de identificación duplicadas.`);
}

export function ncWorksheetRows(xlsx, workbook, type) {
 const sheet=workbook.Sheets[workbook.SheetNames[0]];
 if(!sheet?.['!ref'])throw new Error('El Excel no contiene una primera hoja con encabezados.');
 const range=xlsx.utils.decode_range(sheet['!ref']), headers=[];
 for(let col=range.s.c;col<=range.e.c;col++)
  headers.push(sheet[xlsx.utils.encode_cell({r:range.s.r,c:col})]?.v);
 assertNcWorkbookType(type,headers);
 return xlsx.utils.sheet_to_json(sheet,{defval:'',raw:true});
}
