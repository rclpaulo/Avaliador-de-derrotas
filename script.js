// Relógio UTC em tempo real
setInterval(() => {
  document.getElementById('utc-clock').innerText =
    'UTC: ' + new Date().toISOString().replace('T', ' ').substring(0, 19);
}, 1000);

// Inicialização do Mapa Náutico (Sem exigir API Key)
const map = L.map('map').setView([-2.50, -44.35], 11);

const osmBase = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 18,
  attribution: '© OpenStreetMap contributors'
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
  { "Mapa Base (OSM)": osmBase, "Satélite (Esri)": esriSat },
  { "Carta Náutica (OpenSeaMap)": openSeaMap }
).addTo(map);

let routeLayerGroup = L.layerGroup().addTo(map);
let hazardsLayerGroup = L.layerGroup().addTo(map);

// Controle dinâmico da ficha da embarcação e faina
function handleVesselAndOpChange() {
  const vesselType = document.getElementById('vessel-type').value;
  const opType = document.getElementById('operation-type').value;
  const towFields = document.getElementById('tow-fields');
  const bpGroup = document.getElementById('bp-group');
  const speedInput = document.getElementById('vessel-speed');
  const wireInput = document.getElementById('tow-wire');

  const isTowing = (opType !== 'ESCOTEIRO');

  // Exibir Bollard Pull se for Rebocador/Apoio ou estiver em Faina de Reboque
  bpGroup.style.display = (vesselType === 'REBOCADOR' || vesselType === 'APOIO' || isTowing) ? 'flex' : 'none';

  // Exibir parâmetros do comboio se não for escoteiro
  towFields.style.display = isTowing ? 'block' : 'none';

  if (opType === 'REBOQUE_POPA') {
    if (parseFloat(speedInput.value) > 8.5) speedInput.value = '6.5';
    if (parseFloat(wireInput.value) === 0) wireInput.value = '400';
  } else if (opType === 'REBOQUE_CONTRABORDO' || opType === 'EMPURRA') {
    if (parseFloat(speedInput.value) > 8.5) speedInput.value = '6.0';
    wireInput.value = '0';
  }
}

// Polígonos de Perigo / Restrição Oficial (Exemplos para validação)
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
  },
  {
    id: "APA-AMBIENTAL-COSTEIRA",
    type: "ÁREA DE PROTEÇÃO AMBIENTAL / RESTRIÇÃO TANQUE",
    minDepth: 16.0,
    isSubseaCable: true,
    reason: "Zona ambiental sensível e faixa de dutos/cabos submarinos (proibido fundeio e arrasto de catenária).",
    fix: "Manter afastamento mínimo de 3.0 MN para navios tanque ou recolher cabo de reboque para catenária curta.",
    coords: [
      [-44.4200, -2.4500],
      [-44.3950, -2.4500],
      [-44.3950, -2.4750],
      [-44.4200, -2.4750],
      [-44.4200, -2.4500]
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
    })
      .bindPopup(`<b>${h.id}</b><br>${h.type}<br><small>${h.reason}</small>`)
      .addTo(hazardsLayerGroup);
  });
}
drawOfficialHazards();

// Leitura de Arquivo .GPX ou .TXT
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
      document.getElementById('waypoints-input').value = lines.join('\n');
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
    `WP01 - Barra, -2.4200, -44.3200\nWP02 - Canal Acesso, -2.5100, -44.3650\nWP03 - Contorno Oeste, -2.5650, -44.3950\nWP04 - Aproximação Terminal, -2.5780, -44.3680`;
  runAudit();
}

let lastAuditResult = null;

// Cálculo simplificado de Efeito Squat (Barrass) em águas restritas (m)
function estimateSquat(speedKnots, vesselType) {
  const cbMap = {
    'TANQUE': 0.82,
    'MERCANTE': 0.75,
    'PASSAGEIROS': 0.65,
    'APOIO': 0.62,
    'REBOCADOR': 0.58
  };
  const cb = cbMap[vesselType] || 0.70;
  // Fórmula conservadora para canal confinado/costeiro: (Cb * V^2) / 100
  return (cb * Math.pow(speedKnots, 2)) / 100;
}

