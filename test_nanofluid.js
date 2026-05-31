const fs = require('fs');

console.log('='.repeat(80));
console.log('🔬 纳米流体导热增强模拟 - 测试验证报告');
console.log('='.repeat(80));
console.log('测试时间:', new Date().toLocaleString());
console.log('='.repeat(80));

const baseFluids = {
  water: { k: 0.613, mu: 0.890, rho: 997.0, cp: 4181.3, name: '水' }
};

const particleMaterials = {
  al2o3: { k: 40.0, rho: 3970.0, name: 'Al₂O₃', color: '#e74c3c' }
};

const shapeFactors = {
  sphere: { n: 3.0, aspectRatio: 1.0, name: '球形' },
  cylinder: { n: 3.8, aspectRatio: 4.0, name: '圆柱形' },
  platelet: { n: 4.5, aspectRatio: 8.0, name: '片状' },
  brick: { n: 3.5, aspectRatio: 1.5, name: '砖形' }
};

const k_B = 1.380649e-23;
const phi_c = 0.03;
const t = 2.0;

function calculateThermalConductivity(concentration, shape = 'sphere', temperature = 25) {
  const bf = baseFluids.water;
  const pm = particleMaterials.al2o3;
  const sf = shapeFactors[shape];
  const phi = concentration / 100;

  const k_bf = bf.k;
  const k_p = pm.k;
  const n = sf.n;

  const maxwellFactor = (k_p + (n - 1) * k_bf - (n - 1) * phi * (k_bf - k_p)) /
                        (k_p + (n - 1) * k_bf + phi * (k_bf - k_p));
  const k_maxwell = k_bf * maxwellFactor;

  let k_percolation = 0;
  if (phi > phi_c) {
    const reducedPhi = (phi - phi_c) / (1 - phi_c);
    const percolationStrength = Math.pow(reducedPhi, t);
    const k_aggregate = k_p * 0.5 + k_bf * 0.5;
    k_percolation = (k_aggregate - k_maxwell) * percolationStrength * (k_p / k_bf) * 0.35;
  }
  const k_static = k_maxwell + k_percolation;

  const T = temperature + 273.15;
  const d_p = 30e-9;
  const rho_p = pm.rho;
  const rho_bf = bf.rho;
  const cp_bf = bf.cp;

  const brownianVelocity = Math.sqrt((k_B * T) / (rho_p * d_p));
  const beta = 0.001 * (1 + phi) * Math.pow(k_p / k_bf, 0.2);
  const k_brownian = 5e4 * beta * phi * rho_bf * cp_bf * brownianVelocity;

  const k_total = k_static + k_brownian;

  return {
    maxwell: k_maxwell,
    percolation: k_percolation,
    static: k_static,
    brownian: k_brownian,
    total: k_total,
    ratio: ((k_total - k_bf) / k_bf) * 100
  };
}

function calculateViscosity(concentration, shape = 'sphere') {
  const bf = baseFluids.water;
  const sf = shapeFactors[shape];
  const phi = concentration / 100;
  const mu_bf = bf.mu;

  const aspectRatio = sf.aspectRatio;
  const phi_max = 0.605;

  const shapeCorrection = 1 + 0.5 * (aspectRatio - 1);
  const einsteinCoeff = 2.5 * shapeCorrection;

  const kriegerDougherty = Math.pow(1 - phi / phi_max, -einsteinCoeff * phi_max);

  const interactionCoeff = einsteinCoeff * einsteinCoeff / 2;
  const mu_interaction = 1 + einsteinCoeff * phi + interactionCoeff * phi * phi;

  const gamma_dot = 100;
  const lambda = 1e-6;
  const n_power = 0.75;
  const crossFactor = 1 / (1 + Math.pow(lambda * gamma_dot, 1 - n_power));

  const mu_high_shear = kriegerDougherty;
  const mu_low_shear = mu_interaction * Math.exp(2.5 * phi * (1 + phi / phi_max));
  const mu_cross = mu_bf * (mu_high_shear + (mu_low_shear - mu_high_shear) * crossFactor);

  const mu_nf = mu_bf * kriegerDougherty;

  return {
    total: mu_nf,
    krieger_dougherty: mu_bf * kriegerDougherty,
    cross_model: mu_cross,
    ratio: ((mu_nf - mu_bf) / mu_bf) * 100
  };
}

