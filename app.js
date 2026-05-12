// ============================================================
// LIFE OS PWA — app.js
// ============================================================

// --- KONFIGURACE — vyplň před nasazením ---
const CONFIG = {
  GOOGLE_CLIENT_ID: '924744297882-85cn9v66c9nqhn2iqjvtuugoas2rsgl8.apps.googleusercontent.com',
  VISION_API_KEY: 'AIzaSyDQNEIBO2aADUIlrVMqfOcoBqxRKBqIonc',
  WEB_APP_URL: 'https://script.google.com/macros/s/AKfycbxP1Q2ISIXLvtpc1miAmtqJGCnzsL9vErN5V6tQGADA-OHEUkVLS4bCDAgmaqJeQXwU9w/exec',
};

// --- STAV APLIKACE ---
let state = {
  user: null,
  accessToken: null,
  currentImage: null,
  currentImageBlob: null,
  currentScreen: 'scan',
  profiles: [],
  activeProfile: null,
};

// ============================================================
// INIT
// ============================================================
window.addEventListener('load', () => {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js');
  }
  loadProfiles();
  renderNav();
  showScreen('scan');
  checkAuth();
});

// ============================================================
// NAVIGACE
// ============================================================
function renderNav() {
  const nav = document.getElementById('nav');
  nav.innerHTML = `
    <button class="nav-btn active" onclick="showScreen('scan')" id="nav-scan">📷 Sken</button>
    <button class="nav-btn" onclick="showScreen('entry')" id="nav-entry">📝 Vstup</button>
    <button class="nav-btn" onclick="showScreen('profile')" id="nav-profile">👤 Profil</button>
  `;
}

function showScreen(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  const screen = document.getElementById('screen-' + name);
  const btn = document.getElementById('nav-' + name);
  if (screen) screen.classList.add('active');
  if (btn) btn.classList.add('active');
  state.currentScreen = name;

  if (name === 'entry') renderEntryForm();
}

// ============================================================
// AUTENTIZACE — Google OAuth
// ============================================================
function checkAuth() {
  const token = localStorage.getItem('life_os_token');
  const expiry = localStorage.getItem('life_os_token_expiry');
  if (token && expiry && Date.now() < parseInt(expiry)) {
    state.accessToken = token;
    const userStr = localStorage.getItem('life_os_user');
    if (userStr) state.user = JSON.parse(userStr);
    updateAuthUI();
  }
}

function signIn() {
  const params = new URLSearchParams({
    client_id: CONFIG.GOOGLE_CLIENT_ID,
    redirect_uri: window.location.origin + '/life-os/auth.html',
    response_type: 'token',
    scope: [
      'https://www.googleapis.com/auth/drive.file',
      'https://www.googleapis.com/auth/spreadsheets',
      'https://www.googleapis.com/auth/userinfo.profile',
      'https://www.googleapis.com/auth/userinfo.email'
    ].join(' '),
    include_granted_scopes: 'true',
  });
  window.location.href = 'https://accounts.google.com/o/oauth2/v2/auth?' + params;
}

function handleAuthCallback() {
  const hash = window.location.hash.substring(1);
  const params = new URLSearchParams(hash);
  const token = params.get('access_token');
  const expiresIn = params.get('expires_in');
  if (token) {
    state.accessToken = token;
    localStorage.setItem('life_os_token', token);
    localStorage.setItem('life_os_token_expiry', Date.now() + parseInt(expiresIn) * 1000);
    fetchUserInfo(token);
    window.location.href = '/index.html';
  }
}

async function fetchUserInfo(token) {
  const res = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: 'Bearer ' + token }
  });
  const user = await res.json();
  state.user = user;
  localStorage.setItem('life_os_user', JSON.stringify(user));
  updateAuthUI();
}

function signOut() {
  state.accessToken = null;
  state.user = null;
  localStorage.removeItem('life_os_token');
  localStorage.removeItem('life_os_token_expiry');
  localStorage.removeItem('life_os_user');
  updateAuthUI();
}

function updateAuthUI() {
  const authDiv = document.getElementById('auth-status');
  if (!authDiv) return;
  if (state.user) {
    authDiv.innerHTML = `
      <div class="auth-info">
        <img src="${state.user.picture}" class="avatar">
        <span>${state.user.name}</span>
        <button onclick="signOut()" class="btn-small btn-danger">Odhlásit</button>
      </div>`;
  } else {
    authDiv.innerHTML = `<button onclick="signIn()" class="btn btn-google">🔑 Přihlásit přes Google</button>`;
  }
}