// Motor Principal de Auditoria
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

  // Dados específicos de reboque / empurra
  const isTowing = (opType !== 'ESCOTEIRO');
  const towObjSelect = document.getElementById('tow-object-type');
  const towObjLabel = towObjSelect.options[towObjSelect.selectedIndex].text;
  const towLoa = parseFloat(document.getElementById('tow-loa').value) || 0;
  const towBeam = parseFloat(document.getElementById('tow-beam').value) || 0;
  const towDraft = parseFloat(document.getElementById('tow-draft').value) || 0;
  const towWire = (opType === 'REBOQUE_POPA') ? (parseFloat(document.getElementById('tow-wire').value) || 0) : 0;

  // Comprimento total do conjunto (Comboio)
  const convoyLength = isTowing ? (loa + towWire + towLoa) : loa;

  // Calado determinante + Efeito Squat
  const governingDraft = isTowing ? Math.max(draft, towDraft) : draft;
  const squat = estimateSquat(speed, vesselType);
  const requiredDepth = governingDraft + ukcReq + squat;

  const lines = rawText.split('\n').filter(l => l.trim() !== '');
  const waypoints = lines.map((line, i) => {
    const parts = line.split(',').map(p => p.trim());
    return {
      name: parts[0] || `WP${i + 1}`,
      lat: parseFloat(parts[1]),
      lon: parseFloat(parts[2])
    };
  }).filter(w => !isNaN(w.lat) && !isNaN(w.lon));

  if (waypoints.length < 2) {
    alert("Insira pelo menos 2 waypoints válidos (Nome, Latitude, Longitude).");
    return;
  }

  routeLayerGroup.clearLayers();
  const legsResults = [];
  let allApproved = true;

  // Plotar Waypoints
  waypoints.forEach((wp) => {
    L.circleMarker([wp.lat, wp.lon], {
      radius: 6,
      color: '#fff',
      fillColor: '#3a86ff',
      fillOpacity: 1,
      weight: 2
    }).bindTooltip(`${wp.name} (${wp.lat.toFixed(4)}, ${wp.lon.toFixed(4)})`)
      .addTo(routeLayerGroup);
  });

  // Limite máximo de alteração de rumo conforme tipo de embarcação e faina
  let maxTurnAngle = 60;
  if (opType === 'REBOQUE_POPA') maxTurnAngle = 30;
  else if (opType === 'REBOQUE_CONTRABORDO' || opType === 'EMPURRA') maxTurnAngle = 35;
  else if (loa > 200 || vesselType === 'TANQUE') maxTurnAngle = 45;

  // Analisar Pernada a Pernada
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

    // 1. Verificar interseção com polígonos oficiais
    officialHazards.forEach(hazard => {
      const poly = turf.polygon([hazard.coords]);
      const intersects = turf.booleanIntersects(legLine, poly);
      if (intersects) {
        // Se for área ambiental/cabo submarino, aplica rigor especial para Tanque ou Cabo Longo
        if (hazard.isSubseaCable && (vesselType === 'TANQUE' || opType === 'REBOQUE_POPA')) {
          status = 'REPROVADA';
          allApproved = false;
          issues.push(`[${hazard.id}] ${hazard.reason}`);
          fixes.push(hazard.fix);
        } else if (!hazard.isSubseaCable) {
          status = 'REPROVADA';
          allApproved = false;
          if (hazard.minDepth < minDepthFound) minDepthFound = hazard.minDepth;
          issues.push(`[${hazard.id}] ${hazard.reason}`);
          fixes.push(hazard.fix);
        }
      }
    });

    // 2. Verificar Regra de UKC + Squat
    if (minDepthFound < requiredDepth) {
      status = 'REPROVADA';
      allApproved = false;
      const sourceLabel = (isTowing && towDraft > draft) ? `Rebocado (${towDraft}m)` : `Embarcação (${draft}m)`;
      issues.push(`UKC + Squat Insuficiente: Prof. mín. (${minDepthFound}m) < exigido (${requiredDepth.toFixed(2)}m = Calado ${sourceLabel} + Squat ${squat.toFixed(2)}m + UKC ${ukcReq}m).`);
      fixes.push(`Aguardar janela de maré alta, reduzir velocidade (para diminuir Squat) ou desviar para isóbata > ${requiredDepth.toFixed(1)}m.`);
    }

    // 3. Regras específicas de Faina de Reboque / Empurra
    if (isTowing) {
      if (opType === 'REBOQUE_POPA' && towWire > 0 && minDepthFound < (towWire * 0.045)) {
        if (status === 'APROVADA') status = 'ATENÇÃO';
        issues.push(`Risco de toque da catenária do cabo (${towWire}m pagos) em lâmina d'água de ${minDepthFound}m.`);
        fixes.push(`Recolher parte do cabo de reboque em águas rasas/canais para elevar a catenária.`);
      }
      if (speed > 8.5) {
        if (status === 'APROVADA') status = 'ATENÇÃO';
        issues.push(`Velocidade planejada (${speed} nós) elevada para faina de ${opTypeLabel}.`);
        fixes.push(`Ajustar velocidade para 5.5–7.5 nós para controle de guinada e tensão do aparelho.`);
      }
      if (bollardPull < 45 && opType === 'REBOQUE_POPA' && towLoa >= 80) {
        if (status === 'APROVADA') status = 'ATENÇÃO';
        issues.push(`Bollard Pull (${bollardPull}t) próximo ao limite para rebocado de ${towLoa}m em trecho costeiro/oceânico.`);
        fixes.push(`Validar cálculo de tração contínua (IMO MSC/Circ.884) frente à previsão de vento/onda.`);
      }
    }

    // 4. Regras por Classe de Embarcação
    if (vesselType === 'TANQUE' && minDepthFound < 22 && distNM > 10) {
      if (status === 'APROVADA') status = 'ATENÇÃO';
      issues.push(`Navio Tanque em pernada costeira longa com margem batimétrica reduzida.`);
      fixes.push(`Priorizar rotas exteriores fora da isóbata de 25m conforme plano SOPEP/NORMAM.`);
    }

    // 5. Verificar guinada brusca conforme porte e tipo de faina
    if (i > 0) {
      const prevBearing = legsResults[i - 1].bearing;
      let diff = Math.abs(bearing - prevBearing);
      if (diff > 180) diff = 360 - diff;
      if (diff > maxTurnAngle) {
        if (isTowing && diff > (maxTurnAngle + 20)) {
          status = 'REPROVADA';
          allApproved = false;
          issues.push(`Guinada crítica de ${diff.toFixed(0)}° em ${start.name} (máx. seguro para ${opTypeLabel}: ${maxTurnAngle}°).`);
          fixes.push(`Dividir a curva inserindo waypoint intermediário para evitar chicoteamento/perda de governo do comboio.`);
        } else if (status === 'APROVADA') {
          status = 'ATENÇÃO';
          issues.push(`Alteração de rumo acentuada (${diff.toFixed(0)}°) em ${start.name} (ideal ≤ ${maxTurnAngle}°).`);
          fixes.push(`Definir ponto de início de guinada (WOP) antecipado conforme LOA de ${convoyLength}m.`);
        }
      }
    }

    const lineColor = status === 'APROVADA' ? '#10b981' : (status === 'ATENÇÃO' ? '#f59e0b' : '#ef4444');
    L.polyline([[start.lat, start.lon], [end.lat, end.lon]], {
      color: lineColor,
      weight: 5,
      opacity: 0.9
    }).addTo(routeLayerGroup);

    legsResults.push({
      legNumber: i + 1,
      from: start.name,
      to: end.name,
      bearing: bearing,
      distNM: distNM,
      etaHours: distNM / speed,
      minDepth: minDepthFound,
      status: status,
      issues: issues,
      fixes: fixes
    });
  }

  const bounds = L.latLngBounds(waypoints.map(w => [w.lat, w.lon]));
  map.fitBounds(bounds, { padding: [40, 40] });

  renderReport(legsResults, allApproved, {
    vesselName, vesselTypeLabel, propLabel, opTypeLabel, isTowing,
    loa, beam, draft, airDraft, ukcReq, squat, governingDraft, requiredDepth,
    bollardPull, convoyLength, towObjLabel, towLoa, towBeam, towDraft, towWire
  });

  const webhookUrl = document.getElementById('n8n-webhook').value.trim();
  if (webhookUrl) {
    fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        vesselName, vesselType, propLabel, opType,
        loa, beam, draft, airDraft, ukcReq, squat, requiredDepth,
        isTowing, convoyLength, towObjLabel, towLoa, towBeam, towDraft, bollardPull, towWire,
        waypoints, legsResults
      })
    }).catch(err => console.warn("Webhook n8n não respondeu:", err));
  }
}

