const canvas = document.getElementById('simulationCanvas');
const ctx = canvas.getContext('2d');

const nanofluidModel = new NanofluidModel();

const particleColors = {
  al2o3: '#e74c3c',
  cuo: '#3498db',
  tio2: '#2ecc71',
  cu: '#f39c12',
  ag: '#bdc3c7'
};

let simulationParams = {
  concentration: 2.0,
  particleShape: 'sphere',
  particleSize: 30,
  baseFluid: 'water',
  particleMaterial: 'al2o3',
  temperature: 25,
  shearRate: 100,
  showHeatLines: true,
  showBrownian: true,
  showAggregation: true
};

let particles = [];
let heatLines = [];
let animationId = null;
let currentParameterId = null;

function initParticles() {
  particles = [];
  const volumeFraction = simulationParams.concentration / 100;
  const canvasArea = canvas.width * canvas.height;
  const particleRadius = Math.max(3, simulationParams.particleSize / 5);
  const particleArea = Math.PI * particleRadius * particleRadius;
  const targetParticles = Math.floor((canvasArea * volumeFraction) / particleArea);
  const maxParticles = Math.min(targetParticles, 500);
  
  for (let i = 0; i < maxParticles; i++) {
    particles.push({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      vx: (Math.random() - 0.5) * 0.5,
      vy: (Math.random() - 0.5) * 0.5,
      radius: particleRadius * (0.7 + Math.random() * 0.6),
      rotation: Math.random() * Math.PI * 2,
      rotationSpeed: (Math.random() - 0.5) * 0.02
    });
  }
  
  document.getElementById('particleCountLabel').textContent = `颗粒数: ${particles.length}`;
}

function initHeatLines() {
  heatLines = [];
  const lineCount = 15;
  
  for (let i = 0; i < lineCount; i++) {
    const y = (i + 0.5) * (canvas.height / lineCount);
    const points = [];
    const segments = 40;
    
    for (let j = 0; j <= segments; j++) {
      const x = (j / segments) * canvas.width;
      points.push({
        x: x,
        y: y + Math.sin(x * 0.02 + i) * 10,
        baseY: y
      });
    }
    
    heatLines.push({
      points: points,
      speed: 0.3 + Math.random() * 0.5,
      amplitude: 5 + Math.random() * 10
    });
  }
}

function getNanofluidResults() {
  return nanofluidModel.calc({
    concentration: simulationParams.concentration,
    shape: simulationParams.particleShape,
    size: simulationParams.particleSize,
    baseFluid: simulationParams.baseFluid,
    particleMaterial: simulationParams.particleMaterial,
    temperature: simulationParams.temperature,
    shearRate: simulationParams.shearRate
  });
}

function calculateThermalConductivity() {
  const results = getNanofluidResults();
  return results.thermal;
}

function calculateViscosity() {
  const results = getNanofluidResults();
  return results.rheology;
}

function calculateBrownianCoefficient() {
  const T = simulationParams.temperature + 273.15;
  const d_p = simulationParams.particleSize * 1e-9;
  const bf = NanofluidModel.baseFluids[simulationParams.baseFluid];
  const mu = bf.mu;
  
  return (1.380649e-23 * T) / (3 * Math.PI * mu * d_p);
}

function calculateNusseltNumber() {
  const results = getNanofluidResults();
  return results.transport.nusselt;
}

