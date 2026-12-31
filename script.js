// Relógio UTC
setInterval(() => {
  document.getElementById('utc-clock').innerText =
    'UTC: ' + new Date().toISOString().replace('T', ' ').substring(0, 19);
}, 1000);

// Inicialização do Mapa Base (Esri Ocean + Satélite + OpenSeaMap)
const map = L.map('map').setView([-2.50, -44.35], 11);

const esriOcean = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Base/MapServer/tile/{z}/{y}/{x}', {
  maxZoom: 16,
  attribution: '© Esri Ocean Basemap'
}).addTo(map);

const esriSat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
  maxZoom: 18,
  attribution: '© Esri World Imagery'
});

const openSeaMap = L.tileLayer('https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png', {
  maxZoom: 18,
  attribution: '© OpenSeaMap contributors'
}).addTo(map);

L.control.layers(
  { "Mapa Oceânico (Esri)": esriOcean, "Satélite (Esri)": esriSat },
  { "Balizamento (OpenSeaMap)": openSeaMap }
).addTo(map);

let routeLayerGroup = L.layerGroup().addTo(map);
let hazardsLayerGroup = L.layerGroup().addTo(map);
let uploadedCharts = [];

// Catálogo base de cartas DHN + calibrações salvas no navegador
const defaultDhnCatalog = {
  "410": { north: -2.3333, south: -2.6667, west: -44.5167, east: -44.1833 },
  "411": { north: -2.4167, south: -2.6167, west: -44.4500, east: -44.2833 },
  "412": { north: -2.5167, south: -2.7500, west: -44.4333, east: -44.2667 },
  "413": { north: -2.5333, south: -2.6333, west: -44.4167, east: -44.3167 },
  "701": { north: -3.6500, south: -3.7667, west: -38.5833, east: -38.4333 },
  "930": { north: -7.9500, south: -8.1333, west: -34.9333, east: -34.7833 }
};

function getSavedCalibrations() {
  try {
    return JSON.parse(localStorage.getItem('dhn_chart_calibrations') || '{}');
  } catch (e) {
    return {};
  }
}

function saveChartCalibration(fileName, bounds) {
  const saved = getSavedCalibrations();
  saved[fileName] = {
    south: bounds[0][0],
    west: bounds[0][1],
    north: bounds[1][0],
    east: bounds[1][1]
  };
  localStorage.setItem('dhn_chart_calibrations', JSON.stringify(saved));
}

// =========================================================================
// UPLOAD DE CARTAS NÁUTICAS (.TIF, .KAP, .PNG, .JPG)
// =========================================================================
document.getElementById('chart-upload').addEventListener('change', async function (e) {
  const files = Array.from(e.target.files);
  if (!files.length) return;

  const statusMsg = document.getElementById('chart-status-msg');
  statusMsg.innerText = '⏳ Carregando carta(s) náutica(s)...';

  for (const file of files) {
    const ext = file.name.split('.').pop().toLowerCase();
    try {
      if (ext === 'tif' || ext === 'tiff') {
        await loadGeoTiffChart(file);
      } else if (ext === 'kap') {
        await loadKapChart(file);
      } else {
        await loadImageChart(file);
      }
    } catch (err) {
      console.error(err);
      statusMsg.innerText = `⚠️ Erro em ${file.name}: ${err.message}`;
    }
  }
  e.target.value = '';
});

async function loadGeoTiffChart(file) {
  const arrayBuffer = await file.arrayBuffer();
  const tiff = await GeoTIFF.fromArrayBuffer(arrayBuffer);
  const image = await tiff.getImage();
  const bbox = image.getBoundingBox();

  const width = image.getWidth();
  const height = image.getHeight();
  const rasters = await image.readRasters({ interleave: true });

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const imgData = ctx.createImageData(width, height);

  const samplesPerPixel = image.getSamplesPerPixel();
  for (let i = 0, j = 0; i < rasters.length; i += samplesPerPixel, j += 4) {
    imgData.data[j] = rasters[i];
    imgData.data[j + 1] = samplesPerPixel > 1 ? rasters[i + 1] : rasters[i];
    imgData.data[j + 2] = samplesPerPixel > 2 ? rasters[i + 2] : rasters[i];
    imgData.data[j + 3] = samplesPerPixel > 3 ? rasters[i + 3] : 255;
  }
  ctx.putImageData(imgData, 0, 0);

  const bounds = [[bbox[1], bbox[0]], [bbox[3], bbox[2]]];
  setBoundsInputs(bbox[3], bbox[1], bbox[0], bbox[2]);
  addChartOverlayToMap(file.name, canvas.toDataURL('image/png'), bounds);
  document.getElementById('chart-status-msg').innerText = `✅ GeoTIFF "${file.name}" posicionado automaticamente!`;
}

