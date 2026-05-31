const NanofluidModel = require('./public/nanofluid_model.js');
const { createParameterGrid, processDataStream } = require('./streams.js');

class OptimizationEngine {
  constructor() {
    this.model = new NanofluidModel();
    this.cache = new Map();
  }

  async optimize(options = {}) {
    const {
      application = 'heat_exchanger',
      constraints = {},
      objectives = ['maximize_thermal_conductivity', 'minimize_viscosity', 'maximize_stability'],
      weights = { thermal: 0.4, viscosity: 0.3, stability: 0.3 },
      topN = 10
    } = options;

    const searchSpace = this.buildSearchSpace(application);
    const params = createParameterGrid(searchSpace);
    
    const filters = {
      minRatio: constraints.minThermalRatio || 0,
      maxViscosity: constraints.maxViscosity || Infinity,
      minStability: constraints.minStability || 0,
      sortBy: 'efficiencyRatio'
    };

    const results = await processDataStream(params, filters);
    
    const scored = results.map(r => ({
      ...r,
      multiObjectiveScore: this.calcMultiObjectiveScore(r, objectives, weights)
    }));

    scored.sort((a, b) => b.multiObjectiveScore - a.multiObjectiveScore);

    return {
      best: scored[0],
      topRecommendations: scored.slice(0, topN),
      paretoFront: this.findParetoFront(scored),
      analysis: this.analyzeResults(scored, application),
      totalEvaluated: results.length
    };
  }

  buildSearchSpace(application) {
    const spaces = {
      heat_exchanger: {
        concentrations: [1, 2, 3, 5, 7, 10],
        shapes: ['sphere', 'cylinder', 'platelet'],
        sizes: [15, 20, 30, 50],
        baseFluids: ['water', 'ethylene_glycol'],
        particleMaterials: ['al2o3', 'cuo', 'tio2'],
        temperatures: [30, 40, 50, 60, 70],
        shearRates: [100, 500, 1000]
      },
      cooling_system: {
        concentrations: [0.5, 1, 2, 3, 5],
        shapes: ['sphere', 'cylinder'],
        sizes: [20, 30, 50, 75, 100],
        baseFluids: ['water', 'ethylene_glycol', 'engine_oil'],
        particleMaterials: ['al2o3', 'cuo', 'tio2', 'cu'],
        temperatures: [20, 30, 40, 50],
        shearRates: [10, 50, 100, 500]
      },
      solar_thermal: {
        concentrations: [1, 3, 5, 7, 10],
        shapes: ['sphere', 'cylinder', 'platelet', 'brick'],
        sizes: [15, 20, 30, 50],
        baseFluids: ['water', 'engine_oil'],
        particleMaterials: ['cu', 'ag', 'al2o3', 'tio2'],
        temperatures: [40, 50, 60, 70, 80],
        shearRates: [10, 50, 100]
      },
      electronics_cooling: {
        concentrations: [0.5, 1, 2, 3, 5],
        shapes: ['sphere', 'cylinder', 'platelet'],
        sizes: [10, 15, 20, 30],
        baseFluids: ['water', 'ethylene_glycol'],
        particleMaterials: ['al2o3', 'cuo', 'cu', 'ag'],
        temperatures: [30, 40, 50, 60],
        shearRates: [100, 500, 1000, 2000]
      }
    };

    return spaces[application] || spaces.heat_exchanger;
  }

  calcMultiObjectiveScore(result, objectives, weights) {
    const { thermal, rheology, aggregation, metrics } = result;
    
    let score = 0;
    let totalWeight = 0;

    if (objectives.includes('maximize_thermal_conductivity')) {
      const normalized = Math.min(1, thermal.ratio / 50);
      score += normalized * weights.thermal;
      totalWeight += weights.thermal;
    }

    if (objectives.includes('minimize_viscosity')) {
      const normalized = Math.max(0, 1 - rheology.ratio / 100);
      score += normalized * weights.viscosity;
      totalWeight += weights.viscosity;
    }

    if (objectives.includes('maximize_stability')) {
      const normalized = metrics.stabilityIndex / 100;
      score += normalized * weights.stability;
      totalWeight += weights.stability;
    }

    if (objectives.includes('minimize_cost')) {
      const normalized = Math.max(0, 1 - metrics.costEstimate / 1000);
      score += normalized * 0.2;
      totalWeight += 0.2;
    }

    if (objectives.includes('maximize_efficiency')) {
      const normalized = Math.min(1, metrics.efficiencyRatio / 1500);
      score += normalized * 0.3;
      totalWeight += 0.3;
    }

    return totalWeight > 0 ? score / totalWeight * 100 : 0;
  }

