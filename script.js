'use strict';
const $=id=>document.getElementById(id),num=id=>Number($(id).value),text=(id,v)=>$(id).textContent=v;
function clock(){text('utc-clock','UTC '+new Date().toISOString().slice(0,19).replace('T',' '));}clock();setInterval(clock,1000);
const map=L.map('map').setView([-2.5,-44.35],11);
const osm=L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap contributors'}).addTo(map);
const sat=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:18,attribution:'Esri World Imagery'});
const ocean=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Base/MapServer/tile/{z}/{y}/{x}',{maxZoom:16,attribution:'Esri Ocean (cobertura variável)'});
const marks=L.tileLayer('https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png',{maxZoom:18,attribution:'OpenSeaMap'}).addTo(map);
L.control.layers({'OpenStreetMap (padrão)':osm,'Satélite':sat,'Oceano Esri (cobertura limitada)':ocean},{'Sinais OpenSeaMap':marks}).addTo(map);
const route=L.layerGroup().addTo(map),charts=[];
const getBounds=()=>{const ids=['chart-south','chart-west','chart-north','chart-east'],v=ids.map(id=>$(id).value.trim()===''?NaN:num(id));return [[v[0],v[1]],[v[2],v[3]]];};
const valid=b=>b.flat().every(Number.isFinite)&&b[0][0]>=-90&&b[1][0]<=90&&b[0][1]>=-180&&b[1][1]<=180&&b[0][0]<b[1][0]&&b[0][1]<b[1][1];
function showBounds(b){['chart-south','chart-west','chart-north','chart-east'].forEach((id,i)=>$(id).value=b.flat()[i].toFixed(5));}
function addChart(name,layer,b,editable){layer.addTo(map);charts.push({name,layer,b,editable});renderCharts();map.fitBounds(b);}
function renderCharts(){const box=$('loaded-charts-list');box.replaceChildren();charts.forEach((c,i)=>{const div=document.createElement('div');div.className='chart-item';const label=document.createElement('span');label.textContent=c.name+' ';const focus=document.createElement('button');focus.textContent='Focar';focus.onclick=()=>map.fitBounds(c.b);const remove=document.createElement('button');remove.textContent='Remover';remove.onclick=()=>{map.removeLayer(c.layer);charts.splice(i,1);renderCharts();};div.append(label,focus,remove);box.append(div);});}
$('chart-opacity').oninput=e=>{text('opacity-val',Math.round(e.target.value*100)+'%');charts.forEach(c=>c.layer.setOpacity?.(Number(e.target.value)));};
$('apply-bounds').onclick=()=>{const c=charts.at(-1),b=getBounds();if(!c||!c.editable)return alert('Carregue primeiro uma imagem raster.');if(!valid(b))return alert('Informe limites válidos.');c.layer.setBounds(b);c.b=b;map.fitBounds(b);text('chart-status-msg','Limites aplicados manualmente. Alinhamento cartográfico NÃO validado.');};
function kapBounds(buf){const header=new TextDecoder('latin1').decode(buf.slice(0,262144));const refs=[...header.matchAll(/REF\s*\/\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/gi)];if(refs.length<2)throw Error('Cabeçalho KAP sem pontos REF suficientes');const lat=refs.map(r=>+r[1]),lon=refs.map(r=>+r[2]);return [[Math.min(...lat),Math.min(...lon)],[Math.max(...lat),Math.max(...lon)]];}
async function geoTiff(file){if(typeof GeoTIFF==='undefined')throw Error('Biblioteca GeoTIFF não carregada');const tif=await GeoTIFF.fromArrayBuffer(await file.arrayBuffer()),im=await tif.getImage(),keys=im.getGeoKeys(),bb=im.getBoundingBox();const crs=keys.GeographicTypeGeoKey||keys.ProjectedCSTypeGeoKey||'não identificado';if(Number(crs)!==4326)throw Error(`Sistema de coordenadas ${crs}: conversão automática não suportada. Exporte GeoTIFF EPSG:4326.`);const b=[[bb[1],bb[0]],[bb[3],bb[2]]];if(!valid(b))throw Error(`Bounding box inválido (${bb.join(', ')}). Confira origem, datum e georreferenciamento do TIFF.`);const w=im.getWidth(),h=im.getHeight();if(w*h>12000000)throw Error('Imagem grande demais; gere versão reduzida em EPSG:4326');const spp=im.getSamplesPerPixel();if(![1,3,4].includes(spp))throw Error(`TIFF com ${spp} canais não suportado`);const raster=await im.readRasters({interleave:true});const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d'),data=ctx.createImageData(w,h);for(let i=0;i<w*h;i++){const k=i*4,j=i*spp;data.data[k]=raster[j];data.data[k+1]=spp===1?raster[j]:raster[j+1];data.data[k+2]=spp===1?raster[j]:raster[j+2];data.data[k+3]=spp===4?raster[j+3]:255;}ctx.putImageData(data,0,0);showBounds(b);addChart(file.name,L.imageOverlay(canvas.toDataURL('image/png'),b,{opacity:num('chart-opacity')}),b,true);text('chart-status-msg',`GeoTIFF ${file.name} carregado em EPSG:4326. Verifique alinhamento e atualização.`);}
$('chart-upload').onchange=async e=>{for(const f of e.target.files){try{const ext=f.name.split('.').pop().toLowerCase();if(ext==='kap'){const b=kapBounds(await f.arrayBuffer());if(!valid(b))throw Error('Limites KAP inválidos');showBounds(b);addChart(f.name,L.rectangle(b,{color:'#38bdf8',fillOpacity:0.07}),b,false);text('chart-status-msg',`KAP ${f.name}: moldura carregada; raster BSB não decodificado. Use GeoTIFF georreferenciado para imagem.`);}else if(['tif','tiff'].includes(ext))await geoTiff(f);else if(['png','jpg','jpeg'].includes(ext)){const b=getBounds();if(!valid(b))throw Error('Preencha limites geográficos antes de importar PNG/JPG');const url=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('Leitura falhou'));r.readAsDataURL(f);});addChart(f.name,L.imageOverlay(url,b,{opacity:num('chart-opacity')}),b,true);text('chart-status-msg','Imagem posicionada por limites manuais; confirme pontos de controle.');}else throw Error('Formato não suportado');}catch(err){text('chart-status-msg',`Erro em ${f.name}: ${err.message}`);}}e.target.value='';};
$('operation-type').onchange=()=>{$('tow-fields').hidden=$('operation-type').value==='ESCOTEIRO';};
$('gpx-upload').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const content=await f.text();if(/\.(gpx|xml)$/i.test(f.name)){const xml=new DOMParser().parseFromString(content,'application/xml');if(xml.querySelector('parsererror'))throw Error('GPX inválido');let pts=[...xml.getElementsByTagName('rtept')];if(!pts.length)pts=[...xml.getElementsByTagName('trkpt')];if(!pts.length)pts=[...xml.getElementsByTagName('wpt')];if(!pts.length)throw Error('GPX sem pontos');$('waypoints-input').value=pts.map((p,i)=>`${(p.getElementsByTagName('name')[0]?.textContent||'WP'+(i+1)).replaceAll(',',' ')}, ${p.getAttribute('lat')}, ${p.getAttribute('lon')}`).join('\n');}else $('waypoints-input').value=content;await audit();}catch(err){alert(err.message);}};
$('example-btn').onclick=()=>{$('waypoints-input').value='WP01, -2.4200, -44.3200\nWP02, -2.5100, -44.3650\nWP03, -2.5650, -44.3950\nWP04, -2.5780, -44.3680';$('depths-input').value='';audit();};
function points(){const rows=$('waypoints-input').value.split(/\r?\n/).filter(s=>s.trim());const out=rows.map((s,i)=>{const p=s.split(',').map(x=>x.trim()),lat=Number(p[1]),lon=Number(p[2]);if(p.length!==3||!p[0]||!p[1]||!p[2]||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)throw Error(`Waypoint inválido na linha ${i+1}`);return {name:p[0],lat,lon};});if(out.length<2)throw Error('São necessários pelo menos dois waypoints');return out;}
async function meteo(lat,lon){const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),9000);try{const query=`latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}`;const responses=await Promise.allSettled([fetch(`https://marine-api.open-meteo.com/v1/marine?${query}&current=wave_height`,{signal:controller.signal}),fetch(`https://api.open-meteo.com/v1/forecast?${query}&current=wind_speed_10m&wind_speed_unit=kn`,{signal:controller.signal})]);const data=await Promise.all(responses.map(async r=>r.status==='fulfilled'&&r.value.ok?r.value.json():null));return {wave:Number.isFinite(data[0]?.current?.wave_height)?data[0].current.wave_height:null,wind:Number.isFinite(data[1]?.current?.wind_speed_10m)?data[1].current.wind_speed_10m:null};}catch{return {wave:null,wind:null};}finally{clearTimeout(timeout);}}
let last=null;
async function audit(){try{const wp=points(),speed=num('vessel-speed'),draft=num('vessel-draft'),ukc=num('vessel-ukc'),loa=num('vessel-loa'),beam=num('vessel-beam'),waveLimit=num('max-wave'),windLimit=num('max-wind'),tow=$('operation-type').value!=='ESCOTEIRO';if([speed,draft,ukc,loa,beam,waveLimit,windLimit].some(x=>!Number.isFinite(x)||x<0)||speed===0||draft===0||loa===0||beam===0)throw Error('Revise os parâmetros da embarcação');const depthText=$('depths-input').value.trim(),depths=depthText?depthText.split(/\r?\n/).map(s=>s.trim()?Number(s):NaN):[];if(depths.some(x=>!Number.isFinite(x)||x<=0))throw Error('Profundidades inválidas');const source=$('depth-source').value.trim(),governing=Math.max(draft,tow?num('tow-draft'):0),squat=0.6*speed*speed/100,required=governing+ukc+squat,legs=[];route.clearLayers();wp.forEach(p=>L.circleMarker([p.lat,p.lon],{radius:5,color:'#fff',fillColor:'#3a86ff',fillOpacity:1}).bindTooltip(p.name).addTo(route));$('audit-btn').disabled=true;for(let i=0;i<wp.length-1;i++){const a=wp[i],b=wp[i+1],start=turf.point([a.lon,a.lat]),end=turf.point([b.lon,b.lat]),distance=turf.distance(start,end,{units:'nauticalmiles'}),bearing=(turf.bearing(start,end)+360)%360,m=await meteo((a.lat+b.lat)/2,(a.lon+b.lon)/2),depth=depths[i]??null,issues=[],fixes=[];let fail=false;if(depth===null||!source){issues.push('Sondagem oficial e fonte não verificadas');fixes.push('Informar menor profundidade validada e edição da carta');}else if(depth<required){fail=true;issues.push(`Profundidade ${depth} m inferior à necessidade estimada ${required.toFixed(2)} m`);fixes.push('Replanejar rota e recalcular UKC, maré e squat');}if(m.wave===null||m.wind===null){issues.push('Meteorologia indisponível/incompleta');fixes.push('Consultar boletins e previsão para a hora do trânsito');}if(m.wave!==null&&m.wave>waveLimit){fail=true;issues.push('Onda acima do limite declarado');fixes.push('Reavaliar janela meteorológica');}if(m.wind!==null&&m.wind>windLimit){fail=true;issues.push('Vento acima do limite declarado');fixes.push('Reavaliar janela meteorológica');}if(i){const turn=Math.abs(bearing-legs[i-1].bearing),angle=Math.min(turn,360-turn);if(angle>45){issues.push(`Guinada ${angle.toFixed(0)}° requer análise de manobra`);fixes.push('Verificar espaço de giro e WOP');}}if(tow){issues.push('Reboque requer estudo específico');fixes.push('Validar plano de reboque, catenária e manobrabilidade');}issues.push('Avisos náuticos, marés, correntes e restrições locais não verificados');fixes.push('Conferir publicações oficiais atualizadas');const status=fail?'REPROVADA':'PENDENTE';legs.push({number:i+1,from:a.name,to:b.name,bearing,distance,depth,m,status,issues,fixes});L.polyline([[a.lat,a.lon],[b.lat,b.lon]],{color:fail?'#ef4444':'#f59e0b',weight:5}).addTo(route);}map.fitBounds(wp.map(p=>[p.lat,p.lon]),{padding:[30,30]});last={legs,required,source,utc:new Date().toISOString(),vessel:$('vessel-name').value,total:legs.reduce((a,l)=>a+l.distance,0),status:legs.some(l=>l.status==='REPROVADA')?'REPROVADA':'PENDENTE'};render();}catch(err){alert(err.message);}finally{$('audit-btn').disabled=false;}}
function render(){if(!last)return;$('report-section').hidden=false;text('summary',`Resultado ${last.status}. Profundidade requerida estimada ${last.required.toFixed(2)} m. Não é autorização de navegação.`);const box=$('legs-container');box.replaceChildren();last.legs.forEach(l=>{const d=document.createElement('div');d.className='leg '+(l.status==='REPROVADA'?'rejected':'');[`${l.number}. ${l.from} → ${l.to}: ${l.status}`,`Rumo ${l.bearing.toFixed(1)}° | ${l.distance.toFixed(2)} MN | Prof. ${l.depth??'N/D'} m | Onda ${l.m.wave??'N/D'} m | Vento ${l.m.wind??'N/D'} nós`,'Motivos: '+l.issues.join('; '),'Ações: '+l.fixes.join('; ')].forEach(t=>{const p=document.createElement('p');p.textContent=t;d.append(p);});box.append(d);});}
$('audit-btn').onclick=audit;
$('btn-open-cert').onclick=()=>{if(!last)return;text('cert-status-banner',`PARECER ${last.status} — NÃO AUTORIZA NAVEGAÇÃO`);text('cert-meta-info',`Embarcação: ${last.vessel} | UTC: ${last.utc} | Distância: ${last.total.toFixed(2)} MN | Profundidade estimada requerida: ${last.required.toFixed(2)} m | Fonte declarada: ${last.source||'Não informada'}`);const body=$('cert-legs-table').querySelector('tbody');body.replaceChildren();last.legs.forEach(l=>{const tr=document.createElement('tr');[`${l.number}: ${l.from} → ${l.to}`,l.bearing.toFixed(1)+'°',l.distance.toFixed(2),l.depth??'N/D',l.status,l.issues.join('; ')+' | '+l.fixes.join('; ')].forEach(t=>{const td=document.createElement('td');td.textContent=t;tr.append(td);});body.append(tr);});$('cert-modal').hidden=false;};
$('close-cert').onclick=()=>$('cert-modal').hidden=true;$('print-btn').onclick=()=>window.print();
/* ATUALIZACAO CARTOGRAFICA v1.1
 * Adicionar este bloco AO FINAL do script.js atual.
 * Corrige identificacao de GeoTIFF Mercator customizado e valida REF de KAP.
 * Nao decodifica raster KAP nem reprojeta TIFF: nunca inventa alinhamento.
 */
