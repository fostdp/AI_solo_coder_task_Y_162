const NanofluidModel = require('./public/nanofluid_model.js');

console.log('='.repeat(80));
console.log('🔬 多尺度纳米流体模型 - 验证测试报告');
console.log('='.repeat(80));
console.log('测试时间:', new Date().toLocaleString());
console.log('='.repeat(80));

const model = new NanofluidModel();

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

function assertApproxEqual(a, b, tolerance, message) {
  const diff = Math.abs(a - b);
  if (diff > tolerance) {
    throw new Error(`${message} - 预期: ${b.toFixed(6)}, 实际: ${a.toFixed(6)}, 差值: ${diff.toFixed(6)}`);
  }
}

console.log('\n' + '='.repeat(80));
console.log('📊 测试套件 1: 有效介质理论 - 颗粒间热阻(Kapitza)');
console.log('='.repeat(80));

test('Kapitza热阻应随颗粒尺寸减小而增大', () => {
  const result1 = model.calc({ concentration: 5, shape: 'sphere', size: 100, baseFluid: 'water', particleMaterial: 'al2o3', temperature: 25 });
  const result2 = model.calc({ concentration: 5, shape: 'sphere', size: 20, baseFluid: 'water', particleMaterial: 'al2o3', temperature: 25 });
  
  console.log(`  100nm颗粒 - Kapitza贡献: ${(result1.thermal.interfacial / result1.thermal.total * 100).toFixed(2)}%`);
  console.log(`  20nm颗粒  - Kapitza贡献: ${(result2.thermal.interfacial / result2.thermal.total * 100).toFixed(2)}%`);
  
  assertGreaterThan(result2.thermal.interfacial, result1.thermal.interfacial, '小尺寸颗粒Kapitza热阻贡献更大');
});

test('Hasselman-Johnson模型应产生有效预测', () => {
  const result = model.calc({ concentration: 5, shape: 'sphere', size: 30, baseFluid: 'water', particleMaterial: 'al2o3', temperature: 25 });
  
  assert(result.thermal.hasselman_johnson > 0, 'Hasselman-Johnson模型应产生有效导热系数');
  assert(result.thermal.hasselman_johnson > result.thermal.base, 'H-J预测应高于基液');
  console.log(`  基液: ${result.thermal.base.toFixed(4)}, H-J: ${result.thermal.hasselman_johnson.toFixed(4)}`);
});

test('高导热材料应产生更高的综合导热系数', () => {
  const result1 = model.calc({ concentration: 5, shape: 'sphere', size: 30, baseFluid: 'water', particleMaterial: 'al2o3', temperature: 25 });
  const result2 = model.calc({ concentration: 5, shape: 'sphere', size: 30, baseFluid: 'water', particleMaterial: 'ag', temperature: 25 });
  
  console.log(`  Al2O3 - 综合导热: ${result1.thermal.total.toFixed(4)} W/m·K`);
  console.log(`  Ag    - 综合导热: ${result2.thermal.total.toFixed(4)} W/m·K`);
  
  assertGreaterThan(result2.thermal.total, result1.thermal.total, '高导热材料应产生更高综合导热系数');
});

console.log('\n' + '='.repeat(80));
console.log('🔗 测试套件 2: 颗粒团聚动力学');
console.log('='.repeat(80));

test('团聚数应随浓度增加而增加', () => {
  const concentrations = [1, 3, 5, 7];
  const results = concentrations.map(c => model.calc({ 
    concentration: c, shape: 'sphere', size: 30, baseFluid: 'water', 
    particleMaterial: 'al2o3', temperature: 25, shearRate: 10 
  }));
  
  results.forEach((r, i) => {
    console.log(`  ${concentrations[i]}% - 团聚数: ${r.aggregation.aggregationNumber.toFixed(2)}`);
  });
  
  for (let i = 0; i < results.length - 1; i++) {
    assertGreaterThan(results[i + 1].aggregation.aggregationNumber, results[i].aggregation.aggregationNumber, 
      `浓度${concentrations[i]}% -> ${concentrations[i + 1]}% 团聚数应增加`);
  }
});

