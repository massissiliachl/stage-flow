// ══════════════════════════════════
// DATA
// ══════════════════════════════════
const state = { role:null, user:null, currentPage:null, signatures:{}, stageReports:{}, stageAttestations:{}, studentProfileDocs:[], entrepriseRapports:[], entrepriseAttestations:[], universityStudentsFromDb:[], companiesFromDb:false, currentCompanyId:null, currentCompanyName:null, authMode:'login', regAccountType:'departement', lang:'fr' };

// Map des comptes inscrits en session (email → objet utilisateur)
// Permet de gérer plusieurs comptes créés dynamiquement
const registeredAccounts = { etudiant:{}, entreprise:{} };

const API_BASE = 'https://stage-flow-6rl5.onrender.com';
const SUPABASE_DASHBOARD_URL = 'https://supabase.com/dashboard/project/oyhuelfsmtcicbnwjkha';
const APP_AUTH_TOKEN_KEYS = {
  etudiant: 'sf_etudiant_jwt',
  entreprise: 'sf_entreprise_jwt',
  universite: 'sf_univ_jwt',
};

function getAppAuthToken(role) {
  const key = APP_AUTH_TOKEN_KEYS[role];
  if (!key) return '';
  try { return sessionStorage.getItem(key) || ''; } catch (e) { return ''; }
}
function setAppAuthToken(role, token) {
  const key = APP_AUTH_TOKEN_KEYS[role];
  if (!key) return;
  try {
    if (token) sessionStorage.setItem(key, String(token));
    else sessionStorage.removeItem(key);
  } catch (e) {}
}
function clearAllAppAuthTokens() {
  Object.keys(APP_AUTH_TOKEN_KEYS).forEach(function(r) { setAppAuthToken(r, ''); });
}
function getUniversiteAuthToken() { return getAppAuthToken('universite'); }
function setUniversiteAuthToken(token) { setAppAuthToken('universite', token); }
function clearUniversiteAuthToken() { setAppAuthToken('universite', ''); }

function resolveBearerTokenForApi(path) {
  const p = String(path || '');
  if (p.indexOf('/api/auth/') === 0) return '';
  const role = state.role;
  if (role && getAppAuthToken(role)) return getAppAuthToken(role);
  if (p.indexOf('/api/universite/') === 0) return getAppAuthToken('universite');
  if (p.indexOf('/api/entreprise/') === 0) return getAppAuthToken('entreprise');
  if (p.indexOf('/api/etudiant/') === 0) return getAppAuthToken('etudiant');
  if (/\/api\/(demandes|conventions|rapports|attestations)/.test(p)) {
    return getAppAuthToken('etudiant') || getAppAuthToken('entreprise') || getAppAuthToken('universite');
  }
  if (p.indexOf('/api/universities/') === 0) return getAppAuthToken('universite');
  return '';
}

function normalizeStudentMatricule(value) {
  return String(value || '')
    .trim()
    .replace(/[\s\u00A0\u202F\u2007]/g, '');
}

async function apiJson(path, options = {}, attempt = 0) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutMs = 45000;
  const timer = controller
    ? setTimeout(function() { controller.abort(); }, timeoutMs)
    : null;

  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  const bearer = resolveBearerTokenForApi(path);
  if (bearer && !headers.Authorization) headers.Authorization = 'Bearer ' + bearer;

  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      headers,
      ...options,
      signal: controller ? controller.signal : undefined,
    });
  } catch (fetchErr) {
    if (timer) clearTimeout(timer);
    if (attempt < 3) {
      await new Promise(function(r) { setTimeout(r, 2000 + attempt * 3500); });
      return apiJson(path, options, attempt + 1);
    }
    const err = new Error(
      'Impossible de joindre le serveur (connexion mobile ou API en réveil). Réessayez dans 30 secondes.'
    );
    err.code = 'NETWORK_ERROR';
    err.status = 0;
    throw err;
  }
  if (timer) clearTimeout(timer);

  const raw = await res.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch (_) {}
  if (!res.ok) {
    let msg = data.error || data.hint;
    if (!msg && data.postgres && data.postgres.hint) msg = data.postgres.hint;
    if (!msg && res.status === 429) msg = 'Trop de tentatives — attendez 1 minute.';
    if (!msg && res.status === 401 && data.code === 'APP_AUTH_REQUIRED') {
      msg = 'Session requise — déconnectez-vous puis reconnectez-vous.';
    }
    if (!msg && res.status === 413) {
      msg = 'Fichier trop volumineux — essayez un PDF plus léger.';
    }
    if (!msg && /<!DOCTYPE/i.test(raw)) {
      msg = 'Base de données inaccessible. Sur supabase.com, cliquez « Resume project », attendez 2 minutes, puis réessayez.';
    }
    const err = new Error(msg || 'Erreur serveur');
    err.code = data.code;
    err.status = res.status;
    err.details = data;
    throw err;
  }
  return data;
}

/** Réveille l’API Render (1re requête souvent lente après veille). */
async function warmApiForLogin() {
  for (let i = 0; i < 3; i++) {
    try {
      await apiJson('/api/auth/etudiant/ping', {}, 0);
      return;
    } catch (_) {
      await new Promise(function(r) { setTimeout(r, 4000); });
    }
  }
}

/** Enregistre université / faculté en base pour l'inscription étudiant. */
async function syncUniversityStructureToDb(universityName, faculteName, logoUrl) {
  const university = String(universityName || '').trim();
  const faculte = String(faculteName || '').trim();
  const logo = String(logoUrl || '').trim();
  if (!university) return false;
  try {
    await apiJson('/api/universities/structure', {
      method: 'POST',
      body: JSON.stringify({
        university,
        faculte: faculte || undefined,
        logo: logo || undefined,
      }),
    });
    return true;
  } catch (e) {
    console.warn('[StageFlow] Sync université → inscription étudiant:', e.message);
    return false;
  }
}

/** Envoie en base tous les comptes université / facultés du navigateur (une fois au chargement). */
async function syncAllUniversityAccountsStructureToDb() {
  if (typeof showDemoAuthAccounts === 'function' && !showDemoAuthAccounts()) return;
  if (typeof universityAccounts === 'undefined' || !universityAccounts.length) return;
  const seenUni = new Set();
  for (let i = 0; i < universityAccounts.length; i++) {
    const a = universityAccounts[i];
    if (a.type === 'universite' && a.university) {
      const key = a.university;
      if (!seenUni.has(key)) {
        seenUni.add(key);
        await syncUniversityStructureToDb(a.university, null, a.universityLogoUrl || '');
      }
    }
    if (a.type === 'faculte' && a.university && a.faculte) {
      const root = universityAccounts.find(function(u) { return u.type === 'universite' && u.university === a.university; });
      await syncUniversityStructureToDb(a.university, a.faculte, root && root.universityLogoUrl ? root.universityLogoUrl : '');
    }
  }
}

async function checkApiDatabaseHealth() {
  try {
    const res = await fetch(`${API_BASE}/api/health`);
    const data = await res.json().catch(function() { return {}; });
    return !!(data.postgres && data.postgres.connected);
  } catch (e) {
    return false;
  }
}