(function () {
  'use strict';
  const input = document.getElementById('chart-upload');
  const status = document.getElementById('chart-status-msg');
  if (!input || !status || typeof L === 'undefined') return;
  const oldInput = input.cloneNode(true);
  input.replaceWith(oldInput); // remove listener antigo que confundia EPSG:4326 com CRS projetado
  const report = (msg) => { status.textContent = msg; console.info('[Cartas]', msg); };
  function boundsOK(b) {
    return b.flat().every(Number.isFinite) && b[0][0] >= -90 && b[1][0] <= 90 &&
      b[0][1] >= -180 && b[1][1] <= 180 && b[0][0] < b[1][0] && b[0][1] < b[1][1];
  }
  function putBounds(b) {
    ['chart-south', 'chart-west', 'chart-north', 'chart-east'].forEach((id, i) => {
      const el = document.getElementById(id);
      if (el) el.value = b.flat()[i].toFixed(6);
    });
  }
  function addFrame(name, b, message) {
    if (!boundsOK(b)) throw new Error('Limites geográficos inválidos');
    const layer = L.rectangle(b, {color:'#38bdf8', weight:2, fillOpacity:0.03}).addTo(map);
    if (typeof charts !== 'undefined') { // lista do script atual
      charts.push({name, layer, b, editable:false});
      if (typeof renderCharts === 'function') renderCharts();
    }
    map.fitBounds(b);
    report(message);
  }
  function readKAP(buffer, name) {
    const header = new TextDecoder('latin1').decode(buffer.slice(0, 262144)).split('\x1a')[0];
    const refs = [...header.matchAll(/^REF\s*\/\s*\d+\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/gm)]
      .map(m => ({x:+m[1],y:+m[2],lat:+m[3],lon:+m[4]}));
    if (refs.length < 3) throw new Error('KAP sem pontos REF suficientes');
    const lats=refs.map(p=>p.lat), lons=refs.map(p=>p.lon);
    const b=[[Math.min(...lats),Math.min(...lons)],[Math.max(...lats),Math.max(...lons)]];
    const meta = header.match(/^KNP\/[^\r\n]*/m)?.[0] || 'Projeção não informada';
    addFrame(name,b,`KAP ${name}: ${refs.length} pontos REF; ${meta}. Moldura somente. Raster BSB ainda requer decodificador e validação dos pontos de controle.`);
  }
  async function readTiff(file) {
    if (typeof GeoTIFF === 'undefined') throw new Error('Biblioteca GeoTIFF indisponível');
    const tif = await GeoTIFF.fromArrayBuffer(await file.arrayBuffer());
    const image = await tif.getImage();
    const keys = image.getGeoKeys();
    const projected = Number(keys.ProjectedCSTypeGeoKey);
    const geographic = Number(keys.GeographicTypeGeoKey);
    const bbox = image.getBoundingBox();
    const customMercator = projected === 32767 && Number(keys.ProjCoordTransGeoKey) === 7;
    if (customMercator) {
      report(`GeoTIFF ${file.name}: Mercator personalizado detectado (ProjectedCSType=32767, datum geográfico=${geographic}). Bounding box em unidades projetadas: ${bbox.join(', ')}. Não sobreposto: exige inversão da projeção e validação por pontos de controle. Os metadados não são coordenadas em graus.`);
      return;
    }
    if (projected && projected !== 32767) {
      report(`GeoTIFF ${file.name}: CRS projetado EPSG:${projected}. Reprojeção ainda não disponível; não sobreposto.`);
      return;
    }
    if (geographic !== 4326) throw new Error('CRS geográfico não reconhecido como WGS84');
    const b=[[bbox[1],bbox[0]],[bbox[3],bbox[2]]];
    if (!boundsOK(b)) throw new Error('Bounding box fora dos limites WGS84');
    const width=image.getWidth(), height=image.getHeight();
    if (width*height>12000000) throw new Error('Imagem grande demais para renderização direta; reduza a resolução');
    const spp=image.getSamplesPerPixel();
    if (![1,3,4].includes(spp)) throw new Error('Canais TIFF não suportados');
    const ras=await image.readRasters({interleave:true});
    const canvas=document.createElement('canvas'); canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext('2d'),data=ctx.createImageData(width,height);
    for(let i=0;i<width*height;i++){
      const j=i*spp,k=i*4;
      data.data[k]=ras[j];data.data[k+1]=spp===1?ras[j]:ras[j+1];
      data.data[k+2]=spp===1?ras[j]:ras[j+2];data.data[k+3]=spp===4?ras[j+3]:255;
    }
    ctx.putImageData(data,0,0);
    const layer=L.imageOverlay(canvas.toDataURL('image/png'),b,{opacity:0.8}).addTo(map);
    if(typeof charts!=='undefined'){
      charts.push({name:file.name,layer,b,editable:true});
      if(typeof renderCharts==='function')renderCharts();
    }
    putBounds(b);map.fitBounds(b);
    report(`GeoTIFF ${file.name}: imagem exibida. Conferir georreferenciamento com carta oficial.`);
  }
  oldInput.addEventListener('change', async e => {
    for(const file of Array.from(e.target.files)){
      try{
        const ext=file.name.split('.').pop().toLowerCase();
        if(ext==='kap')readKAP(await file.arrayBuffer(),file.name);
        else if(ext==='tif'||ext==='tiff')await readTiff(file);
        else if(['png','jpg','jpeg'].includes(ext)){
          const ids=['chart-south','chart-west','chart-north','chart-east'];
          const v=ids.map(id=>{const el=document.getElementById(id);return el.value.trim()===''?NaN:Number(el.value);});
          const b=[[v[0],v[1]],[v[2],v[3]]];
          if(!boundsOK(b))throw new Error('Informe limites válidos para a imagem');
          const url=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('Leitura falhou'));r.readAsDataURL(file);});
          const layer=L.imageOverlay(url,b,{opacity:0.8}).addTo(map);
          if(typeof charts!=='undefined'){charts.push({name:file.name,layer,b,editable:true});if(typeof renderCharts==='function')renderCharts();}
          map.fitBounds(b);report('Imagem posicionada manualmente; verificar pontos de controle.');
        } else throw new Error('Formato não suportado');
      }catch(err){report(`Erro em ${file.name}: ${err.message}`);}
    }
    e.target.value='';
  });
})();
/* BSB/KAP RLE decoder v1 - acrescente AO FINAL de script.js.
 * Substitui apenas o listener de upload. Preserva auditoria existente.
 * Visualizacao preliminar: alinhamento deve ser validado com REF/ENC oficial.
 */