// ============================================================
// SKEN OBRAZOVKA
// ============================================================
function renderScanScreen() {
  const screen = document.getElementById('screen-scan');
  // Dynamicky renderováno v HTML — viz index.html
}

// Vyfotit kamerou
function openCamera() {
  document.getElementById('input-camera').click();
}

// Vybrat z galerie
function openGallery() {
  document.getElementById('input-gallery').click();
}

// Zpracovat vybraný/vyfocený obrázek
async function handleImageInput(input) {
  const file = input.files[0];
  if (!file) return;

  state.currentImageBlob = file;

  // Zobraz náhled
  const reader = new FileReader();
  reader.onload = (e) => {
    state.currentImage = e.target.result;
    document.getElementById('img-preview').src = e.target.result;
    document.getElementById('preview-section').style.display = 'block';
    document.getElementById('ocr-section').style.display = 'none';
    document.getElementById('btn-run-ocr').style.display = 'block';
  };
  reader.readAsDataURL(file);
}

// Spustit OCR
async function runOCR() {
  if (!state.currentImage) return;
  showLoading('🔍 Rozpoznávám text...');

  try {
    const base64 = state.currentImage.split(',')[1];
    const text = await callVisionAPI(base64);

    document.getElementById('ocr-text').value = text;
    document.getElementById('ocr-section').style.display = 'block';
    document.getElementById('btn-run-ocr').style.display = 'none';
    hideLoading();
  } catch(err) {
    hideLoading();
    showToast('❌ OCR selhalo: ' + err.message);
  }
}

// Google Vision API
async function callVisionAPI(base64Image) {
  const url = `https://vision.googleapis.com/v1/images:annotate?key=${CONFIG.VISION_API_KEY}`;
  const body = {
    requests: [{
      image: { content: base64Image },
      features: [{ type: 'TEXT_DETECTION', maxResults: 1 }],
      imageContext: { languageHints: ['cs', 'en'] }
    }]
  };
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  if (data.responses && data.responses[0].fullTextAnnotation) {
    return data.responses[0].fullTextAnnotation.text.trim();
  }
  return data.responses[0].textAnnotations?.[0]?.description?.trim() || '(žádný text nenalezen)';
}

// Uložit sken
async function saveScan() {
  if (!state.accessToken) {
    showToast('⚠️ Přihlas se nejdřív přes Google.');
    return;
  }

  const ocrText = document.getElementById('ocr-text').value;
  const category = document.getElementById('scan-category').value;
  const profile = getActiveProfile();

  if (!profile || !profile.sheetsId) {
    showToast('⚠️ Nastav Sheets ID v Profilu.');
    showScreen('profile');
    return;
  }

  showLoading('💾 Ukládám...');

  try {
    // 1. Nahraj foto na Drive
    const photoUrl = await uploadPhotoToDrive(state.currentImageBlob, profile.name);

    // 2. Pošli data na Code.gs Web App
    const payload = {
      type: 'ocr_scan',
      category,
      ocrText,
      photoUrl,
      date: getSmartDate(),
      userEmail: state.user?.email || 'unknown',
      userName: profile.name,
      sheetsId: profile.sheetsId,
    };

    const res = await fetch(CONFIG.WEB_APP_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const result = await res.json();
    hideLoading();

    if (result.status === 'ok') {
      showToast('✅ Uloženo do Sheets!');
      resetScanScreen();
    } else {
      showToast('❌ Chyba: ' + (result.error || 'neznámá'));
    }
  } catch(err) {
    hideLoading();
    showToast('❌ ' + err.message);
  }
}

function resetScanScreen() {
  document.getElementById('img-preview').src = '';
  document.getElementById('preview-section').style.display = 'none';
  document.getElementById('ocr-section').style.display = 'none';
  document.getElementById('btn-run-ocr').style.display = 'none';
  document.getElementById('ocr-text').value = '';
  state.currentImage = null;
  state.currentImageBlob = null;
}

// ============================================================
// GOOGLE DRIVE UPLOAD
// ============================================================
async function uploadPhotoToDrive(blob, userName) {
  const today = new Date();
  const dateStr = today.toISOString().split('T')[0];
  const fileName = `scan_${Date.now()}.jpg`;

  // Vytvoř nebo najdi složku
  const folderId = await getOrCreateDriveFolder(`Life OS/Scans/${userName}/${dateStr}`);

  // Multipart upload
  const metadata = { name: fileName, parents: [folderId] };
  const boundary = 'life_os_boundary';
  const metaPart = JSON.stringify(metadata);

  const body = [
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${metaPart}\r\n`,
    `--${boundary}\r\nContent-Type: image/jpeg\r\n\r\n`,
  ].join('');

  const blobArray = await blob.arrayBuffer();
  const endBoundary = `\r\n--${boundary}--`;

  const combined = new Blob([body, blobArray, endBoundary]);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
    {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + state.accessToken,
        'Content-Type': `multipart/related; boundary="${boundary}"`,
      },
      body: combined,
    }
  );
  const file = await res.json();
  const fileId = file.id;

  // Nastav veřejné čtení
  await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}/permissions`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + state.accessToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ role: 'reader', type: 'anyone' }),
  });

  return `https://drive.google.com/uc?id=${fileId}`;
}

