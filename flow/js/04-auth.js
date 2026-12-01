// ══════════════════════════════════
// AUTH
// ══════════════════════════════════
let regUnivLogoDataUrl = '';

function clearUnivRegLogo() {
  regUnivLogoDataUrl = '';
  const input = document.getElementById('reg_univ_logo_file');
  if (input) input.value = '';
  updateUnivRegLogoPreview();
}

function onUnivRegLogoChange(input) {
  const file = input && input.files && input.files[0];
  if (!file) return;
  if (!/^image\/(png|jpeg|jpg|webp|svg\+xml)$/i.test(file.type)) {
    showToast('⚠️ Format accepté : PNG, JPEG, WebP ou SVG');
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
    regUnivLogoDataUrl = String(reader.result || '');
    updateUnivRegLogoPreview();
  };
  reader.readAsDataURL(file);
}

function updateUnivRegLogoPreview() {
  const wrap = document.getElementById('reg_univ_logo_preview');
  const img = document.getElementById('reg_univ_logo_img');
  const placeholder = document.getElementById('reg_univ_logo_placeholder');
  if (!wrap) return;
  if (regUnivLogoDataUrl) {
    wrap.style.display = 'flex';
    if (img) img.src = regUnivLogoDataUrl;
    if (placeholder) placeholder.style.display = 'none';
  } else {
    wrap.style.display = 'none';
    if (img) img.removeAttribute('src');
    if (placeholder) placeholder.style.display = 'block';
  }
}

function showLogin(role) {
  if(role==='universite'){
    showUnivAuth();
    return;
  }
  if(role==='etudiant'){
    openStudentLoginModal();
    return;
  }
  if(role==='entreprise'){
    openCompanyLoginModal();
    return;
  }
  state.role = role;
  // Si state.user a été défini lors d'une inscription, on le conserve
  // sinon on utilise le compte de démonstration
  if(!state.user || state.user._role !== role){
    state.user = users[role];
  }
  if(state.user) state.user._role = role;
  hideLanding();
  const app = document.getElementById('app');
  app.style.display = 'flex'; app.style.flexDirection = 'column';
  const labels = { etudiant:'Étudiante', entreprise:'Entreprise', universite:'Université' };
  document.getElementById('userNameDisplay').textContent = state.user.name;
  document.getElementById('userRoleDisplay').textContent = labels[role];
  document.getElementById('avatarDisplay').textContent = state.user.avatar;
  buildSidebar(); buildNotifList(); navigateTo(getDefaultPage());
  startSharedSync();
}

function setStudentAuthModalSize(mode) {
  const modal = document.querySelector('#studentLoginModal .modal');
  if (!modal) return;
  if (mode === 'register') {
    modal.style.width = '720px';
    modal.style.maxHeight = '92vh';
  } else {
    modal.style.width = '420px';
    modal.style.maxHeight = '90vh';
  }
}

function showStudentRegisterForm() {
  openStudentRegisterModal();
}

// ──────────────────────────────────
// CONNEXION ÉTUDIANT — matricule + mot de passe
// ──────────────────────────────────
function openStudentLoginModal(){
  setStudentAuthModalSize('login');
  const title = document.querySelector('#studentLoginModal .modal-title');
  if (title) title.textContent = '🎓 Connexion Étudiant';
  document.getElementById('studentLoginModalContent').innerHTML = `
    <div id="stu_login_db_status" style="display:none"></div>
    <p class="auth-sub">Connectez-vous avec votre matricule et le mot de passe créés lors de votre inscription.</p>
    <div class="form-group"><label class="form-label">N° matricule</label><input id="studentLoginMatricule" class="form-input" type="text" inputmode="numeric" autocomplete="username" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Votre numéro de matricule"></div>
    <div class="form-group"><label class="form-label">Mot de passe</label><input id="studentLoginPassword" type="password" class="form-input" autocomplete="current-password" placeholder="••••••••"></div>
    <button class="btn btn-cyan w-full" onclick="submitStudentLogin()">Se connecter</button>
    <p class="text-sm text-muted" style="margin-top:14px;text-align:center">
      Pas encore de compte ?
      <a href="#" onclick="showStudentRegisterForm();return false;" style="color:var(--cyan2);font-weight:600">Créer un compte étudiant</a>
    </p>`;
  document.getElementById('studentLoginModal').classList.add('open');
  setTimeout(function() {
    if (typeof refreshDatabaseStatusBanner === 'function') refreshDatabaseStatusBanner('stu_login_db_status');
  }, 0);
}