test('分形维数应随团聚程度变化', () => {
  const result1 = model.calc({ concentration: 1, shape: 'sphere', size: 30, baseFluid: 'water', particleMaterial: 'al2o3', temperature: 25, shearRate: 10 });
  const result2 = model.calc({ concentration: 5, shape: 'sphere', size: 30, baseFluid: 'water', particleMaterial: 'al2o3', temperature: 25, shearRate: 10 });
  
  console.log(`  1%浓度 - 分形维数: ${result1.aggregation.fractalDimension.toFixed(3)}`);
  console.log(`  5%浓度 - 分形维数: ${result2.aggregation.fractalDimension.toFixed(3)}`);
  
  assert(result2.aggregation.fractalDimension > result1.aggregation.fractalDimension, 
    '高浓度下分形维数应更高（反应限制团聚）');
});

test('逾渗阈值应随分形维数增加而降低', () => {
  const result1 = model.calc({ concentration: 1, shape: 'sphere', size: 30, baseFluid: 'water', particleMaterial: 'al2o3', temperature: 25, shearRate: 10 });
  const result2 = model.calc({ concentration: 5, shape: 'sphere', size: 30, baseFluid: 'water', particleMaterial: 'al2o3', temperature: 25, shearRate: 10 });
  
  console.log(`  D_f低 - 逾渗阈值: ${(result1.aggregation.percolationThreshold * 100).toFixed(2)}%`);
  console.log(`  D_f高 - 逾渗阈值: ${(result2.aggregation.percolationThreshold * 100).toFixed(2)}%`);
  
  assertLessThan(result2.aggregation.percolationThreshold, result1.aggregation.percolationThreshold,
    '高分形维数对应更低的逾渗阈值');
});

console.log('\n' + '='.repeat(80));
console.log('🔀 测试套件 3: 剪切解团聚效应');
console.log('='.repeat(80));

test('高剪切速率应降低团聚数（剪切解团聚）', () => {
  const shearRates = [1, 10, 100, 500, 1000];
  const results = shearRates.map(gamma => model.calc({ 
    concentration: 5, shape: 'sphere', size: 30, baseFluid: 'water', 
    particleMaterial: 'al2o3', temperature: 25, shearRate: gamma 
  }));
  
  results.forEach((r, i) => {
    console.log(`  γ̇=${shearRates[i]} s⁻¹ - 团聚数: ${r.aggregation.aggregationNumber.toFixed(2)}, 解团聚因子: ${(r.aggregation.shearDeaggregationFactor * 100).toFixed(0)}%`);
  });
  
  for (let i = 0; i < results.length - 1; i++) {
    assertGreaterThan(results[i].aggregation.aggregationNumber, results[i + 1].aggregation.aggregationNumber,
      `剪切速率${shearRates[i]} -> ${shearRates[i + 1]} s⁻¹ 团聚数应减少`);
  }
});

test('高剪切速率应降低黏度（剪切稀化）', () => {
  const result1 = model.calc({ concentration: 5, shape: 'sphere', size: 30, baseFluid: 'water', particleMaterial: 'al2o3', temperature: 25, shearRate: 1 });
  const result2 = model.calc({ concentration: 5, shape: 'sphere', size: 30, baseFluid: 'water', particleMaterial: 'al2o3', temperature: 25, shearRate: 1000 });
  
  console.log(`  低剪切黏度: ${result1.rheology.total.toFixed(4)} mPa·s`);
  console.log(`  高剪切黏度: ${result2.rheology.total.toFixed(4)} mPa·s`);
  console.log(`  剪切稀化比: ${(result1.rheology.total / result2.rheology.total).toFixed(2)}x`);
  
  assertGreaterThan(result1.rheology.total, result2.rheology.total, '高剪切下黏度应降低（剪切稀化）');
});