function updateDataDisplay() {
  const results = getNanofluidResults();
  const k = results.thermal;
  const mu = results.rheology;
  const agg = results.aggregation;
  const D = calculateBrownianCoefficient();
  const Nu = calculateNusseltNumber();
  
  document.getElementById('thermalConductivity').textContent = k.total.toFixed(3);
  const kRatioEl = document.getElementById('thermalConductivityRatio');
  kRatioEl.textContent = `${k.ratio >= 0 ? '+' : ''}${k.ratio.toFixed(2)}%`;
  kRatioEl.className = 'ratio ' + (k.ratio >= 0 ? 'positive' : 'negative');
  
  document.getElementById('viscosity').textContent = mu.total.toFixed(3);
  const muRatioEl = document.getElementById('viscosityRatio');
  muRatioEl.textContent = `${mu.ratio >= 0 ? '+' : ''}${mu.ratio.toFixed(2)}%`;
  muRatioEl.className = 'ratio ' + (mu.ratio >= 0 ? 'positive' : 'negative');
  
  document.getElementById('brownianCoeff').textContent = D.toExponential(3);
  document.getElementById('nusseltNumber').textContent = Nu.toFixed(2);
  
  const aggInfo = document.getElementById('aggregationInfo');
  if (aggInfo) {
    aggInfo.innerHTML = `
      <div style="font-size: 11px; opacity: 0.8;">
        <div>团聚数: ${agg.aggregationNumber.toFixed(1)}</div>
        <div>分形维数: ${agg.fractalDimension.toFixed(2)}</div>
        <div>逾渗阈值: ${(agg.percolationThreshold * 100).toFixed(1)}%</div>
        <div>剪切解团聚: ${(agg.shearDeaggregationFactor * 100).toFixed(0)}%</div>
      </div>
    `;
  }
  
  const modelDetails = document.getElementById('modelDetails');
  if (modelDetails) {
    modelDetails.innerHTML = `
      <div style="font-size: 11px; opacity: 0.8;">
        <div>Kapitza热阻贡献: ${(k.interfacial / k.total * 100).toFixed(1)}%</div>
        <div>逾渗贡献: ${(k.percolation / k.total * 100).toFixed(1)}%</div>
        <div>布朗运动贡献: ${(k.brownian / k.total * 100).toFixed(1)}%</div>
        <div>幂律指数: ${mu.powerLawIndex.toFixed(2)}</div>
      </div>
    `;
  }
}