async function submitStudentLogin(){
  const matricule = typeof normalizeStudentMatricule === 'function'
    ? normalizeStudentMatricule(document.getElementById('studentLoginMatricule').value)
    : (document.getElementById('studentLoginMatricule').value || '').trim();
  const password  = document.getElementById('studentLoginPassword').value || '';

  if (!matricule || !password) {
    showToast('⚠️ Matricule et mot de passe requis');
    return;
  }
  if (typeof warnIfDatabaseOffline === 'function' && !(await warnIfDatabaseOffline())) return;

  showToast('⏳ Connexion…');
  if (typeof warmApiForLogin === 'function') await warmApiForLogin();

  try {
    const data = await apiJson('/api/auth/etudiant/login', {
      method: 'POST',
      body: JSON.stringify({ matricule, password }),
    });
    if (typeof setAppAuthToken === 'function' && data.token) setAppAuthToken('etudiant', data.token);
    const account = { ...data.user, _role: 'etudiant' };
    registeredAccounts.etudiant[matricule] = account;
    state.role = 'etudiant';
    state.user = account;
    await syncEtudiantFromDb();
    closeOverlay('studentLoginModal');
    hideLanding();
    const app = document.getElementById('app');
    app.style.display = 'flex'; app.style.flexDirection = 'column';
    document.getElementById('userNameDisplay').textContent = state.user.name;
    document.getElementById('userRoleDisplay').textContent = 'Étudiante';
    document.getElementById('avatarDisplay').textContent = state.user.avatar || state.user.name.split(' ').map(w=>w[0]).slice(0,2).join('').toUpperCase();
    buildSidebar(); buildNotifList(); navigateTo(getDefaultPage());
    startSharedSync();
    return;
  } catch (err) {
    if (err.code === 'EMAIL_NOT_VERIFIED') {
      showEmailVerificationPending({
        email: err.details?.email || '',
        role: 'etudiant',
        matricule,
      });
      return;
    }
    if (err.code === 'ADMIN_VERIFICATION_PENDING') {
      showToast('⏳ ' + (err.message || 'Matricule en cours de validation par StageFlow'));
      return;
    }
    if (err.code === 'ADMIN_VERIFICATION_REJECTED') {
      showToast('❌ ' + (err.message || 'Inscription refusée par l\'administration'));
      return;
    }
    if (err.code === 'DATABASE_UNAVAILABLE' || err.status === 503) {
      showToast('⚠️ ' + (err.message || 'Base de données en pause — Resume project sur Supabase'));
      return;
    }
    if (err.code === 'NETWORK_ERROR' || err.status === 0) {
      showToast('📡 ' + (err.message || 'Serveur injoignable — réessayez'));
      return;
    }
    if (err.message) {
      showToast('❌ ' + err.message);
      return;
    }
    showToast('❌ Connexion impossible — vérifiez le réseau et réessayez');
    return;
  }

  const account = Object.values(registeredAccounts.etudiant).find(function(s) {
    const m = typeof normalizeStudentMatricule === 'function' ? normalizeStudentMatricule(s.matricule) : s.matricule;
    return m === matricule && s.password === password;
  });

  if(!account){
    showToast('❌ Matricule ou mot de passe incorrect — vérifiez le matricule et le mot de passe saisis à l\'inscription');
    return;
  }

  state.role = 'etudiant';
  state.user = account;
  state.user._role = 'etudiant';
  await syncEtudiantFromDb();
  closeOverlay('studentLoginModal');
  hideLanding();
  const app = document.getElementById('app');
  app.style.display = 'flex'; app.style.flexDirection = 'column';
  document.getElementById('userNameDisplay').textContent = state.user.name;
  document.getElementById('userRoleDisplay').textContent = 'Étudiante';
  document.getElementById('avatarDisplay').textContent = state.user.avatar || state.user.name.split(' ').map(w=>w[0]).slice(0,2).join('').toUpperCase();
  buildSidebar(); buildNotifList(); navigateTo(getDefaultPage());
  startSharedSync();
}