function databaseOfflineMessageHtml() {
  return ''
    + '<strong>Base de données en pause</strong> (Supabase free tier). '
    + 'Ouvrez votre <a href="' + SUPABASE_DASHBOARD_URL + '" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:underline">dashboard Supabase</a>, '
    + 'cliquez <strong>Resume project</strong>, attendez 2 minutes, puis rechargez cette page (Ctrl+F5).';
}

async function refreshDatabaseStatusBanner(containerId) {
  const el = document.getElementById(containerId);
  if (!el) return false;
  const ok = await checkApiDatabaseHealth();
  if (ok) {
    el.style.display = 'none';
    el.innerHTML = '';
    return true;
  }
  el.style.display = 'block';
  el.innerHTML = ''
    + '<div style="background:#FFF3CD;border:1px solid #FFC107;border-radius:8px;padding:12px 14px;margin-bottom:14px;font-size:13px;line-height:1.5;color:#664D03">'
    + '⚠️ ' + databaseOfflineMessageHtml()
    + '</div>';
  return false;
}

async function warnIfDatabaseOffline() {
  const ok = await checkApiDatabaseHealth();
  if (ok) return true;
  showToast(
    '⚠️ Base en pause : sur supabase.com ouvrez le projet → Resume project, attendez 2 min, puis Ctrl+F5.'
  );
  return false;
}

function entrepriseSyncFingerprint(entId) {
  return demandes
    .filter(function(d) { return d.fromDb && Number(d.entrepriseId) === entId; })
    .sort(function(a, b) { return Number(a.id) - Number(b.id); })
    .map(function(d) { return d.id + ':' + d.status; })
    .join('|');
}

function entrepriseMaxDemandeId(entId) {
  return demandes
    .filter(function(d) { return d.fromDb && Number(d.entrepriseId) === entId; })
    .reduce(function(max, d) { return Math.max(max, Number(d.id) || 0); }, 0);
}

async function syncEntrepriseDemandesFromDb(account, idsBefore, fpBefore) {
  const entId = Number(account.entrepriseId);
  const sinceId = entrepriseMaxDemandeId(entId);

  let pulse = null;
  try {
    pulse = await apiJson('/api/entreprise/' + entId + '/demandes/pulse?sinceId=' + sinceId);
  } catch (e) {
    console.warn('[StageFlow] Pulse demandes:', e.message);
  }

  if (pulse && pulse.fingerprint === fpBefore) {
    return { changed: false, newDemandes: [] };
  }

  if (pulse && pulse.newDemandes && pulse.newDemandes.length) {
    for (let i = demandes.length - 1; i >= 0; i--) {
      if (demandes[i].fromDb && Number(demandes[i].entrepriseId) === entId) demandes.splice(i, 1);
    }
    pulse.newDemandes.forEach(function(d) { demandes.push(d); });
    const newOnly = pulse.newDemandes.filter(function(d) { return !idsBefore.has(d.id); });
    const changed = fpBefore !== entrepriseSyncFingerprint(entId);
    return { changed: changed, newDemandes: newOnly };
  }

  try {
    const data = await apiJson('/api/entreprise/' + entId + '/demandes');
    for (let i = demandes.length - 1; i >= 0; i--) {
      if (demandes[i].fromDb && Number(demandes[i].entrepriseId) === entId) demandes.splice(i, 1);
    }
    (data.demandes || []).forEach(function(d) { demandes.push(d); });
    const newDemandes = demandes.filter(function(d) {
      return d.fromDb && Number(d.entrepriseId) === entId && !idsBefore.has(d.id);
    });
    const changed = fpBefore !== entrepriseSyncFingerprint(entId);
    return { changed: changed, newDemandes: newDemandes };
  } catch (e) {
    console.warn('[StageFlow] Liste demandes entreprise:', e.message);
    return { changed: false, newDemandes: [] };
  }
}

async function syncEntrepriseConventionsFromDb(account) {
  const entId = Number(account.entrepriseId);
  try {
    const data = await apiJson('/api/entreprise/' + entId + '/dashboard');
    for (let i = conventions.length - 1; i >= 0; i--) {
      if (conventions[i].fromDb && Number(conventions[i].entrepriseId) === entId) conventions.splice(i, 1);
    }
    (data.conventions || []).forEach(function(c) { conventions.push(c); });
    return true;
  } catch (e) {
    console.warn('[StageFlow] Conventions entreprise:', e.message);
    return false;
  }
}

async function syncEntrepriseDataFromDb(account) {
  if (!account || !account.entrepriseId) return { changed: false, newDemandes: [] };
  const entId = Number(account.entrepriseId);
  const fpBefore = entrepriseSyncFingerprint(entId);
  const idsBefore = new Set(
    demandes
      .filter(function(d) { return d.fromDb && Number(d.entrepriseId) === entId; })
      .map(function(d) { return d.id; })
  );
  try {
    const demandeSync = await syncEntrepriseDemandesFromDb(account, idsBefore, fpBefore);
    await syncEntrepriseConventionsFromDb(account);
    await loadEntrepriseProfileFromDb(account);
    return demandeSync;
  } catch (e) {
    console.warn('[StageFlow] Données entreprise (base de données):', e.message);
    return { changed: false, newDemandes: [] };
  }
}

async function loadEntrepriseProfileFromDb(account) {
  if (!account || !account.entrepriseId) return;
  try {
    const data = await apiJson('/api/entreprise/' + account.entrepriseId + '/profile');
    const e = data.entreprise || {};
    const u = data.user || {};
    if (!state.user) state.user = {};
    Object.assign(state.user, {
      entrepriseId: account.entrepriseId,
      company: e.nom || state.user.company,
      sector: e.secteur || state.user.sector,
      wilaya: e.wilaya || state.user.wilaya,
      adresse: e.adresse || state.user.adresse,
      phone: e.phone || state.user.phone,
      email: e.email || u.email || state.user.email,
      nif: e.nif || '',
      nrc: e.nrc || '',
      nis: e.nis || '',
      identifiant: e.identifiant || u.identifiant || state.user.identifiant,
      encadrant_stage: e.encadrant || u.encadrant_ent || state.user.encadrant_stage,
      name: u.name || state.user.name,
      avatar: u.avatar || state.user.avatar,
    });
  } catch (e) {
    console.warn('[StageFlow] Profil entreprise (base):', e.message);
  }
}