function drawParticle(p) {
  const pm = { color: particleColors[simulationParams.particleMaterial] };
  const sf = simulationParams.particleShape;
  
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rotation);
  
  const gradient = ctx.createRadialGradient(-p.radius * 0.3, -p.radius * 0.3, 0, 0, 0, p.radius);
  gradient.addColorStop(0, pm.color);
  gradient.addColorStop(1, shadeColor(pm.color, -30));
  
  ctx.fillStyle = gradient;
  ctx.strokeStyle = shadeColor(pm.color, 30);
  ctx.lineWidth = 1;
  
  switch (sf) {
    case 'sphere':
      ctx.beginPath();
      ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
      
    case 'cylinder':
      ctx.beginPath();
      ctx.ellipse(0, 0, p.radius * 1.5, p.radius * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
      
    case 'platelet':
      ctx.beginPath();
      ctx.ellipse(0, 0, p.radius * 2, p.radius * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
      
    case 'brick':
      ctx.beginPath();
      ctx.rect(-p.radius * 0.8, -p.radius * 0.6, p.radius * 1.6, p.radius * 1.2);
      ctx.fill();
      ctx.stroke();
      break;
  }
  
  ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
  ctx.beginPath();
  ctx.arc(-p.radius * 0.3, -p.radius * 0.3, p.radius * 0.2, 0, Math.PI * 2);
  ctx.fill();
  
  ctx.restore();
}

function getLocalParticleDensity(x, y, radius = 50) {
  let count = 0;
  particles.forEach(p => {
    const dx = p.x - x;
    const dy = p.y - y;
    if (dx * dx + dy * dy < radius * radius) {
      count++;
    }
  });
  return count / (Math.PI * radius * radius) * 10000;
}

function drawHeatLines() {
  if (!simulationParams.showHeatLines) return;
  
  const k = calculateThermalConductivity();
  const baseIntensity = Math.min(1, k.ratio / 30);
  
  heatLines.forEach(line => {
    line.points.forEach((point, i) => {
      const localDensity = getLocalParticleDensity(point.x, point.y);
      const densityFactor = Math.min(2, 1 + localDensity * 0.1);
      const percolationBoost = k.percolation > 0 ? 1.5 : 1;
      
      const intensity = Math.min(1, baseIntensity * densityFactor * percolationBoost);
      
      if (i > 0) {
        const prevPoint = line.points[i - 1];
        
        ctx.beginPath();
        const alpha = 0.15 + intensity * 0.5;
        ctx.strokeStyle = `rgba(255, ${Math.floor(150 + intensity * 105)}, 0, ${alpha})`;
        ctx.lineWidth = 1 + intensity * 2;
        ctx.shadowColor = `rgba(255, 200, 0, ${intensity * 0.8})`;
        ctx.shadowBlur = 3 + intensity * 7;
        
        ctx.moveTo(prevPoint.x, prevPoint.y);
        ctx.lineTo(point.x, point.y);
        ctx.stroke();
      }
    });
  });
  ctx.shadowBlur = 0;
}

function drawPercolationPaths() {
  if (!simulationParams.showHeatLines || !simulationParams.showAggregation) return;
  
  const results = getNanofluidResults();
  const phi_c = results.aggregation.percolationThreshold;
  const phi = simulationParams.concentration / 100;
  if (phi <= phi_c) return;
  
  const clusters = findParticleClusters();
  const largeClusters = clusters.filter(c => c.length >= 5);
  
  largeClusters.forEach(cluster => {
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(255, 100, 50, 0.4)';
    ctx.lineWidth = 3;
    ctx.shadowColor = 'rgba(255, 100, 50, 0.8)';
    ctx.shadowBlur = 10;
    
    cluster.forEach((p, i) => {
      if (i === 0) {
        ctx.moveTo(p.x, p.y);
      } else {
        ctx.lineTo(p.x, p.y);
      }
    });
    ctx.stroke();
  });
  ctx.shadowBlur = 0;
}

function findParticleClusters() {
  const visited = new Set();
  const clusters = [];
  const connectionRadius = 40;
  
  particles.forEach((p, i) => {
    if (visited.has(i)) return;
    
    const cluster = [];
    const queue = [i];
    visited.add(i);
    
    while (queue.length > 0) {
      const idx = queue.shift();
      const particle = particles[idx];
      cluster.push(particle);
      
      particles.forEach((other, j) => {
        if (visited.has(j)) return;
        const dx = other.x - particle.x;
        const dy = other.y - particle.y;
        if (dx * dx + dy * dy < connectionRadius * connectionRadius) {
          visited.add(j);
          queue.push(j);
        }
      });
    }
    
    clusters.push(cluster);
  });
  
  return clusters;
}

function drawBackground() {
  const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
  gradient.addColorStop(0, '#001122');
  gradient.addColorStop(1, '#002244');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  
  ctx.strokeStyle = 'rgba(0, 100, 150, 0.1)';
  ctx.lineWidth = 1;
  
  const gridSize = 40;
  for (let x = 0; x <= canvas.width; x += gridSize) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvas.height);
    ctx.stroke();
  }
  for (let y = 0; y <= canvas.height; y += gridSize) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
  }
  
  const heatGradient = ctx.createRadialGradient(
    canvas.width * 0.1, canvas.height / 2, 0,
    canvas.width * 0.1, canvas.height / 2, 300
  );
  heatGradient.addColorStop(0, 'rgba(255, 100, 50, 0.15)');
  heatGradient.addColorStop(1, 'rgba(255, 100, 50, 0)');
  ctx.fillStyle = heatGradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  
  const coldGradient = ctx.createRadialGradient(
    canvas.width * 0.9, canvas.height / 2, 0,
    canvas.width * 0.9, canvas.height / 2, 300
  );
  coldGradient.addColorStop(0, 'rgba(50, 150, 255, 0.15)');
  coldGradient.addColorStop(1, 'rgba(50, 150, 255, 0)');
  ctx.fillStyle = coldGradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function updateParticles() {
  if (!simulationParams.showBrownian) return;
  
  const D = calculateBrownianCoefficient();
  const timeScale = 1e12;
  const displacement = Math.sqrt(2 * D * 0.016 * timeScale) * 0.1;
  
  particles.forEach(p => {
    p.vx += (Math.random() - 0.5) * displacement * 0.1;
    p.vy += (Math.random() - 0.5) * displacement * 0.1;
    
    p.vx *= 0.98;
    p.vy *= 0.98;
    
    const maxVel = 2;
    p.vx = Math.max(-maxVel, Math.min(maxVel, p.vx));
    p.vy = Math.max(-maxVel, Math.min(maxVel, p.vy));
    
    p.x += p.vx;
    p.y += p.vy;
    
    p.rotation += p.rotationSpeed;
    
    if (p.x < p.radius) { p.x = p.radius; p.vx *= -0.8; }
    if (p.x > canvas.width - p.radius) { p.x = canvas.width - p.radius; p.vx *= -0.8; }
    if (p.y < p.radius) { p.y = p.radius; p.vy *= -0.8; }
    if (p.y > canvas.height - p.radius) { p.y = canvas.height - p.radius; p.vy *= -0.8; }
    
    particles.forEach(other => {
      if (p === other) return;
      const dx = other.x - p.x;
      const dy = other.y - p.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const minDist = p.radius + other.radius;
      
      if (dist < minDist && dist > 0) {
        const angle = Math.atan2(dy, dx);
        const overlap = (minDist - dist) / 2;
        p.x -= Math.cos(angle) * overlap;
        p.y -= Math.sin(angle) * overlap;
        other.x += Math.cos(angle) * overlap;
        other.y += Math.sin(angle) * overlap;
        
        const tempVx = p.vx;
        const tempVy = p.vy;
        p.vx = other.vx * 0.8;
        p.vy = other.vy * 0.8;
        other.vx = tempVx * 0.8;
        other.vy = tempVy * 0.8;
      }
    });
  });
}

