// ──────────────────────────────────
// MODAL D'INSCRIPTION
// ──────────────────────────────────
let currentRegTab = 'entreprise';
let regEntLogoDataUrl = '';

function clearEntrepriseRegLogo() {
  regEntLogoDataUrl = '';
  const input = document.getElementById('reg_ent_logo_file');
  if (input) input.value = '';
  updateEntrepriseRegLogoPreview();
}

function onEntrepriseRegLogoChange(input) {
  const file = input && input.files && input.files[0];
  if (!file) return;
  if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
    showToast('⚠️ Format accepté : PNG, JPEG ou WebP');
    input.value = '';
    return;
  }
  if (file.size > 512 * 1024) {
    showToast('⚠️ Logo trop volumineux (max 512 Ko)');
    input.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = function() {
    regEntLogoDataUrl = String(reader.result || '');
    updateEntrepriseRegLogoPreview();
  };
  reader.readAsDataURL(file);
}

function updateEntrepriseRegLogoPreview() {
  const wrap = document.getElementById('reg_ent_logo_preview');
  const img = document.getElementById('reg_ent_logo_img');
  const placeholder = document.getElementById('reg_ent_logo_placeholder');
  if (!wrap) return;
  if (regEntLogoDataUrl) {
    wrap.style.display = 'flex';
    if (img) img.src = regEntLogoDataUrl;
    if (placeholder) placeholder.style.display = 'none';
  } else {
    wrap.style.display = 'none';
    if (img) img.removeAttribute('src');
    if (placeholder) placeholder.style.display = 'block';
  }
}

let STUDENT_REGISTER_UNIVERSITIES = typeof getUniversitiesForStudentRegistration === 'function'
  ? getUniversitiesForStudentRegistration()
  : [
  {
    name: 'Université Abderrahmane Mira — Béjaïa',
    logoUrl: 'assets/logos/universite-bejaia.png',
    faculties: [
      'Faculté de Technologie',
      'Faculté des Sciences Exactes',
      'Faculté des Sciences de la Nature et de la Vie',
      'Faculté des Lettres et des Langues',
      'Faculté de Droit et des Sciences Politiques',
      'Faculté de Médecine',
      'Faculté des Sciences Économiques, Commerciales et des Sciences de Gestion',
      'Faculté des Sciences Humaines et Sociales',
      'Faculté SHS',
      'Faculté de Droit',
    ],
  },
];

const BEJAIA_UNIVERSITY_NAME = 'Université Abderrahmane Mira — Béjaïa';

