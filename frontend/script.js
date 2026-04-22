const signUpBtn = document.getElementById('signUpBtn');
const signInBtn = document.getElementById('signInBtn');
const container = document.getElementById('container');

let currentUser = null;
let reports = [];
let authorityReports = [];
let reportStatusFilter = 'all';
let allNotifications = [];
let map = null;
let marker = null;
let streetLayer = null;
let satelliteLayer = null;
let isSatelliteView = false;
let selectedLocation = null;

if (signUpBtn && signInBtn && container) {
  signUpBtn.addEventListener('click', () => container.classList.add('right-panel-active'));
  signInBtn.addEventListener('click', () => container.classList.remove('right-panel-active'));
}

function toggleSlide() {
  container?.classList.toggle('right-panel-active');
}

function openModal() {
  document.getElementById('forgotModal')?.classList.add('active');
}

function closeModal() {
  document.getElementById('forgotModal')?.classList.remove('active');
}

function openSignupModal() {
  document.getElementById('signupModal')?.classList.add('active');
}

function closeSignupModal() {
  document.getElementById('signupModal')?.classList.remove('active');
}

function toggleEmployeeField() {
  const role = document.getElementById('signupRole').value;
  const employeeInput = document.getElementById('signupEmployeeId');
  employeeInput.style.display = role === 'authority' ? 'block' : 'none';
  employeeInput.required = role === 'authority';
}

function cleanUsernameInput(input) {
  input.value = input.value.toLowerCase().replace(/\s/g, '');
}

function isValidUsername(username) {
  return /^[a-z0-9_]+$/.test(username);
}

function isValidPassword(password) {
  return /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/.test(password);
}

function togglePasswordVisibility(...inputIds) {
  inputIds.forEach((inputId) => {
    const input = document.getElementById(inputId);
    if (input) input.type = input.type === 'password' ? 'text' : 'password';
  });
}

function toggleFormPasswordVisibility(checkbox) {
  const passwordInput = checkbox.closest('form').querySelector('[data-password-input="true"]');
  if (!passwordInput) return;

  const shouldShow = checkbox.checked;
  passwordInput.type = shouldShow ? 'text' : 'password';
}

function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  }[character]));
}

function formatDate(value) {
  if (!value) return 'Just now';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}

function getResolvedNotificationStorageKey() {
  return currentUser?.id ? `resolvedNotificationsSeen:${currentUser.id}` : null;
}

function getSeenResolvedReportIds() {
  const storageKey = getResolvedNotificationStorageKey();
  if (!storageKey) return [];

  try {
    return JSON.parse(localStorage.getItem(storageKey) || '[]');
  } catch (error) {
    return [];
  }
}

function saveSeenResolvedReportIds(ids) {
  const storageKey = getResolvedNotificationStorageKey();
  if (!storageKey) return;
  localStorage.setItem(storageKey, JSON.stringify(ids));
}

function refreshResolvedNotifications() {
  allNotifications = reports
    .filter((report) => report.status === 'resolved')
    .map((report) => ({
      id: report.id,
      title: 'Complaint resolved',
      message: `Your ${report.category} complaint has been resolved.`,
      createdAt: report.createdAt
    }));

  updateNotificationBadge();
}

function popNewResolvedNotifications() {
  const seenIds = getSeenResolvedReportIds();
  const unseenNotifications = allNotifications.filter((notification) => !seenIds.includes(notification.id));

  if (!unseenNotifications.length) return;

  unseenNotifications.forEach((notification) => {
    showToast(notification.message);
  });

  saveSeenResolvedReportIds([
    ...seenIds,
    ...unseenNotifications.map((notification) => notification.id)
  ]);
}