test('Carreau-Yasuda模型应正确描述剪切稀化', () => {
  const result = model.calc({ concentration: 5, shape: 'sphere', size: 30, baseFluid: 'water', particleMaterial: 'al2o3', temperature: 25, shearRate: 100 });
  
  console.log(`  零剪切黏度: ${result.rheology.zero_shear.toFixed(4)} mPa·s`);
  console.log(`  Carreau-Yasuda: ${result.rheology.carreau_yasuda.toFixed(4)} mPa·s`);
  console.log(`  无限剪切黏度: ${result.rheology.infinite_shear.toFixed(4)} mPa·s`);
  
  assertGreaterThan(result.rheology.zero_shear, result.rheology.carreau_yasuda, 'η₀ > η(γ̇)');
  assertGreaterThan(result.rheology.carreau_yasuda, result.rheology.infinite_shear, 'η(γ̇) > η∞');
});

console.log('\n' + '='.repeat(80));
console.log('📐 测试套件 4: 流变学统一模型');
console.log('='.repeat(80));

test('Krieger-Dougherty模型应预测临界堆积', () => {
  const result1 = model.calc({ concentration: 5, shape: 'sphere', size: 30, baseFluid: 'water', particleMaterial: 'al2o3', temperature: 25 });
  const result2 = model.calc({ concentration: 50, shape: 'sphere', size: 30, baseFluid: 'water', particleMaterial: 'al2o3', temperature: 25 });
  
  const ratio1 = result1.rheology.krieger / result1.rheology.base;
  const ratio2 = result2.rheology.krieger / result2.rheology.base;
  
  console.log(`  5%浓度 - 相对黏度: ${ratio1.toFixed(2)}`);
  console.log(`  50%浓度 - 相对黏度: ${ratio2.toFixed(2)}`);
  
  assertGreaterThan(ratio2, ratio1 * 5, '高浓度下黏度应呈指数增长（临界堆积）');
});

test('Pal-Rhodes模型应考虑团聚体有效体积', () => {
  const result = model.calc({ concentration: 5, shape: 'sphere', size: 30, baseFluid: 'water', particleMaterial: 'al2o3', temperature: 25, shearRate: 1 });
  
  const phi_eff = result.aggregation.aggregateVolumeFraction;
  console.log(`  实际体积分数: ${(result.meta.volumeFraction * 100).toFixed(1)}%`);
  console.log(`  有效体积分数: ${(phi_eff * 100).toFixed(1)}%`);
  console.log(`  膨胀因子: ${(phi_eff / result.meta.volumeFraction).toFixed(2)}x`);
  
  assertGreaterThan(phi_eff, result.meta.volumeFraction, '团聚体有效体积分数 > 实际体积分数');
});

test('屈服应力应在高浓度下出现', () => {
  const result1 = model.calc({ concentration: 3, shape: 'sphere', size: 30, baseFluid: 'water', particleMaterial: 'al2o3', temperature: 25 });
  const result2 = model.calc({ concentration: 10, shape: 'sphere', size: 30, baseFluid: 'water', particleMaterial: 'al2o3', temperature: 25 });
  
  console.log(`  3%浓度 - 屈服应力: ${result1.rheology.yieldStress.toExponential(2)} Pa`);
  console.log(`  10%浓度 - 屈服应力: ${result2.rheology.yieldStress.toExponential(2)} Pa`);
  
  assertApproxEqual(result1.rheology.yieldStress, 0, 1e-6, '低浓度下屈服应力应为0');
  assertGreaterThan(result2.rheology.yieldStress, 0, '高浓度下应产生屈服应力');
});