// ──────────────────────────────────
// CONNEXION ENTREPRISE — identifiant + mot de passe
// ──────────────────────────────────
function openCompanyLoginModal(){
  document.getElementById('companyLoginModalContent').innerHTML = `
    <p class="auth-sub">Connectez-vous avec l'identifiant de votre entreprise et votre mot de passe.</p>
    <div class="form-group"><label class="form-label">Identifiant entreprise</label><input id="companyLoginId" class="form-input" placeholder="Identifiant de votre entreprise"></div>
    <div class="form-group"><label class="form-label">Mot de passe</label><input id="companyLoginPassword" type="password" class="form-input" placeholder="••••••••"></div>
    <button class="btn btn-cyan w-full" onclick="submitCompanyLogin()">Se connecter</button>
    <p class="text-sm text-muted" style="margin-top:14px;text-align:center">
      Pas encore de compte ?
      <a href="#" onclick="showEntrepriseRegisterForm();return false;" style="color:var(--cyan2);font-weight:600">Créer un compte entreprise</a>
    </p>`;
  document.getElementById('companyLoginModal').classList.add('open');
}

function fillCompanyLogin(identifiant, password){
  const idEl = document.getElementById('companyLoginId');
  const pwEl = document.getElementById('companyLoginPassword');
  if (!idEl || !pwEl) return;
  idEl.value = identifiant;
  pwEl.value = password;
  setTimeout(()=>submitCompanyLogin(), 50);
}

async function submitCompanyLogin(){
  const identifiant = (document.getElementById('companyLoginId').value||'').trim().toUpperCase();
  const password    = document.getElementById('companyLoginPassword').value||'';

  if(!identifiant || !password){
    showToast('⚠️ Identifiant et mot de passe requis');
    return;
  }
  if (typeof warnIfDatabaseOffline === 'function' && !(await warnIfDatabaseOffline())) return;

  try {
    const data = await apiJson('/api/auth/entreprise/login', {
      method: 'POST',
      body: JSON.stringify({ identifiant, password }),
    });
    if (typeof setAppAuthToken === 'function' && data.token) setAppAuthToken('entreprise', data.token);
    await enterEntrepriseApp(data.user);
    showToast('✅ Connexion réussie — bienvenue !');
  } catch (err) {
    if (err.code === 'EMAIL_NOT_VERIFIED') {
      showEmailVerificationPending({
        email: err.details?.email || '',
        role: 'entreprise',
        identifiant: err.details?.identifiant || identifiant,
      });
      return;
    }
    showToast('❌ ' + (err.message || 'Connexion impossible. Démarrez le Backend (npm start) et vérifiez vos identifiants.'));
  }
}

function enterApp(role) {
  state.role = role;
  hideLanding();
  const app = document.getElementById('app');
  app.style.display = 'flex'; app.style.flexDirection = 'column';
  const labels = { etudiant:'Étudiante', entreprise:'Entreprise', universite:'Université' };
  document.getElementById('userNameDisplay').textContent = state.user.name;
  document.getElementById('userRoleDisplay').textContent = labels[role] + (state.user.role_title ? ` · ${state.user.role_title}` : '');
  document.getElementById('avatarDisplay').textContent = state.user.avatar;
  buildSidebar(); buildNotifList(); navigateTo(getDefaultPage());
  startSharedSync();
}

