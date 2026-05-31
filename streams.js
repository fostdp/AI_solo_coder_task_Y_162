const { Transform, Readable, Writable, pipeline } = require('stream');
const NanofluidModel = require('./public/nanofluid_model.js');

class ParameterGeneratorStream extends Readable {
  constructor(options = {}) {
    super({ objectMode: true, ...options });
    this.params = options.params || [];
    this.index = 0;
  }

  _read() {
    if (this.index < this.params.length) {
      this.push(this.params[this.index++]);
    } else {
      this.push(null);
    }
  }
}

class ThermalCalculationStream extends Transform {
  constructor(options = {}) {
    super({ objectMode: true, ...options });
    this.model = new NanofluidModel();
  }

  _transform(params, encoding, callback) {
    try {
      const results = this.model.calc(params);
      callback(null, {
        input: params,
        thermal: results.thermal,
        rheology: results.rheology,
        aggregation: results.aggregation,
        transport: results.transport,
        timestamp: Date.now()
      });
    } catch (error) {
      callback(error);
    }
  }
}

class DataEnrichmentStream extends Transform {
  constructor(options = {}) {
    super({ objectMode: true, ...options });
  }

  _transform(data, encoding, callback) {
    const { input, thermal, rheology } = data;

    const performanceScore = this.calcPerformanceScore(thermal, rheology);
    const efficiencyRatio = thermal.total / (rheology.total * 1e-3);
    const stabilityIndex = this.calcStabilityIndex(data.aggregation);
    const costEstimate = this.calcCostEstimate(input);

    callback(null, {
      ...data,
      metrics: {
        performanceScore,
        efficiencyRatio,
        stabilityIndex,
        costEstimate,
        grade: this.calcGrade(performanceScore, stabilityIndex)
      }
    });
  }

  calcPerformanceScore(thermal, rheology) {
    const kScore = Math.min(100, (thermal.ratio / 50) * 100);
    const muPenalty = Math.min(50, (rheology.ratio / 100) * 50);
    return Math.max(0, kScore - muPenalty);
  }

  calcStabilityIndex(aggregation) {
    const N_agg = aggregation.aggregationNumber;
    return Math.max(0, 100 - (N_agg - 1) * 20);
  }

  calcCostEstimate(input) {
    const materialCosts = {
      al2o3: 50, cuo: 80, tio2: 60, cu: 200, ag: 5000
    };
    const baseCost = materialCosts[input.particleMaterial] || 100;
    const concentrationFactor = input.concentration / 5;
    const sizeFactor = 50 / input.size;
    return baseCost * concentrationFactor * sizeFactor;
  }

  calcGrade(performance, stability) {
    const score = (performance + stability) / 2;
    if (score >= 80) return 'A';
    if (score >= 65) return 'B';
    if (score >= 50) return 'C';
    if (score >= 35) return 'D';
    return 'F';
  }
}

class FilterStream extends Transform {
  constructor(options = {}) {
    super({ objectMode: true, ...options });
    this.minRatio = options.minRatio || 0;
    this.maxViscosity = options.maxViscosity || Infinity;
    this.minStability = options.minStability || 0;
  }

  _transform(data, encoding, callback) {
    const { thermal, rheology, metrics } = data;

    if (thermal.ratio >= this.minRatio &&
        rheology.total <= this.maxViscosity &&
        metrics.stabilityIndex >= this.minStability) {
      callback(null, data);
    } else {
      callback();
    }
  }
}

class SortStream extends Transform {
  constructor(options = {}) {
    super({ objectMode: true, ...options });
    this.buffer = [];
    this.sortBy = options.sortBy || 'performanceScore';
  }

  _transform(data, encoding, callback) {
    this.buffer.push(data);
    callback();
  }

  _flush(callback) {
    this.buffer.sort((a, b) => {
      return b.metrics[this.sortBy] - a.metrics[this.sortBy];
    });
    this.buffer.forEach(item => this.push(item));
    this.buffer = [];
    callback();
  }
}

class DatabaseWriter extends Writable {
  constructor(db, options = {}) {
    super({ objectMode: true, ...options });
    this.db = db;
    this.batchSize = options.batchSize || 100;
    this.batch = [];
  }