test('幂律指数n应小于1（剪切稀化流体）', () => {
  const result = model.calc({ concentration: 5, shape: 'sphere', size: 30, baseFluid: 'water', particleMaterial: 'al2o3', temperature: 25 });
  
  console.log(`  幂律指数 n = ${result.rheology.powerLawIndex.toFixed(3)}`);
  
  assertLessThan(result.rheology.powerLawIndex, 1.0, '幂律指数应小于1（假塑性流体）');
  assertGreaterThan(result.rheology.powerLawIndex, 0.5, '幂律指数应大于0.5');
});

console.log('\n' + '='.repeat(80));
console.log('🔬 测试套件 5: 多尺度耦合效应');
console.log('='.repeat(80));

test('团聚应同时增强导热和黏度', () => {
  const result1 = model.calc({ concentration: 5, shape: 'sphere', size: 30, baseFluid: 'water', particleMaterial: 'al2o3', temperature: 25, shearRate: 1000 });
  const result2 = model.calc({ concentration: 5, shape: 'sphere', size: 30, baseFluid: 'water', particleMaterial: 'al2o3', temperature: 25, shearRate: 1 });
  
  const kRatio = result2.thermal.total / result1.thermal.total;
  const muRatio = result2.rheology.total / result1.rheology.total;
  
  console.log(`  导热增强比（团聚/分散）: ${kRatio.toFixed(2)}x`);
  console.log(`  黏度增加比（团聚/分散）: ${muRatio.toFixed(2)}x`);
  console.log(`  性能指标（k/μ）: ${((kRatio / muRatio) * 100).toFixed(1)}%`);
  
  assertGreaterThan(kRatio, 1.0, '团聚状态下导热应更高');
  assertGreaterThan(muRatio, 1.0, '团聚状态下黏度应更高');
});

test('多模型预测的一致性验证', () => {
  const result = model.calc({ concentration: 5, shape: 'sphere', size: 30, baseFluid: 'water', particleMaterial: 'al2o3', temperature: 25 });
  
  console.log(`  Maxwell: ${result.thermal.maxwell.toFixed(4)} W/m·K`);
  console.log(`  Bruggeman: ${result.thermal.bruggeman.toFixed(4)} W/m·K`);
  console.log(`  Hasselman-Johnson: ${result.thermal.hasselman_johnson.toFixed(4)} W/m·K`);
  console.log(`  多尺度综合: ${result.thermal.total.toFixed(4)} W/m·K`);
  
  assertGreaterThan(result.thermal.total, result.thermal.hasselman_johnson, '综合模型应包含逾渗和布朗运动增强');
  assertGreaterThan(result.thermal.bruggeman, result.thermal.maxwell, 'Bruggeman预测应高于Maxwell');
});