async function handleRegister(event) {
  event.preventDefault();

  const role = document.getElementById('signupRole').value;
  const username = document.getElementById('signupUsername').value.trim().toLowerCase();
  const fullName = document.getElementById('signupFullName').value.trim();
  const email = document.getElementById('signupEmail').value.trim();
  const employeeId = document.getElementById('signupEmployeeId').value.trim().toLowerCase();
  const password = document.getElementById('signupPassword').value;
  const confirmPassword = document.getElementById('signupConfirmPassword').value;
  const button = event.target.querySelector('button');
  const originalText = button.textContent;

  if (!isValidUsername(username)) {
    showToast('Username must be lowercase, with no spaces. Use letters, numbers, or underscore only.', 'error');
    return;
  }

  if (role === 'authority' && !isValidUsername(employeeId)) {
    showToast('Official Badge ID must be lowercase with no spaces.', 'error');
    return;
  }

  if (!isValidPassword(password)) {
    showToast('Password needs 8 characters, 1 uppercase letter, 1 number, and 1 special character.', 'error');
    return;
  }

  if (password !== confirmPassword) {
    showToast('Passwords do not match', 'error');
    return;
  }

  button.disabled = true;
  button.textContent = 'Creating...';

  try {
    const response = await fetch('/api/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, fullName, email, password, confirmPassword, role, employeeId })
    });

    const data = await response.json();

    if (!data.success) {
      showToast(data.message || 'Could not create account', 'error');
      return;
    }

    event.target.reset();
    toggleEmployeeField();
    closeSignupModal();
    showToast('Account created. You can sign in now.');
  } catch (error) {
    showToast('Could not connect to backend', 'error');
  } finally {
    button.disabled = false;
    button.textContent = originalText;
  }
}

async function handleLogin(event, type) {
  event.preventDefault();

  const form = event.target;
  const identifier = form.querySelector('input[type="email"], input[type="text"]').value.trim();
  const password = form.querySelector('[data-password-input="true"]').value;
  const role = type === 'admin' ? 'authority' : 'citizen';
  const button = form.querySelector('button');
  const originalText = button.textContent;

  button.disabled = true;
  button.textContent = 'Signing In...';

  try {
    const response = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password, role })
    });

    const data = await response.json();

    if (!data.success) {
      showToast(data.message || 'Invalid login details', 'error');
      return;
    }

    currentUser = data.user;
    localStorage.setItem('civicConnectUser', JSON.stringify(currentUser));
    showDashboard(role);
    showToast('Login successful');
  } catch (error) {
    showToast('Could not connect to backend', 'error');
  } finally {
    button.disabled = false;
    button.textContent = originalText;
  }
}

function showDashboard(role) {
  document.getElementById('login-wrapper').style.display = 'none';
  document.getElementById('dashboard-wrapper').classList.remove('hidden');

  if (role === 'authority') {
    document.getElementById('user-view').classList.add('hidden');
    document.getElementById('admin-view').classList.remove('hidden');
    document.getElementById('welcome-text').textContent = 'Authority Management';
    displayAdminReports();
  } else {
    document.getElementById('user-view').classList.remove('hidden');
    document.getElementById('admin-view').classList.add('hidden');
    document.getElementById('welcome-text').textContent = 'Citizen Portal';
    initDashboardMap();
    loadMyReports();
  }
}

function loginWithGoogle(event) {
  event.preventDefault();
  showToast('Social login is not connected in this simple version', 'error');
}

function loginWithFacebook(event) {
  event.preventDefault();
  showToast('Social login is not connected in this simple version', 'error');
}

function loginWithTwitter(event) {
  event.preventDefault();
  showToast('Social login is not connected in this simple version', 'error');
}

function initDashboardMap() {
  if (!window.L || map) return;

  map = L.map('map').setView([17.385, 78.4867], 12);
  streetLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap contributors'
  });
  satelliteLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    attribution: 'Tiles &copy; Esri'
  });

  streetLayer.addTo(map);
  map.on('click', (event) => {
    setSelectedLocation(event.latlng);
  });
}

function setSelectedLocation(latLng) {
  selectedLocation = {
    lat: latLng.lat ?? latLng[0],
    lng: latLng.lng ?? latLng[1]
  };

  const markerPosition = [selectedLocation.lat, selectedLocation.lng];

  if (!marker) {
    marker = L.marker(markerPosition, { draggable: true }).addTo(map);
    marker.on('dragend', (event) => {
      const draggedPosition = event.target.getLatLng();
      selectedLocation = {
        lat: draggedPosition.lat,
        lng: draggedPosition.lng
      };
    });
    return;
  }

  marker.setLatLng(markerPosition);
}

function fetchCurrentLocation() {
  if (!navigator.geolocation) {
    showToast('Location is not supported by this browser', 'error');
    return;
  }

  navigator.geolocation.getCurrentPosition((position) => {
    initDashboardMap();
    const latLng = [position.coords.latitude, position.coords.longitude];
    map.setView(latLng, 15);
    setSelectedLocation(latLng);
  }, () => {
    showToast('Could not get current location', 'error');
  });
}