function logout() {
  if (typeof clearAllAppAuthTokens === 'function') clearAllAppAuthTokens();
  document.getElementById('univAuthScreen').style.display = 'none';
  showLanding();
  document.getElementById('app').style.display = 'none';
  state.role = null; state.user = null; state.signatures = {};
  state.universityStudentsFromDb = [];
  renderLandingStats();
  const demoReset = typeof showDemoAuthAccounts === 'function' && showDemoAuthAccounts();
  if (demoReset) {
    resetSharedData().then(()=>{
      showToast('🔄 Essai réinitialisé — vous pouvez recommencer');
      renderLandingStats();
    });
  } else if (document.documentElement.classList.contains('role-direct-entry')) {
    window.location.href = 'index.html';
  }
}

function getDefaultPage() {
  return { etudiant:'dashboard', entreprise:'ent-dashboard', universite:'univ-dashboard' }[state.role];
}

// ──────────────────────────────────
// AUTH UNIVERSITÉ — Connexion / Inscription
// ──────────────────────────────────
function showUnivAuth() {
  state.authMode = 'login';
  hideLanding();
  document.getElementById('univAuthScreen').style.display = 'flex';
  renderUnivAuth();
}

function closeUnivAuth() {
  document.getElementById('univAuthScreen').style.display = 'none';
  showLanding();
}

function switchAuthMode(mode) {
  state.authMode = mode;
  renderUnivAuth();
}

function renderUnivAuth() {
  const box = document.getElementById('univAuthBox');
  const isLogin = state.authMode === 'login';

  box.innerHTML = `
    <div class="auth-tabs">
      <button class="auth-tab ${isLogin?'active':''}" onclick="switchAuthMode('login')">${t('auth_login_tab')}</button>
      <button class="auth-tab ${!isLogin?'active':''}" onclick="switchAuthMode('register')">${t('auth_register_tab')}</button>
    </div>
    ${isLogin ? loginFormHTML() : registerFormHTML()}
  `;
  if (!isLogin && state.regAccountType === 'universite') {
    updateUnivRegLogoPreview();
  }
}

function loginFormHTML(){
  return `
    <div class="auth-form">
      <p class="auth-sub">${t('auth_login_sub')}</p>
      <div class="form-group"><label class="form-label">${t('auth_email')}</label><input id="loginEmail" class="form-input" placeholder="ex: sic@univ-bejaia.dz"></div>
      <div class="form-group"><label class="form-label">${t('auth_password')}</label><input id="loginPassword" type="password" class="form-input" placeholder="••••••••"></div>
      <button class="btn btn-cyan w-full" onclick="submitUnivLogin()">${t('auth_login_btn')}</button>
      ${typeof showDemoAuthAccounts === 'function' && showDemoAuthAccounts() ? `
      <div class="auth-demo-box">
        <div class="text-xs text-muted mb8" style="font-weight:600">${t('auth_demo_accounts')}</div>
        ${universityAccounts.map(a=>`
          <div class="auth-demo-row" onclick="fillLogin('${a.email}','${a.password}')">
            <span class="auth-demo-type">${accountTypeLabel(a.type)}</span>
            <span class="auth-demo-email">${a.email}</span>
          </div>`).join('')}
      </div>` : ''}
    </div>`;
}

function fillLogin(email, pass){
  document.getElementById('loginEmail').value = email;
  document.getElementById('loginPassword').value = pass;
  setTimeout(()=>submitUnivLogin(), 50);
}