function updateHeatLines() {
  if (!simulationParams.showHeatLines) return;
  
  const time = Date.now() * 0.001;
  
  heatLines.forEach(line => {
    line.points.forEach((point, i) => {
      const wave = Math.sin(time * line.speed + point.x * 0.01) * line.amplitude;
      point.y = point.baseY + wave;
    });
  });
}

function animate() {
  drawBackground();
  drawHeatLines();
  drawPercolationPaths();
  particles.forEach(drawParticle);
  updateParticles();
  updateHeatLines();
  animationId = requestAnimationFrame(animate);
}

function shadeColor(color, percent) {
  const num = parseInt(color.replace('#', ''), 16);
  const amt = Math.round(2.55 * percent);
  const R = (num >> 16) + amt;
  const G = (num >> 8 & 0x00FF) + amt;
  const B = (num & 0x0000FF) + amt;
  return '#' + (
    0x1000000 +
    (R < 255 ? R < 1 ? 0 : R : 255) * 0x10000 +
    (G < 255 ? G < 1 ? 0 : G : 255) * 0x100 +
    (B < 255 ? B < 1 ? 0 : B : 255)
  ).toString(16).slice(1);
}

function setupEventListeners() {
  document.getElementById('concentration').addEventListener('input', (e) => {
    simulationParams.concentration = parseFloat(e.target.value);
    document.getElementById('concentrationValue').textContent = `${simulationParams.concentration.toFixed(1)}%`;
    initParticles();
    updateDataDisplay();
  });

  document.getElementById('particleShape').addEventListener('change', (e) => {
    simulationParams.particleShape = e.target.value;
    initParticles();
    updateDataDisplay();
  });

  document.getElementById('particleSize').addEventListener('input', (e) => {
    simulationParams.particleSize = parseInt(e.target.value);
    document.getElementById('particleSizeValue').textContent = `${simulationParams.particleSize} nm`;
    initParticles();
    updateDataDisplay();
  });

  document.getElementById('baseFluid').addEventListener('change', (e) => {
    simulationParams.baseFluid = e.target.value;
    updateDataDisplay();
  });

  document.getElementById('particleMaterial').addEventListener('change', (e) => {
    simulationParams.particleMaterial = e.target.value;
    initParticles();
    updateDataDisplay();
  });

  document.getElementById('temperature').addEventListener('input', (e) => {
    simulationParams.temperature = parseInt(e.target.value);
    document.getElementById('temperatureValue').textContent = `${simulationParams.temperature}°C`;
    updateDataDisplay();
  });

  document.getElementById('shearRate').addEventListener('input', (e) => {
    simulationParams.shearRate = parseFloat(e.target.value);
    document.getElementById('shearRateValue').textContent = `${simulationParams.shearRate} s⁻¹`;
    updateDataDisplay();
  });

  document.getElementById('showHeatLines').addEventListener('change', (e) => {
    simulationParams.showHeatLines = e.target.checked;
  });

  document.getElementById('showBrownian').addEventListener('change', (e) => {
    simulationParams.showBrownian = e.target.checked;
  });

  document.getElementById('showAggregation').addEventListener('change', (e) => {
    simulationParams.showAggregation = e.target.checked;
  });

  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.add('hidden'));
      btn.classList.add('active');
      document.getElementById(`${btn.dataset.tab}Tab`).classList.remove('hidden');
    });
  });

  document.getElementById('saveParamsBtn').addEventListener('click', () => {
    document.getElementById('saveModal').classList.remove('hidden');
  });

  document.getElementById('cancelSaveBtn').addEventListener('click', () => {
    document.getElementById('saveModal').classList.add('hidden');
  });

  document.getElementById('confirmSaveBtn').addEventListener('click', saveParameters);

  document.getElementById('saveSnapshotBtn').addEventListener('click', saveSnapshot);

  document.getElementById('resetBtn').addEventListener('click', resetSimulation);
}