async function searchLocation() {
  const city = document.getElementById('citySearch').value.trim();
  if (!city) return;

  try {
    const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(city)}`);
    const results = await response.json();

    if (!results.length) {
      showToast('Location not found', 'error');
      return;
    }

    initDashboardMap();
    const latLng = [Number(results[0].lat), Number(results[0].lon)];
    map.setView(latLng, 13);
    setSelectedLocation(latLng);
  } catch (error) {
    showToast('Could not search location', 'error');
  }
}

function toggleSatellite() {
  initDashboardMap();
  if (!map || !streetLayer || !satelliteLayer) return;

  isSatelliteView = !isSatelliteView;
  const satelliteToggleBtn = document.getElementById('satelliteToggleBtn');

  if (isSatelliteView) {
    map.removeLayer(streetLayer);
    satelliteLayer.addTo(map);
    satelliteToggleBtn?.classList.add('active');
    if (satelliteToggleBtn) satelliteToggleBtn.innerHTML = '<i class="fas fa-map"></i> Street View';
    showToast('Satellite view enabled');
    return;
  }

  map.removeLayer(satelliteLayer);
  streetLayer.addTo(map);
  satelliteToggleBtn?.classList.remove('active');
  if (satelliteToggleBtn) satelliteToggleBtn.innerHTML = '<i class="fas fa-layer-group"></i> Satellite View';
  showToast('Street view enabled');
}

function handlePreview(input) {
  const previewArea = document.getElementById('previewArea');
  previewArea.innerHTML = '';

  if (!input.files || !input.files[0]) return;

  const fileName = document.createElement('p');
  fileName.textContent = input.files[0].name;
  previewArea.appendChild(fileName);
}

async function loadMyReports() {
  if (!currentUser?.id) return;

  try {
    const response = await fetch(`/api/reports?userId=${encodeURIComponent(currentUser.id)}`);
    const data = await response.json();

    if (!data.success) {
      showToast(data.message || 'Could not load your reports', 'error');
      return;
    }

    reports = data.reports;
    displayReports();
    refreshResolvedNotifications();
    popNewResolvedNotifications();
  } catch (error) {
    showToast('Could not connect to backend', 'error');
  }
}

async function submitReport() {
  const category = document.getElementById('cat').value.trim();
  const description = document.getElementById('desc').value.trim();

  if (!currentUser?.id) {
    showToast('Please sign in again before submitting a report', 'error');
    return;
  }

  if (!category || !description) {
    showToast('Please enter report category and description', 'error');
    return;
  }

  try {
    const response = await fetch('/api/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: currentUser.id,
        category,
        description,
        latitude: selectedLocation?.lat ?? null,
        longitude: selectedLocation?.lng ?? null
      })
    });

    const data = await response.json();

    if (!data.success) {
      showToast(data.message || 'Could not submit report', 'error');
      return;
    }

    document.getElementById('cat').value = '';
    document.getElementById('desc').value = '';
    reports.unshift(data.report);
    displayReports();
    refreshResolvedNotifications();
    showToast('Report submitted to authority');
  } catch (error) {
    showToast('Could not connect to backend', 'error');
  }
}

function displayReports() {
  const reportsList = document.getElementById('reportsList');

  if (!reports.length) {
    reportsList.innerHTML = '<p style="color: #64748b; font-size: 14px; font-style: italic;">No reports filed yet.</p>';
    return;
  }

  reportsList.innerHTML = reports.map((report) => `
    <div class="report-item">
      <strong>${escapeHtml(report.category)}</strong>
      <p>${escapeHtml(report.description)}</p>
      <small>Status: ${escapeHtml(report.status)} | Submitted: ${escapeHtml(formatDate(report.createdAt))}</small>
    </div>
  `).join('');
}

async function displayAdminReports() {
  const allReportsList = document.getElementById('allReportsList');

  try {
    const response = await fetch('/api/reports');
    const data = await response.json();

    if (!data.success) {
      showToast(data.message || 'Could not load citizen reports', 'error');
      return;
    }

    authorityReports = data.reports;
    renderAdminReports();
  } catch (error) {
    allReportsList.innerHTML = '<p style="color: #64748b; font-size: 14px;">Could not connect to backend.</p>';
  }
}

function renderAdminReports() {
  const allReportsList = document.getElementById('allReportsList');
  const visibleReports = reportStatusFilter === 'all'
    ? authorityReports
    : authorityReports.filter((report) => report.status === reportStatusFilter);

  if (!visibleReports.length) {
    allReportsList.innerHTML = '<p style="color: #64748b; font-size: 14px;">No citizen reports yet.</p>';
    return;
  }

  allReportsList.innerHTML = visibleReports.map((report) => {
    const hasLocation = report.latitude !== null && report.longitude !== null;
    const locationText = hasLocation
      ? `${Number(report.latitude).toFixed(5)}, ${Number(report.longitude).toFixed(5)}`
      : 'No location selected';
    const statusOptions = [
      { value: 'pending', label: 'Pending' },
      { value: 'in-progress', label: 'In Progress' },
      { value: 'resolved', label: 'Resolved' }
    ];

    return `
      <div class="report-item">
        <div style="display: flex; justify-content: space-between; gap: 15px; align-items: flex-start; flex-wrap: wrap;">
          <strong>${escapeHtml(report.category)}</strong>
          <small>Status: ${escapeHtml(report.status)}</small>
        </div>
        <p>${escapeHtml(report.description)}</p>
        <small>Citizen: ${escapeHtml(report.reporterName || report.reporterUsername)} | ${escapeHtml(report.reporterEmail)}</small>
        <small>Submitted: ${escapeHtml(formatDate(report.createdAt))}</small>
        <small>Location: ${escapeHtml(locationText)}</small>
        <div class="status-actions" aria-label="Update complaint status">
          ${statusOptions.map((option) => `
            <button
              class="status-action ${report.status === option.value ? 'active' : ''}"
              onclick="updateComplaintStatus(${report.id}, '${option.value}')"
              ${report.status === option.value ? 'disabled' : ''}
            >
              ${option.label}
            </button>
          `).join('')}
          <button class="status-action danger" onclick="deleteComplaint(${report.id})">
            Delete
          </button>
        </div>
      </div>
    `;
  }).join('');
}

async function updateComplaintStatus(reportId, status) {
  try {
    const response = await fetch(`/api/reports/${reportId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status })
    });

    const data = await response.json();

    if (!data.success) {
      showToast(data.message || 'Could not update status', 'error');
      return;
    }

    authorityReports = authorityReports.map((report) => (
      report.id === reportId ? data.report : report
    ));
    reports = reports.map((report) => (
      report.id === reportId ? data.report : report
    ));
    renderAdminReports();
    showToast('Complaint status updated');
  } catch (error) {
    showToast('Could not connect to backend', 'error');
  }
}