async function submitUnivLogin(){
  const rawEmail = (document.getElementById('loginEmail').value||'').trim();
  const pass = document.getElementById('loginPassword').value||'';
  if (/^\d{8,}$/.test(rawEmail.replace(/\s/g, ''))) {
    showToast('⚠️ Le matricule étudiant se connecte sur la page Étudiant (etudiant.html), pas ici.');
    return;
  }
  if (!rawEmail || !pass) {
    showToast('⚠️ Email institutionnel et mot de passe requis');
    return;
  }
  showToast('⏳ Connexion sécurisée…');
  if (typeof warmApiForLogin === 'function') await warmApiForLogin();
  try {
    const data = await apiJson('/api/auth/universite/login', {
      method: 'POST',
      body: JSON.stringify({ email: rawEmail, password: pass }),
    });
    if (typeof setAppAuthToken === 'function') setAppAuthToken('universite', data.token);
    state.user = data.user;
    document.getElementById('univAuthScreen').style.display = 'none';
    showToast('⏳ Chargement de votre espace…');
    if (typeof syncUniversiteFromDb === 'function') await syncUniversiteFromDb();
    enterApp('universite');
  } catch (err) {
    const msg = err.details?.error || err.message || 'Connexion impossible';
    showToast('❌ ' + msg);
  }
}

function registerFormHTML(){
  const type = state.regAccountType;
  const parentOptions = type==='faculte'
    ? universityAccounts.filter(a=>a.type==='universite')
    : type==='departement'
      ? universityAccounts.filter(a=>a.type==='faculte')
      : [];

  return `
    <div class="auth-form">
      <p class="auth-sub">${t('auth_register_sub')}</p>
      <div class="form-group">
        <label class="form-label">${t('auth_account_type')}</label>
        <select id="regType" class="form-select" onchange="onRegTypeChange(this.value)">
          <option value="universite" ${type==='universite'?'selected':''}>${t('auth_type_univ')}</option>
          <option value="faculte" ${type==='faculte'?'selected':''}>${t('auth_type_fac')}</option>
          <option value="departement" ${type==='departement'?'selected':''}>${t('auth_type_dept')}</option>
        </select>
      </div>
      ${type!=='universite' ? `
      <div class="form-group">
        <label class="form-label">${type==='faculte'?t('auth_parent_univ'):t('auth_parent_fac')}</label>
        <select id="regParent" class="form-select">
          ${parentOptions.length ? parentOptions.map(a=>`<option value="${a.id}">${type==='faculte'?a.university:(a.faculte+' — '+a.university)}</option>`).join('') : `<option value="">${t('auth_no_parent')}</option>`}
        </select>
      </div>` : ''}
      <div class="form-row">
        <div class="form-group"><label class="form-label">${t('auth_resp_name')}</label><input id="regName" class="form-input" placeholder="Ex: Dr. Karim Belaïdi"></div>
        <div class="form-group"><label class="form-label">${t('auth_resp_title')}</label><input id="regTitle" class="form-input" placeholder="Ex: Responsable des stages"></div>
      </div>
      <div class="form-group"><label class="form-label">${type==='universite'?t('auth_org_univ'):type==='faculte'?t('auth_org_fac'):t('auth_org_dept')}</label><input id="regOrgName" class="form-input" placeholder="${type==='universite'?t('auth_org_univ_ph'):type==='faculte'?t('auth_org_fac_ph'):t('auth_org_dept_ph')}"></div>
      ${type==='universite' ? `
      <div style="background:var(--bg2);border-radius:var(--r2);padding:10px 14px;margin:12px 0 14px;font-size:12px;font-weight:600;color:var(--text2)">🖼 Logo de l'université</div>
      <div id="reg_univ_logo_zone" style="border:2px dashed var(--border);border-radius:var(--r2);padding:18px 16px;text-align:center;background:var(--bg2);margin-bottom:14px">
        <div id="reg_univ_logo_placeholder" class="text-xs text-muted" style="margin-bottom:10px">Visible lors de l'inscription étudiant (PNG recommandé)</div>
        <div id="reg_univ_logo_preview" style="display:none;flex-direction:column;align-items:center;gap:10px;margin-bottom:12px">
          <img id="reg_univ_logo_img" alt="Aperçu du logo université" style="max-height:88px;max-width:240px;object-fit:contain;background:#fff;border-radius:8px;padding:6px">
          <button type="button" class="btn btn-ghost" style="font-size:12px" onclick="clearUnivRegLogo()">Retirer l'image</button>
        </div>
        <label class="btn btn-ghost" style="cursor:pointer;margin:0;display:inline-flex;align-items:center;gap:6px">
          📎 Ajouter le logo
          <input id="reg_univ_logo_file" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" style="display:none" onchange="onUnivRegLogoChange(this)">
        </label>
        <p class="text-xs text-muted" style="margin-top:10px;margin-bottom:0">PNG de préférence · max 512 Ko</p>
      </div>` : ''}
      <div class="form-group"><label class="form-label">${t('auth_email')}</label><input id="regEmail" class="form-input" placeholder="ex: dept@univ-bejaia.dz"></div>
      <div class="form-row">
        <div class="form-group"><label class="form-label">${t('auth_password')}</label><input id="regPassword" type="password" class="form-input" placeholder="••••••••"></div>
        <div class="form-group"><label class="form-label">${t('auth_password_confirm')}</label><input id="regPassword2" type="password" class="form-input" placeholder="••••••••"></div>
      </div>
      <div class="sign-info-box">
        <span style="font-size:16px;flex-shrink:0">🔐</span>
        <span>${t('auth_security_note')}</span>
      </div>
      <button class="btn btn-cyan w-full" onclick="submitUnivRegister()">${t('auth_create_btn')}</button>
    </div>`;
}