function normalizeUniNameKey(name) {
  return String(name || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function mergeStudentRegisterUniversities(apiList, accountList) {
  const byKey = {};
  function addUni(u) {
    const name = String(u.name || '').trim();
    if (!name) return;
    const key = normalizeUniNameKey(name);
    if (!byKey[key]) {
      byKey[key] = {
        id: u.id || name,
        name,
        logoUrl: u.logoUrl || '',
        registrationHint: u.registrationHint || '',
        faculties: [],
      };
    } else if (!byKey[key].logoUrl && u.logoUrl) {
      byKey[key].logoUrl = u.logoUrl;
    }
    (u.faculties || []).forEach(function(f) {
      f = String(f || '').trim();
      if (!f) return;
      const exists = byKey[key].faculties.some(function(x) { return normalizeUniNameKey(x) === normalizeUniNameKey(f); });
      if (!exists) byKey[key].faculties.push(f);
    });
  }
  (apiList || []).forEach(addUni);
  (accountList || []).forEach(addUni);
  const all = Object.values(byKey);
  const bejaiaKey = normalizeUniNameKey(BEJAIA_UNIVERSITY_NAME);
  const ordered = [];
  const bejaia = all.find(function(u) { return normalizeUniNameKey(u.name) === bejaiaKey; });
  if (bejaia) ordered.push(bejaia);
  all.filter(function(u) { return normalizeUniNameKey(u.name) !== bejaiaKey; })
    .sort(function(a, b) { return a.name.localeCompare(b.name, 'fr'); })
    .forEach(function(u) { ordered.push(u); });
  return ordered.length ? ordered : STUDENT_REGISTER_UNIVERSITIES;
}

async function loadStudentRegisterUniversities() {
  const catalog = typeof getUniversitiesForStudentRegistration === 'function'
    ? getUniversitiesForStudentRegistration()
    : [];
  let apiList = [];
  try {
    const data = await apiJson('/api/auth/etudiant/universities');
    apiList = data.universities || [];
  } catch (e) {
    console.warn('[StageFlow] Liste universités (API):', e.message);
  }
  const accountList = typeof buildStudentUniversitiesFromAccounts === 'function'
    ? buildStudentUniversitiesFromAccounts()
    : [];
  STUDENT_REGISTER_UNIVERSITIES = mergeStudentRegisterUniversities(
    mergeStudentRegisterUniversities(apiList, catalog),
    accountList
  );
}

function refreshStudentUniversitySelect() {
  const uniSel = document.getElementById('reg_stu_university');
  if (!uniSel) return;
  const prev = uniSel.value;
  uniSel.innerHTML = studentRegUniversityOptionsHtml();
  if (prev && STUDENT_REGISTER_UNIVERSITIES.some(function(u) { return u.name === prev; })) {
    uniSel.value = prev;
    onStudentRegUniversityChange();
  }
}

function studentRegUniversityOptionsHtml() {
  return ['<option value="">— Choisir votre université —</option>']
    .concat(STUDENT_REGISTER_UNIVERSITIES.map(function(u) {
      return '<option value="' + escapeHtmlAttr(u.name) + '">' + escapeHtmlAttr(u.name) + '</option>';
    }))
    .join('');
}

function entrepriseSecteurOptionsHtml() {
  const catalog = typeof entrepriseSecteursCatalog !== 'undefined' ? entrepriseSecteursCatalog : {};
  const domainOrder = (typeof domains !== 'undefined' ? domains : []).filter(function(d) { return d !== 'Tous les domaines'; });
  let html = '<option value="">— Choisir un secteur d\'activité —</option>';
  domainOrder.forEach(function(domain) {
    const secteurs = catalog[domain] || [];
    if (!secteurs.length) return;
    html += '<optgroup label="' + escapeHtmlAttr(domain) + '">';
    secteurs.forEach(function(secteur) {
      html += '<option value="' + escapeHtmlAttr(secteur) + '">' + escapeHtmlAttr(secteur) + '</option>';
    });
    html += '</optgroup>';
  });
  return html;
}

function onStudentRegUniversityChange() {
  const uniSel = document.getElementById('reg_stu_university');
  const facSel = document.getElementById('reg_stu_faculte');
  if (!uniSel || !facSel) return;
  const uniName = (uniSel.value || '').trim();
  const uni = STUDENT_REGISTER_UNIVERSITIES.find(function(u) { return u.name === uniName; });
  facSel.innerHTML = '<option value="">— Choisir votre faculté —</option>';
  if (!uni) {
    facSel.disabled = true;
    if (typeof updateStudentRegUniversityBranding === 'function') updateStudentRegUniversityBranding();
    return;
  }
  facSel.disabled = false;
  uni.faculties.forEach(function(f) {
    const opt = document.createElement('option');
    opt.value = f;
    opt.textContent = f;
    facSel.appendChild(opt);
  });
  if (typeof updateStudentRegUniversityBranding === 'function') updateStudentRegUniversityBranding();
}

function isValidStudentRegFaculty(universityName, faculteName) {
  const uniKey = normalizeUniNameKey(universityName);
  const uni = STUDENT_REGISTER_UNIVERSITIES.find(function(u) { return normalizeUniNameKey(u.name) === uniKey; });
  if (!uni) return false;
  const facKey = normalizeUniNameKey(faculteName);
  return uni.faculties.some(function(f) { return normalizeUniNameKey(f) === facKey; });
}

function openRegisterModal(){
  currentRegTab = 'entreprise';
  document.getElementById('registerModal').classList.add('open');
  renderRegForm('entreprise');
}

function switchRegTab(type, el){
  currentRegTab = type;
  document.querySelectorAll('#regModalTabs .tab').forEach(t=>t.classList.remove('active'));
  el.classList.add('active');
  renderRegForm(type);
}

function renderRegForm(type){
  regEntLogoDataUrl = '';
  const box = document.getElementById('regModalContent');
  box.innerHTML = `
      <div id="reg_db_status" style="display:none"></div>
      <div style="padding:4px 0 16px">
        <div style="background:var(--bg2);border-radius:var(--r2);padding:10px 14px;margin-bottom:14px;font-size:12px;font-weight:600;color:var(--text2)">📋 Identité légale</div>
        <div class="form-group"><label class="form-label">Raison sociale *</label><input id="reg_nom" class="form-input" placeholder="Ex: Cevital SPA"></div>
        <div class="form-row">
          <div class="form-group"><label class="form-label">NIF (N° Identification Fiscale) *</label><input id="reg_nif" class="form-input" inputmode="numeric" maxlength="20" placeholder="Ex: 000160000123456"></div>
          <div class="form-group"><label class="form-label">N° Registre de Commerce (RC) *</label><input id="reg_nrc" class="form-input" placeholder="Ex: 06/00-1234567B12"></div>
        </div>
        <div class="form-group"><label class="form-label">NIS (Identification Statistique — optionnel)</label><input id="reg_nis" class="form-input" placeholder="Ex: 12345678901234"></div>

        <div style="background:var(--bg2);border-radius:var(--r2);padding:10px 14px;margin:16px 0 14px;font-size:12px;font-weight:600;color:var(--text2)">🖼 Logo de l'entreprise</div>
        <div id="reg_ent_logo_zone" style="border:2px dashed var(--border);border-radius:var(--r2);padding:18px 16px;text-align:center;background:var(--bg2);margin-bottom:14px">
          <div id="reg_ent_logo_placeholder" class="text-xs text-muted" style="margin-bottom:10px">Espace réservé au logo (PNG recommandé)</div>
          <div id="reg_ent_logo_preview" style="display:none;flex-direction:column;align-items:center;gap:10px;margin-bottom:12px">
            <img id="reg_ent_logo_img" alt="Aperçu du logo" style="max-height:88px;max-width:240px;object-fit:contain;background:#fff;border-radius:8px;padding:6px">
            <button type="button" class="btn btn-ghost" style="font-size:12px" onclick="clearEntrepriseRegLogo()">Retirer l'image</button>
          </div>
          <label class="btn btn-ghost" style="cursor:pointer;margin:0;display:inline-flex;align-items:center;gap:6px">
            📎 Ajouter une image PNG
            <input id="reg_ent_logo_file" type="file" accept="image/png,image/jpeg,image/webp" style="display:none" onchange="onEntrepriseRegLogoChange(this)">
          </label>
          <p class="text-xs text-muted" style="margin-top:10px;margin-bottom:0">PNG de préférence · JPEG ou WebP acceptés · max 512 Ko · visible par les étudiants</p>
        </div>

        <div style="background:var(--bg2);border-radius:var(--r2);padding:10px 14px;margin:16px 0 14px;font-size:12px;font-weight:600;color:var(--text2)">📍 Coordonnées</div>
        <div class="form-row">
          <div class="form-group"><label class="form-label">Wilaya *</label>
            <select id="reg_wilaya" class="form-select">
              <option>Béjaïa</option><option>Alger</option><option>Blida</option><option>Sétif</option>
              <option>Oran</option><option>Constantine</option><option>Tizi Ouzou</option><option>Annaba</option>
              <option>Mostaganem</option><option>Tlemcen</option><option>Batna</option><option>Skikda</option>
            </select>
          </div>
          <div class="form-group"><label class="form-label">Téléphone *</label><input id="reg_phone" class="form-input" placeholder="Ex: 034 81 00 00"></div>
        </div>
        <div class="form-group"><label class="form-label">Adresse du siège *</label><input id="reg_adresse" class="form-input" placeholder="Ex: Zone industrielle, 06000 Béjaïa"></div>

        <div style="background:var(--bg2);border-radius:var(--r2);padding:10px 14px;margin:16px 0 14px;font-size:12px;font-weight:600;color:var(--text2)">🏭 Activité & contact RH</div>
        <div class="form-row">
          <div class="form-group"><label class="form-label">Secteur d'activité *</label>
            <select id="reg_secteur" class="form-select">${entrepriseSecteurOptionsHtml()}</select>
          </div>
          <div class="form-group"><label class="form-label">Email RH (contact stages) *</label><input id="reg_email" class="form-input" type="email" placeholder="Ex: stages@cevital.com"></div>
        </div>

        <div style="background:var(--bg2);border-radius:var(--r2);padding:10px 14px;margin:16px 0 14px;font-size:12px;font-weight:600;color:var(--text2)">🔐 Compte de connexion</div>
        <div class="form-row">
          <div class="form-group"><label class="form-label">Mot de passe *</label><input id="reg_pw" type="password" class="form-input" placeholder="Min. 6 caractères"></div>
          <div class="form-group"><label class="form-label">Confirmer *</label><input id="reg_pw2" type="password" class="form-input" placeholder="••••••••"></div>
        </div>
        <p class="text-xs text-muted" style="margin-top:8px">Identifiant généré automatiquement à partir de la raison sociale (ex: CEVITALSPA).</p>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">
          <button class="btn btn-ghost" onclick="closeOverlay('registerModal')">Annuler</button>
          <button class="btn btn-cyan" onclick="submitRegister('entreprise')">✨ Créer le compte entreprise</button>
        </div>
      </div>`;
  updateEntrepriseRegLogoPreview();
  setTimeout(function () { refreshDatabaseStatusBanner('reg_db_status'); }, 0);
}

function toggleBinomeFields(checked){
  const el = document.getElementById('reg_binome_fields');
  if (el) el.style.display = checked ? 'block' : 'none';
}

function renderStudentRegisterForm(){
  const box = document.getElementById('studentLoginModalContent');
  if (!box) return;
  const initialOptions = studentRegUniversityOptionsHtml();
  box.innerHTML = `
    <div id="reg_stu_db_status" style="display:none"></div>
    <p class="auth-sub">Créez votre compte étudiant pour postuler et suivre votre convention PFE.</p>

    <div style="background:var(--bg2);border-radius:var(--r2);padding:10px 14px;margin-bottom:14px;font-size:12px;font-weight:600;color:var(--text2)">👤 Identité</div>
    <div class="form-group"><label class="form-label">Nom complet *</label><input id="reg_stu_name" class="form-input" placeholder="Ex: Benali Amira"></div>
    <div class="form-row">
      <div class="form-group"><label class="form-label">N° matricule *</label><input id="reg_stu_matricule" class="form-input" type="text" inputmode="numeric" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Ex: 202433012345"></div>
      <div class="form-group"><label class="form-label">Email universitaire *</label><input id="reg_stu_email" class="form-input" type="email" placeholder="Ex: a.benali@univ-bejaia.dz"></div>
    </div>

    <div style="background:var(--bg2);border-radius:var(--r2);padding:10px 14px;margin:16px 0 14px;font-size:12px;font-weight:600;color:var(--text2)">🎓 Parcours académique</div>
    <div id="reg_stu_university_branding" style="display:none;margin-bottom:14px"></div>
    <div class="form-group"><label class="form-label">Université *</label>
      <select id="reg_stu_university" class="form-select" onchange="onStudentRegUniversityChange()">${initialOptions}</select>
    </div>
    <div class="form-group"><label class="form-label">Faculté *</label>
      <select id="reg_stu_faculte" class="form-select" disabled><option value="">— Choisir d'abord votre université —</option></select>
    </div>
    <div class="form-row">
      <div class="form-group"><label class="form-label">Spécialité *</label><input id="reg_stu_specialty" class="form-input" placeholder="Ex: Master 2 — Communication"></div>
      <div class="form-group"><label class="form-label">Promotion</label><input id="reg_stu_promo" class="form-input" placeholder="Ex: 2025-2026"></div>
    </div>
    <div class="form-group"><label class="form-label">Département</label><input id="reg_stu_departement" class="form-input" placeholder="Ex: Sciences de la Communication"></div>
    <div class="form-group"><label class="form-label">Encadrant universitaire *</label><input id="reg_stu_encadrant" class="form-input" placeholder="Ex: Dr. Hider Fouzia — Département SIC"></div>
    <div class="form-group"><label class="form-label">Thème PFE (optionnel)</label><input id="reg_stu_theme" class="form-input" placeholder="Ex: Usage de l'IA en communication"></div>

    <div style="background:var(--bg2);border-radius:var(--r2);padding:10px 14px;margin:16px 0 14px;font-size:12px;font-weight:600;color:var(--text2)">👥 Modalité du PFE</div>
    <div class="form-group">
      <label class="form-label">Type de projet *</label>
      <select id="reg_stu_group_type" class="form-select" onchange="toggleStudentGroupFields(this.value)">
        <option value="solo">Seul(e) — PFE individuel</option>
        <option value="binome">Binôme — 2 étudiants</option>
        <option value="quadrinome">Quadrinôme — 4 étudiants</option>
      </select>
    </div>
    <div id="reg_stu_group_fields" style="display:none">
      <p class="text-xs text-muted mb12" id="reg_stu_group_hint">Renseignez votre(vos) coéquipier(s). Vous partagerez le même thème, la même entreprise et la même convention.</p>
      <div id="reg_stu_members"></div>
    </div>

    <div style="background:var(--bg2);border-radius:var(--r2);padding:10px 14px;margin:16px 0 14px;font-size:12px;font-weight:600;color:var(--text2)">🔐 Compte de connexion</div>
    <div class="form-row">
      <div class="form-group"><label class="form-label">Mot de passe *</label><input id="reg_stu_pw" type="password" class="form-input" placeholder="Min. 6 caractères"></div>
      <div class="form-group"><label class="form-label">Confirmer *</label><input id="reg_stu_pw2" type="password" class="form-input" placeholder="••••••••"></div>
    </div>

    <button class="btn btn-cyan w-full" onclick="submitRegisterEtudiant()">✨ Créer mon compte étudiant</button>
    <p class="text-sm text-muted" style="margin-top:14px;text-align:center">
      Déjà inscrit(e) ?
      <a href="#" onclick="openStudentLoginModal();return false;" style="color:var(--cyan2);font-weight:600">Se connecter</a>
    </p>`;
  toggleStudentGroupFields('solo');
  if (typeof updateStudentRegUniversityBranding === 'function') updateStudentRegUniversityBranding();
  loadStudentRegisterUniversities().then(function() {
    refreshStudentUniversitySelect();
    if (typeof updateStudentRegUniversityBranding === 'function') updateStudentRegUniversityBranding();
  });
  setTimeout(function() {
    if (typeof refreshDatabaseStatusBanner === 'function') refreshDatabaseStatusBanner('reg_stu_db_status');
  }, 0);
}

function toggleStudentGroupFields(groupType){
  const wrap = document.getElementById('reg_stu_group_fields');
  const membersBox = document.getElementById('reg_stu_members');
  const hint = document.getElementById('reg_stu_group_hint');
  if (!wrap || !membersBox) return;

  const count = groupType === 'binome' ? 1 : groupType === 'quadrinome' ? 3 : 0;
  wrap.style.display = count ? 'block' : 'none';
  if (hint) {
    hint.textContent = groupType === 'binome'
      ? 'Renseignez votre coéquipier. Vous partagerez le même thème, la même entreprise et la même convention.'
      : 'Renseignez vos 3 coéquipiers. Vous partagerez le même thème, la même entreprise et la même convention.';
  }

  membersBox.innerHTML = Array.from({ length: count }, (_, i) => `
    <div style="border:1px solid var(--border);border-radius:var(--r2);padding:12px;margin-bottom:10px">
      <div class="text-xs text-muted mb8" style="font-weight:600">Coéquipier ${i + 1}</div>
      <div class="form-row">
        <div class="form-group"><label class="form-label">Nom complet *</label><input id="reg_stu_member_name_${i}" class="form-input" placeholder="Nom et prénom"></div>
        <div class="form-group"><label class="form-label">Email universitaire</label><input id="reg_stu_member_email_${i}" class="form-input" type="email" placeholder="email@univ-bejaia.dz"></div>
      </div>
      <div class="form-group"><label class="form-label">Matricule</label><input id="reg_stu_member_matricule_${i}" class="form-input" placeholder="N° matricule"></div>
    </div>
  `).join('');
}

function collectStudentGroupMembers(groupType){
  const count = groupType === 'binome' ? 1 : groupType === 'quadrinome' ? 3 : 0;
  const members = [];
  for (let i = 0; i < count; i++) {
    members.push({
      name: (document.getElementById(`reg_stu_member_name_${i}`)?.value || '').trim(),
      email: (document.getElementById(`reg_stu_member_email_${i}`)?.value || '').trim(),
      matricule: (document.getElementById(`reg_stu_member_matricule_${i}`)?.value || '').trim(),
    });
  }
  return members;
}

function openStudentRegisterModal(){
  setStudentAuthModalSize('register');
  document.getElementById('studentLoginModal').classList.add('open');
  const title = document.querySelector('#studentLoginModal .modal-title');
  if (title) title.textContent = '🎓 Inscription Étudiant';
  renderStudentRegisterForm();
}

function submitRegister(type){
  if (type === 'etudiant') return submitRegisterEtudiant();
  return submitRegisterEntreprise();
}

async function submitRegisterEtudiant(){
  const name = (document.getElementById('reg_stu_name')?.value || '').trim();
  const matricule = typeof normalizeStudentMatricule === 'function'
    ? normalizeStudentMatricule(document.getElementById('reg_stu_matricule')?.value)
    : (document.getElementById('reg_stu_matricule')?.value || '').trim();
  const email = (document.getElementById('reg_stu_email')?.value || '').trim().toLowerCase();
  const specialty = (document.getElementById('reg_stu_specialty')?.value || '').trim();
  const promo = (document.getElementById('reg_stu_promo')?.value || '').trim();
  const faculte = (document.getElementById('reg_stu_faculte')?.value || '').trim();
  const departement = (document.getElementById('reg_stu_departement')?.value || '').trim();
  const university = (document.getElementById('reg_stu_university')?.value || '').trim();
  const encadrant = (document.getElementById('reg_stu_encadrant')?.value || '').trim();
  const theme = (document.getElementById('reg_stu_theme')?.value || '').trim();
  const pw = document.getElementById('reg_stu_pw')?.value || '';
  const pw2 = document.getElementById('reg_stu_pw2')?.value || '';
  const groupType = document.getElementById('reg_stu_group_type')?.value || 'solo';
  const groupMembers = collectStudentGroupMembers(groupType);

  if (!name || !matricule || !email || !specialty || !encadrant || !pw || !university || !faculte) {
    showToast('⚠️ Nom, matricule, email, université, faculté, spécialité, encadrant et mot de passe sont obligatoires');
    return;
  }
  if (!isValidStudentRegFaculty(university, faculte)) {
    showToast('⚠️ Veuillez choisir une faculté valide pour votre université');
    return;
  }
  if (!isValidEmail(email)) { showToast('⚠️ Adresse email invalide'); return; }
  if (pw !== pw2) { showToast('⚠️ Les mots de passe ne correspondent pas'); return; }
  if (pw.length < 6) { showToast('⚠️ Mot de passe : minimum 6 caractères'); return; }
  if (groupType !== 'solo' && groupMembers.some((m) => !m.name)) {
    showToast('⚠️ Renseignez le nom de chaque coéquipier');
    return;
  }
  if (!(await warnIfDatabaseOffline())) return;

  const payload = {
    name, matricule, email, password: pw, specialty, promo, university,
    faculte, departement, encadrant, theme, groupType, groupMembers,
  };

  try {
    const data = await apiJson('/api/auth/etudiant/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (data.user && !data.requiresEmailVerification) {
      if (typeof setAppAuthToken === 'function' && data.token) setAppAuthToken('etudiant', data.token);
      const account = { ...data.user, password: pw, _role: 'etudiant' };
      registeredAccounts.etudiant[matricule] = account;
      closeOverlay('studentLoginModal');
      showToast(`✅ Compte créé — bienvenue ${name}`);
      state.role = 'etudiant';
      state.user = account;
      await syncEtudiantFromDb();
      hideLanding();
      const app = document.getElementById('app');
      app.style.display = 'flex'; app.style.flexDirection = 'column';
      document.getElementById('userNameDisplay').textContent = account.name;
      document.getElementById('userRoleDisplay').textContent = 'Étudiante';
      document.getElementById('avatarDisplay').textContent = account.avatar || account.name.slice(0, 2).toUpperCase();
      buildSidebar(); buildNotifList(); navigateTo(getDefaultPage());
      startSharedSync();
      return;
    }
    showEmailVerificationPending({
      email: data.email || email,
      role: 'etudiant',
      matricule: data.matricule || matricule,
      devVerifyUrl: data.devVerifyUrl,
    });
    showToast('📧 Compte créé — vérifiez votre email pour vous connecter');
  } catch (err) {
    if (err.code === 'DATABASE_UNAVAILABLE' || err.status === 503) {
      showToast('⚠️ ' + (err.message || 'Base de données indisponible'));
      return;
    }
    showToast('❌ ' + (err.message || 'Erreur lors de la création du compte'));
  }
}


async function submitRegisterEntreprise(){
  const email     = (document.getElementById('reg_email')?.value||'').trim().toLowerCase();
  const pw        = document.getElementById('reg_pw')?.value||'';
  const pw2       = document.getElementById('reg_pw2')?.value||'';
  const nom       = (document.getElementById('reg_nom')?.value||'').trim();
  const secteur   = (document.getElementById('reg_secteur')?.value||'').trim();
  const wilaya    = document.getElementById('reg_wilaya')?.value||'Béjaïa';
  const adresse   = (document.getElementById('reg_adresse')?.value||'').trim();
  const phone     = (document.getElementById('reg_phone')?.value||'').trim();
  const nif       = (document.getElementById('reg_nif')?.value||'').replace(/\D/g,'');
  const nrc       = (document.getElementById('reg_nrc')?.value||'').trim();
  const nis       = (document.getElementById('reg_nis')?.value||'').trim();

  if(!nom || !nif || !nrc || !adresse || !phone || !email || !pw || !secteur){
    showToast('⚠️ Raison sociale, NIF, RC, adresse, téléphone, secteur d\'activité, email et mot de passe sont obligatoires');
    return;
  }
  if (!isValidEmail(email)) { showToast('⚠️ Adresse email invalide'); return; }
  if(nif.length < 15){ showToast('⚠️ Le NIF doit contenir au moins 15 chiffres'); return; }
  if(pw !== pw2){ showToast('⚠️ Les mots de passe ne correspondent pas'); return; }
  if(pw.length < 6){ showToast('⚠️ Mot de passe : minimum 6 caractères'); return; }

  try {
    if (!(await warnIfDatabaseOffline())) return;
    const data = await apiJson('/api/auth/entreprise/register', {
      method: 'POST',
      body: JSON.stringify({
        nom, secteur, wilaya, adresse, phone, email, password: pw, nif, nrc, nis,
        logoImage: regEntLogoDataUrl || undefined,
      }),
    });

    if (data.user && !data.requiresEmailVerification) {
      if (typeof setAppAuthToken === 'function' && data.token) setAppAuthToken('entreprise', data.token);
      closeOverlay('registerModal');
      showToast(`✅ Compte créé — identifiant : ${data.identifiant}`);
      await loadCompaniesFromDb();
      await enterEntrepriseApp(data.user);
      return;
    }

    closeOverlay('registerModal');
    if (data.requiresAdminVerification) {
      showToast(`⏳ Dossier entreprise en vérification (NIF/NRC/NIS) — identifiant : ${data.identifiant}`);
      return;
    }
    showEmailVerificationPending({
      email: data.email || email,
      role: 'entreprise',
      identifiant: data.identifiant,
      devVerifyUrl: data.devVerifyUrl,
    });
    showToast(`📧 Compte créé — identifiant : ${data.identifiant}. Vérifiez votre email.`);
  } catch (err) {
    if (err.code === 'DATABASE_UNAVAILABLE' || err.status === 503) {
      showToast('⚠️ ' + (err.message || 'Base de données indisponible'));
      return;
    }
    showToast('❌ ' + (err.message || 'Erreur lors de la création du compte'));
  }
}

function showRegisterSuccess(type, nom, email){
  const labels = { etudiant:'Étudiante', entreprise:'Entreprise', universite:'Université' };
  const roleLabel = labels[type] || type;
  // Affiche un toast puis connecte directement
  showToast(`✅ Compte créé — connexion en cours...`);
  setTimeout(()=>{
    showLogin(type);
  }, 1000);
}
function toggleNotifModal(){ document.getElementById('notifModal').classList.toggle('open'); }

function showToast(msg){
  const toastEl=document.getElementById('toast');
  document.getElementById('toastMsg').textContent=msg;
  toastEl.classList.add('show');
  setTimeout(()=>toastEl.classList.remove('show'),3800);
}

// Close on overlay click
document.querySelectorAll('.modal-overlay').forEach(o=>{
  o.addEventListener('click',e=>{
    if(e.target===o && o.id) closeOverlay(o.id);
  });
});
document.getElementById('signModal').addEventListener('click',e=>{
  if(e.target===document.getElementById('signModal')) closeSignModal();
});