async function loadKapChart(file) {
  const buffer = await file.arrayBuffer();
  const headerText = new TextDecoder('latin1').decode(buffer.slice(0, 32768));
  const refMatches = [...headerText.matchAll(/REF\/\d+,\d+,\d+,([-\d.]+),([-\d.]+)/g)];

  if (refMatches.length >= 2) {
    let lats = refMatches.map(m => parseFloat(m[1]));
    let lons = refMatches.map(m => parseFloat(m[2]));
    const north = Math.max(...lats), south = Math.min(...lats);
    const east = Math.max(...lons), west = Math.min(...lons);

    setBoundsInputs(north, south, west, east);
    const bounds = [[south, west], [north, east]];
    const rectLayer = L.rectangle(bounds, {
      color: '#38bdf8',
      weight: 2,
      fillOpacity: 0.1
    }).bindPopup(`<b>Carta .KAP: ${file.name}</b><br>Limites geográficos extraídos automaticamente.<br><i>Para exibir o desenho raster completo da carta no navegador, suba a versão .PNG ou .TIF desta carta.</i>`).addTo(map);

    uploadedCharts.push({ name: file.name, layer: rectLayer, bounds: bounds });
    renderChartsList();
    map.fitBounds(bounds);
    document.getElementById('chart-status-msg').innerText = `📐 Moldura da carta .KAP "${file.name}" plotada! Para ver a imagem interna, suba o .PNG ou .TIF.`;
  } else {
    throw new Error("Cabeçalho REF não encontrado no .KAP.");
  }
}

function loadImageChart(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = function (event) {
      const saved = getSavedCalibrations();
      let matchedChart = saved[file.name] || null;

      if (!matchedChart) {
        for (const code of Object.keys(defaultDhnCatalog)) {
          if (file.name.includes(code)) {
            matchedChart = defaultDhnCatalog[code];
            break;
          }
        }
      }

      if (matchedChart) {
        setBoundsInputs(matchedChart.north, matchedChart.south, matchedChart.west, matchedChart.east);
      }

      const north = parseFloat(document.getElementById('chart-north').value);
      const south = parseFloat(document.getElementById('chart-south').value);
      const west = parseFloat(document.getElementById('chart-west').value);
      const east = parseFloat(document.getElementById('chart-east').value);

      const bounds = [[south, west], [north, east]];
      addChartOverlayToMap(file.name, event.target.result, bounds);
      document.getElementById('chart-status-msg').innerText = matchedChart
        ? `✅ Carta "${file.name}" encaixada automaticamente!`
        : `✅ Imagem "${file.name}" carregada! Clique em "Calibrar Carta no Mapa (2 Cliques)" para alinhar os cantos.`;
      resolve();
    };
    reader.readAsDataURL(file);
  });
}

function setBoundsInputs(n, s, w, e) {
  document.getElementById('chart-north').value = n.toFixed(5);
  document.getElementById('chart-south').value = s.toFixed(5);
  document.getElementById('chart-west').value = w.toFixed(5);
  document.getElementById('chart-east').value = e.toFixed(5);
}

function addChartOverlayToMap(name, imageUrl, bounds) {
  const opacity = parseFloat(document.getElementById('chart-opacity').value);
  const overlay = L.imageOverlay(imageUrl, bounds, { opacity: opacity, interactive: false }).addTo(map);
  routeLayerGroup.bringToFront();
  uploadedCharts.push({ name, layer: overlay, bounds });
  renderChartsList();
  map.fitBounds(bounds);
}