(() => {
 'use strict';
 const original=document.getElementById('chart-upload');
 if(!original||typeof L==='undefined')return;
 const picker=original.cloneNode(true);original.replaceWith(picker);
 const status=document.getElementById('chart-status-msg');
 const say=s=>{status.textContent=s;console.info('[BSB]',s);};
 function boundsOK(b){return b.flat().every(Number.isFinite)&&b[0][0]>=-90&&b[1][0]<=90&&b[0][1]>=-180&&b[1][1]<=180&&b[0][0]<b[1][0]&&b[0][1]<b[1][1];}
 function setBounds(b){['chart-south','chart-west','chart-north','chart-east'].forEach((id,i)=>{const el=document.getElementById(id);if(el)el.value=b.flat()[i].toFixed(6);});}
 function register(name,layer,b,editable){layer.addTo(map);if(typeof charts!=='undefined'){charts.push({name,layer,b,editable});if(typeof renderCharts==='function')renderCharts();}map.fitBounds(b);}
 function decodeKAP(buffer,name){
  const bytes=new Uint8Array(buffer),end=bytes.indexOf(26);
  if(end<0||end+3>=bytes.length||bytes[end+1]!==0)throw Error('Marcador de início do raster BSB não encontrado');
  const header=new TextDecoder('latin1').decode(bytes.subarray(0,end));
  const bsb=header.match(/^BSB\/[^\r\n]*/m)?.[0]||'';
  const ra=bsb.match(/RA\s*=\s*(\d+)\s*,\s*(\d+)/i);
  if(!ra)throw Error('Dimensões RA ausentes');
  const width=+ra[1],height=+ra[2];
  if(width<1||height<1||width*height>125000000)throw Error('Dimensões KAP não suportadas');
  const depth=bytes[end+2];
  if(depth<1||depth>7)throw Error(`Profundidade BSB inválida: ${depth}`);
  const palette=new Array(1<<depth);
  for(const match of header.matchAll(/^RGB\s*\/\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/gm)){
   const idx=+match[1];if(idx<palette.length)palette[idx]=[+match[2],+match[3],+match[4]];
  }
  if(!palette.some(Boolean))throw Error('Paleta RGB ausente no cabeçalho');
  const refs=[...header.matchAll(/^REF\s*\/\s*\d+\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/gm)]
   .map(m=>({x:+m[1],y:+m[2],lat:+m[3],lon:+m[4]}));
  if(refs.length<3)throw Error('Pontos REF insuficientes');
  const lat=refs.map(r=>r.lat),lon=refs.map(r=>r.lon),b=[[Math.min(...lat),Math.min(...lon)],[Math.max(...lat),Math.max(...lon)]];
  if(!boundsOK(b))throw Error('Limites REF inválidos');
  // Escala a imagem durante a decodificação para limitar uso de memória.
  const scale=Math.min(1,4096/Math.max(width,height));
  const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d',{alpha:false}),image=ctx.createImageData(w,h),data=image.data;
  const colorShift=7-depth,mask=(1<<colorShift)-1;
  let pos=end+3, decoded=0;
  function variable(){let n=0,c,count=0;do{if(pos>=bytes.length)throw Error('Fim inesperado na numeração de linha');c=bytes[pos++];n=n*128+(c&127);if(++count>6)throw Error('Número de linha inválido');}while(c&128);return n;}
  for(let row=0;row<height;row++){
   const line=variable();if(line!==row+1)throw Error(`Linha BSB fora de sequência: esperado ${row+1}, recebido ${line}`);
   const targetY=Math.floor(row*scale);let x=0,steps=0;
   while(true){
    if(pos>=bytes.length)throw Error(`Raster incompleto na linha ${row+1}`);
    let c=bytes[pos++];if(c===0)break;
    const idx=(c&127)>>colorShift;let run=c&mask;
    let ext=0;
    while(c&128){if(pos>=bytes.length)throw Error('Run-length incompleto');c=bytes[pos++];run=run*128+(c&127);if(++ext>5)throw Error('Run-length excessivo');}
    run++;
    if(x+run>width)throw Error(`Linha ${row+1}: largura excedida (${x+run}/${width})`);
    const rgb=palette[idx];if(!rgb)throw Error(`Cor ${idx} não definida na paleta`);
    if(targetY<h && (row===0||Math.floor((row-1)*scale)!==targetY)){
      const a=Math.max(0,Math.ceil(x*scale)),z=Math.min(w,Math.ceil((x+run)*scale));
      for(let xx=a;xx<z;xx++){const k=(targetY*w+xx)*4;data[k]=rgb[0];data[k+1]=rgb[1];data[k+2]=rgb[2];data[k+3]=255;}
    }
    x+=run;if(++steps>width+100)throw Error('RLE inválido');
   }
   if(x!==width)throw Error(`Linha ${row+1}: ${x} pixels, esperado ${width}`);
   decoded++;
  }
  ctx.putImageData(image,0,0);
  return {canvas,b,refs:refs.length,width,height,decoded,depth};
 }
 picker.addEventListener('change',async e=>{
  for(const file of Array.from(e.target.files)){
   try{
    const ext=file.name.split('.').pop().toLowerCase();
    if(ext==='kap'){
     say(`Decodificando ${file.name}...`);
     const decoded=decodeKAP(await file.arrayBuffer(),file.name);
     const layer=L.imageOverlay(decoded.canvas.toDataURL('image/png'),decoded.b,{opacity:Number(document.getElementById('chart-opacity')?.value)||0.8});
     register(file.name,layer,decoded.b,true);setBounds(decoded.b);
     say(`KAP ${file.name}: raster decodificado (${decoded.width}x${decoded.height}, ${decoded.depth} bits, ${decoded.refs} REF). Visualização preliminar: verificar alinhamento, projeção Mercator, edição e datum antes de qualquer uso náutico.`);
    }else if(ext==='tif'||ext==='tiff'){
     const t=await GeoTIFF.fromArrayBuffer(await file.arrayBuffer()),im=await t.getImage(),g=im.getGeoKeys();
     const projected=Number(g.ProjectedCSTypeGeoKey);
     if(projected===32767){say(`GeoTIFF ${file.name}: Mercator personalizado. Não posicionado sem reprojeção e validação.`);continue;}
     if(projected){say(`GeoTIFF ${file.name}: EPSG projetado ${projected}; reprojeção necessária.`);continue;}
     const bb=im.getBoundingBox(),b=[[bb[1],bb[0]],[bb[3],bb[2]]];
     if(Number(g.GeographicTypeGeoKey)!==4326||!boundsOK(b))throw Error('GeoTIFF não está em graus WGS84 válidos');
     const width=im.getWidth(),height=im.getHeight();if(width*height>12000000)throw Error('GeoTIFF muito grande para renderização direta');
     const spp=im.getSamplesPerPixel();if(![1,3,4].includes(spp))throw Error('Canais TIFF não suportados');
     const ras=await im.readRasters({interleave:true}),canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
     const ctx=canvas.getContext('2d'),image=ctx.createImageData(width,height);
     for(let i=0;i<width*height;i++){const k=i*4,j=i*spp;image.data[k]=ras[j];image.data[k+1]=spp===1?ras[j]:ras[j+1];image.data[k+2]=spp===1?ras[j]:ras[j+2];image.data[k+3]=255;}
     ctx.putImageData(image,0,0);register(file.name,L.imageOverlay(canvas.toDataURL('image/png'),b,{opacity:0.8}),b,true);setBounds(b);say('GeoTIFF exibido: confirmar georreferenciamento.');
    }else if(['png','jpg','jpeg'].includes(ext)){
     const ids=['chart-south','chart-west','chart-north','chart-east'],v=ids.map(id=>{const el=document.getElementById(id);return el?.value.trim()?Number(el.value):NaN;});
     const b=[[v[0],v[1]],[v[2],v[3]]];if(!boundsOK(b))throw Error('Preencha limites válidos antes de importar imagem');
     const url=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('Falha ao ler imagem'));r.readAsDataURL(file);});
     register(file.name,L.imageOverlay(url,b,{opacity:0.8}),b,true);say('Imagem exibida com limites manuais; não calibrada automaticamente.');
    }else throw Error('Formato não suportado');
   }catch(err){say(`Erro em ${file.name}: ${err.message}`);}
  }
  e.target.value='';
 });
})();
/* MODULO DE VALIDACAO KAP v1.0
 * Adicione ao FINAL do script.js, apos o decodificador KAP.
 * Analisa pontos REF usando Mercator e calcula erro interno em pixels.
 * IMPORTANTE: validacao interna NAO equivale a verificacao independente
 * de acuracia da carta, atualizacao, datum ou aptidao para navegar.
 */