function renderReport(legs, allApproved, meta) {
  const container = document.getElementById('legs-container');
  container.innerHTML = '';
  document.getElementById('report-section').style.display = 'block';
  document.getElementById('btn-open-cert').style.display = 'block';

  legs.forEach(leg => {
    const cls = leg.status === 'APROVADA' ? '' : (leg.status === 'ATENÇÃO' ? 'atencao' : 'reprovada');
    const badgeCls = leg.status === 'APROVADA' ? 'ok' : (leg.status === 'ATENÇÃO' ? 'atencao' : 'reprovada');

    let detailsHtml = '';
    if (leg.issues.length > 0) {
      detailsHtml = `
        <div class="leg-reason">⚠️ <b>Motivo:</b> ${leg.issues.join(' ')}</div>
        <div class="leg-fix">🛠️ <b>Ação Corretiva:</b> ${leg.fixes.join(' ')}</div>
      `;
    } else {
      detailsHtml = `<div style="color:#6ee7b7; font-size:0.75rem; margin-top:4px;">✔ Conforme: Prof. mín. (${leg.minDepth}m) atende Calado + Squat (${meta.squat.toFixed(2)}m) + UKC (${meta.ukcReq}m).</div>`;
    }

    container.innerHTML += `
      <div class="leg-item ${cls}">
        <div class="leg-header">
          <span>PERNADA ${leg.legNumber}: ${leg.from} → ${leg.to}</span>
          <span class="badge ${badgeCls}">${leg.status}</span>
        </div>
        <div style="color:#cbd5e1; font-size:0.75rem;">
          Rumo: <b>${leg.bearing.toFixed(1)}°</b> | Dist: <b>${leg.distNM.toFixed(2)} MN</b> | Prof. Mín: <b>${leg.minDepth.toFixed(1)}m</b>
        </div>
        ${detailsHtml}
      </div>
    `;
  });

  lastAuditResult = {
    approved: allApproved,
    meta: meta,
    scope: document.getElementById('route-scope').options[document.getElementById('route-scope').selectedIndex].text,
    timestamp: new Date().toISOString(),
    legs: legs
  };
}