async function getOrCreateDriveFolder(path) {
  const parts = path.split('/');
  let parentId = 'root';

  for (const part of parts) {
    const searchRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=name='${part}' and mimeType='application/vnd.google-apps.folder' and '${parentId}' in parents and trashed=false&fields=files(id)`,
      { headers: { Authorization: 'Bearer ' + state.accessToken } }
    );
    const searchData = await searchRes.json();

    if (searchData.files && searchData.files.length > 0) {
      parentId = searchData.files[0].id;
    } else {
      const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + state.accessToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: part,
          mimeType: 'application/vnd.google-apps.folder',
          parents: [parentId],
        }),
      });
      const folder = await createRes.json();
      parentId = folder.id;
    }
  }
  return parentId;
}

// ============================================================
// DENNÍ VSTUP FORMULÁŘ
// ============================================================
function renderEntryForm() {
  const container = document.getElementById('entry-form');
  container.innerHTML = `
    <div class="form-section-title">── NÁLADA ──</div>
    <div class="form-row"><label>😊 Ráno (1-10)</label><input type="number" min="1" max="10" id="f-nalada-rano"></div>
    <div class="form-row"><label>😊 Poledne (1-10)</label><input type="number" min="1" max="10" id="f-nalada-poledne"></div>
    <div class="form-row"><label>😊 Večer (1-10)</label><input type="number" min="1" max="10" id="f-nalada-vecer"></div>
    <div class="form-row"><label>😊 Noc (1-10)</label><input type="number" min="1" max="10" id="f-nalada-noc"></div>
    <div class="form-row"><label>⚡ Energie (1-10)</label><input type="number" min="1" max="10" id="f-energie"></div>

    <div class="form-section-title">── SPÁNEK ──</div>
    <div class="form-row"><label>😴 Hodiny spánku</label><input type="number" step="0.5" min="0" max="24" id="f-spanek"></div>

    <div class="form-section-title">── KLÍČOVÉ KROKY ──</div>
    <div class="form-row"><label>⚡ Úkol 1</label><input type="text" id="f-ukol1" placeholder="Nejdůležitější věc dne"></div>
    <div class="form-row"><label>⚡ Úkol 2</label><input type="text" id="f-ukol2"></div>
    <div class="form-row"><label>⚡ Úkol 3</label><input type="text" id="f-ukol3"></div>

    <div class="form-section-title">── RIZIKA ──</div>
    <div class="form-row"><label>🚨 Riziko 1</label><input type="text" id="f-riziko1"></div>
    <div class="form-row"><label>🛡️ Řešení 1</label><input type="text" id="f-reseni1"></div>

    <div class="form-section-title">── UČENÍ ──</div>
    <div class="form-row"><label>🧠 Co jsem se naučil</label><textarea id="f-uceni" rows="3" placeholder="Největší insight dne..."></textarea></div>
    <div class="form-row"><label>📚 Zdroj</label><input type="text" id="f-zdroj" placeholder="Kniha / podcast / člověk"></div>

    <button class="btn btn-primary full-width" onclick="saveEntry()">💾 ULOŽIT DEN</button>
  `;
}

async function saveEntry() {
  const profile = getActiveProfile();
  if (!profile) { showToast('⚠️ Nastav profil.'); return; }

  const payload = {
    type: 'daily_entry',
    date: getSmartDate(),
    userEmail: state.user?.email || '',
    sheetsId: profile.sheetsId,
    fields: {
      nalada_rano:    document.getElementById('f-nalada-rano')?.value,
      nalada_poledne: document.getElementById('f-nalada-poledne')?.value,
      nalada_vecer:   document.getElementById('f-nalada-vecer')?.value,
      nalada_noc:     document.getElementById('f-nalada-noc')?.value,
      energie:        document.getElementById('f-energie')?.value,
      spanek_h:       document.getElementById('f-spanek')?.value,
      ukol1:          document.getElementById('f-ukol1')?.value,
      ukol2:          document.getElementById('f-ukol2')?.value,
      ukol3:          document.getElementById('f-ukol3')?.value,
      riziko1:        document.getElementById('f-riziko1')?.value,
      riziko1_reseni: document.getElementById('f-reseni1')?.value,
      uceni1:         document.getElementById('f-uceni')?.value,
      uceni_zdroj:    document.getElementById('f-zdroj')?.value,
    }
  };

  showLoading('💾 Ukládám...');
  try {
    const res = await fetch(CONFIG.WEB_APP_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const result = await res.json();
    hideLoading();
    if (result.status === 'ok') showToast('✅ Den uložen!');
    else showToast('❌ Chyba: ' + (result.error || ''));
  } catch(err) {
    hideLoading();
    showToast('❌ ' + err.message);
  }
}

// ============================================================
// PROFILY
// ============================================================
function loadProfiles() {
  const raw = localStorage.getItem('life_os_profiles');
  state.profiles = raw ? JSON.parse(raw) : [];
  const activeId = localStorage.getItem('life_os_active_profile');
  state.activeProfile = activeId;
}

function saveProfiles() {
  localStorage.setItem('life_os_profiles', JSON.stringify(state.profiles));
}

function getActiveProfile() {
  return state.profiles.find(p => p.id === state.activeProfile) || state.profiles[0] || null;
}

function renderProfileScreen() {
  const container = document.getElementById('profile-list');
  if (!container) return;
  container.innerHTML = state.profiles.map(p => `
    <div class="profile-card ${p.id === state.activeProfile ? 'active' : ''}">
      <strong>${p.name}</strong>
      <small>${p.email}</small>
      <small>Sheets: ${p.sheetsId ? '✅' : '❌ nenastaveno'}</small>
      <div class="profile-actions">
        <button onclick="setActiveProfile('${p.id}')" class="btn-small">Aktivovat</button>
        <button onclick="deleteProfile('${p.id}')" class="btn-small btn-danger">Smazat</button>
      </div>
    </div>
  `).join('') || '<p class="muted">Žádné profily. Přidej první níže.</p>';
}

function addProfile() {
  const name = document.getElementById('new-profile-name').value.trim();
  const sheetsId = document.getElementById('new-profile-sheets').value.trim();
  const email = state.user?.email || '';
  if (!name) { showToast('Zadej jméno.'); return; }

  const profile = { id: Date.now().toString(), name, email, sheetsId };
  state.profiles.push(profile);
  saveProfiles();
  if (!state.activeProfile) {
    state.activeProfile = profile.id;
    localStorage.setItem('life_os_active_profile', profile.id);
  }
  renderProfileScreen();
  document.getElementById('new-profile-name').value = '';
  document.getElementById('new-profile-sheets').value = '';
  showToast('✅ Profil přidán.');
}

function setActiveProfile(id) {
  state.activeProfile = id;
  localStorage.setItem('life_os_active_profile', id);
  renderProfileScreen();
}

function deleteProfile(id) {
  state.profiles = state.profiles.filter(p => p.id !== id);
  saveProfiles();
  renderProfileScreen();
}

// ============================================================
// POMOCNÉ FUNKCE
// ============================================================
function getSmartDate() {
  const now = new Date();
  if (now.getHours() < 5) now.setDate(now.getDate() - 1);
  return now.toISOString().split('T')[0];
}

function showLoading(msg) {
  const el = document.getElementById('loading');
  if (el) { el.textContent = msg; el.style.display = 'flex'; }
}

function hideLoading() {
  const el = document.getElementById('loading');
  if (el) el.style.display = 'none';
}

function showToast(msg) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 3500);
}