(() => {
 'use strict';
 const picker=document.getElementById('chart-upload');
 if(!picker)return;
 const panel=document.createElement('section');
 panel.id='kap-validation-panel';
 panel.innerHTML='<h2>Validação interna de georreferenciamento KAP</h2><p id="kap-validation-status" role="status">Importe uma carta KAP para calcular os resíduos dos pontos REF.</p><div id="kap-validation-details"></div>';
 picker.closest('section')?.append(panel);
 const status=document.getElementById('kap-validation-status');
 const details=document.getElementById('kap-validation-details');
 const rad=Math.PI/180;
 const mercator=lat=>Math.log(Math.tan(Math.PI/4+lat*rad/2));
 function fit(rows,axis){
  // Ajuste linear do pixel a coordenada Mercator usando todos os pontos REF.
  const n=rows.length;
  const sx=rows.reduce((a,r)=>a+r[axis],0),sy=rows.reduce((a,r)=>a+r.pixel,0);
  const mx=sx/n,my=sy/n;
  let xx=0,xy=0;
  for(const r of rows){xx+=(r[axis]-mx)**2;xy+=(r[axis]-mx)*(r.pixel-my);}
  if(xx<1e-18)throw Error('Pontos de referência sem variação suficiente');
  const slope=xy/xx,intercept=my-slope*mx;
  return {slope,intercept,predict:v=>intercept+slope*v};
 }
 function analyze(buffer,name){
  const bytes=new Uint8Array(buffer),end=bytes.indexOf(26);
  if(end<0)throw Error('Cabeçalho KAP inválido');
  const head=new TextDecoder('latin1').decode(bytes.subarray(0,end));
  const projection=head.match(/\bPR\s*=\s*([^,\r\n]+)/i)?.[1]?.trim();
  const datum=head.match(/\bGD\s*=\s*([^,\r\n]+)/i)?.[1]?.trim();
  const ra=head.match(/\bRA\s*=\s*(\d+)\s*,\s*(\d+)/i);
  const points=[...head.matchAll(/^REF\s*\/\s*\d+\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/gm)].map(m=>({x:+m[1],y:+m[2],lat:+m[3],lon:+m[4]}));
  if(!ra||points.length<4)throw Error('Dimensões ou pontos REF insuficientes');
  if(!/^mercator$/i.test(projection||''))throw Error(`Projeção ${projection||'não identificada'} não suportada neste validador`);
  if(!/^WGS\s*84$/i.test(datum||''))throw Error(`Datum ${datum||'não identificado'}: validação bloqueada`);
  const width=+ra[1],height=+ra[2];
  if(points.some(p=>!Number.isFinite(p.x+p.y+p.lat+p.lon)||Math.abs(p.lat)>=85||Math.abs(p.lon)>180||p.x<0||p.x>width||p.y<0||p.y>height))throw Error('Pontos REF fora dos limites');
  const xFit=fit(points.map(p=>({lon:p.lon,pixel:p.x})),'lon');
  const yFit=fit(points.map(p=>({my:mercator(p.lat),pixel:p.y})),'my');
  const residuals=points.map(p=>Math.hypot(p.x-xFit.predict(p.lon),p.y-yFit.predict(mercator(p.lat))));
  const rms=Math.sqrt(residuals.reduce((a,r)=>a+r*r,0)/residuals.length);
  const max=Math.max(...residuals);
  // Limiares de qualidade interna ilustrativos, nao criterios hidrográficos.
  const state=rms<=2&&max<=5?'CONSISTENTE INTERNAMENTE':'REVISAR GEOREFERENCIAMENTO';
  return {name,projection,datum,width,height,n:points.length,rms,max,state};
 }
 // Captura apenas os arquivos selecionados, sem alterar o decodificador.
 picker.addEventListener('change',async e=>{
  const files=[...e.target.files].filter(f=>/\.kap$/i.test(f.name));
  if(!files.length)return;
  status.textContent='Calculando resíduos REF...';
  const results=[];
  for(const file of files){
   try{results.push(analyze(await file.arrayBuffer(),file.name));}
   catch(err){results.push({name:file.name,error:err.message});}
  }
  details.replaceChildren();
  for(const r of results){
   const box=document.createElement('div');box.style.cssText='padding:8px;margin:6px 0;background:#0f172a;border-left:4px solid '+(r.error||r.state!=='CONSISTENTE INTERNAMENTE'?'#ef4444':'#f59e0b');
   box.textContent=r.error?`${r.name}: ${r.error}`:`${r.name} | ${r.n} REF | ${r.projection} / ${r.datum} | RMS ${r.rms.toFixed(3)} px | máximo ${r.max.toFixed(3)} px | ${r.state}`;
   details.append(box);
  }
  status.textContent='Validação matemática interna concluída. A precisão real da carta e seu alinhamento no Leaflet NÃO estão certificados.';
 },true);
})();
/* AJUSTE KAP POR REF v1.0
 * Adicionar ao FINAL de script.js, apos decodificador e validador.
 * Usa regressao REF x longitude e REF y Mercator para calcular limites
 * da IMAGEM INTEIRA, em vez de usar min/max das coordenadas REF.
 * A imagem continua preliminar: nao certifica precisao hidrografica.
 */