function onRegTypeChange(val){
  state.regAccountType = val;
  if (val !== 'universite') clearUnivRegLogo();
  renderUnivAuth();
}

function submitUnivRegister(){
  const type = state.regAccountType;
  const name = (document.getElementById('regName').value||'').trim();
  const roleTitle = (document.getElementById('regTitle').value||'').trim();
  const orgName = (document.getElementById('regOrgName').value||'').trim();
  const email = (document.getElementById('regEmail').value||'').trim().toLowerCase();
  const pass = document.getElementById('regPassword').value||'';
  const pass2 = document.getElementById('regPassword2').value||'';

  if(!name || !orgName || !email || !pass){ showToast('⚠️ Merci de remplir tous les champs obligatoires'); return; }
  if(pass !== pass2){ showToast('⚠️ Les mots de passe ne correspondent pas'); return; }
  if(universityAccounts.some(a=>a.email.toLowerCase()===email)){ showToast('⚠️ Cet email est déjà utilisé'); return; }

  let parentId = null, university = orgName, faculte = null, departement = null;

  if(type==='faculte'){
    const parent = universityAccounts.find(a=>a.id===document.getElementById('regParent').value);
    if(!parent){ showToast('⚠️ Sélectionnez une université de rattachement'); return; }
    parentId = parent.id; university = parent.university; faculte = orgName;
  } else if(type==='departement'){
    const parent = universityAccounts.find(a=>a.id===document.getElementById('regParent').value);
    if(!parent){ showToast('⚠️ Sélectionnez une faculté de rattachement'); return; }
    parentId = parent.id; university = parent.university; faculte = parent.faculte; departement = orgName;
  }

  const initials = orgName.split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0]).join('').toUpperCase() || 'UN';

  const newAccount = {
    id: type+'-'+Date.now().toString(36),
    type, parentId, name, role_title: roleTitle || accountTypeLabels[type],
    university, faculte, departement, email, password: pass, avatar: initials
  };
  if (type === 'universite' && regUnivLogoDataUrl) {
    newAccount.universityLogoUrl = regUnivLogoDataUrl;
  }

  universityAccounts.push(newAccount);
  if (typeof saveUniversityAccountsToStorage === 'function') saveUniversityAccountsToStorage();
  if (typeof syncUniversityStructureToDb === 'function') {
    const logoForSync = type === 'universite' ? regUnivLogoDataUrl : '';
    const syncPromise = type === 'universite'
      ? syncUniversityStructureToDb(university, null, logoForSync)
      : type === 'faculte'
        ? syncUniversityStructureToDb(university, orgName, '')
        : type === 'departement'
          ? syncUniversityStructureToDb(university, faculte, '')
          : Promise.resolve(false);
    syncPromise.then(function(ok) {
      if (!ok && (type === 'universite' || type === 'faculte')) {
        showToast('ℹ️ Compte créé localement — liste étudiant mise à jour sur cet appareil. Déployez l’API pour synchroniser partout.');
      }
    });
  }
  showToast(`✅ Compte ${accountTypeLabels[type]} créé — vous pouvez vous connecter`);
  if (type === 'universite') clearUnivRegLogo();
  state.authMode = 'login';
  renderUnivAuth();
}