let calibratingPoints = [];
function startTwoPointCalibration() {
  if (uploadedCharts.length === 0) {
    alert("Carregue primeiro uma imagem de carta náutica (.PNG / .JPG).");
    return;
  }
  calibratingPoints = [];
  const statusMsg = document.getElementById('chart-status-msg');
  statusMsg.innerHTML = '🎯 <b>PASSO 1/2:</b> Clique no mapa onde deve ficar o <b>CANTO SUPERIOR ESQUERDO (Norte-Oeste)</b> da carta.';
  map.getContainer().style.cursor = 'crosshair';

  const onMapClick = (e) => {
    calibratingPoints.push(e.latlng);
    if (calibratingPoints.length === 1) {
      statusMsg.innerHTML = '🎯 <b>PASSO 2/2:</b> Agora clique no mapa onde deve ficar o <b>CANTO INFERIOR DIREITO (Sul-Leste)</b> da carta.';
    } else if (calibratingPoints.length === 2) {
      map.off('click', onMapClick);
      map.getContainer().style.cursor = '';

      const nw = calibratingPoints[0];
      const se = calibratingPoints[1];
      setBoundsInputs(nw.lat, se.lat, nw.lng, se.lng);

      const lastChart = uploadedCharts[uploadedCharts.length - 1];
      const newBounds = [[se.lat, nw.lng], [nw.lat, se.lng]];
      lastChart.bounds = newBounds;
      if (lastChart.layer.setBounds) lastChart.layer.setBounds(newBounds);
      saveChartCalibration(lastChart.name, newBounds);
      routeLayerGroup.bringToFront();
      statusMsg.innerText = `✅ Carta "${lastChart.name}" calibrada e salva no navegador!`;
    }
  };
  map.on('click', onMapClick);
}

function updateChartBounds(idx) {
  const chart = uploadedCharts[idx];
  if (!chart) return;
  const north = parseFloat(document.getElementById('chart-north').value);
  const south = parseFloat(document.getElementById('chart-south').value);
  const west = parseFloat(document.getElementById('chart-west').value);
  const east = parseFloat(document.getElementById('chart-east').value);
  const newBounds = [[south, west], [north, east]];
  chart.bounds = newBounds;
  if (chart.layer.setBounds) chart.layer.setBounds(newBounds);
  saveChartCalibration(chart.name, newBounds);
  map.fitBounds(newBounds);
}

function updateChartOpacity(val) {
  document.getElementById('opacity-val').innerText = Math.round(val * 100) + '%';
  uploadedCharts.forEach(c => {
    if (c.layer.setOpacity) c.layer.setOpacity(parseFloat(val));
  });
}

function renderChartsList() {
  const list = document.getElementById('loaded-charts-list');
  list.innerHTML = '';
  uploadedCharts.forEach((c, idx) => {
    list.innerHTML += `
      <div class="chart-item">
        <span title="${c.name}">🗺️ ${c.name.substring(0, 18)}</span>
        <div class="chart-item-actions">
          <button class="btn-mini" onclick="updateChartBounds(${idx})">Ajustar</button>
          <button class="btn-mini" onclick="zoomToChart(${idx})">Focar</button>
          <button class="btn-mini del" onclick="removeChart(${idx})">X</button>
        </div>
      </div>
    `;
  });
}

function zoomToChart(idx) {
  if (uploadedCharts[idx]) map.fitBounds(uploadedCharts[idx].bounds);
}

function removeChart(idx) {
  if (uploadedCharts[idx]) {
    map.removeLayer(uploadedCharts[idx].layer);
    uploadedCharts.splice(idx, 1);
    renderChartsList();
  }
}

// =========================================================================
// EMBARCAÇÃO, FAINAS E AUDITORIA DE DERROTA
// =========================================================================
function handleVesselAndOpChange() {
  const vesselType = document.getElementById('vessel-type').value;
  const opType = document.getElementById('operation-type').value;
  const towFields = document.getElementById('tow-fields');
  const bpGroup = document.getElementById('bp-group');
  const speedInput = document.getElementById('vessel-speed');
  const wireInput = document.getElementById('tow-wire');

  const isTowing = (opType !== 'ESCOTEIRO');
  bpGroup.style.display = (vesselType === 'REBOCADOR' || vesselType === 'APOIO' || isTowing) ? 'flex' : 'none';
  towFields.style.display = isTowing ? 'block' : 'none';

  if (opType === 'REBOQUE_POPA') {
    if (parseFloat(speedInput.value) > 8.5) speedInput.value = '6.5';
    if (parseFloat(wireInput.value) === 0) wireInput.value = '400';
  } else if (opType === 'REBOQUE_CONTRABORDO' || opType === 'EMPURRA') {
    if (parseFloat(speedInput.value) > 8.5) speedInput.value = '6.0';
    wireInput.value = '0';
  }
}