(() => {
 'use strict';
 const picker=document.getElementById('chart-upload');
 if(!picker||typeof map==='undefined'||typeof charts==='undefined')return;
 const rad=Math.PI/180;
 const merc=lat=>Math.log(Math.tan(Math.PI/4+lat*rad/2));
 const inverse=y=>(2*Math.atan(Math.exp(y))-Math.PI/2)/rad;
 const info=document.createElement('div');info.id='kap-align-info';info.setAttribute('role','status');
 info.style.cssText='padding:9px;margin:8px 0;background:#102a43;color:#dbeafe;border-left:3px solid #38bdf8;font-size:12px;line-height:1.5';
 info.textContent='Alinhamento REF: importe uma carta KAP para calcular os limites da imagem.';
 picker.closest('section')?.append(info);
 const fit=(rows,key,pixel)=>{const n=rows.length,mx=rows.reduce((a,r)=>a+r[key],0)/n,my=rows.reduce((a,r)=>a+r[pixel],0)/n;let cov=0,variance=0;for(const r of rows){cov+=(r[key]-mx)*(r[pixel]-my);variance+=(r[key]-mx)**2;}if(variance<1e-16)throw Error('Pontos REF insuficientemente distribuídos');const a=cov/variance,b=my-a*mx;if(!Number.isFinite(a)||Math.abs(a)<1e-10)throw Error('Transformação degenerada');return {a,b};};
 function extract(buffer){const bytes=new Uint8Array(buffer),end=bytes.indexOf(26);if(end<0)throw Error('Cabeçalho BSB ausente');const h=new TextDecoder('latin1').decode(bytes.subarray(0,end));const projection=h.match(/\bPR\s*=\s*([^,\r\n]+)/i)?.[1]?.trim(),datum=h.match(/\bGD\s*=\s*([^,\r\n]+)/i)?.[1]?.trim(),ra=h.match(/\bRA\s*=\s*(\d+)\s*,\s*(\d+)/i);if(!/^mercator$/i.test(projection||'')||!/^WGS\s*84$/i.test(datum||''))throw Error('Este ajuste exige KAP Mercator / WGS84');if(!ra)throw Error('RA ausente');const width=+ra[1],height=+ra[2];const points=[...h.matchAll(/^REF\s*\/\s*\d+\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/gm)].map(m=>({x:+m[1],y:+m[2],lat:+m[3],lon:+m[4]}));if(points.length<4||points.some(p=>Math.abs(p.lat)>80||Math.abs(p.lon)>180))throw Error('REF insuficientes ou inválidos');const xfit=fit(points,'lon','x'),rows=points.map(p=>({...p,ym:merc(p.lat)})),yfit=fit(rows,'ym','y');const lon0=(0-xfit.b)/xfit.a,lon1=(width-xfit.b)/xfit.a,lat0=inverse((0-yfit.b)/yfit.a),lat1=inverse((height-yfit.b)/yfit.a);const b=[[Math.min(lat0,lat1),Math.min(lon0,lon1)],[Math.max(lat0,lat1),Math.max(lon0,lon1)]];if(b.flat().some(x=>!Number.isFinite(x))||b[0][0]<-90||b[1][0]>90||b[0][1]<-180||b[1][1]>180)throw Error('Limites transformados inválidos');const residual=points.map(p=>Math.hypot(p.x-(xfit.a*p.lon+xfit.b),p.y-(yfit.a*merc(p.lat)+yfit.b)));const rms=Math.sqrt(residual.reduce((a,v)=>a+v*v,0)/residual.length),max=Math.max(...residual);return {b,rms,max,points:points.length};}
 function apply(fileName,transform,previousCount){let tries=0;const timer=setInterval(()=>{tries++;const found=charts.slice(previousCount).find(c=>c.name===fileName&&typeof c.layer?.setBounds==='function');if(found){clearInterval(timer);if(transform.rms>2||transform.max>5){info.textContent=`${fileName}: REF inconsistentes (RMS ${transform.rms.toFixed(3)} px, máximo ${transform.max.toFixed(3)} px). Ajuste bloqueado.`;return;}found.layer.setBounds(transform.b);found.b=transform.b;if('bounds'in found)found.bounds=transform.b;map.fitBounds(transform.b);info.textContent=`${fileName}: limites da imagem calculados por ${transform.points} REF. RMS ${transform.rms.toFixed(3)} px, máximo ${transform.max.toFixed(3)} px. Alinhamento visual preliminar, não certificado.`;if(typeof renderCharts==='function')renderCharts();}else if(tries>=80){clearInterval(timer);info.textContent=`${fileName}: não foi possível localizar a imagem decodificada. Confira o erro do carregador KAP.`;}},250);}
 picker.addEventListener('change',e=>{const files=[...e.target.files].filter(f=>/\.kap$/i.test(f.name));const before=charts.length;files.forEach(async f=>{try{const transform=extract(await f.arrayBuffer());apply(f.name,transform,before);}catch(err){info.textContent=`${f.name}: ajuste REF não aplicado: ${err.message}`;}});},true);
})();
/* GESTAO DE CARTAS E COBERTURA POR PERNADA v1.0
 * Cole no FINAL de script.js, apos todos os modulos anteriores.
 * Nao utiliza cartas raster para inferir profundidades ou aprovar rotas.
 */