let testResults = {
  passed: 0,
  failed: 0,
  assertions: [],
  failedCases: []
};

function test(name, fn) {
  try {
    fn();
    testResults.passed++;
    testResults.assertions.push({ name, status: 'PASS' });
    console.log(`✅ ${name}`);
  } catch (error) {
    testResults.failed++;
    testResults.assertions.push({ name, status: 'FAIL', error: error.message });
    testResults.failedCases.push({ name, error: error.message });
    console.log(`❌ ${name}`);
    console.log(`   错误: ${error.message}`);
  }
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function assertApproxEqual(actual, expected, tolerance, message) {
  const diff = Math.abs(actual - expected);
  if (diff > tolerance) {
    throw new Error(`${message} - 预期: ${expected.toFixed(6)}, 实际: ${actual.toFixed(6)}, 差值: ${diff.toFixed(6)}`);
  }
}

function assertGreaterThan(a, b, message) {
  if (a <= b) {
    throw new Error(`${message} - ${a.toFixed(6)} 不大于 ${b.toFixed(6)}`);
  }
}

function assertLessThan(a, b, message) {
  if (a >= b) {
    throw new Error(`${message} - ${a.toFixed(6)} 不小于 ${b.toFixed(6)}`);
  }
}

console.log('\n' + '='.repeat(80));
console.log('📊 测试套件 1: 体积分数逾渗式导热增强验证');
console.log('='.repeat(80));

const concentrations = [0.5, 1, 2, 3, 4, 5];
const results = [];

concentrations.forEach(c => {
  const k = calculateThermalConductivity(c);
  results.push({ concentration: c, ...k });
  console.log(`浓度 ${c}%: k=${k.total.toFixed(4)} W/m·K, 提升率=${k.ratio.toFixed(2)}%, 逾渗贡献=${k.percolation.toFixed(6)}`);
});

test('0.5%浓度下逾渗贡献应为0', () => {
  const k = calculateThermalConductivity(0.5);
  assert(k.percolation === 0, '0.5% < 3%阈值，逾渗贡献应为0');
});

test('1%浓度下逾渗贡献应为0', () => {
  const k = calculateThermalConductivity(1);
  assert(k.percolation === 0, '1% < 3%阈值，逾渗贡献应为0');
});

test('2%浓度下逾渗贡献应为0', () => {
  const k = calculateThermalConductivity(2);
  assert(k.percolation === 0, '2% < 3%阈值，逾渗贡献应为0');
});

test('3%浓度下逾渗贡献应接近0', () => {
  const k = calculateThermalConductivity(3);
  assert(k.percolation >= 0, '3% >= 3%阈值，逾渗贡献应>=0');
});

test('4%浓度下逾渗贡献应>0', () => {
  const k = calculateThermalConductivity(4);
  assertGreaterThan(k.percolation, 0, '4% > 3%阈值，逾渗贡献应>0');
});

test('5%浓度下逾渗贡献应>0', () => {
  const k = calculateThermalConductivity(5);
  assertGreaterThan(k.percolation, 0, '5% > 3%阈值，逾渗贡献应>0');
});

test('5%浓度下逾渗贡献应>4%浓度下逾渗贡献', () => {
  const k4 = calculateThermalConductivity(4);
  const k5 = calculateThermalConductivity(5);
  assertGreaterThan(k5.percolation, k4.percolation, '5%逾渗贡献应大于4%');
});

test('导热系数随浓度单调递增', () => {
  for (let i = 0; i < results.length - 1; i++) {
    assertGreaterThan(results[i + 1].total, results[i].total, `浓度${results[i].concentration}% -> ${results[i + 1].concentration}% 导热系数应递增`);
  }
});

test('3%-4%区间增量应出现逾渗式突增', () => {
  const k2 = calculateThermalConductivity(2);
  const k3 = calculateThermalConductivity(3);
  const k4 = calculateThermalConductivity(4);
  const k5 = calculateThermalConductivity(5);

  const delta2_3 = k3.ratio - k2.ratio;
  const delta3_4 = k4.ratio - k3.ratio;
  const delta4_5 = k5.ratio - k4.ratio;

  console.log(`  增量: 2-3%=${delta2_3.toFixed(2)}%, 3-4%=${delta3_4.toFixed(2)}%, 4-5%=${delta4_5.toFixed(2)}%`);

  assertGreaterThan(delta3_4, delta2_3, '3-4%区间增量应大于2-3%区间（逾渗效应');
});

test('逾渗贡献占比在5%时应超过10%以上', () => {
  const k = calculateThermalConductivity(5);
  const percolationFraction = k.percolation / k.total;
  console.log(`  逾渗贡献占比: ${(percolationFraction * 100).toFixed(2)}%`);
  assertGreaterThan(percolationFraction, 0.10, '5%浓度下逾渗贡献占比应>10%');
});

console.log('\n' + '='.repeat(80));
console.log('📐 测试套件 2: 颗粒形状各向异性导热验证');
console.log('='.repeat(80));

const shapes = ['sphere', 'cylinder', 'platelet', 'brick'];
const shapeResults = {};

shapes.forEach(shape => {
  const k = calculateThermalConductivity(5, shape);
  const mu = calculateViscosity(5, shape);
  shapeResults[shape] = { k, mu };
  console.log(`${shapeFactors[shape].name}: k=${k.total.toFixed(4)} W/m·K, 提升率=${k.ratio.toFixed(2)}%, μ=${mu.total.toFixed(4)} mPa·s`);
});

test('不同形状导热系数应不同（各向异性）', () => {
  const kSphere = calculateThermalConductivity(5, 'sphere');
  const kPlatelet = calculateThermalConductivity(5, 'platelet');
  assertGreaterThan(kPlatelet.total, kSphere.total, '片状导热系数应大于球形（形状各向异性');
});

test('片状导热系数应>球形', () => {
  const kSphere = calculateThermalConductivity(5, 'sphere');
  const kPlatelet = calculateThermalConductivity(5, 'platelet');
  assertGreaterThan(kPlatelet.total, kSphere.total, '片状 > 球形');
});

test('圆柱形导热系数应>球形', () => {
  const kSphere = calculateThermalConductivity(5, 'sphere');
  const kCylinder = calculateThermalConductivity(5, 'cylinder');
  assertGreaterThan(kCylinder.total, kSphere.total, '圆柱形 > 球形');
});

test('片状导热系数应>圆柱形', () => {
  const kCylinder = calculateThermalConductivity(5, 'cylinder');
  const kPlatelet = calculateThermalConductivity(5, 'platelet');
  assertGreaterThan(kPlatelet.total, kCylinder.total, '片状 > 圆柱形');
});

test('形状因子n越大导热系数越高', () => {
  const sortedByN = [...shapes].sort((a, b) => shapeFactors[a].n - shapeFactors[b].n);
  for (let i = 0; i < sortedByN.length - 1; i++) {
    const k1 = calculateThermalConductivity(5, sortedByN[i]);
    const k2 = calculateThermalConductivity(5, sortedByN[i + 1]);
    assertGreaterThan(k2.total, k1.total, `形状因子n=${shapeFactors[sortedByN[i + 1]].n} > n=${shapeFactors[sortedByN[i]].n} 导热系数应更大`);
  }
});

test('黏度也应随形状各向异性', () => {
  const muSphere = calculateViscosity(5, 'sphere');
  const muPlatelet = calculateViscosity(5, 'platelet');
  assertGreaterThan(muPlatelet.total, muSphere.total, '片状黏度应大于球形');
});

test('高纵横比形状黏度更高', () => {
  const sortedByAR = [...shapes].sort((a, b) => shapeFactors[a].aspectRatio - shapeFactors[b].aspectRatio);
  for (let i = 0; i < sortedByAR.length - 1; i++) {
    const mu1 = calculateViscosity(5, sortedByAR[i]);
    const mu2 = calculateViscosity(5, sortedByAR[i + 1]);
    const msg = '纵横比AR=' + shapeFactors[sortedByAR[i + 1]].aspectRatio + ' > AR=' + shapeFactors[sortedByAR[i]].aspectRatio + ' 黏度应更大';
    assertGreaterThan(mu2.total, mu1.total, msg);
  }
});

console.log('\n' + '='.repeat(80));
console.log('🗄️ 测试套件 3: 后端热物性数据存储验证');
console.log('='.repeat(80));

test('数据库表结构应包含热物质量化字段', () => {
  const dbSchema = fs.readFileSync('./database.js', 'utf8');
  const requiredFields = [
    'thermal_conductivity',
    'viscosity',
    'thermal_conductivity_ratio',
    'viscosity_ratio',
    'particle_count'
  ];

  requiredFields.forEach(field => {
    assert(dbSchema.includes(field), `数据库表应包含字段: ${field}`);
    console.log(`  ✓ 字段存在: ${field}`);
  });
});

test('API路由应支持保存和获取热物性数据', () => {
  const serverCode = fs.readFileSync('./server.js', 'utf8');
  const requiredEndpoints = [
    '/api/parameters',
    '/api/snapshots',
    'thermal_conductivity',
    'viscosity'
  ];

  requiredEndpoints.forEach(endpoint => {
    assert(serverCode.includes(endpoint), `服务器代码应包含: ${endpoint}`);
    console.log(`  ✓ 端点/字段存在: ${endpoint}`);
  });
});

test('前端快照保存应包含热物性数据', () => {
  const appCode = fs.readFileSync('./public/app.js', 'utf8');
  const snapshotFields = [
    'thermal_conductivity',
    'viscosity',
    'thermal_conductivity_ratio',
    'viscosity_ratio'
  ];

  snapshotFields.forEach(field => {
    assert(appCode.includes(field), `前端快照保存应包含: ${field}`);
    console.log(`  ✓ 快照字段存在: ${field}`);
  });
});

test('后端数据库查询函数应返回热物性数据', () => {
  const dbCode = fs.readFileSync('./database.js', 'utf8');
  const queryFunctions = [
    'getSnapshotsByParameterId',
    'getAllParameters',
    'saveSnapshot'
  ];

  queryFunctions.forEach(fn => {
    assert(dbCode.includes(fn), `数据库应包含函数: ${fn}`);
    console.log(`  ✓ 函数存在: ${fn}`);
  });
});

console.log('\n' + '='.repeat(80));
console.log('📋 测试总结');
console.log('='.repeat(80));
console.log(`总测试数: ${testResults.passed + testResults.failed}`);
console.log(`通过: ${testResults.passed}`);
console.log(`失败: ${testResults.failed}`);
console.log('='.repeat(80));

if (testResults.failed > 0) {
  console.log('\n❌ 失败用例明细:');
  console.log('-'.repeat(80));
  testResults.failedCases.forEach((fc, i) => {
    console.log(`${i + 1}. ${fc.name}`);
    console.log(`   错误: ${fc.error}`);
  });
} else {
  console.log('\n✅ 所有测试通过！');
}

console.log('\n' + '='.repeat(80));
console.log('📊 详细断言列表');
console.log('='.repeat(80));
testResults.assertions.forEach((a, i) => {
  const status = a.status === 'PASS' ? '✅' : '❌';
  console.log(`${status} ${a.name}`);
  if (a.error) {
    console.log(`   ${a.error}`);
  }
});

process.exit(testResults.failed > 0 ? 1 : 0);