test('形状各向异性应影响导热和黏度', () => {
  const shapes = ['sphere', 'cylinder', 'platelet'];
  const results = shapes.map(s => model.calc({ 
    concentration: 5, shape: s, size: 30, baseFluid: 'water', 
    particleMaterial: 'al2o3', temperature: 25, shearRate: 100 
  }));
  
  shapes.forEach((s, i) => {
    console.log(`  ${s}: k=${results[i].thermal.total.toFixed(4)}, μ=${results[i].rheology.total.toFixed(4)}`);
  });
  
  for (let i = 0; i < results.length - 1; i++) {
    assertGreaterThan(results[i + 1].thermal.total, results[i].thermal.total, 
      `${shapes[i]} -> ${shapes[i + 1]} 导热应增加`);
    assertGreaterThan(results[i + 1].rheology.total, results[i].rheology.total, 
      `${shapes[i]} -> ${shapes[i + 1]} 黏度应增加`);
  }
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
  console.log('\n✅ 所有测试通过！多尺度模型验证完成。');
}

console.log('\n' + '='.repeat(80));
console.log('📊 典型工况计算结果');
console.log('='.repeat(80));

const demoResult = model.calc({
  concentration: 5,
  shape: 'sphere',
  size: 30,
  baseFluid: 'water',
  particleMaterial: 'al2o3',
  temperature: 25,
  shearRate: 100
});

console.log('\n热物理性质:');
console.log(`  基液导热系数: ${demoResult.thermal.base.toFixed(4)} W/m·K`);
console.log(`  颗粒导热系数: ${demoResult.thermal.particle.toFixed(4)} W/m·K`);
console.log(`  Maxwell预测: ${demoResult.thermal.maxwell.toFixed(4)} W/m·K`);
console.log(`  Bruggeman预测: ${demoResult.thermal.bruggeman.toFixed(4)} W/m·K`);
console.log(`  Hasselman-Johnson: ${demoResult.thermal.hasselman_johnson.toFixed(4)} W/m·K`);
console.log(`  逾渗贡献: ${demoResult.thermal.percolation.toFixed(6)} W/m·K`);
console.log(`  界面热阻贡献: ${demoResult.thermal.interfacial.toFixed(6)} W/m·K`);
console.log(`  布朗运动贡献: ${demoResult.thermal.brownian.toFixed(6)} W/m·K`);
console.log(`  综合导热系数: ${demoResult.thermal.total.toFixed(4)} W/m·K`);
console.log(`  增强率: +${demoResult.thermal.ratio.toFixed(2)}%`);

console.log('\n流变学性质:');
console.log(`  基液黏度: ${demoResult.rheology.base.toFixed(4)} mPa·s`);
console.log(`  Einstein预测: ${demoResult.rheology.einstein.toFixed(4)} mPa·s`);
console.log(`  Krieger-Dougherty: ${demoResult.rheology.krieger.toFixed(4)} mPa·s`);
console.log(`  Pal-Rhodes: ${demoResult.rheology.pal_rhodes.toFixed(4)} mPa·s`);
console.log(`  Carreau-Yasuda: ${demoResult.rheology.carreau_yasuda.toFixed(4)} mPa·s`);
console.log(`  零剪切黏度: ${demoResult.rheology.zero_shear.toFixed(4)} mPa·s`);
console.log(`  综合黏度: ${demoResult.rheology.total.toFixed(4)} mPa·s`);
console.log(`  幂律指数 n: ${demoResult.rheology.powerLawIndex.toFixed(3)}`);
console.log(`  屈服应力: ${demoResult.rheology.yieldStress.toExponential(2)} Pa`);

console.log('\n团聚动力学:');
console.log(`  团聚数 N_agg: ${demoResult.aggregation.aggregationNumber.toFixed(2)}`);
console.log(`  分形维数 D_f: ${demoResult.aggregation.fractalDimension.toFixed(3)}`);
console.log(`  回转半径 R_g: ${(demoResult.aggregation.radiusOfGyration * 1e9).toFixed(2)} nm`);
console.log(`  逾渗阈值 φ_c: ${(demoResult.aggregation.percolationThreshold * 100).toFixed(2)}%`);
console.log(`  有效体积分数: ${(demoResult.aggregation.aggregateVolumeFraction * 100).toFixed(2)}%`);
console.log(`  剪切解团聚因子: ${(demoResult.aggregation.shearDeaggregationFactor * 100).toFixed(1)}%`);
console.log(`  是否团聚: ${demoResult.aggregation.isAggregating ? '是' : '否'}`);

console.log('\n输运性质:');
console.log(`  热扩散系数: ${demoResult.transport.thermalDiffusivity.toExponential(2)} m²/s`);
console.log(`  运动黏度: ${demoResult.transport.kinematicViscosity.toExponential(2)} m²/s`);
console.log(`  Prandtl数: ${demoResult.transport.prandtl.toFixed(2)}`);
console.log(`  Nusselt数: ${demoResult.transport.nusselt.toFixed(2)}`);
console.log(`  对流传热系数: ${demoResult.transport.heatTransferCoeff.toFixed(2)} W/m²·K`);

process.exit(testResults.failed > 0 ? 1 : 0);