(() => {
 'use strict';
 if(typeof map==='undefined'||typeof charts==='undefined')return;
 const $=id=>document.getElementById(id);
 const section=$('chart-upload')?.closest('section');if(!section)return;
 const box=document.createElement('div');box.id='chart-manager';
 box.style.cssText='margin-top:12px;padding:10px;background:#0f172a;border:1px solid #64748b;border-radius:6px';
 const title=document.createElement('h3');title.textContent='Gerenciador de cartas e cobertura';box.append(title);
 const hint=document.createElement('p');hint.textContent='Cobertura geométrica preliminar; não confirma atualização, escala adequada ou segurança náutica.';box.append(hint);
 const list=document.createElement('div'),coverage=document.createElement('div');box.append(list,coverage);section.append(box);
 const getBounds=c=>{try{const b=c.layer?.getBounds?.()||c.b||c.bounds;if(!b)return null;const sw=Array.isArray(b)?b[0]:[b.getSouth(),b.getWest()],ne=Array.isArray(b)?b[1]:[b.getNorth(),b.getEast()];const south=Array.isArray(sw)?+sw[0]:sw.lat,west=Array.isArray(sw)?+sw[1]:sw.lng,north=Array.isArray(ne)?+ne[0]:ne.lat,east=Array.isArray(ne)?+ne[1]:ne.lng;return [south,west,north,east].every(Number.isFinite)?{south,west,north,east}:null;}catch{return null;}};
 function renderManager(){list.replaceChildren();const seen=new Map();charts.forEach((c,i)=>{const name=c.name||`Carta ${i+1}`,key=name.toLowerCase();seen.set(key,(seen.get(key)||0)+1);const row=document.createElement('div');row.style.cssText='display:flex;align-items:center;flex-wrap:wrap;gap:6px;padding:5px 0;border-bottom:1px solid #334155';const cb=document.createElement('input');cb.type='checkbox';cb.checked=map.hasLayer(c.layer);cb.style.width='auto';cb.setAttribute('aria-label',`Exibir ${name}`);cb.onchange=()=>{if(cb.checked)c.layer.addTo(map);else map.removeLayer(c.layer);};const label=document.createElement('span');label.textContent=name;label.style.flex='1 1 140px';const focus=document.createElement('button');focus.type='button';focus.textContent='Focar';focus.onclick=()=>{const b=getBounds(c);if(b)map.fitBounds([[b.south,b.west],[b.north,b.east]]);};const remove=document.createElement('button');remove.type='button';remove.textContent='Remover';remove.onclick=()=>{map.removeLayer(c.layer);charts.splice(i,1);if(typeof renderCharts==='function')renderCharts();renderManager();};row.append(cb,label,focus,remove);list.append(row);});const duplicates=[...seen.entries()].filter(([,n])=>n>1);if(duplicates.length){const p=document.createElement('p');p.style.color='#fbbf24';p.textContent='Duplicatas detectadas: '+duplicates.map(([name,n])=>`${name} (${n}x)`).join(', ')+'. Remova as repetidas manualmente.';list.prepend(p);}}
 function parseRoute(){const raw=$('waypoints-input')?.value||'';return raw.split(/\r?\n/).filter(s=>s.trim()).map(s=>{const p=s.split(',').map(x=>x.trim());const lat=Number(p[1]),lon=Number(p[2]);if(p.length!==3||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)throw Error('Waypoint inválido');return {name:p[0],lat,lon};});}
 function legCovered(a,b,rect){
  // Amostragem de 101 pontos em coordenadas geográficas ao longo da linha;
  // adequada somente para indicar cobertura aproximada da pernada.
  for(let k=0;k<=100;k++){const t=k/100,lat=a.lat+(b.lat-a.lat)*t,lon=a.lon+(b.lon-a.lon)*t;if(lat<rect.south||lat>rect.north||lon<rect.west||lon>rect.east)return false;}return true;
 }
 function reportCoverage(){coverage.replaceChildren();const h=document.createElement('h4');h.textContent='Cobertura das pernadas';coverage.append(h);let pts;try{pts=parseRoute();if(pts.length<2)throw Error('Insira pelo menos dois waypoints');}catch(e){coverage.append(document.createTextNode(e.message));return;}
  for(let i=0;i<pts.length-1;i++){const names=charts.filter(c=>{const b=getBounds(c);return b&&legCovered(pts[i],pts[i+1],b);}).map(c=>c.name);const row=document.createElement('p');row.textContent=`Pernada ${i+1} (${pts[i].name} → ${pts[i+1].name}): ${names.length?names.join(', '):'SEM COBERTURA COMPLETA nas cartas carregadas'}`;row.style.color=names.length?'#93c5fd':'#fca5a5';coverage.append(row);}
  const note=document.createElement('p');note.textContent='A cobertura é estimada por limites retangulares. Não representa área útil da carta, precisão de posicionamento ou profundidade disponível.';coverage.append(note);
 }
 const refresh=document.createElement('button');refresh.type='button';refresh.textContent='Atualizar cartas e cobertura';refresh.onclick=()=>{renderManager();reportCoverage();};box.insertBefore(refresh,list);
 // Atualiza apos imports/remocoes sem interferir nos listeners do decodificador.
 setInterval(()=>{if(list.children.length!==charts.length){renderManager();reportCoverage();}},3000);
 renderManager();reportCoverage();
})();