// ──────────────────────────────────
// AJOUT D'UN COMPTE ENFANT (Faculté ou Département) depuis le tableau de bord
// ──────────────────────────────────
function openAddChildAccount(){
  const parent = state.user;
  const childType = parent.type==='universite' ? 'faculte' : 'departement';
  const orgLabel = childType==='faculte' ? 'Nom de la faculté' : 'Nom du département';
  const orgPlaceholder = childType==='faculte' ? 'Ex: Faculté des Sciences Économiques' : 'Ex: Département Informatique';

  document.getElementById('childAccountModalTitle').textContent = childType==='faculte' ? 'Ajouter une faculté' : 'Ajouter un département';
  document.getElementById('childAccountModalContent').innerHTML = `
    <p class="text-sm text-muted mb16">Ce nouveau compte aura son propre espace : ses étudiants, demandes et conventions resteront séparés des autres ${childType==='faculte'?'facultés':'départements'}.</p>
    <input type="hidden" id="childAccountType" value="${childType}">
    <div class="form-group"><label class="form-label">${orgLabel}</label><input id="childOrgName" class="form-input" placeholder="${orgPlaceholder}"></div>
    <div class="form-row">
      <div class="form-group"><label class="form-label">Nom du responsable</label><input id="childRespName" class="form-input" placeholder="Ex: Dr. Karim Belaïdi"></div>
      <div class="form-group"><label class="form-label">Fonction</label><input id="childRespTitle" class="form-input" placeholder="Ex: Responsable des stages"></div>
    </div>
    <div class="form-group"><label class="form-label">Email institutionnel</label><input id="childEmail" class="form-input" placeholder="ex: dept@univ-bejaia.dz"></div>
    <div class="form-row">
      <div class="form-group"><label class="form-label">Mot de passe</label><input id="childPassword" type="password" class="form-input" placeholder="••••••••"></div>
      <div class="form-group"><label class="form-label">Confirmer le mot de passe</label><input id="childPassword2" type="password" class="form-input" placeholder="••••••••"></div>
    </div>
    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:8px">
      <button class="btn btn-ghost" onclick="closeOverlay('childAccountModal')">Annuler</button>
      <button class="btn btn-cyan" onclick="submitChildAccount()">Créer le compte</button>
    </div>`;
  document.getElementById('childAccountModal').classList.add('open');
}

function submitChildAccount(){
  const parent = state.user;
  const childType = document.getElementById('childAccountType').value;
  const orgName = (document.getElementById('childOrgName').value||'').trim();
  const name = (document.getElementById('childRespName').value||'').trim();
  const roleTitle = (document.getElementById('childRespTitle').value||'').trim();
  const email = (document.getElementById('childEmail').value||'').trim().toLowerCase();
  const pass = document.getElementById('childPassword').value||'';
  const pass2 = document.getElementById('childPassword2').value||'';

  if(!orgName || !name || !email || !pass){ showToast('⚠️ Merci de remplir tous les champs obligatoires'); return; }
  if(pass !== pass2){ showToast('⚠️ Les mots de passe ne correspondent pas'); return; }
  if(universityAccounts.some(a=>a.email.toLowerCase()===email)){ showToast('⚠️ Cet email est déjà utilisé'); return; }

  const initials = orgName.split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0]).join('').toUpperCase() || 'UN';

  const newAccount = {
    id: childType+'-'+Date.now().toString(36),
    type: childType, parentId: parent.id, name, role_title: roleTitle || accountTypeLabels[childType],
    university: parent.university,
    faculte: childType==='faculte' ? orgName : parent.faculte,
    departement: childType==='departement' ? orgName : null,
    email, password: pass, avatar: initials
  };

  universityAccounts.push(newAccount);
  if (typeof saveUniversityAccountsToStorage === 'function') saveUniversityAccountsToStorage();
  if (typeof syncUniversityStructureToDb === 'function' && childType === 'faculte') {
    syncUniversityStructureToDb(parent.university, orgName);
  }
  closeOverlay('childAccountModal');
  showToast(`✅ ${accountTypeLabels[childType]} "${orgName}" créé(e) avec succès`);
  navigateTo('univ-dashboard');
}