  _write(data, encoding, callback) {
    this.batch.push(data);

    if (this.batch.length >= this.batchSize) {
      this.flushBatch(callback);
    } else {
      callback();
    }
  }

  _final(callback) {
    if (this.batch.length > 0) {
      this.flushBatch(callback);
    } else {
      callback();
    }
  }

  flushBatch(callback) {
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO optimization_results 
      (parameter_id, concentration, particle_shape, particle_size, base_fluid, 
       particle_material, temperature, shear_rate,
       thermal_conductivity, viscosity, thermal_ratio, viscosity_ratio,
       performance_score, efficiency_ratio, stability_index, cost_estimate, grade,
       aggregation_number, fractal_dimension, percolation_threshold,
       brownian_contribution, percolation_contribution, interfacial_contribution,
       created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    this.db.run('BEGIN TRANSACTION');

    this.batch.forEach(data => {
      stmt.run([
        null,
        data.input.concentration,
        data.input.shape,
        data.input.size,
        data.input.baseFluid,
        data.input.particleMaterial,
        data.input.temperature,
        data.input.shearRate,
        data.thermal.total,
        data.rheology.total,
        data.thermal.ratio,
        data.rheology.ratio,
        data.metrics.performanceScore,
        data.metrics.efficiencyRatio,
        data.metrics.stabilityIndex,
        data.metrics.costEstimate,
        data.metrics.grade,
        data.aggregation.aggregationNumber,
        data.aggregation.fractalDimension,
        data.aggregation.percolationThreshold,
        data.thermal.brownian,
        data.thermal.percolation,
        data.thermal.interfacial,
        new Date().toISOString()
      ]);
    });

    this.db.run('COMMIT');
    stmt.free();
    this.batch = [];
    callback();
  }
}

function createParameterGrid(options = {}) {
  const {
    concentrations = [1, 2, 3, 5, 7, 10],
    shapes = ['sphere', 'cylinder', 'platelet', 'brick'],
    sizes = [15, 20, 30, 50, 75, 100],
    baseFluids = ['water', 'ethylene_glycol', 'engine_oil'],
    particleMaterials = ['al2o3', 'cuo', 'tio2', 'cu', 'ag'],
    temperatures = [20, 30, 40, 50, 60, 70],
    shearRates = [10, 50, 100, 500, 1000]
  } = options;

  const params = [];

  concentrations.forEach(conc => {
    shapes.forEach(shape => {
      sizes.forEach(size => {
        baseFluids.forEach(bf => {
          particleMaterials.forEach(pm => {
            temperatures.forEach(temp => {
              shearRates.forEach(sr => {
                params.push({
                  concentration: conc,
                  shape,
                  size,
                  baseFluid: bf,
                  particleMaterial: pm,
                  temperature: temp,
                  shearRate: sr
                });
              });
            });
          });
        });
      });
    });
  });

  return params;
}

function processDataStream(params, filters = {}) {
  return new Promise((resolve, reject) => {
    const generator = new ParameterGeneratorStream({ params });
    const calculator = new ThermalCalculationStream();
    const enricher = new DataEnrichmentStream();
    const filter = new FilterStream(filters);
    const sorter = new SortStream({ sortBy: filters.sortBy || 'performanceScore' });

    const results = [];
    const collector = new Writable({
      objectMode: true,
      write(data, encoding, callback) {
        results.push(data);
        callback();
      }
    });

    pipeline(
      generator,
      calculator,
      enricher,
      filter,
      sorter,
      collector,
      (error) => {
        if (error) {
          reject(error);
        } else {
          resolve(results);
        }
      }
    );
  });
}

function createOptimizationStream(params, filters = {}) {
  const generator = new ParameterGeneratorStream({ params });
  const calculator = new ThermalCalculationStream();
  const enricher = new DataEnrichmentStream();
  const filter = new FilterStream(filters);

  return generator.pipe(calculator).pipe(enricher).pipe(filter);
}

module.exports = {
  ParameterGeneratorStream,
  ThermalCalculationStream,
  DataEnrichmentStream,
  FilterStream,
  SortStream,
  DatabaseWriter,
  createParameterGrid,
  processDataStream,
  createOptimizationStream
};