async function saveParameters() {
  const name = document.getElementById('paramName').value.trim();
  if (!name) return;

  try {
    const response = await fetch('/api/parameters', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        particle_concentration: simulationParams.concentration,
        particle_shape: simulationParams.particleShape,
        particle_size: simulationParams.particleSize,
        base_fluid: simulationParams.baseFluid,
        particle_material: simulationParams.particleMaterial,
        temperature: simulationParams.temperature
      })
    });

    const data = await response.json();
    currentParameterId = data.id;
    document.getElementById('saveModal').classList.add('hidden');
    loadParameters();
    alert('参数保存成功！');
  } catch (err) {
    console.error('保存参数失败:', err);
    alert('保存失败，请重试');
  }
}

async function saveSnapshot() {
  const k = calculateThermalConductivity();
  const mu = calculateViscosity();
  
  const snapshotData = JSON.stringify({
    params: { ...simulationParams },
    particles: particles.map(p => ({
      x: p.x, y: p.y, radius: p.radius, rotation: p.rotation
    }))
  });

  try {
    const response = await fetch('/api/snapshots', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        parameter_id: currentParameterId,
        thermal_conductivity: k.total,
        viscosity: mu.total,
        thermal_conductivity_ratio: k.ratio,
        viscosity_ratio: mu.ratio,
        particle_count: particles.length,
        snapshot_data: snapshotData
      })
    });

    await response.json();
    if (currentParameterId) {
      loadSnapshots(currentParameterId);
    }
    alert('快照保存成功！');
  } catch (err) {
    console.error('保存快照失败:', err);
    alert('保存失败，请重试');
  }
}