// ──────────────────────────────────
// VÉRIFICATION EMAIL
// ──────────────────────────────────
function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((email || '').trim());
}

function showEmailVerificationPending(opts) {
  const { email, role, matricule, identifiant, devVerifyUrl } = opts || {};
  const roleLabel = role === 'entreprise' ? 'entreprise' : 'étudiant';
  const loginFn = role === 'entreprise' ? 'openCompanyLoginModal()' : 'openStudentLoginModal()';
  const modalId = role === 'entreprise' ? 'companyLoginModal' : 'studentLoginModal';
  const contentId = role === 'entreprise' ? 'companyLoginModalContent' : 'studentLoginModalContent';
  const safeEmail = (email || '').replace(/"/g, '&quot;');

  const devBlock = devVerifyUrl ? `
    <div class="sign-info-box" style="margin-top:12px">
      <span style="font-size:16px;flex-shrink:0">🛠</span>
      <span>Mode développement — <a href="${devVerifyUrl}" target="_blank" rel="noopener">cliquez ici pour vérifier</a></span>
    </div>` : '';

  const extraInfo = identifiant
    ? `<p class="text-xs text-muted" style="margin-top:8px">Identifiant entreprise : <strong>${identifiant}</strong></p>`
    : matricule
      ? `<p class="text-xs text-muted" style="margin-top:8px">Matricule : <strong>${matricule}</strong></p>`
      : '';

  const box = document.getElementById(contentId);
  if (!box) {
    showToast('📧 Vérifiez votre email (' + safeEmail + ') avant de vous connecter');
    return;
  }

  box.innerHTML = `
    <div style="text-align:center;padding:8px 0 4px">
      <div style="font-size:48px;margin-bottom:12px">📧</div>
      <h3 style="font-family:'Syne',sans-serif;margin-bottom:8px">Vérifiez votre email</h3>
      <p class="auth-sub">Un lien de confirmation a été envoyé à <strong>${safeEmail}</strong>.</p>
      <p class="text-sm text-muted">Ouvrez votre boîte mail et cliquez sur le lien pour activer votre compte ${roleLabel}.</p>
      ${extraInfo}
      ${devBlock}
      <button class="btn btn-cyan w-full" style="margin-top:20px" onclick="resendVerificationEmail('${safeEmail}','${role}')">Renvoyer l'email</button>
      <p class="text-sm text-muted" style="margin-top:14px;text-align:center">
        Déjà vérifié ?
        <a href="#" onclick="${loginFn};return false;" style="color:var(--cyan2);font-weight:600">Se connecter</a>
      </p>
    </div>`;

  document.getElementById(modalId).classList.add('open');
}

async function resendVerificationEmail(email, role) {
  try {
    const data = await apiJson('/api/auth/resend-verification', {
      method: 'POST',
      body: JSON.stringify({ email, role }),
    });
    if (data.alreadyVerified) {
      showToast('✅ Email déjà vérifié — vous pouvez vous connecter');
      return;
    }
    showToast('📧 ' + (data.message || 'Email renvoyé'));
    if (data.devVerifyUrl) {
      console.log('Lien de vérification (dev):', data.devVerifyUrl);
    }
  } catch (err) {
    showToast('❌ ' + (err.message || 'Impossible de renvoyer l\'email'));
  }
}