  findParetoFront(results) {
    const pareto = [];
    const dominated = new Set();

    for (let i = 0; i < results.length; i++) {
      if (dominated.has(i)) continue;

      let isDominated = false;
      for (let j = 0; j < results.length; j++) {
        if (i === j || dominated.has(j)) continue;

        if (this.dominates(results[j], results[i])) {
          isDominated = true;
          break;
        }
      }

      if (!isDominated) {
        pareto.push(results[i]);
        for (let j = 0; j < results.length; j++) {
          if (i !== j && this.dominates(results[i], results[j])) {
            dominated.add(j);
          }
        }
      }
    }

    return pareto;
  }

  dominates(a, b) {
    return (
      a.thermal.ratio >= b.thermal.ratio &&
      a.rheology.ratio <= b.rheology.ratio &&
      a.metrics.stabilityIndex >= b.metrics.stabilityIndex &&
      (a.thermal.ratio > b.thermal.ratio ||
       a.rheology.ratio < b.rheology.ratio ||
       a.metrics.stabilityIndex > b.metrics.stabilityIndex)
    );
  }

  analyzeResults(results, application) {
    const analysis = {
      application,
      totalResults: results.length,
      statistics: {
        thermal: {
          mean: this.calcMean(results, r => r.thermal.ratio),
          max: this.calcMax(results, r => r.thermal.ratio),
          min: this.calcMin(results, r => r.thermal.ratio)
        },
        viscosity: {
          mean: this.calcMean(results, r => r.rheology.ratio),
          max: this.calcMax(results, r => r.rheology.ratio),
          min: this.calcMin(results, r => r.rheology.ratio)
        },
        stability: {
          mean: this.calcMean(results, r => r.metrics.stabilityIndex),
          max: this.calcMax(results, r => r.metrics.stabilityIndex),
          min: this.calcMin(results, r => r.metrics.stabilityIndex)
        }
      },
      bestMaterials: this.rankMaterials(results),
      bestShapes: this.rankShapes(results),
      recommendations: this.generateRecommendations(results, application)
    };

    return analysis;
  }

  calcMean(results, fn) {
    return results.reduce((sum, r) => sum + fn(r), 0) / results.length;
  }

  calcMax(results, fn) {
    return Math.max(...results.map(fn));
  }

  calcMin(results, fn) {
    return Math.min(...results.map(fn));
  }

  rankMaterials(results) {
    const materialScores = {};

    results.forEach(r => {
      const mat = r.input.particleMaterial;
      if (!materialScores[mat]) {
        materialScores[mat] = { count: 0, totalScore: 0 };
      }
      materialScores[mat].count++;
      materialScores[mat].totalScore += r.multiObjectiveScore;
    });

    return Object.entries(materialScores)
      .map(([mat, data]) => ({
        material: mat,
        count: data.count,
        avgScore: data.totalScore / data.count
      }))
      .sort((a, b) => b.avgScore - a.avgScore);
  }

  rankShapes(results) {
    const shapeScores = {};

    results.forEach(r => {
      const shape = r.input.shape;
      if (!shapeScores[shape]) {
        shapeScores[shape] = { count: 0, totalScore: 0 };
      }
      shapeScores[shape].count++;
      shapeScores[shape].totalScore += r.multiObjectiveScore;
    });

    return Object.entries(shapeScores)
      .map(([shape, data]) => ({
        shape,
        count: data.count,
        avgScore: data.totalScore / data.count
      }))
      .sort((a, b) => b.avgScore - a.avgScore);
  }

  generateRecommendations(results, application) {
    const recs = [];

    const bestThermal = results.reduce((a, b) =>
      a.thermal.ratio > b.thermal.ratio ? a : b
    );
    recs.push({
      type: 'thermal_maximization',
      title: '最高导热增强',
      config: bestThermal.input,
      score: bestThermal.thermal.ratio.toFixed(2) + '%',
      description: this.describeConfig(bestThermal.input)
    });

    const bestStability = results.reduce((a, b) =>
      a.metrics.stabilityIndex > b.metrics.stabilityIndex ? a : b
    );
    recs.push({
      type: 'stability_optimization',
      title: '最佳稳定性',
      config: bestStability.input,
      score: bestStability.metrics.stabilityIndex.toFixed(1),
      description: this.describeConfig(bestStability.input)
    });

    const bestBalance = results[0];
    recs.push({
      type: 'balanced_performance',
      title: '综合性能最优',
      config: bestBalance.input,
      score: bestBalance.multiObjectiveScore.toFixed(1),
      description: this.describeConfig(bestBalance.input)
    });

    const lowViscosity = results.reduce((a, b) =>
      a.rheology.ratio < b.rheology.ratio ? a : b
    );
    recs.push({
      type: 'low_flow_resistance',
      title: '最低流动阻力',
      config: lowViscosity.input,
      score: lowViscosity.rheology.ratio.toFixed(2) + '%',
      description: this.describeConfig(lowViscosity.input)
    });

    return recs;
  }