/* AUDITORIA ESPACIAL PRELIMINAR v1.0
 * Cole no FINAL do script.js, depois do gerenciador de cartas.
 * Analisa cobertura de cartas e GeoJSON de áreas restritas fornecido pelo usuário.
 * Não inventa avisos oficiais nem aprova navegação.
 */
(() => {
 'use strict';
 if(typeof map==='undefined'||typeof turf==='undefined'||typeof charts==='undefined')return;
 const $=id=>document.getElementById(id);
 const sidebar=$('waypoints-input')?.closest('section');if(!sidebar)return;
 const panel=document.createElement('section');panel.id='spatial-audit';
 const heading=document.createElement('h2');heading.textContent='6. Auditoria espacial preliminar';panel.append(heading);
 const intro=document.createElement('p');intro.textContent='Importe polígonos GeoJSON de restrições previamente verificadas. A origem, vigência e precisão dos polígonos são responsabilidade de quem os fornece.';panel.append(intro);
 const label=document.createElement('label');label.textContent='Arquivo GeoJSON (Polygon / MultiPolygon)';
 const input=document.createElement('input');input.type='file';input.accept='.geojson,.json,application/geo+json';label.append(input);panel.append(label);
 const sourceLabel=document.createElement('label');sourceLabel.textContent='Fonte e data de verificação das restrições';
 const source=document.createElement('input');source.placeholder='Ex.: publicação oficial, número e data';sourceLabel.append(source);panel.append(sourceLabel);
 const run=document.createElement('button');run.type='button';run.textContent='Analisar interseções por pernada';panel.append(run);
 const clear=document.createElement('button');clear.type='button';clear.textContent='Limpar restrições';panel.append(clear);
 const summary=document.createElement('div');summary.setAttribute('role','status');panel.append(summary);
 sidebar.after(panel);
 let restrictions=[],layer=L.layerGroup().addTo(map);
 const parseWaypoints=()=>($('waypoints-input')?.value||'').split(/\r?\n/).filter(s=>s.trim()).map((s,i)=>{const p=s.split(',').map(x=>x.trim()),lat=Number(p[1]),lon=Number(p[2]);if(p.length!==3||!p[0]||!p[1]||!p[2]||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)throw Error(`Waypoint inválido na linha ${i+1}`);return {name:p[0],lat,lon};});
 const getBounds=c=>{try{const b=c.layer?.getBounds?.()||c.b||c.bounds;if(!b)return null;if(Array.isArray(b))return {s:+b[0][0],w:+b[0][1],n:+b[1][0],e:+b[1][1]};return {s:b.getSouth(),w:b.getWest(),n:b.getNorth(),e:b.getEast()};}catch{return null;}};
 function covers(a,b,r){for(let i=0;i<=100;i++){const t=i/100,lat=a.lat+(b.lat-a.lat)*t,lon=a.lon+(b.lon-a.lon)*t;if(lat<r.s||lat>r.n||lon<r.w||lon>r.e)return false;}return true;}
 input.onchange=async()=>{const f=input.files[0];if(!f)return;try{const obj=JSON.parse(await f.text());const features=obj.type==='FeatureCollection'?obj.features:obj.type==='Feature'?[obj]:[{type:'Feature',properties:{},geometry:obj}];if(!features.length||features.length>500)throw Error('Quantidade de feições inválida');const accepted=[];for(const feature of features){if(!['Polygon','MultiPolygon'].includes(feature.geometry?.type))throw Error('Apenas Polygon e MultiPolygon são aceitos');const geom=feature.geometry;const coords=geom.type==='Polygon'?[geom.coordinates]:geom.coordinates;for(const poly of coords){for(const ring of poly){if(ring.length<4||ring.length>50000)throw Error('Anel inválido ou excessivo');for(const p of ring){if(!Array.isArray(p)||p.length<2||!Number.isFinite(p[0])||!Number.isFinite(p[1])||Math.abs(p[0])>180||Math.abs(p[1])>90)throw Error('Coordenada GeoJSON inválida');}}}accepted.push(feature);}
 restrictions=accepted;layer.clearLayers();L.geoJSON({type:'FeatureCollection',features:restrictions},{style:{color:'#ef4444',weight:2,fillOpacity:0.14}}).addTo(layer);summary.textContent=`${restrictions.length} área(s) importada(s). A procedência e vigência ainda não foram verificadas automaticamente.`;}catch(err){summary.textContent='Erro no GeoJSON: '+err.message;}input.value='';};
 clear.onclick=()=>{restrictions=[];layer.clearLayers();summary.textContent='Restrições removidas.';};
 run.onclick=()=>{summary.replaceChildren();try{const wp=parseWaypoints();if(wp.length<2)throw Error('Insira pelo menos dois waypoints');const src=source.value.trim();const title=document.createElement('p');title.textContent=`Análise de ${wp.length-1} pernada(s). Fonte das restrições: ${src||'NÃO INFORMADA'}.`;summary.append(title);for(let i=0;i<wp.length-1;i++){const a=wp[i],b=wp[i+1],line=turf.lineString([[a.lon,a.lat],[b.lon,b.lat]]);const hits=[];restrictions.forEach((f,j)=>{try{if(turf.booleanIntersects(line,f))hits.push(String(f.properties?.name||f.properties?.id||`Área ${j+1}`));}catch{hits.push(`Geometria ${j+1} não avaliável`);}});const covered=charts.filter(c=>{const rect=getBounds(c);return rect&&covers(a,b,rect);}).map(c=>c.name);const card=document.createElement('div');card.style.cssText='background:#0f172a;padding:9px;margin:7px 0;border-left:4px solid '+(hits.length?'#ef4444':'#f59e0b');const line1=document.createElement('strong');line1.textContent=`Pernada ${i+1}: ${a.name} → ${b.name}`;const detail=document.createElement('p');detail.textContent=`Cartas com cobertura retangular completa: ${covered.join(', ')||'Nenhuma'}. Interseções com polígonos importados: ${hits.join(', ')||'Nenhuma detectada'}.`;const action=document.createElement('p');action.textContent=hits.length?'Ação: revisar restrições e replanejar a pernada após confirmação oficial.':'Pendente: conferir cartas oficiais atualizadas, avisos, profundidades, marés, correntes e tráfego.';card.append(line1,detail,action);summary.append(card);}}
 catch(err){summary.textContent='Não foi possível analisar: '+err.message;}};
})();