function openCertificate() {
  if (!lastAuditResult) return;
  const m = lastAuditResult.meta;
  const banner = document.getElementById('cert-status-banner');
  if (lastAuditResult.approved) {
    banner.className = 'cert-status-box cert-approved';
    banner.innerText = '✅ DERROTA APROVADA PARA NAVEGAÇÃO';
  } else {
    banner.className = 'cert-status-box cert-rejected';
    banner.innerText = '❌ DERROTA REPROVADA — REQUER CORREÇÃO DE WAYPOINTS';
  }

  const totalDist = lastAuditResult.legs.reduce((acc, l) => acc + l.distNM, 0);

  let towCertHtml = '';
  if (m.isTowing) {
    towCertHtml = `
      <div style="grid-column: span 2; background: #fef3c7; padding: 8px; border: 1px solid #f59e0b; border-radius: 4px;">
        <b>Especificação do Comboio:</b> Rebocado: ${m.towObjLabel} (${m.towLoa}m x ${m.towBeam}m) | Calado Rebocado: ${m.towDraft}m | Cabo Pago: ${m.towWire}m | Comp. Total Comboio: <b>${m.convoyLength}m</b> | Bollard Pull: ${m.bollardPull}t
      </div>
    `;
  }

  document.getElementById('cert-meta-info').innerHTML = `
    <div><b>Embarcação:</b> ${m.vesselName}</div>
    <div><b>Classe / Propulsão:</b> ${m.vesselTypeLabel} (${m.propLabel})</div>
    <div><b>Dimensões / Air Draft:</b> ${m.loa}m x ${m.beam}m | Air Draft: ${m.airDraft}m</div>
    <div><b>Tipo de Faina:</b> ${m.opTypeLabel}</div>
    <div><b>Calado Determ. + Squat + UKC:</b> ${m.governingDraft}m + ${m.squat.toFixed(2)}m + ${m.ukcReq}m = <b>${m.requiredDepth.toFixed(2)}m</b></div>
    <div><b>Distância Total / UTC:</b> ${totalDist.toFixed(2)} MN | ${lastAuditResult.timestamp.replace('T', ' ').substring(0, 19)}</div>
    ${towCertHtml}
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