async function loadParameters() {
  try {
    const response = await fetch('/api/parameters');
    const params = await response.json();
    const container = document.getElementById('parametersList');
    
    if (params.length === 0) {
      container.innerHTML = '<p class="empty-message">暂无保存的参数</p>';
      return;
    }

    container.innerHTML = params.map(p => `
      <div class="param-item">
        <div class="param-header">
          <span class="param-name">${p.name}</span>
          <button class="btn btn-danger" onclick="deleteParameter(${p.id})">删除</button>
        </div>
        <div class="param-details">
          浓度: ${p.particle_concentration}% | 形状: ${shapeFactors[p.particle_shape]?.name || p.particle_shape} | 
          尺寸: ${p.particle_size}nm<br>
          基液: ${baseFluids[p.base_fluid]?.name || p.base_fluid} | 
          颗粒: ${particleMaterials[p.particle_material]?.name || p.particle_material} | 
          温度: ${p.temperature}°C<br>
          <small style="color: #666;">${new Date(p.created_at).toLocaleString()}</small>
        </div>
      </div>
    `).join('');
  } catch (err) {
    console.error('加载参数失败:', err);
  }
}

async function loadSnapshots(paramId) {
  try {
    const response = await fetch(`/api/parameters/${paramId}/snapshots`);
    const snapshots = await response.json();
    const container = document.getElementById('snapshotsList');
    
    if (snapshots.length === 0) {
      container.innerHTML = '<p class="empty-message">暂无保存的快照</p>';
      return;
    }

    container.innerHTML = snapshots.map(s => `
      <div class="snapshot-item">
        <div class="snapshot-header">
          <span class="snapshot-name">快照 #${s.id}</span>
          <span class="snapshot-date">${new Date(s.created_at).toLocaleString()}</span>
        </div>
        <div class="snapshot-stats">
          <div class="snapshot-stat">
            <div class="snapshot-stat-label">导热系数</div>
            <div class="snapshot-stat-value">${s.thermal_conductivity.toFixed(3)}</div>
          </div>
          <div class="snapshot-stat">
            <div class="snapshot-stat-label">黏度</div>
            <div class="snapshot-stat-value">${s.viscosity.toFixed(3)}</div>
          </div>
          <div class="snapshot-stat">
            <div class="snapshot-stat-label">k 提升</div>
            <div class="snapshot-stat-value" style="color: ${s.thermal_conductivity_ratio >= 0 ? '#00ff88' : '#ff4444'}">
              ${s.thermal_conductivity_ratio >= 0 ? '+' : ''}${s.thermal_conductivity_ratio.toFixed(2)}%
            </div>
          </div>
          <div class="snapshot-stat">
            <div class="snapshot-stat-label">颗粒数</div>
            <div class="snapshot-stat-value">${s.particle_count}</div>
          </div>
        </div>
      </div>
    `).join('');
  } catch (err) {
    console.error('加载快照失败:', err);
  }
}

window.deleteParameter = async function(id) {
  if (!confirm('确定要删除此参数配置吗？相关快照也会被删除。')) return;
  
  try {
    await fetch(`/api/parameters/${id}`, { method: 'DELETE' });
    loadParameters();
    if (currentParameterId === id) {
      currentParameterId = null;
      document.getElementById('snapshotsList').innerHTML = '<p class="empty-message">暂无保存的快照</p>';
    }
  } catch (err) {
    console.error('删除参数失败:', err);
  }
};

function resetSimulation() {
  simulationParams = {
    concentration: 2.0,
    particleShape: 'sphere',
    particleSize: 30,
    baseFluid: 'water',
    particleMaterial: 'al2o3',
    temperature: 25,
    showHeatLines: true,
    showBrownian: true
  };

  document.getElementById('concentration').value = 2.0;
  document.getElementById('concentrationValue').textContent = '2.0%';
  document.getElementById('particleShape').value = 'sphere';
  document.getElementById('particleSize').value = 30;
  document.getElementById('particleSizeValue').textContent = '30 nm';
  document.getElementById('baseFluid').value = 'water';
  document.getElementById('particleMaterial').value = 'al2o3';
  document.getElementById('temperature').value = 25;
  document.getElementById('temperatureValue').textContent = '25°C';
  document.getElementById('showHeatLines').checked = true;
  document.getElementById('showBrownian').checked = true;

  initParticles();
  updateDataDisplay();
}