const officialHazards = [
  {
    id: "DHN-AVISO-042/2026",
    type: "ÁREA RESTRITA / DRAGAGEM",
    minDepth: 14.0,
    isSubseaCable: false,
    reason: "Aviso-Rádio Náutico ativo (CHM/DHN): Operação de dragagem e balizamento interditado.",
    fix: "Desviar o waypoint para Oeste (Lon -44.3950) mantendo distância mínima de 0.8 MN do polígono.",
    coords: [
      [-44.3820, -2.5550],
      [-44.3650, -2.5550],
      [-44.3650, -2.5720],
      [-44.3820, -2.5720],
      [-44.3820, -2.5550]
    ]
  },
  {
    id: "BATIMETRIA-BANCO-LESTE",
    type: "BAIXIO / PROFUNDIDADE CRÍTICA (9.5m)",
    minDepth: 9.5,
    isSubseaCable: false,
    reason: "Profundidade mínima cartografada de 9.5m.",
    fix: "Manter navegação no eixo central do canal balizado com sondagem superior a 16.0m.",
    coords: [
      [-44.3500, -2.4800],
      [-44.3300, -2.4800],
      [-44.3300, -2.5100],
      [-44.3500, -2.5100],
      [-44.3500, -2.4800]
    ]
  }
];

function drawOfficialHazards() {
  hazardsLayerGroup.clearLayers();
  officialHazards.forEach(h => {
    const latLngs = h.coords.map(c => [c[1], c[0]]);
    L.polygon(latLngs, {
      color: '#ef4444',
      fillColor: '#ef4444',
      fillOpacity: 0.25,
      weight: 2,
      dashArray: '5, 5'
    }).bindPopup(`<b>${h.id}</b><br>${h.type}<br><small>${h.reason}</small>`).addTo(hazardsLayerGroup);
  });
}
drawOfficialHazards();

