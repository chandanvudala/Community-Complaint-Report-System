const path = require('path');
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcrypt');

const db = require('./database');

const app = express();
const PORT = process.env.PORT || 5000;

const frontendDir = path.join(__dirname, '..', 'frontend');

app.use(cors());
app.use(express.json());

function isValidUsername(value) {
  return /^[a-z0-9_]+$/.test(value);
}

function isValidPassword(value) {
  return /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/.test(value);
}

app.post('/api/register', async (req, res) => {
  try {
    const username = (req.body.username || '').trim().toLowerCase();
    const fullName = (req.body.fullName || username).trim();
    const email = (req.body.email || '').trim().toLowerCase();
    const password = req.body.password || '';
    const confirmPassword = req.body.confirmPassword || '';
    const role = req.body.role === 'authority' ? 'authority' : 'citizen';
    const employeeId = (req.body.employeeId || '').trim().toLowerCase() || null;

    if (!username || !email || !password || !confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'Username, email, password, and confirm password are required'
      });
    }

    if (!isValidUsername(username)) {
      return res.status(400).json({
        success: false,
        message: 'Username must be lowercase with no spaces'
      });
    }

    if (role === 'authority' && employeeId && !isValidUsername(employeeId)) {
      return res.status(400).json({
        success: false,
        message: 'Official Badge ID must be lowercase with no spaces'
      });
    }

    if (!isValidPassword(password)) {
      return res.status(400).json({
        success: false,
        message: 'Password needs 8 characters, 1 uppercase letter, 1 number, and 1 special character'
      });
    }

    if (password !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'Passwords do not match'
      });
    }

    const existingUser = await db.findUserByEmail(email);
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: 'Email already registered'
      });
    }

    const existingUsername = await db.findUserByUsername(username);
    if (existingUsername) {
      return res.status(409).json({
        success: false,
        message: 'Username already registered'
      });
    }

    if (role === 'authority' && !employeeId) {
      return res.status(400).json({
        success: false,
        message: 'Official Badge ID is required'
      });
    }

    if (employeeId) {
      const existingEmployee = await db.findUserByEmployeeId(employeeId);
      if (existingEmployee) {
        return res.status(409).json({
          success: false,
          message: 'Official Badge ID already registered'
        });
      }
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await db.createUser({
      username,
      fullName,
      email,
      passwordHash,
      role,
      employeeId
    });

    return res.status(201).json({
      success: true,
      message: 'User registered successfully',
      user
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: 'Could not register user'
    });
  }
});

app.post('/api/signup', (req, res) => {
  req.url = '/api/register';
  app.handle(req, res);
});

app.post('/api/login', async (req, res) => {
  try {
    const identifier = (req.body.identifier || req.body.email || '').trim().toLowerCase();
    const password = req.body.password || '';
    const role = req.body.role === 'authority' ? 'authority' : 'citizen';

    if (!identifier || !password) {
      return res.status(400).json({
        success: false,
        message: 'Email and password are required'
      });
    }

    const userWithPassword = await db.findUserForLogin(identifier, role);
    if (!userWithPassword) {
      return res.status(401).json({
        success: false,
        message: role === 'authority' ? 'Authority account not found' : 'Account name or email not found'
      });
    }

    const passwordMatches = await bcrypt.compare(password, userWithPassword.password_hash);
    if (!passwordMatches) {
      return res.status(401).json({
        success: false,
        message: 'Incorrect password'
      });
    }

    const user = await db.updateLastLogin(userWithPassword.id);

    return res.json({
      success: true,
      message: 'Login successful',
      user,
      redirect: user.role === 'authority' ? '/admin-dashboard' : '/dashboard'
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: 'Could not log in'
    });
  }
});

app.post('/api/check-auth', (req, res) => {
  res.json({
    success: true,
    isAuthenticated: false,
    user: null
  });
});

app.post('/api/reports', async (req, res) => {
  try {
    const userId = Number(req.body.userId);
    const category = (req.body.category || '').trim();
    const description = (req.body.description || '').trim();
    const latitude = req.body.latitude === null || req.body.latitude === undefined ? null : Number(req.body.latitude);
    const longitude = req.body.longitude === null || req.body.longitude === undefined ? null : Number(req.body.longitude);

    if (!userId || !category || !description) {
      return res.status(400).json({
        success: false,
        message: 'User, category, and description are required'
      });
    }

    if ((!Number.isFinite(latitude) && latitude !== null) || (!Number.isFinite(longitude) && longitude !== null)) {
      return res.status(400).json({
        success: false,
        message: 'Report location is invalid'
      });
    }

    const user = await db.findUserById(userId);
    if (!user || user.role !== 'citizen') {
      return res.status(403).json({
        success: false,
        message: 'Only citizen accounts can submit reports'
      });
    }

    const report = await db.createReport({
      userId,
      category,
      description,
      latitude,
      longitude
    });

    return res.status(201).json({
      success: true,
      message: 'Report submitted successfully',
      report
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: 'Could not submit report'
    });
  }
});

app.get('/api/reports', async (req, res) => {
  try {
    const userId = req.query.userId ? Number(req.query.userId) : null;

    if (req.query.userId && !userId) {
      return res.status(400).json({
        success: false,
        message: 'User id is invalid'
      });
    }

    const reports = userId ? await db.listReportsByUser(userId) : await db.listReports();

    return res.json({
      success: true,
      reports
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: 'Could not load reports'
    });
  }
});

app.patch('/api/reports/:id/status', async (req, res) => {
  try {
    const reportId = Number(req.params.id);
    const status = (req.body.status || '').trim();
    const allowedStatuses = ['pending', 'in-progress', 'resolved'];

    if (!reportId) {
      return res.status(400).json({
        success: false,
        message: 'Report id is invalid'
      });
    }

    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Status must be pending, in-progress, or resolved'
      });
    }

    const report = await db.updateReportStatus(reportId, status);
    if (!report) {
      return res.status(404).json({
        success: false,
        message: 'Report not found'
      });
    }

    return res.json({
      success: true,
      message: 'Report status updated',
      report
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: 'Could not update report status'
    });
  }
});

app.delete('/api/reports/:id', async (req, res) => {
  try {
    const reportId = Number(req.params.id);

    if (!reportId) {
      return res.status(400).json({
        success: false,
        message: 'Report id is invalid'
      });
    }

    const deleted = await db.deleteReport(reportId);
    if (!deleted) {
      return res.status(404).json({
        success: false,
        message: 'Report not found'
      });
    }

    return res.json({
      success: true,
      message: 'Report deleted'
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: 'Could not delete report'
    });
  }
});

app.get('/health', (req, res) => {
  res.json({ success: true, message: 'Server is running' });
});

app.use(express.static(frontendDir));

app.get(['/', '/login', '/dashboard', '/admin-dashboard'], (req, res) => {
  res.sendFile(path.join(frontendDir, 'index.html'));
});

db.init()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Server running at http://localhost:${PORT}`);
    });
  })
  .catch((error) => {
    console.error('Database error:', error);
    process.exit(1);
  });