  describeConfig(config) {
    const materials = {
      al2o3: 'Al₂O₃', cuo: 'CuO', tio2: 'TiO₂', cu: 'Cu', ag: 'Ag'
    };
    const shapes = {
      sphere: '球形', cylinder: '圆柱形', platelet: '片状', brick: '砖形'
    };
    const fluids = {
      water: '水', ethylene_glycol: '乙二醇', engine_oil: '机油'
    };

    return `${config.concentration}% ${shapes[config.shape]}${materials[config.particleMaterial]}@${config.size}nm + ${fluids[config.baseFluid]}, ${config.temperature}°C, ${config.shearRate}s⁻¹`;
  }

  async recommendForApplication(application, constraints = {}) {
    const presets = {
      heat_exchanger: {
        objectives: ['maximize_thermal_conductivity', 'minimize_viscosity', 'maximize_stability'],
        weights: { thermal: 0.45, viscosity: 0.35, stability: 0.2 },
        constraints: { minThermalRatio: 20, maxViscosity: 80, minStability: 40 }
      },
      electronics_cooling: {
        objectives: ['maximize_thermal_conductivity', 'minimize_viscosity'],
        weights: { thermal: 0.6, viscosity: 0.4, stability: 0 },
        constraints: { minThermalRatio: 15, maxViscosity: 50, minStability: 50 }
      },
      solar_thermal: {
        objectives: ['maximize_thermal_conductivity', 'maximize_efficiency', 'maximize_stability'],
        weights: { thermal: 0.5, viscosity: 0.1, stability: 0.2 },
        constraints: { minThermalRatio: 25, maxViscosity: 100, minStability: 30 }
      },
      cooling_system: {
        objectives: ['minimize_viscosity', 'maximize_stability', 'maximize_thermal_conductivity'],
        weights: { thermal: 0.3, viscosity: 0.4, stability: 0.3 },
        constraints: { minThermalRatio: 10, maxViscosity: 40, minStability: 60 }
      }
    };

    const preset = presets[application] || presets.heat_exchanger;

    return this.optimize({
      application,
      objectives: preset.objectives,
      weights: preset.weights,
      constraints: { ...preset.constraints, ...constraints },
      topN: 15
    });
  }
}

class RecommendationDatabase {
  constructor(db) {
    this.db = db;
    this.initTables();
  }

  initTables() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS optimization_results (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        parameter_id INTEGER,
        concentration REAL,
        particle_shape TEXT,
        particle_size INTEGER,
        base_fluid TEXT,
        particle_material TEXT,
        temperature REAL,
        shear_rate REAL,
        thermal_conductivity REAL,
        viscosity REAL,
        thermal_ratio REAL,
        viscosity_ratio REAL,
        performance_score REAL,
        efficiency_ratio REAL,
        stability_index REAL,
        cost_estimate REAL,
        grade TEXT,
        aggregation_number REAL,
        fractal_dimension REAL,
        percolation_threshold REAL,
        brownian_contribution REAL,
        percolation_contribution REAL,
        interfacial_contribution REAL,
        created_at TEXT
      );

      CREATE TABLE IF NOT EXISTS optimization_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        application TEXT,
        objectives TEXT,
        weights TEXT,
        constraints TEXT,
        total_evaluated INTEGER,
        best_score REAL,
        best_config TEXT,
        created_at TEXT
      );
    `);
  }

  saveSession(session) {
    const stmt = this.db.prepare(`
      INSERT INTO optimization_sessions 
      (application, objectives, weights, constraints, total_evaluated, best_score, best_config, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const result = stmt.run([
      session.application,
      JSON.stringify(session.objectives),
      JSON.stringify(session.weights),
      JSON.stringify(session.constraints),
      session.totalEvaluated,
      session.best.multiObjectiveScore,
      JSON.stringify(session.best.input),
      new Date().toISOString()
    ]);

    stmt.free();
    return result;
  }

  getRecentSessions(limit = 10) {
    const result = this.db.exec(
      `SELECT * FROM optimization_sessions ORDER BY created_at DESC LIMIT ?`, [limit]
    );

    if (result.length === 0) return [];

    return result[0].values.map(row => {
      const obj = {};
      result[0].columns.forEach((col, i) => {
        obj[col] = row[i];
      });
      return obj;
    });
  }

  getTopResultsByGrade(grade, limit = 20) {
    const result = this.db.exec(
      `SELECT * FROM optimization_results WHERE grade = ? ORDER BY performance_score DESC LIMIT ?`,
      [grade, limit]
    );

    if (result.length === 0) return [];

    return result[0].values.map(row => {
      const obj = {};
      result[0].columns.forEach((col, i) => {
        obj[col] = row[i];
      });
      return obj;
    });
  }
}

module.exports = {
  OptimizationEngine,
  RecommendationDatabase
};