let webglRenderer = null;
let currentView = '2d';

const materialColorsRGB = {
  al2o3: [0.91, 0.30, 0.24],
  cuo: [0.20, 0.60, 0.86],
  tio2: [0.18, 0.80, 0.44],
  cu: [0.95, 0.61, 0.07],
  ag: [0.74, 0.76, 0.78]
};

function initWebGL() {
  const webglCanvas = document.getElementById('webglCanvas');
  
  try {
    webglRenderer = new WebGLRenderer(webglCanvas);
    
    const count = Math.min(150, Math.max(30, Math.floor(simulationParams.concentration * 30)));
    webglRenderer.generateParticleData({
      count,
      concentration: simulationParams.concentration,
      shape: simulationParams.particleShape,
      size: 0.3 + simulationParams.particleSize / 100,
      color: materialColorsRGB[simulationParams.particleMaterial] || [0.91, 0.30, 0.24],
      containerSize: 5
    });
    
    webglRenderer.generateHeatLines({
      count: 8,
      thermalGradient: 0.8,
      containerSize: 5
    });
    
    webglRenderer.start();
    console.log('WebGL 3D渲染器已初始化');
  } catch (e) {
    console.error('WebGL初始化失败:', e);
    webglRenderer = null;
  }
}

function updateWebGLParticles() {
  if (!webglRenderer) return;
  
  const count = Math.min(150, Math.max(30, Math.floor(simulationParams.concentration * 30)));
  webglRenderer.generateParticleData({
    count,
    concentration: simulationParams.concentration,
    shape: simulationParams.particleShape,
    size: 0.3 + simulationParams.particleSize / 100,
    color: materialColorsRGB[simulationParams.particleMaterial] || [0.91, 0.30, 0.24],
    containerSize: 5
  });
  
  const results = getNanofluidResults();
  webglRenderer.updateThermalIntensity(results.thermal.ratio);
}

function switchView(view) {
  currentView = view;
  
  const canvas2d = document.getElementById('simulationCanvas');
  const canvas3d = document.getElementById('webglCanvas');
  const tabs = document.querySelectorAll('.view-tab-btn');
  
  tabs.forEach(tab => {
    if (tab.dataset.view === view) {
      tab.classList.add('active');
    } else {
      tab.classList.remove('active');
    }
  });
  
  if (view === '2d') {
    canvas2d.style.display = 'block';
    canvas3d.style.display = 'none';
    if (webglRenderer) webglRenderer.stop();
    if (!animationId) animate();
  } else {
    canvas2d.style.display = 'none';
    canvas3d.style.display = 'block';
    if (animationId) {
      cancelAnimationFrame(animationId);
      animationId = null;
    }
    if (!webglRenderer) {
      initWebGL();
    } else {
      webglRenderer.start();
      updateWebGLParticles();
    }
  }
}

function setupViewTabs() {
  const tabs = document.querySelectorAll('.view-tab-btn');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      switchView(tab.dataset.view);
    });
  });
}

function describeConfig(config) {
  const materials = {
    al2o3: 'Al₂O₃', cuo: 'CuO', tio2: 'TiO₂', cu: 'Cu', ag: 'Ag'
  };
  const shapes = {
    sphere: '球形', cylinder: '圆柱', platelet: '片状', brick: '砖形'
  };
  const fluids = {
    water: '水', ethylene_glycol: '乙二醇', engine_oil: '机油'
  };

  return `${config.concentration}% ${shapes[config.shape]||config.shape} ${materials[config.particleMaterial]||config.particleMaterial}@${config.size}nm + ${fluids[config.baseFluid]||config.baseFluid}`;
}