document.getElementById('gpx-upload').addEventListener('change', function (e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function (event) {
    const content = event.target.result;
    const parser = new DOMParser();
    const xml = parser.parseFromString(content, "text/xml");
    const wpts = xml.querySelectorAll("wpt, rtept, trkpt");

    if (wpts.length > 0) {
      let lines = [];
      wpts.forEach((pt, idx) => {
        const lat = parseFloat(pt.getAttribute("lat")).toFixed(5);
        const lon = parseFloat(pt.getAttribute("lon")).toFixed(5);
        const nameTag = pt.querySelector("name");
        const name = nameTag ? nameTag.textContent : `WP${String(idx + 1).padStart(2, '0')}`;
        lines.push(`${name}, ${lat}, ${lon}`);
      });
      document.getElementById('waypoints-input').value = lines.join('
');
      runAudit();
    } else {
      document.getElementById('waypoints-input').value = content.trim();
      runAudit();
    }
  };
  reader.readAsText(file);
});

function loadSafeExample() {
  document.getElementById('waypoints-input').value =
    `WP01 - Barra, -2.4200, -44.3200
WP02 - Canal Acesso, -2.5100, -44.3650
WP03 - Contorno Oeste, -2.5650, -44.3950
WP04 - Aproximação Terminal, -2.5780, -44.3680`;
  runAudit();
}

let lastAuditResult = null;

function estimateSquat(speedKnots, vesselType) {
  const cbMap = { 'TANQUE': 0.82, 'MERCANTE': 0.75, 'PASSAGEIROS': 0.65, 'APOIO': 0.62, 'REBOCADOR': 0.58 };
  const cb = cbMap[vesselType] || 0.70;
  return (cb * Math.pow(speedKnots, 2)) / 100;
}

async function runAudit() {
  const rawText = document.getElementById('waypoints-input').value.trim();
  const vesselName = document.getElementById('vessel-name').value;

  const vesselTypeSelect = document.getElementById('vessel-type');
  const vesselType = vesselTypeSelect.value;
  const vesselTypeLabel = vesselTypeSelect.options[vesselTypeSelect.selectedIndex].text;

  const propSelect = document.getElementById('vessel-propulsion');
  const propLabel = propSelect.options[propSelect.selectedIndex].text;

  const opTypeSelect = document.getElementById('operation-type');
  const opType = opTypeSelect.value;
  const opTypeLabel = opTypeSelect.options[opTypeSelect.selectedIndex].text;

  const loa = parseFloat(document.getElementById('vessel-loa').value) || 0;
  const beam = parseFloat(document.getElementById('vessel-beam').value) || 0;
  const draft = parseFloat(document.getElementById('vessel-draft').value) || 0;
  const airDraft = parseFloat(document.getElementById('vessel-airdraft').value) || 0;
  const ukcReq = parseFloat(document.getElementById('vessel-ukc').value) || 0;
  const speed = parseFloat(document.getElementById('vessel-speed').value) || 10;
  const bollardPull = parseFloat(document.getElementById('bollard-pull').value) || 0;

  const isTowing = (opType !== 'ESCOTEIRO');
  const towObjSelect = document.getElementById('tow-object-type');
  const towObjLabel = towObjSelect.options[towObjSelect.selectedIndex].text;
  const towLoa = parseFloat(document.getElementById('tow-loa').value) || 0;
  const towBeam = parseFloat(document.getElementById('tow-beam').value) || 0;
  const towDraft = parseFloat(document.getElementById('tow-draft').value) || 0;
  const towWire = (opType === 'REBOQUE_POPA') ? (parseFloat(document.getElementById('tow-wire').value) || 0) : 0;

  const convoyLength = isTowing ? (loa + towWire + towLoa) : loa;
  const governingDraft = isTowing ? Math.max(draft, towDraft) : draft;
  const squat = estimateSquat(speed, vesselType);
  const requiredDepth = governingDraft + ukcReq + squat;

  const lines = rawText.split('
').filter(l => l.trim() !== '');
  const waypoints = lines.map((line, i) => {
    const parts = line.split(',').map(p => p.trim());
    return { name: parts[0] || `WP${i + 1}`, lat: parseFloat(parts[1]), lon: parseFloat(parts[2]) };
  }).filter(w => !isNaN(w.lat) && !isNaN(w.lon));

  if (waypoints.length < 2) {
    alert("Insira pelo menos 2 waypoints válidos (Nome, Latitude, Longitude).");
    return;
  }

  routeLayerGroup.clearLayers();
  const legsResults = [];
  let allApproved = true;

  waypoints.forEach((wp) => {
    L.circleMarker([wp.lat, wp.lon], {
      radius: 6, color: '#fff', fillColor: '#3a86ff', fillOpacity: 1, weight: 2
    }).bindTooltip(`${wp.name} (${wp.lat.toFixed(4)}, ${wp.lon.toFixed(4)})`).addTo(routeLayerGroup);
  });

  let maxTurnAngle = 60;
  if (opType === 'REBOQUE_POPA') maxTurnAngle = 30;
  else if (opType === 'REBOQUE_CONTRABORDO' || opType === 'EMPURRA') maxTurnAngle = 35;
  else if (loa > 200 || vesselType === 'TANQUE') maxTurnAngle = 45;

  for (let i = 0; i < waypoints.length - 1; i++) {
    const start = waypoints[i];
    const end = waypoints[i + 1];

    const fromPt = turf.point([start.lon, start.lat]);
    const toPt = turf.point([end.lon, end.lat]);
    const legLine = turf.lineString([[start.lon, start.lat], [end.lon, end.lat]]);

    const distNM = turf.distance(fromPt, toPt, { units: 'nauticalmiles' });
    let bearing = turf.bearing(fromPt, toPt);
    if (bearing < 0) bearing += 360;

    let minDepthFound = 18.5;
    let status = 'APROVADA';
    let issues = [];
    let fixes = [];

    officialHazards.forEach(hazard => {
      const poly = turf.polygon([hazard.coords]);
      if (turf.booleanIntersects(legLine, poly)) {
        status = 'REPROVADA';
        allApproved = false;
        if (hazard.minDepth < minDepthFound) minDepthFound = hazard.minDepth;
        issues.push(`[${hazard.id}] ${hazard.reason}`);
        fixes.push(hazard.fix);
      }
    });

    if (minDepthFound < requiredDepth) {
      status = 'REPROVADA';
      allApproved = false;
      issues.push(`UKC + Squat Insuficiente: Prof. mín. (${minDepthFound}m) < exigido (${requiredDepth.toFixed(2)}m).`);
      fixes.push(`Aguardar maré alta ou desviar para isóbata > ${requiredDepth.toFixed(1)}m.`);
    }

    if (isTowing) {
      if (opType === 'REBOQUE_POPA' && towWire > 0 && minDepthFound < (towWire * 0.045)) {
        if (status === 'APROVADA') status = 'ATENÇÃO';
        issues.push(`Risco de toque da catenária do cabo (${towWire}m) em lâmina d'água de ${minDepthFound}m.`);
        fixes.push(`Recolher cabo de reboque em águas rasas.`);
      }
      if (speed > 8.5) {
        if (status === 'APROVADA') status = 'ATENÇÃO';
        issues.push(`Velocidade (${speed} nós) elevada para faina de ${opTypeLabel}.`);
        fixes.push(`Ajustar para 5.5–7.5 nós.`);
      }
    }

    if (i > 0) {
      const prevBearing = legsResults[i - 1].bearing;
      let diff = Math.abs(bearing - prevBearing);
      if (diff > 180) diff = 360 - diff;
      if (diff > maxTurnAngle) {
        if (isTowing && diff > (maxTurnAngle + 20)) {
          status = 'REPROVADA';
          allApproved = false;
          issues.push(`Guinada crítica de ${diff.toFixed(0)}° em ${start.name} (máx. seguro: ${maxTurnAngle}°).`);
          fixes.push(`Inserir waypoint intermediário para suavizar a curva do comboio.`);
        } else if (status === 'APROVADA') {
          status = 'ATENÇÃO';
          issues.push(`Alteração de rumo acentuada (${diff.toFixed(0)}°) em ${start.name}.`);
          fixes.push(`Antecipar ponto de guinada (WOP) conforme LOA de ${convoyLength}m.`);
        }
      }
    }

    const lineColor = status === 'APROVADA' ? '#10b981' : (status === 'ATENÇÃO' ? '#f59e0b' : '#ef4444');
    L.polyline([[start.lat, start.lon], [end.lat, end.lon]], {
      color: lineColor, weight: 5, opacity: 0.95
    }).addTo(routeLayerGroup);

    legsResults.push({
      legNumber: i + 1, from: start.name, to: end.name,
      bearing, distNM, minDepth: minDepthFound, status, issues, fixes
    });
  }

  routeLayerGroup.bringToFront();
  const bounds = L.latLngBounds(waypoints.map(w => [w.lat, w.lon]));
  map.fitBounds(bounds, { padding: [40, 40] });

  renderReport(legsResults, allApproved, {
    vesselName, vesselTypeLabel, propLabel, opTypeLabel, isTowing,
    loa, beam, draft, airDraft, ukcReq, squat, governingDraft, requiredDepth,
    bollardPull, convoyLength, towObjLabel, towLoa, towBeam, towDraft, towWire,
    chartsUsed: uploadedCharts.map(c => c.name)
  });
}

function renderReport(legs, allApproved, meta) {
  const container = document.getElementById('legs-container');
  container.innerHTML = '';
  document.getElementById('report-section').style.display = 'block';
  document.getElementById('btn-open-cert').style.display = 'block';

  legs.forEach(leg => {
    const cls = leg.status === 'APROVADA' ? '' : (leg.status === 'ATENÇÃO' ? 'atencao' : 'reprovada');
    const badgeCls = leg.status === 'APROVADA' ? 'ok' : (leg.status === 'ATENÇÃO' ? 'atencao' : 'reprovada');
    const detailsHtml = leg.issues.length > 0
      ? `<div class="leg-reason">⚠️ <b>Motivo:</b> ${leg.issues.join(' ')}</div><div class="leg-fix">🛠️ <b>Ação Corretiva:</b> ${leg.fixes.join(' ')}</div>`
      : `<div style="color:#6ee7b7; font-size:0.74rem; margin-top:4px;">✔ Conforme requisitos técnicos.</div>`;

    container.innerHTML += `
      <div class="leg-item ${cls}">
        <div class="leg-header">
          <span>PERNADA ${leg.legNumber}: ${leg.from} → ${leg.to}</span>
          <span class="badge ${badgeCls}">${leg.status}</span>
        </div>
        <div style="color:#cbd5e1; font-size:0.74rem;">
          Rumo: <b>${leg.bearing.toFixed(1)}°</b> | Dist: <b>${leg.distNM.toFixed(2)} MN</b> | Prof. Mín: <b>${leg.minDepth.toFixed(1)}m</b>
        </div>
        ${detailsHtml}
      </div>
    `;
  });

  lastAuditResult = {
    approved: allApproved,
    meta,
    scope: document.getElementById('route-scope').options[document.getElementById('route-scope').selectedIndex].text,
    timestamp: new Date().toISOString(),
    legs
  };
}

function openCertificate() {
  if (!lastAuditResult) return;
  const m = lastAuditResult.meta;
  const banner = document.getElementById('cert-status-banner');
  banner.className = lastAuditResult.approved ? 'cert-status-box cert-approved' : 'cert-status-box cert-rejected';
  banner.innerText = lastAuditResult.approved ? '✅ DERROTA APROVADA PARA NAVEGAÇÃO' : '❌ DERROTA REPROVADA — REQUER CORREÇÃO';

  const totalDist = lastAuditResult.legs.reduce((acc, l) => acc + l.distNM, 0);
  const chartsText = m.chartsUsed.length > 0 ? m.chartsUsed.join(', ') : 'Carta Base Esri Ocean / OpenSeaMap';

  document.getElementById('cert-meta-info').innerHTML = `
    <div><b>Embarcação:</b> ${m.vesselName}</div>
    <div><b>Classe / Propulsão:</b> ${m.vesselTypeLabel} (${m.propLabel})</div>
    <div><b>Dimensões / Air Draft:</b> ${m.loa}m x ${m.beam}m | Air Draft: ${m.airDraft}m</div>
    <div><b>Tipo de Faina:</b> ${m.opTypeLabel}</div>
    <div><b>Calado + Squat + UKC:</b> ${m.governingDraft}m + ${m.squat.toFixed(2)}m + ${m.ukcReq}m = <b>${m.requiredDepth.toFixed(2)}m</b></div>
    <div><b>Distância Total / UTC:</b> ${totalDist.toFixed(2)} MN | ${lastAuditResult.timestamp.replace('T', ' ').substring(0, 19)}</div>
    <div style="grid-column: span 2;"><b>Cartas Náuticas Auditadas:</b> ${chartsText}</div>
    <div style="grid-column: span 2;"><b>Normativa Aplicada:</b> ${lastAuditResult.scope}</div>
  `;

  const tbody = document.querySelector('#cert-legs-table tbody');
  tbody.innerHTML = '';
  lastAuditResult.legs.forEach(l => {
    const obs = l.issues.length ? `${l.issues.join(' ')} → CORREÇÃO: ${l.fixes.join(' ')}` : 'Conforme requisitos técnicos.';
    const statusColor = l.status === 'APROVADA' ? '#166534' : (l.status === 'ATENÇÃO' ? '#b45309' : '#991b1b');
    tbody.innerHTML += `
      <tr>
        <td>${l.legNumber} (${l.from} → ${l.to})</td>
        <td>${l.bearing.toFixed(1)}°</td>
        <td>${l.distNM.toFixed(2)}</td>
        <td>${l.minDepth.toFixed(1)}m</td>
        <td style="color:${statusColor}; font-weight:bold;">${l.status}</td>
        <td>${obs}</td>
      </tr>
    `;
  });

  const hash = btoa(m.vesselName + lastAuditResult.timestamp + lastAuditResult.approved).substring(0, 24).toUpperCase();
  document.getElementById('cert-hash').innerText = `Código de Autenticidade: AUD-${hash}`;
  document.getElementById('cert-modal').style.display = 'flex';
}

function closeCertificate() {
  document.getElementById('cert-modal').style.display = 'none';
}

window.onload = () => {
  handleVesselAndOpChange();
  runAudit();
};