async function saveEntrepriseProfile() {
  if (!state.user || !state.user.entrepriseId) {
    showToast('⚠️ Connectez-vous avec un compte entreprise');
    return;
  }
  const payload = {
    nom: (document.getElementById('entProfilNom')?.value || '').trim(),
    secteur: (document.getElementById('entProfilSecteur')?.value || '').trim(),
    wilaya: (document.getElementById('entProfilWilaya')?.value || '').trim(),
    adresse: (document.getElementById('entProfilAdresse')?.value || '').trim(),
    phone: (document.getElementById('entProfilPhone')?.value || '').trim(),
    email: (document.getElementById('entProfilEmail')?.value || '').trim(),
    nif: (document.getElementById('entProfilNif')?.value || '').replace(/\D/g, ''),
    nrc: (document.getElementById('entProfilNrc')?.value || '').trim(),
    nis: (document.getElementById('entProfilNis')?.value || '').trim(),
    encadrant: (document.getElementById('entProfilEncadrant')?.value || '').trim(),
  };
  try {
    await apiJson('/api/entreprise/' + state.user.entrepriseId + '/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    await loadEntrepriseProfileFromDb(state.user);
    document.getElementById('userNameDisplay').textContent = flowUserDisplayName(state.user);
    showToast('✅ Profil enregistré en base');
    if (state.currentPage === 'ent-profil') navigateTo('ent-profil');
  } catch (err) {
    showToast('❌ ' + (err.message || 'Erreur enregistrement'));
  }
}

async function loadCompaniesFromDb() {
  try {
    const data = await apiJson('/api/entreprises');
    const list = data.entreprises || [];
    companies.splice(0, companies.length, ...list);
    state.companiesFromDb = true;
    return list.length;
  } catch (e) {
    console.warn('[StageFlow] Entreprises (base):', e.message);
    state.companiesFromDb = false;
    return -1;
  }
}

/** Entreprises réellement inscrites en base (pas les fiches démo locales) */
function getRegisteredCompanies() {
  if (state.companiesFromDb) return companies.slice();
  return companies.filter(function(c) { return c.fromDb; });
}

function belongsToCurrentEntreprise(item) {
  const u = state.user;
  if (!u || !item) return false;
  const entId = u.entrepriseId ? Number(u.entrepriseId) : null;
  if (entId) {
    return item.entrepriseId != null && Number(item.entrepriseId) === entId;
  }
  const company = (u.company || u.name || '').trim();
  if (!company) return false;
  return (item.company || item.entreprise_nom || '').trim() === company;
}

function getEntrepriseDemandes() {
  const entId = state.user && state.user.entrepriseId ? Number(state.user.entrepriseId) : null;
  if (state.role === 'entreprise') {
    if (!entId) return [];
    return demandes.filter(function(d) {
      return d.fromDb && Number(d.entrepriseId) === entId;
    });
  }
  return demandes.filter(function(d) { return belongsToCurrentEntreprise(d); });
}

function getEntrepriseConventions() {
  return conventions.filter(function(c) { return belongsToCurrentEntreprise(c); });
}

function companiesSearchEmptyHTML() {
  return `<div class="empty-state" style="grid-column:1/-1;padding:32px">
    <div class="ico">🏢</div>
    <p class="text-sm">Aucune entreprise inscrite pour le moment.</p>
    <p class="text-xs text-muted mt8">Les entreprises partenaires apparaissent ici dès qu'elles créent leur compte sur StageFlow.</p>
  </div>`;
}

async function syncStudentDemandesFromDb() {
  const u = state.user;
  if (!u || !u.name) return;
  try {
    const data = await apiJson('/api/demandes');
    const fromDb = data.demandes || [];
    for (let i = demandes.length - 1; i >= 0; i--) {
      if ((demandes[i].studentName || '') === u.name) demandes.splice(i, 1);
    }
    fromDb.forEach(function(d) { demandes.push(d); });
  } catch (e) {
    console.warn('[StageFlow] Demandes étudiant (base):', e.message);
    for (let i = demandes.length - 1; i >= 0; i--) {
      if ((demandes[i].studentName || '') === u.name && !demandes[i].fromDb) demandes.splice(i, 1);
    }
  }
}

async function syncStudentConventionsFromDb() {
  const u = state.user;
  if (!u || !u.name) return;
  const accepted = getAcceptedStudentDemande(u);
  const queryName = (accepted && (accepted.studentLabel || accepted.studentName)) || u.name;
  try {
    const data = await apiJson('/api/conventions');
    const fromDb = data.conventions || [];
    for (let i = conventions.length - 1; i >= 0; i--) {
      if (conventions[i].fromDb && conventionBelongsToStudent(conventions[i], u)) conventions.splice(i, 1);
    }
    fromDb.forEach(function(c) {
      const idx = conventions.findIndex(function(x) { return x.id === c.id; });
      if (idx >= 0) conventions[idx] = c;
      else conventions.push(c);
    });
  } catch (e) {
    console.warn('[StageFlow] Conventions étudiant (base):', e.message);
  }
}

async function syncEtudiantFromDb() {
  await loadCompaniesFromDb();
  await syncStudentDemandesFromDb();
  await syncStudentConventionsFromDb();
  await syncStudentStageReportFromDb();
  await syncStudentStageAttestationFromDb();
  await syncStudentProfileDocsFromDb();
}

async function syncStudentProfileDocsFromDb() {
  const u = state.user;
  if (!u || state.role !== 'etudiant') return;
  try {
    const data = await apiJson('/api/etudiant/documents');
    state.studentProfileDocs = data.documents || [];
    if (typeof persistStudentProfileDocsLocal === 'function') {
      persistStudentProfileDocsLocal(state.studentProfileDocs);
    }
  } catch (e) {
    console.warn('[StageFlow] Documents profil (base):', e.message);
    if (typeof loadStudentProfileDocsLocal === 'function') {
      state.studentProfileDocs = loadStudentProfileDocsLocal();
    }
  }
}

function pruneUniversityNotificationsToScope(fromDbConventions) {
  if (!state.user || state.role !== 'universite') return;
  const scoped = typeof filterByScope === 'function'
    ? filterByScope((fromDbConventions || []).map(function(c) { return Object.assign({}, c, { fromDb: true }); }), state.user)
    : (fromDbConventions || []);
  const allowedIds = new Set(scoped.map(function(c) { return Number(c.id); }));
  sharedData.universityNotifications = (sharedData.universityNotifications || []).filter(function(n) {
    if (n.generatedConventionId != null) return allowedIds.has(Number(n.generatedConventionId));
    if (!n.faculte && !n.departement) return false;
    return typeof itemMatchesScope === 'function' && itemMatchesScope(n, getScopeFiltersFor(state.user) || { facultes: [], departements: [] })
      || !getScopeFiltersFor(state.user);
  });
  scoped.forEach(function(conv) {
    if (!conv || !conv.id) return;
    const exists = sharedData.universityNotifications.some(function(n) {
      return Number(n.generatedConventionId) === Number(conv.id);
    });
    if (exists) return;
    sharedData.universityNotifications.push({
      id: 'conv-db-' + conv.id,
      studentName: conv.etudiant,
      studentLabel: conv.etudiant,
      company: conv.company,
      theme: conv.theme || '',
      encadrantEntreprise: conv.encadrant_entreprise || '—',
      faculte: conv.faculte || '',
      departement: conv.departement || '',
      conventionGenerated: true,
      generatedConventionId: conv.id,
      conventionReference: conv.reference || null,
      read: false,
    });
  });
}

function ensureUniversityNotificationsFromConventions(fromDbConventions) {
  if (!Array.isArray(fromDbConventions) || !fromDbConventions.length) return;
  sharedData.universityNotifications = sharedData.universityNotifications || [];
  fromDbConventions.forEach(function(conv) {
    if (!conv || !conv.id) return;
    const exists = sharedData.universityNotifications.some(function(n) {
      return Number(n.generatedConventionId) === Number(conv.id)
        || ((n.studentName || n.studentLabel || '') === (conv.etudiant || ''));
    });
    if (exists) return;
    sharedData.universityNotifications.push({
      id: 'conv-db-' + conv.id,
      studentName: conv.etudiant,
      studentLabel: conv.etudiant,
      company: conv.company,
      theme: conv.theme || '',
      encadrantEntreprise: conv.encadrant_entreprise || '—',
      faculte: conv.faculte || 'Faculté SHS',
      departement: conv.departement || '',
      conventionGenerated: true,
      generatedConventionId: conv.id,
      conventionReference: conv.reference || null,
      read: false,
    });
  });
}

async function syncUniversiteFromDb() {
  try {
    const data = await apiJson('/api/universite/overview');
    const fromDb = data.conventions || [];
    for (let i = conventions.length - 1; i >= 0; i--) {
      if (conventions[i].fromDb) conventions.splice(i, 1);
    }
    fromDb.forEach(function(c) {
      const idx = conventions.findIndex(function(x) { return x.id === c.id; });
      if (idx >= 0) conventions[idx] = c;
      else conventions.push(c);
    });
    state.universityStudentsFromDb = (data.students || []).map(function(s) {
      return Object.assign({}, s, { fromDb: true });
    });
    if (typeof showDemoAuthAccounts === 'function' && showDemoAuthAccounts()) {
      ensureUniversityNotificationsFromConventions(fromDb);
    } else if (typeof pruneUniversityNotificationsToScope === 'function') {
      pruneUniversityNotificationsToScope(fromDb);
    }
    await persistSharedData();
    return { changed: true, newDemandes: [] };
  } catch (e) {
    console.warn('[StageFlow] Sync université (base):', e.message);
    return { changed: false, newDemandes: [] };
  }
}

async function syncStudentStageReportFromDb() {
  const u = state.user;
  if (!u || !u.name) return;
  const conv = typeof getStudentConvention === 'function' ? getStudentConvention(u) : null;
  if (!conv || !conv.id) return;
  try {
    const data = await apiJson('/api/rapports/' + conv.id);
    if (data.report) state.stageReports[conv.id] = data.report;
    else delete state.stageReports[conv.id];
  } catch (e) {
    console.warn('[StageFlow] Rapport étudiant (base):', e.message);
  }
}

async function syncStudentStageAttestationFromDb() {
  const u = state.user;
  if (!u || !u.name) return;
  const conv = typeof getStudentConvention === 'function' ? getStudentConvention(u) : null;
  if (!conv || !conv.id) return;
  try {
    const data = await apiJson('/api/attestations/' + conv.id);
    if (data.attestation) state.stageAttestations[conv.id] = data.attestation;
    else delete state.stageAttestations[conv.id];
    if (data.template) state.stageAttestationTemplates = state.stageAttestationTemplates || {};
    state.stageAttestationTemplates[conv.id] = data.template;
  } catch (e) {
    console.warn('[StageFlow] Attestation étudiant (base):', e.message);
  }
}

async function syncEntrepriseRapportsFromDb() {
  const entId = state.user && state.user.entrepriseId;
  if (!entId) return;
  try {
    const data = await apiJson('/api/entreprise/' + entId + '/rapports');
    state.entrepriseRapports = data.rapports || [];
  } catch (e) {
    console.warn('[StageFlow] Rapports entreprise (base):', e.message);
  }
}

async function syncEntrepriseAttestationsFromDb() {
  const entId = state.user && state.user.entrepriseId;
  if (!entId) return;
  try {
    const data = await apiJson('/api/entreprise/' + entId + '/attestations');
    state.entrepriseAttestations = data.attestations || [];
  } catch (e) {
    console.warn('[StageFlow] Attestations entreprise (base):', e.message);
  }
}

async function syncEntrepriseStageDocsFromDb() {
  await syncEntrepriseRapportsFromDb();
  await syncEntrepriseAttestationsFromDb();
}

function studentStageIsLocked() {
  const u = (state.role === 'etudiant' && state.user) ? state.user : null;
  if (!u || !u.name) return false;
  return conventions.some(function(c) {
    return (c.etudiant || '') === u.name && c.signed_entreprise && c.signed_univ;
  });
}

function mergeDemandeFromApi(demandeId, apiDemande) {
  const d = demandes.find(function(x) { return x.id === demandeId; });
  if (d) Object.assign(d, apiDemande);
  else demandes.push(apiDemande);
}

function mergeConventionFromApi(apiConvention) {
  if (!apiConvention) return;
  const idx = conventions.findIndex(function(c) { return c.id === apiConvention.id; });
  if (idx >= 0) conventions[idx] = apiConvention;
  else conventions.push(apiConvention);
}

function normalizeStudentName(name) {
  return String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function studentNamesMatch(a, b) {
  const na = normalizeStudentName(a);
  const nb = normalizeStudentName(b);
  if (!na || !nb) return na === nb;
  if (na === nb) return true;
  const partsA = na.split(' ');
  const partsB = nb.split(' ');
  return partsA[0] === partsB[0] && partsA[partsA.length - 1] === partsB[partsB.length - 1];
}

function getAcceptedStudentDemande(u) {
  return getStudentDemandes(u).find(function(d) { return d.status === 'accepted'; });
}

function conventionBelongsToStudent(conv, u) {
  if (!conv || !u || !u.name) return false;
  if (studentNamesMatch(conv.etudiant, u.name)) return true;
  const accepted = getAcceptedStudentDemande(u);
  if (!accepted) return false;
  return conv.company === accepted.company
    || (accepted.entrepriseId && Number(conv.entrepriseId) === Number(accepted.entrepriseId));
}

function getStudentConvention(u) {
  if (!u || !u.name) return null;
  const mine = conventions.filter(function(c) { return conventionBelongsToStudent(c, u); });
  const fullySigned = mine.find(function(c) {
    return c.fromDb && c.signed_entreprise && c.signed_univ;
  });
  if (fullySigned) return fullySigned;
  const fromDb = mine.filter(function(c) { return c.fromDb; });
  if (fromDb.length) return fromDb.sort(function(a, b) { return b.id - a.id; })[0];
  const accepted = getAcceptedStudentDemande(u);
  if (accepted) {
    const localMatch = mine.sort(function(a, b) { return b.id - a.id; })[0];
    if (localMatch) return localMatch;
  }
  if (studentHasRealDemandes(u)) return null;
  return null;
}

function studentHasRealDemandes(u) {
  if (!u || !u.name) return false;
  return getStudentDemandes(u).length > 0;
}

function getStudentDemandes(u) {
  if (!u || !u.name) return [];
  const mine = demandes.filter(function(d) { return (d.studentName || '') === u.name; });
  if (state.role === 'etudiant' && state.user && state.user.name === u.name) {
    return mine.filter(function(d) { return d.fromDb; });
  }
  return mine;
}

function resolveStudentStageReport(conv) {
  if (!conv || conv.id == null) return null;
  const id = Number(conv.id);
  if (state.stageReports && state.stageReports[id]) return state.stageReports[id];
  if (state.stageReports && state.stageReports[conv.id]) return state.stageReports[conv.id];
  return Object.values(state.stageReports || {}).find(function(r) {
    return Number(r.conventionId) === id;
  }) || null;
}

function getStudentProgressInfo(u) {
  const myDem = getStudentDemandes(u);
  const conv = resolveStudentConv(u);
  const accepted = myDem.find(function(d) { return d.status === 'accepted'; });
  const pendingN = myDem.filter(function(d) { return d.status === 'pending'; }).length;
  const rejectedN = myDem.filter(function(d) { return d.status === 'rejected'; }).length;
  const sigCount = conv ? [conv.signed_entreprise, conv.signed_univ].filter(Boolean).length : 0;
  const report = resolveStudentStageReport(conv);
  const attestation = conv && conv.id ? state.stageAttestations[conv.id] : null;
  const dossierCloture = Boolean(conv && conv.status === 'archived');

  let pct = 0;
  if (dossierCloture) pct = attestation ? 100 : 95;
  else if (attestation) pct = 90;
  else if (report) pct = 80;
  else if (sigCount === 2) pct = 65;
  else if (sigCount === 1) pct = 50;
  else if (conv) pct = 40;
  else if (accepted) pct = 25;
  else if (myDem.length) pct = 10;

  let dossierTrend = 'Aucune candidature';
  if (dossierCloture) dossierTrend = attestation ? 'Dossier archivé (entreprise / université)' : 'Convention archivée — attestation à compléter';
  else if (attestation) dossierTrend = 'Attestation envoyée';
  else if (report) dossierTrend = 'Rapport déposé — attestation à compléter';
  else if (sigCount === 2) dossierTrend = 'Rapport de stage disponible — Suivi du dossier';
  else if (sigCount > 0) dossierTrend = 'Convention partiellement signée';
  else if (conv) dossierTrend = 'Convention créée — signatures en attente';
  else if (accepted) dossierTrend = 'Convention créée à l\'acceptation par ' + accepted.company;
  else if (pendingN) dossierTrend = pendingN + ' candidature' + (pendingN > 1 ? 's' : '') + ' en attente';
  else if (rejectedN && !myDem.some(function(d) { return d.status === 'pending' || d.status === 'accepted'; })) dossierTrend = 'Candidatures refusées';

  return {
    myDem: myDem,
    conv: conv,
    accepted: accepted,
    pendingN: pendingN,
    sigCount: sigCount,
    pct: pct,
    dossierTrend: dossierTrend,
    report: report,
    attestation: attestation,
  };
}

function getDossierTimelineDemandes(info) {
  if (info.accepted) {
    return info.myDem.filter(function(d) { return d.status === 'accepted'; });
  }
  return info.myDem.filter(function(d) { return d.status === 'pending'; });
}

function buildStudentTimelineHTML(u) {
  const info = getStudentProgressInfo(u);
  const timelineDem = getDossierTimelineDemandes(info);
  const fmt = typeof formatDashDate === 'function' ? formatDashDate : function(d) { return d || '—'; };
  const statusLabels = { pending: 'En attente', accepted: 'Acceptée', rejected: 'Refusée', cancelled: 'Annulée' };

  if (!timelineDem.length && !info.conv && !info.accepted) {
    return '<div class="empty-state" style="padding:24px"><div class="ico">📋</div><p class="text-sm">Aucune candidature pour le moment</p><button class="btn btn-cyan btn-sm mt12" onclick="navigateTo(\'search\')">🔍 Rechercher une entreprise</button></div>';
  }

  let html = '<div class="timeline">';
  html += '<div class="tl-item"><div class="tl-dot done"></div><div class="tl-date">Compte actif</div><div class="tl-title">Profil étudiant connecté</div></div>';

  timelineDem.slice().sort(function(a, b) {
    return String(a.date || '').localeCompare(String(b.date || ''));
  }).forEach(function(d) {
    const dot = d.status === 'pending' ? 'active' : (d.status === 'accepted' ? 'done' : (d.status === 'rejected' || d.status === 'cancelled' ? 'pending' : 'done'));
    html += '<div class="tl-item"><div class="tl-dot ' + dot + '"></div><div class="tl-date">' + fmt(d.date) + '</div><div class="tl-title">Candidature — ' + d.company + '</div><div class="tl-desc">' + d.theme + ' · ' + (statusLabels[d.status] || d.status) + '</div></div>';
  });

  if (info.accepted) {
    if (info.conv) {
      const ref = info.conv.reference || (info.conv.id ? 'SF-2026-0' + (info.conv.id + 46) : '—');
      html += '<div class="tl-item"><div class="tl-dot done"></div><div class="tl-date">' + fmt(info.conv.dateDebut || info.accepted.date) + '</div><div class="tl-title">Convention de stage</div><div class="tl-desc">' + ref + ' — ' + info.conv.company + '</div></div>';
      html += '<div class="tl-item"><div class="tl-dot ' + (info.sigCount === 2 ? 'done' : 'active') + '"></div><div class="tl-date">' + (info.sigCount === 2 ? 'Terminé' : 'En cours') + '</div><div class="tl-title">Signatures entreprise & doyenne</div><div class="tl-desc">' + info.sigCount + '/2 signatures' + (info.conv.signed_entreprise ? ' · Entreprise ✓' : ' · Entreprise en attente') + (info.conv.signed_univ ? ' · Doyenne ✓' : (info.conv.signed_entreprise ? ' · Doyenne en attente' : '')) + '</div></div>';
      if (info.sigCount === 2) {
        const reportDone = Boolean(info.report);
        const reportDate = reportDone && info.report.submittedAt
          ? fmt(info.report.submittedAt)
          : (reportDone ? 'Terminé' : 'Disponible');
        html += '<div class="tl-item"><div class="tl-dot ' + (reportDone ? 'done' : 'active') + '"></div><div class="tl-date">' + reportDate + '</div><div class="tl-title">Rapport de stage final</div><div class="tl-desc">' + (reportDone ? 'Transmis à ' + (info.report.entrepriseNom || info.conv.company) : 'Dépôt ouvert — <a href="#" onclick="navigateTo(\'dossier\');return false;" style="color:var(--cyan2);font-weight:600">Suivi du dossier</a>') + '</div></div>';
        html += '<div class="tl-item"><div class="tl-dot ' + (info.attestation ? 'done' : (info.report ? 'active' : 'pending')) + '"></div><div class="tl-date">' + (info.attestation ? 'Envoyée' : (info.report ? 'Disponible' : 'À venir')) + '</div><div class="tl-title">Attestation de stage</div><div class="tl-desc">' + (info.attestation ? 'Envoyée à ' + (info.attestation.entrepriseNom || info.conv.company) : (info.report ? 'Modèle pré-rempli — <a href="#" onclick="navigateTo(\'dossier\');return false;" style="color:var(--cyan2);font-weight:600">Suivi du dossier</a>' : 'Après le dépôt du rapport')) + '</div></div>';
      }
      if (info.conv.status === 'archived') {
        html += '<div class="tl-item"><div class="tl-dot done"></div><div class="tl-date">Terminé</div><div class="tl-title">Archivage université</div><div class="tl-desc">Dossier archivé par la doyenne</div></div>';
      } else if (info.sigCount === 2 && info.attestation) {
        html += '<div class="tl-item"><div class="tl-dot active"></div><div class="tl-date">En cours</div><div class="tl-title">Archivage université</div><div class="tl-desc">En attente de validation et archivage par la doyenne</div></div>';
      }
    } else {
      html += '<div class="tl-item"><div class="tl-dot active"></div><div class="tl-date">En cours</div><div class="tl-title">Convention de stage</div><div class="tl-desc">Créée automatiquement à l\'acceptation par ' + info.accepted.company + ' — chargement…</div></div>';
    }
  }

  html += '</div>';
  return html;
}

function buildStudentDashboardNotifs(u) {
  const info = getStudentProgressInfo(u);
  const notifs = [];
  info.myDem.filter(function(d) { return d.status === 'pending'; }).forEach(function(d) {
    notifs.push({ icon: '⏳', color: '#FFF3CD', text: 'Candidature en attente chez ' + d.company, time: formatDashDate(d.date), read: false });
  });
  info.myDem.filter(function(d) { return d.status === 'accepted'; }).forEach(function(d) {
    notifs.push({ icon: '✅', color: '#D1FAE5', text: 'Demande acceptée par ' + d.company, time: formatDashDate(d.date), read: false });
  });
  info.myDem.filter(function(d) { return d.status === 'rejected'; }).forEach(function(d) {
    notifs.push({ icon: '❌', color: '#FEE2E2', text: 'Demande refusée par ' + d.company, time: formatDashDate(d.date), read: true });
  });
  if (info.conv && info.sigCount < 2) {
    notifs.push({ icon: '✍️', color: '#EDE9FE', text: 'Convention ' + (info.conv.reference || '') + ' — ' + (2 - info.sigCount) + ' signature(s) en attente', time: 'En cours', read: false });
  }
  if (info.conv && info.sigCount === 2 && !info.report) {
    notifs.push({ icon: '📝', color: '#DBEAFE', text: 'Déposez votre rapport de stage pour ' + info.conv.company, time: 'Action requise', read: false });
  }
  if (!notifs.length) {
    notifs.push({ icon: '🔍', color: '#DBEAFE', text: 'Postulez à une entreprise inscrite pour démarrer votre dossier PFE', time: 'Maintenant', read: false });
  }
  return notifs.slice(0, 4);
}

function buildEntrepriseDashboardNotifs() {
  const notifs = [];
  getEntrepriseDemandes().filter(function(d) { return d.status === 'pending'; }).forEach(function(d) {
    notifs.push({
      icon: '📩',
      color: '#DBEAFE',
      text: 'Candidature de ' + (d.studentLabel || d.studentName || '—') + ' — ' + (d.theme || 'stage'),
      time: typeof formatDashDate === 'function' ? formatDashDate(d.date) : (d.date || 'Récent'),
      read: false,
    });
  });
  (state.entrepriseRapports || []).forEach(function(r) {
    const conv = conventions.find(function(c) { return Number(c.id) === Number(r.conventionId); });
    if (!conv || conv.status === 'archived') return;
    notifs.push({
      icon: '🗄️',
      color: '#E0E7FF',
      text: 'Rapport reçu pour ' + (r.studentName || conv.etudiant) + ' — attestation requise avant archivage du dossier',
      time: 'Archives conventions',
      read: false,
    });
  });
  return notifs.slice(0, 4);
}

function notifyNewEntrepriseDemandes(newDemandes) {
  if (!newDemandes || !newDemandes.length) return;
  newDemandes.forEach(function(d) {
    const label = d.studentLabel || d.studentName || 'Étudiant(e)';
    showToast('📩 Nouvelle candidature — ' + label + ' · ' + (d.theme || 'stage'));
  });
  if (state.role === 'entreprise') {
    if (typeof buildNotifList === 'function') buildNotifList();
    if (typeof buildSidebar === 'function') buildSidebar();
    if (typeof refreshCurrentView === 'function') refreshCurrentView();
  }
}

function sidebarBadgeFor(item) {
  if (state.role === 'etudiant') {
    const u = etu();
    if (item.id === 'demandes' && u) {
      const n = getStudentDemandes(u).filter(function(d) { return d.status === 'pending'; }).length;
      return n || null;
    }
  }
  if (state.role === 'entreprise') {
    if (item.id === 'ent-demandes') {
      const n = getEntrepriseDemandes().filter(function(d) { return d.status === 'pending'; }).length;
      return n || null;
    }
  }
  return item.badge || null;
}

function resolveStudentConv(u) {
  if (typeof getStudentConvention === 'function') {
    const c = getStudentConvention(u);
    if (c) return c;
  }
  return null;
}

function formatDashDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(String(iso).slice(0, 10) + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  } catch (e) { return iso; }
}

async function loadConventionFromDb(conventionId) {
  if (!conventionId) return null;
  try {
    const data = await apiJson('/api/conventions/' + conventionId);
    if (data.convention) {
      mergeConventionFromApi(data.convention);
      return data.convention;
    }
  } catch (e) {
    console.warn('[StageFlow] Convention (base):', e.message);
  }
  return conventions.find(function(c) { return c.id === conventionId; }) || null;
}

async function enterEntrepriseApp(account) {
  state.role = 'entreprise';
  state.user = account;
  state.user._role = 'entreprise';
  closeOverlay('companyLoginModal');
  hideLanding();
  const app = document.getElementById('app');
  app.style.display = 'flex'; app.style.flexDirection = 'column';
  document.getElementById('userNameDisplay').textContent = flowUserDisplayName(state.user);
  document.getElementById('userRoleDisplay').textContent = 'Entreprise';
  document.getElementById('avatarDisplay').textContent = state.user.avatar || (state.user.company||state.user.name).slice(0,2).toUpperCase();
  await syncEntrepriseDataFromDb(account);
  buildSidebar(); buildNotifList(); navigateTo(getDefaultPage());
  startSharedSync();
}

function etuOrEmpty() {
  const u = etu();
  return u || { name: 'Étudiant', specialty: '—', university: '—', groupType: 'solo', groupMembers: [] };
}

// Retourne le compte étudiant connecté (inscription / connexion réelle uniquement)
function etu(){ return (state.role==='etudiant' && state.user) ? state.user : null; }
function ent(){ return (state.role==='entreprise' && state.user) ? state.user : users.entreprise; }
function specialiteToTag(secteur){ return secteur ? secteur.split(/[\/,]/)[0].trim() : 'Stage'; }

// ══════════════════════════════════
// I18N — Traductions FR / AR
// ══════════════════════════════════
const i18n = {
  fr: {
    // Landing
    nav_login:'Connexion', nav_about:'À propos',
    hero_badge:'🇩🇿 Plateforme 100% algérienne',
    hero_title1:'La nouvelle ère', hero_title2:'de la gestion', hero_title3:'de stages',
    hero_desc:"StageFlow prend le processus que vous connaissez et lui trace le chemin le plus court — simple, rapide, sans détour.",
    hero_cta_start:'Commencer', hero_cta_company:'Espace Entreprise', hero_cta_univ:'Espace Université',
    role_select_label:'SE CONNECTER EN TANT QUE',
    role_student:'Étudiant', role_student_desc:'Recherchez et postulez',
    role_company:'Entreprise', role_company_desc:'Gérez vos demandes de stage PFE',
    role_univ:'Université', role_univ_desc:'Validez, archivez, suivez les conventions',
    stat_students:'ÉTUDIANTS INSCRITS', stat_companies:'ENTREPRISES PARTENAIRES', stat_univs:'COMPTES UNIVERSITAIRES', stat_delay:'CONVENTIONS FINALISÉES', stat_paper:'PAPIER REQUIS',
    about_title:'À propos — StageFlow',
    about_text1:"StageFlow est une plateforme algérienne pensée pour moderniser et centraliser la gestion des stages PFE.",
    about_text2:"Nous croyons qu'un processus administratif ne devrait jamais freiner un étudiant dans son parcours, ni ralentir une entreprise dans sa croissance, ni surcharger une université dans sa mission.",
    about_text3:"C'est pourquoi nous avons conçu un environnement unique où chaque acteur trouve sa place — simple à utiliser, rapide à adopter, fiable dans le temps.",
    about_text4:"Zéro papier. Zéro friction. 100% algérien.",
    close:'Fermer', logout:'Déconnexion',

    // Auth université
    auth_login_tab:'Connexion', auth_register_tab:'Créer un compte',
    auth_title:'Espace Université',
    auth_subtitle:'Université, facultés et départements — chacun avec son propre espace et ses propres dossiers',
    auth_back:"← Retour à l'accueil",
    auth_login_sub:'Connectez-vous avec le compte de votre établissement, faculté ou département.',
    auth_email:'Email institutionnel', auth_password:'Mot de passe', auth_password_confirm:'Confirmer le mot de passe',
    auth_login_btn:'Se connecter', auth_demo_accounts:'Comptes de démonstration :',
    auth_register_sub:'Inscrivez votre établissement, faculté ou département sur StageFlow.',
    auth_account_type:'Type de compte',
    auth_type_univ:'Université (administration centrale)', auth_type_fac:'Faculté', auth_type_dept:'Département',
    auth_parent_univ:'Université de rattachement', auth_parent_fac:'Faculté de rattachement',
    auth_no_parent:"Aucun établissement disponible — créez d'abord une université",
    auth_resp_name:'Nom du responsable', auth_resp_title:'Fonction',
    auth_org_univ:"Nom de l'université", auth_org_fac:'Nom de la faculté', auth_org_dept:'Nom du département',
    auth_org_univ_ph:'Ex: Université Abderrahmane Mira — Béjaïa', auth_org_fac_ph:'Ex: Faculté des Sciences Économiques', auth_org_dept_ph:'Ex: Département Informatique',
    auth_security_note:"Chaque compte (université, faculté ou département) dispose de son propre espace : ses étudiants, demandes, conventions et archives restent séparés et visibles uniquement par ce compte — sauf pour l'université qui supervise l'ensemble.",
    auth_create_btn:'Créer le compte',

    // Top bar
    sync_label:'Synchronisé',

    // Sidebar — étudiant
    nav_dashboard:'Tableau de bord', nav_search:'Recherche entreprise', nav_demandes:'Mes demandes',
    nav_convention:'Ma convention', nav_dossier:'Suivi du dossier', nav_profil:'Mon profil',
    // Sidebar — entreprise
    nav_ent_dashboard:'Tableau de bord', nav_ent_demandes:'Demandes reçues', nav_ent_conventions:'Conventions',
    nav_ent_stagiaires:'Stagiaires actifs', nav_ent_archives:'Archives conventions', nav_ent_profil:'Profil entreprise',
    // Sidebar — université
    nav_univ_dashboard:'Tableau de bord', nav_univ_conventions:'Conventions', nav_univ_etudiants:'Étudiants',
    nav_univ_entreprises:'Entreprises', nav_univ_stats:'Statistiques', nav_univ_archives:'Archives',
    nav_univ_comptes:'Comptes & structure', nav_univ_paiement:'Abonnement & Paiement',
    nav_section_title:'Navigation', sidebar_scope_title:'Espace connecté', scope_global:'Vue globale — toutes facultés',

    // Common buttons / labels
    btn_save:'Enregistrer', btn_cancel:'Annuler', btn_close:'Fermer', btn_view:'Voir', btn_download:'⬇ Télécharger',
    btn_sign:'✍️ Signer électroniquement', btn_already_signed:'✅ Déjà signé', btn_consult:'Consulter',
    status_pending:'En attente', status_accepted:'Accepté', status_rejected:'Refusé', status_cancelled:'Annulée',
    status_active:'Actif', status_signed:'Signé', status_archived:'Archivé',

    // Lang toggle
    lang_btn:'AR',
  },
  ar: {
    nav_login:'تسجيل الدخول', nav_about:'حول المنصة',
    hero_badge:'🇩🇿 منصة جزائرية 100%',
    hero_title1:'العصر الجديد', hero_title2:'لإدارة', hero_title3:'التربصات',
    hero_desc:'StageFlow : بسّط مسار تربصك.',
    hero_cta_start:'ابدأ الآن', hero_cta_company:'فضاء المؤسسة', hero_cta_univ:'فضاء الجامعة',
    role_select_label:'تسجيل الدخول باعتباري',
    role_student:'طالب', role_student_desc:'ابحث وتقدّم',
    role_company:'مؤسسة', role_company_desc:'إدارة طلبات التربص',
    role_univ:'جامعة', role_univ_desc:'تحقق وأرشف وتابع الاتفاقيات',
    stat_students:'طالب مسجل', stat_companies:'مؤسسة شريكة', stat_univs:'حساب جامعي', stat_delay:'اتفاقيات منجزة', stat_paper:'ورق مطلوب',
    about_title:'حول المنصة — StageFlow',
    about_text1:'StageFlow منصة جزائرية أُعدّت لتحديث وتمركز إدارة تربصات نهاية الدراسة.',
    about_text2:'نؤمن أن الإجراءات الإدارية لا ينبغي أن تعيق مسار الطالب، ولا تبطئ نمو المؤسسة، ولا تثقل مهمة الجامعة.',
    about_text3:'لهذا صمّمنا بيئة واحدة يجد فيها كل فاعل مكانه — سهلة الاستخدام، سريعة التبنّي، موثوقة على المدى.',
    about_text4:'صفر ورق. صفر عوائق. 100% جزائري.',
    close:'إغلاق', logout:'تسجيل الخروج',

    auth_login_tab:'تسجيل الدخول', auth_register_tab:'إنشاء حساب',
    auth_title:'فضاء الجامعة',
    auth_subtitle:'الجامعة والكليات والأقسام — لكل منها فضاؤه الخاص وملفاته الخاصة',
    auth_back:'← رجوع إلى الصفحة الرئيسية',
    auth_login_sub:'سجّل الدخول بحساب مؤسستك أو كليتك أو قسمك.',
    auth_email:'البريد الإلكتروني المؤسسي', auth_password:'كلمة المرور', auth_password_confirm:'تأكيد كلمة المرور',
    auth_login_btn:'تسجيل الدخول', auth_demo_accounts:'حسابات للتجربة:',
    auth_register_sub:'سجّل مؤسستك أو كليتك أو قسمك على StageFlow.',
    auth_account_type:'نوع الحساب',
    auth_type_univ:'جامعة (الإدارة المركزية)', auth_type_fac:'كلية', auth_type_dept:'قسم',
    auth_parent_univ:'الجامعة التابع لها', auth_parent_fac:'الكلية التابع لها',
    auth_no_parent:'لا توجد مؤسسة متاحة — قم أولاً بإنشاء جامعة',
    auth_resp_name:'اسم المسؤول', auth_resp_title:'الوظيفة',
    auth_org_univ:'اسم الجامعة', auth_org_fac:'اسم الكلية', auth_org_dept:'اسم القسم',
    auth_org_univ_ph:'مثال: جامعة عبد الرحمن ميرة — بجاية', auth_org_fac_ph:'مثال: كلية العلوم الاقتصادية', auth_org_dept_ph:'مثال: قسم المعلوماتية',
    auth_security_note:'كل حساب (جامعة، كلية أو قسم) يملك فضاءه الخاص: طلابه، طلباته، اتفاقياته وأرشيفه تبقى منفصلة ومرئية فقط لهذا الحساب — باستثناء الجامعة التي تشرف على الجميع.',
    auth_create_btn:'إنشاء الحساب',

    sync_label:'متزامن',

    nav_dashboard:'لوحة التحكم', nav_search:'البحث عن مؤسسة', nav_demandes:'طلباتي',
    nav_convention:'اتفاقيتي', nav_dossier:'متابعة الملف', nav_profil:'ملفي الشخصي',
    nav_ent_dashboard:'لوحة التحكم', nav_ent_demandes:'الطلبات الواردة', nav_ent_conventions:'الاتفاقيات',
    nav_ent_stagiaires:'المتربصون النشطون', nav_ent_archives:'أرشيف الاتفاقيات', nav_ent_profil:'ملف المؤسسة',
    nav_univ_dashboard:'لوحة التحكم', nav_univ_conventions:'الاتفاقيات', nav_univ_etudiants:'الطلبة',
    nav_univ_entreprises:'المؤسسات', nav_univ_stats:'الإحصائيات', nav_univ_archives:'الأرشيف',
    nav_univ_comptes:'الحسابات والهيكلة', nav_univ_paiement:'الاشتراك والدفع',
    nav_section_title:'التنقل', sidebar_scope_title:'الحساب المتصل', scope_global:'رؤية شاملة — جميع الكليات',

    btn_save:'حفظ', btn_cancel:'إلغاء', btn_close:'إغلاق', btn_view:'عرض', btn_download:'⬇ تحميل',
    btn_sign:'✍️ التوقيع الإلكتروني', btn_already_signed:'✅ تم التوقيع', btn_consult:'استشارة',
    status_pending:'قيد الانتظار', status_accepted:'مقبول', status_rejected:'مرفوض', status_cancelled:'ملغاة',
    status_active:'نشط', status_signed:'موقّع', status_archived:'مؤرشف',

    lang_btn:'FR',
  }
};

function t(key){
  return (i18n[state.lang] && i18n[state.lang][key]) || i18n.fr[key] || key;
}

function setLang(lang){
  state.lang = lang;
  document.documentElement.lang = lang;
  document.documentElement.dir = lang==='ar' ? 'rtl' : 'ltr';
  savePref('lang', lang);
  // Re-render landing / auth screen / app depending on what's visible
  renderLandingTexts();
  if(document.getElementById('univAuthScreen').style.display !== 'none'){
    renderUnivAuth();
  }
  if(state.role){
    buildSidebar();
    if(state.currentPage) navigateTo(state.currentPage);
  }
  const btn = document.getElementById('langToggleBtn');
  if(btn) btn.textContent = t('lang_btn');
  const btnApp = document.getElementById('langToggleBtnApp');
  if(btnApp) btnApp.textContent = t('lang_btn');
  const logoutBtn = document.getElementById('i18n-logout-btn');
  if(logoutBtn) logoutBtn.textContent = t('logout');
}

function toggleLang(){
  setLang(state.lang==='fr' ? 'ar' : 'fr');
}

// Applique les traductions sur la page d'accueil (landing)
function renderLandingTexts(){
  const map = {
    'i18n-nav-login':'nav_login', 'i18n-nav-about':'nav_about',
    'i18n-hero-badge':'hero_badge', 'i18n-hero-title1':'hero_title1', 'i18n-hero-title2':'hero_title2', 'i18n-hero-title3':'hero_title3',
    'i18n-hero-desc':'hero_desc',
    'i18n-role-label':'role_select_label',
    'i18n-role-student':'role_student', 'i18n-role-student-desc':'role_student_desc',
    'i18n-role-company':'role_company', 'i18n-role-company-desc':'role_company_desc',
    'i18n-role-univ':'role_univ', 'i18n-role-univ-desc':'role_univ_desc',
    'i18n-stat-students':'stat_students', 'i18n-stat-companies':'stat_companies', 'i18n-stat-univs':'stat_univs', 'i18n-stat-delay':'stat_delay', 'i18n-stat-paper':'stat_paper',
    'i18n-about-title':'about_title', 'i18n-about-text1':'about_text1', 'i18n-about-text2':'about_text2', 'i18n-about-text3':'about_text3', 'i18n-about-text4':'about_text4', 'i18n-about-close':'close',
    'i18n-auth-back':'auth_back', 'i18n-auth-title':'auth_title', 'i18n-auth-subtitle':'auth_subtitle'
  };
  Object.entries(map).forEach(([id,key])=>{
    const el = document.getElementById(id);
    if(el) el.textContent = t(key);
  });
  renderLandingStats();
}

// Calcule et affiche les statistiques réelles depuis l'API PostgreSQL
async function renderLandingStats(){
  const setNum = function(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  const fmt = function(n) { return Number(n || 0).toLocaleString('fr-FR'); };

  try {
    const data = await apiJson('/api/stats/public');
    setNum('stat-num-students', fmt(data.students));
    setNum('stat-num-companies', fmt(data.companies));
    setNum('stat-num-univs', fmt(data.universityAccounts));
    setNum('stat-num-delay', fmt(data.conventionsFinalized));
    setNum('stat-num-paper', String(data.paperRequired != null ? data.paperRequired : 0));
    return;
  } catch (e) {
    console.warn('[StageFlow] Stats API:', e.message);
  }

  const totalStudents = Object.keys(registeredAccounts.etudiant).length;
  const totalCompanies = typeof getRegisteredCompanies === 'function'
    ? getRegisteredCompanies().length
    : companies.filter(function(c) { return c.fromDb; }).length;
  const totalUnivAccounts = typeof universityAccounts !== 'undefined' ? universityAccounts.length : 0;
  const fromDbConv = conventions.filter(function(c) { return c.fromDb; });
  const doneConv = fromDbConv.filter(function(c) {
    return c.status === 'signed' || c.status === 'archived'
      || (c.signed_entreprise && c.signed_univ);
  }).length;

  setNum('stat-num-students', fmt(totalStudents));
  setNum('stat-num-companies', fmt(totalCompanies));
  setNum('stat-num-univs', fmt(totalUnivAccounts));
  setNum('stat-num-delay', fmt(doneConv));
  setNum('stat-num-paper', '0');
}