function renderOptimizationResults(data) {
  const container = document.getElementById('optimizationResults');
  
  if (!data || !data.recommendations || data.recommendations.length === 0) {
    container.innerHTML = '<p class="empty-message">未找到符合条件的优化结果</p>';
    return;
  }

  let html = `<div style="font-size:0.8em; margin-bottom:10px; color:#00d4ff;">
    评估配置: ${data.total_evaluated} | 最佳配置: ${describeConfig(data.best.config)} | 增强率: ${data.best.thermal_ratio.toFixed(2)}%
  </div>`;

  data.recommendations.slice(0, 10).forEach((rec, idx) => {
    const grade = rec.grade || 'C';
    html += `
      <div class="optimization-card" data-config='${JSON.stringify(rec.config)}'>
        <div style="display:flex; align-items:center; justify-content:space-between;">
          <span class="config-name">#${idx + 1} ${describeConfig(rec.config)}</span>
          <span class="grade-badge grade-${grade}">${grade}</span>
        </div>
        <div class="metrics-row">
          <span class="metric thermal">k增强: +${rec.thermal_ratio.toFixed(1)}%</span>
          <span class="metric viscosity">黏度比: +${rec.viscosity_ratio.toFixed(1)}%</span>
          <span class="metric score">评分: ${rec.performance_score.toFixed(1)}</span>
        </div>
      </div>
    `;
  });

  container.innerHTML = html;

  container.querySelectorAll('.optimization-card').forEach(card => {
    card.addEventListener('click', () => {
      const config = JSON.parse(card.dataset.config);
      applyOptimizationConfig(config);
    });
  });
}

function applyOptimizationConfig(config) {
  simulationParams.concentration = config.concentration;
  simulationParams.particleShape = config.shape;
  simulationParams.particleSize = config.size;
  simulationParams.baseFluid = config.baseFluid;
  simulationParams.particleMaterial = config.particleMaterial;
  simulationParams.temperature = config.temperature;
  simulationParams.shearRate = config.shearRate;

  document.getElementById('concentration').value = config.concentration;
  document.getElementById('concentrationValue').textContent = `${config.concentration.toFixed(1)}%`;
  document.getElementById('particleShape').value = config.shape;
  document.getElementById('particleSize').value = config.size;
  document.getElementById('particleSizeValue').textContent = `${config.size} nm`;
  document.getElementById('baseFluid').value = config.baseFluid;
  document.getElementById('particleMaterial').value = config.particleMaterial;
  document.getElementById('temperature').value = config.temperature;
  document.getElementById('temperatureValue').textContent = `${config.temperature}°C`;
  document.getElementById('shearRate').value = config.shearRate;
  document.getElementById('shearRateValue').textContent = `${config.shearRate} s⁻¹`;

  initParticles();
  updateDataDisplay();
  
  if (currentView === '3d') {
    updateWebGLParticles();
  }

  console.log('已应用优化配置:', config);
}

function setupOptimizationUI() {
  const runBtn = document.getElementById('runOptimizationBtn');
  const resultsContainer = document.getElementById('optimizationResults');
  
  runBtn.addEventListener('click', async () => {
    const app = document.getElementById('optimizationApp').value;
    
    runBtn.disabled = true;
    runBtn.innerHTML = '<span class="loading-indicator"></span>优化中...';
    resultsContainer.innerHTML = '<p class="empty-message">正在评估最优配置，请稍候...</p>';

    try {
      const response = await fetch(`/api/optimize/recommend?application=${app}`);
      const data = await response.json();
      renderOptimizationResults(data);
    } catch (err) {
      resultsContainer.innerHTML = `<p class="empty-message" style="color:#e74c3c;">优化失败: ${err.message}</p>`;
    } finally {
      runBtn.disabled = false;
      runBtn.innerHTML = '⚡ 运行优化推荐';
    }
  });
}

function init() {
  setupEventListeners();
  setupViewTabs();
  setupOptimizationUI();
  initParticles();
  initHeatLines();
  updateDataDisplay();
  loadParameters();
  animate();
  console.log('纳米流体导热增强模拟已启动');
}

init();