async function deleteComplaint(reportId) {
  const shouldDelete = window.confirm('Delete this complaint permanently?');
  if (!shouldDelete) return;

  try {
    const response = await fetch(`/api/reports/${reportId}`, {
      method: 'DELETE'
    });

    const data = await response.json();

    if (!data.success) {
      showToast(data.message || 'Could not delete complaint', 'error');
      return;
    }

    authorityReports = authorityReports.filter((report) => report.id !== reportId);
    reports = reports.filter((report) => report.id !== reportId);
    renderAdminReports();
    showToast('Complaint deleted');
  } catch (error) {
    showToast('Could not connect to backend', 'error');
  }
}

function filterReportsByStatus(status = 'all') {
  reportStatusFilter = status;
  document.querySelectorAll('.status-filter').forEach((button) => {
    const isActive = button.dataset.status === status;
    button.classList.toggle('active', isActive);
    button.style.background = isActive ? 'linear-gradient(135deg, #020024 0%, #667eea 100%)' : '';
    button.style.color = isActive ? 'white' : '';
    button.style.borderColor = isActive ? 'transparent' : '';
  });
  renderAdminReports();
}

function toggleNotificationPanel() {
  const panel = document.getElementById('notificationPanel');
  panel.style.display = panel.style.display === 'block' ? 'none' : 'block';

  if (!allNotifications.length) {
    panel.innerHTML = '<p style="padding: 20px; color: #64748b;">No notifications yet.</p>';
    return;
  }

  panel.innerHTML = allNotifications.map((notification) => `
    <div class="notification-item">
      <strong>${escapeHtml(notification.title)}</strong>
      <p>${escapeHtml(notification.message)}</p>
      <small>${escapeHtml(formatDate(notification.createdAt))}</small>
    </div>
  `).join('');
}

function updateNotificationBadge() {
  const badge = document.getElementById('notificationBadge');
  if (!badge) return;

  badge.textContent = allNotifications.length;
  badge.style.display = allNotifications.length ? 'flex' : 'none';
}

function closeReportDetailModal() {
  document.getElementById('reportDetailModal')?.classList.remove('active');
}
