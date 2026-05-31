const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

let db;
const dbPath = path.join(__dirname, 'nanofluid.db');

async function initDatabase() {
  const SQL = await initSqlJs();
  
  if (fs.existsSync(dbPath)) {
    const fileBuffer = fs.readFileSync(dbPath);
    db = new SQL.Database(fileBuffer);
  } else {
    db = new SQL.Database();
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS parameters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      particle_concentration REAL NOT NULL,
      particle_shape TEXT NOT NULL,
      particle_size REAL NOT NULL,
      base_fluid TEXT NOT NULL,
      particle_material TEXT NOT NULL,
      temperature REAL NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      parameter_id INTEGER,
      thermal_conductivity REAL NOT NULL,
      viscosity REAL NOT NULL,
      thermal_conductivity_ratio REAL NOT NULL,
      viscosity_ratio REAL NOT NULL,
      particle_count INTEGER NOT NULL,
      snapshot_data TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (parameter_id) REFERENCES parameters(id)
    );
  `);

  saveDatabase();
}

function saveDatabase() {
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(dbPath, buffer);
}

function saveParameter(params) {
  const stmt = db.prepare(`
    INSERT INTO parameters 
    (name, particle_concentration, particle_shape, particle_size, base_fluid, particle_material, temperature)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  
  stmt.run([
    params.name,
    params.particle_concentration,
    params.particle_shape,
    params.particle_size,
    params.base_fluid,
    params.particle_material,
    params.temperature
  ]);
  
  const id = db.exec('SELECT last_insert_rowid() as id')[0].values[0][0];
  saveDatabase();
  return id;
}

function saveSnapshot(snapshot) {
  const stmt = db.prepare(`
    INSERT INTO snapshots 
    (parameter_id, thermal_conductivity, viscosity, thermal_conductivity_ratio, viscosity_ratio, particle_count, snapshot_data)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  
  stmt.run([
    snapshot.parameter_id,
    snapshot.thermal_conductivity,
    snapshot.viscosity,
    snapshot.thermal_conductivity_ratio,
    snapshot.viscosity_ratio,
    snapshot.particle_count,
    snapshot.snapshot_data
  ]);
  
  const id = db.exec('SELECT last_insert_rowid() as id')[0].values[0][0];
  saveDatabase();
  return id;
}

function getAllParameters() {
  const result = db.exec('SELECT * FROM parameters ORDER BY created_at DESC');
  if (result.length === 0) return [];
  
  const columns = result[0].columns;
  return result[0].values.map(row => {
    const obj = {};
    columns.forEach((col, i) => {
      obj[col] = row[i];
    });
    return obj;
  });
}

function getSnapshotsByParameterId(parameterId) {
  const stmt = db.prepare('SELECT * FROM snapshots WHERE parameter_id = $id ORDER BY created_at DESC');
  stmt.bind({ $id: parameterId });
  
  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  
  return rows;
}

function getParameterById(id) {
  const stmt = db.prepare('SELECT * FROM parameters WHERE id = $id');
  stmt.bind({ $id: id });
  
  let result = null;
  if (stmt.step()) {
    result = stmt.getAsObject();
  }
  stmt.free();
  
  return result;
}

function deleteParameter(id) {
  db.run('DELETE FROM snapshots WHERE parameter_id = ?', [id]);
  db.run('DELETE FROM parameters WHERE id = ?', [id]);
  saveDatabase();
}

module.exports = {
  initDatabase,
  saveParameter,
  saveSnapshot,
  getAllParameters,
  getSnapshotsByParameterId,
  getParameterById,
  deleteParameter,
  getDb: () => db
};
