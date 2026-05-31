const express = require('express');
const cors = require('cors');
const path = require('path');
const db = require('./database');
const { OptimizationEngine, RecommendationDatabase } = require('./optimization');
const { processDataStream, createParameterGrid } = require('./streams');

const app = express();
const PORT = 3001;

let optEngine;
let recDB;

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/parameters', (req, res) => {
  try {
    const params = db.getAllParameters();
    res.json(params);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/parameters/:id', (req, res) => {
  try {
    const param = db.getParameterById(req.params.id);
    if (!param) {
      return res.status(404).json({ error: 'Parameter not found' });
    }
    res.json(param);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/parameters', (req, res) => {
  try {
    const { name, particle_concentration, particle_shape, particle_size, base_fluid, particle_material, temperature } = req.body;
    
    if (!name || particle_concentration === undefined || !particle_shape) {
      return res.status(400).json({ error: 'Missing required fields' });
    }
    
    const id = db.saveParameter({
      name,
      particle_concentration,
      particle_shape,
      particle_size: particle_size || 30,
      base_fluid: base_fluid || 'water',
      particle_material: particle_material || 'al2o3',
      temperature: temperature || 25
    });
    
    res.json({ id, message: 'Parameter saved successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/parameters/:id', (req, res) => {
  try {
    db.deleteParameter(req.params.id);
    res.json({ message: 'Parameter deleted successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/parameters/:id/snapshots', (req, res) => {
  try {
    const snapshots = db.getSnapshotsByParameterId(req.params.id);
    res.json(snapshots);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/snapshots', (req, res) => {
  try {
    const { parameter_id, thermal_conductivity, viscosity, thermal_conductivity_ratio, viscosity_ratio, particle_count, snapshot_data } = req.body;
    
    if (thermal_conductivity === undefined || viscosity === undefined) {
      return res.status(400).json({ error: 'Missing required fields' });
    }
    
    const id = db.saveSnapshot({
      parameter_id,
      thermal_conductivity,
      viscosity,
      thermal_conductivity_ratio,
      viscosity_ratio,
      particle_count,
      snapshot_data
    });
    
    res.json({ id, message: 'Snapshot saved successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/optimize/recommend', async (req, res) => {
  try {
    const { application = 'heat_exchanger', constraint_type } = req.query;
    
    const result = await optEngine.recommendForApplication(application);
    
    const recommendations = result.topRecommendations.map(r => ({
      config: r.input,
      thermal_conductivity: r.thermal.total,
      thermal_ratio: r.thermal.ratio,
      viscosity: r.rheology.total,
      viscosity_ratio: r.rheology.ratio,
      performance_score: r.multiObjectiveScore,
      grade: r.metrics.grade,
      aggregation_number: r.aggregation.aggregationNumber
    }));

    res.json({
      application,
      total_evaluated: result.totalEvaluated,
      best: result.best ? {
        config: result.best.input,
        thermal_ratio: result.best.thermal.ratio,
        performance_score: result.best.multiObjectiveScore
      } : null,
      recommendations,
      analysis: result.analysis
    });
  } catch (err) {
    console.error('Optimization error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/optimize/custom', async (req, res) => {
  try {
    const { objectives, weights, constraints, topN = 10 } = req.body;
    
    const result = await optEngine.optimize({
      application: 'custom',
      objectives: objectives || ['maximize_thermal_conductivity', 'minimize_viscosity'],
      weights: weights || { thermal: 0.4, viscosity: 0.3, stability: 0.3 },
      constraints: constraints || {},
      topN
    });

    res.json({
      total_evaluated: result.totalEvaluated,
      best: result.best ? {
        config: result.best.input,
        thermal_ratio: result.best.thermal.ratio,
        performance_score: result.best.multiObjectiveScore
      } : null,
      recommendations: result.topRecommendations.map(r => ({
        config: r.input,
        thermal_conductivity: r.thermal.total,
        thermal_ratio: r.thermal.ratio,
        viscosity: r.rheology.total,
        performance_score: r.multiObjectiveScore,
        grade: r.metrics.grade
      })),
      pareto_front: result.paretoFront.slice(0, 20).map(r => ({
        config: r.input,
        thermal_ratio: r.thermal.ratio,
        viscosity_ratio: r.rheology.ratio
      }))
    });
  } catch (err) {
    console.error('Custom optimization error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/optimize/sessions', (req, res) => {
  try {
    const sessions = recDB.getRecentSessions(10);
    res.json(sessions);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/optimize/top/:grade', (req, res) => {
  try {
    const { grade } = req.params;
    const results = recDB.getTopResultsByGrade(grade, 20);
    res.json(results);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

async function startServer() {
  await db.initDatabase();
  optEngine = new OptimizationEngine();
  recDB = new RecommendationDatabase(db.getDb());
  app.listen(PORT, () => {
    console.log(`纳米流体导热增强模拟服务器运行在 http://localhost:${PORT}`);
  });
}

startServer();
