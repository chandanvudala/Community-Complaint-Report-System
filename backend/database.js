const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

const dataDir = path.join(__dirname, 'data');
const dbPath = path.join(dataDir, 'login.db');

let database;

function connect() {
  if (!database) {
    fs.mkdirSync(dataDir, { recursive: true });
    database = new sqlite3.Database(dbPath);
  }

  return database;
}

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    connect().run(sql, params, function done(error) {
      if (error) reject(error);
      else resolve({ id: this.lastID, changes: this.changes });
    });
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    connect().get(sql, params, (error, row) => {
      if (error) reject(error);
      else resolve(row);
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    connect().all(sql, params, (error, rows) => {
      if (error) reject(error);
      else resolve(rows);
    });
  });
}

function publicUser(row) {
  return {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    employeeId: row.employee_id,
    createdAt: row.created_at,
    lastLogin: row.last_login
  };
}

async function init() {
  await run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'citizen',
      employee_id TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_login TEXT
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      latitude REAL,
      longitude REAL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);
}

function publicReport(row) {
  return {
    id: row.id,
    userId: row.user_id,
    category: row.category,
    description: row.description,
    status: row.status,
    latitude: row.latitude,
    longitude: row.longitude,
    createdAt: row.created_at,
    reporterName: row.reporter_name,
    reporterEmail: row.reporter_email,
    reporterUsername: row.reporter_username
  };
}

function findUserByEmail(email) {
  return get('SELECT * FROM users WHERE email = ?', [email]);
}

function findUserByUsername(username) {
  return get('SELECT * FROM users WHERE username = ?', [username]);
}

function findUserByEmployeeId(employeeId) {
  return get('SELECT * FROM users WHERE employee_id = ?', [employeeId]);
}

function findUserById(id) {
  return get('SELECT * FROM users WHERE id = ?', [id]);
}

function findUserForLogin(identifier, role) {
  if (role === 'authority') {
    return get(
      'SELECT * FROM users WHERE role = ? AND (email = ? OR username = ? OR employee_id = ?)',
      [role, identifier, identifier, identifier]
    );
  }

  return get(
    'SELECT * FROM users WHERE role = ? AND (email = ? OR username = ?)',
    [role, identifier, identifier]
  );
}

async function createUser(user) {
  const result = await run(
    `INSERT INTO users
      (username, full_name, email, password_hash, role, employee_id)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      user.username,
      user.fullName,
      user.email,
      user.passwordHash,
      user.role,
      user.employeeId
    ]
  );

  const created = await get('SELECT * FROM users WHERE id = ?', [result.id]);
  return publicUser(created);
}

async function updateLastLogin(id) {
  await run('UPDATE users SET last_login = ? WHERE id = ?', [new Date().toISOString(), id]);
  const updated = await get('SELECT * FROM users WHERE id = ?', [id]);
  return publicUser(updated);
}

async function createReport(report) {
  const result = await run(
    `INSERT INTO reports
      (user_id, category, description, latitude, longitude)
     VALUES (?, ?, ?, ?, ?)`,
    [
      report.userId,
      report.category,
      report.description,
      report.latitude,
      report.longitude
    ]
  );

  const created = await getReportById(result.id);
  return publicReport(created);
}

function getReportById(id) {
  return get(
    `SELECT
      reports.*,
      users.full_name AS reporter_name,
      users.email AS reporter_email,
      users.username AS reporter_username
    FROM reports
    JOIN users ON users.id = reports.user_id
    WHERE reports.id = ?`,
    [id]
  );
}

async function listReports() {
  const rows = await all(
    `SELECT
      reports.*,
      users.full_name AS reporter_name,
      users.email AS reporter_email,
      users.username AS reporter_username
    FROM reports
    JOIN users ON users.id = reports.user_id
    ORDER BY reports.created_at DESC`
  );

  return rows.map(publicReport);
}

async function listReportsByUser(userId) {
  const rows = await all(
    `SELECT
      reports.*,
      users.full_name AS reporter_name,
      users.email AS reporter_email,
      users.username AS reporter_username
    FROM reports
    JOIN users ON users.id = reports.user_id
    WHERE reports.user_id = ?
    ORDER BY reports.created_at DESC`,
    [userId]
  );

  return rows.map(publicReport);
}

async function updateReportStatus(id, status) {
  const result = await run(
    'UPDATE reports SET status = ? WHERE id = ?',
    [status, id]
  );

  if (!result.changes) return null;

  const updated = await getReportById(id);
  return publicReport(updated);
}

async function deleteReport(id) {
  const result = await run('DELETE FROM reports WHERE id = ?', [id]);
  return result.changes > 0;
}

module.exports = {
  init,
  createUser,
  createReport,
  findUserByEmail,
  findUserById,
  findUserByUsername,
  findUserByEmployeeId,
  findUserForLogin,
  updateLastLogin,
  listReports,
  listReportsByUser,
  updateReportStatus,
  deleteReport
};
