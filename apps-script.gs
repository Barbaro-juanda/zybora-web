// Vincula este script a una hoja de cálculo nueva y ejecuta prepararHoja una vez.
const CABECERAS = ['fecha','lugar_qr','aprobacion','probabilidad_uso','universidades','gimnasios','centros_comerciales','aeropuertos','categorias','producto_eliminar','producto_faltante','mejoras'];
function salida(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.web && String(d.web).length) return salida({ok:true});
    const aprobaciones = ['Sí.','Sí, pero con algunos cambios.','No estoy seguro/a.','No.'];
    const lugares = ['universidades','gimnasios','centros_comerciales','aeropuertos'];
    const permitidas = ['Perfumes','Skincare','Cuidado personal e higiene','Maquillaje mini','Ninguna'];
    const uso = Number(d.probabilidad_uso);
    if (!aprobaciones.includes(d.aprobacion) || !Number.isInteger(uso) || uso < 1 || uso > 5 || !d.lugares || !lugares.every(k => ['Sí','No'].includes(d.lugares[k])) || !Array.isArray(d.categorias) || !d.categorias.length || d.categorias.some(x => !permitidas.includes(x)) || (d.categorias.includes('Ninguna') && d.categorias.length !== 1)) return salida({ok:false,error:'datos invalidos'});
    const texto = (v,max) => { const s = String(v || '').slice(0,max); return /^[\s]*[=+\-@]/.test(s) ? "'" + s : s; };
    const hoja = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Respuestas');
    if (!hoja || hoja.getRange(1,1,1,CABECERAS.length).getValues()[0].join('|') !== CABECERAS.join('|')) return salida({ok:false,error:'hoja no preparada para esta encuesta'});
    hoja.appendRow([new Date(),texto(d.lugar_qr,40)||'web',d.aprobacion,uso,...lugares.map(k=>d.lugares[k]),[...new Set(d.categorias)].join(', '),texto(d.eliminar,400),texto(d.falta,400),texto(d.mejorar,400)]);
    return salida({ok:true});
  } catch (err) { return salida({ok:false,error:'No se pudo guardar la respuesta'}); }
  finally { lock.releaseLock(); }
}
function prepararHoja() {
  const libro=SpreadsheetApp.getActiveSpreadsheet();
  const respuestas=libro.getSheetByName('Respuestas') || libro.insertSheet('Respuestas');
  const actuales=respuestas.getRange(1,1,1,CABECERAS.length).getValues()[0];
  if (respuestas.getLastRow()>1 && actuales.join('|')!==CABECERAS.join('|')) throw new Error('La pestaña Respuestas ya contiene datos con otro formato. Crea una hoja de cálculo nueva para la encuesta de 7 preguntas.');
  const resumen=libro.getSheetByName('Resumen') || libro.insertSheet('Resumen');
  respuestas.getRange(1,1,1,CABECERAS.length).setValues([CABECERAS]).setFontWeight('bold');
  respuestas.setFrozenRows(1);
  const filas=[
    ['Respuestas totales','=COUNTA(Respuestas!A2:A)'],
    ['Aprobación: Sí','=COUNTIF(Respuestas!C2:C,"Sí.")'],
    ['Aprobación: Sí, con cambios','=COUNTIF(Respuestas!C2:C,"Sí, pero con algunos cambios.")'],
    ['Aprobación: No está seguro/a','=COUNTIF(Respuestas!C2:C,"No estoy seguro/a.")'],
    ['Aprobación: No','=COUNTIF(Respuestas!C2:C,"No.")'],
    ['Probabilidad de uso promedio (1–5)','=IFERROR(AVERAGE(Respuestas!D2:D),"")'],
    ['Lugares: porcentaje de Sí','Porcentaje'],
    ...[['Universidades','E'],['Gimnasios','F'],['Centros comerciales','G'],['Aeropuertos','H']].map(([n,c])=>[n,`=IFERROR(COUNTIF(Respuestas!${c}2:${c},"Sí")/COUNTA(Respuestas!A2:A),"")`]),
    ['Categorías elegidas','Porcentaje'],
    ...['Perfumes','Skincare','Cuidado personal e higiene','Maquillaje mini','Ninguna'].map(n=>[n,`=IFERROR(COUNTIF(Respuestas!I2:I,"*${n}*")/COUNTA(Respuestas!A2:A),"")`])
  ];
  resumen.getRange(1,1,filas.length,2).setValues(filas);
  resumen.getRangeList(['B8:B11','B13:B17']).setNumberFormat('0.0%');
  resumen.getRangeList(['A7:B7','A12:B12']).setFontWeight('bold');
  resumen.setColumnWidth(1,300);resumen.setColumnWidth(2,160);
  if (!resumen.getCharts().length) {
    resumen.insertChart(resumen.newChart().setChartType(Charts.ChartType.BAR).addRange(resumen.getRange('A7:B11')).setPosition(2,4,0,0).setOption('title','Lugares: respuestas Sí').build());
    resumen.insertChart(resumen.newChart().setChartType(Charts.ChartType.BAR).addRange(resumen.getRange('A12:B17')).setPosition(18,4,0,0).setOption('title','Categorías elegidas').build());
  }
}
