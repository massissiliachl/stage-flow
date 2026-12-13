// ══════════════════════════════════
// HELPERS
// ══════════════════════════════════
function statusPill(s) {
  const map={pending:'s-pending',accepted:'s-accepted',rejected:'s-rejected',cancelled:'s-archived',active:'s-active',signed:'s-signed',archived:'s-archived'};
  const labelKeys={pending:'status_pending',accepted:'status_accepted',rejected:'status_rejected',cancelled:'status_cancelled',active:'status_active',signed:'status_signed',archived:'status_archived'};
  return `<span class="status-pill ${map[s]||'s-pending'}">${labelKeys[s]?t(labelKeys[s]):s}</span>`;
}

function infoRow(lbl,val){
  return `<div class="flex gap12"><span class="text-xs text-muted" style="width:190px;flex-shrink:0;padding-top:2px">${lbl}</span><span class="text-sm" style="font-weight:500;color:var(--text)">${val}</span></div>`;
}

function signRow(role,name,signed,date){
  return `<div class="flex items-center justify-between" style="padding:12px 0;border-bottom:1px solid var(--border)">
    <div><div class="text-sm" style="font-weight:500">${role}</div><div class="text-xs text-muted">${name}</div></div>
    <div style="text-align:right"><div style="color:${signed?'var(--success)':'var(--text3)'};font-size:13px">${signed?'✅ Signé':'⏳ En attente'}</div><div class="text-xs text-muted">${date}</div></div>
  </div>`;
}

// ──────────────────────────────────
// BINÔME / QUADRINÔME DE STAGE
// ──────────────────────────────────
function normalizeStudentGroup(user) {
  if (!user) return { groupType: 'solo', members: [] };
  if (user.groupType && Array.isArray(user.groupMembers)) {
    return { groupType: user.groupType, members: user.groupMembers };
  }
  const binome = user.binome;
  if (binome && binome.groupType && Array.isArray(binome.members)) {
    return { groupType: binome.groupType, members: binome.members };
  }
  if (binome && binome.name) {
    return { groupType: 'binome', members: [binome] };
  }
  return { groupType: 'solo', members: [] };
}

function groupTypeLabel(type) {
  return { solo: 'Seul(e)', binome: 'Binôme', quadrinome: 'Quadrinôme' }[type] || type;
}

function formatStudentGroupLabel(user) {
  if (!user || !user.name) return '';
  const group = normalizeStudentGroup(user);
  if (group.groupType === 'solo' || !group.members.length) return user.name;
  const names = [user.name, ...group.members.map((m) => m.name)];
  if (names.length === 2) return `${names[0]} & ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
}

function formatStudentGroupShort(user) {
  const group = normalizeStudentGroup(user);
  if (group.groupType === 'solo' || !group.members.length) return '';
  if (group.groupType === 'binome') return `en binôme avec ${group.members[0].name}`;
  return `en quadrinôme avec ${group.members.map((m) => m.name).join(', ')}`;
}

// Enregistre les modifications du profil étudiant dans state.user
function saveProfile(){
  const u = etu();
  const name  = document.getElementById('profileName')?.value.trim();
  const spec  = document.getElementById('profileSpecialty')?.value.trim();
  const promo = document.getElementById('profilePromo')?.value.trim();
  const univ  = document.getElementById('profileUniversity')?.value.trim();
  const email = document.getElementById('profileEmail')?.value.trim();
  const encadrant = document.getElementById('profileEncadrant')?.value.trim();
  const theme = document.getElementById('profileTheme')?.value.trim();

  if(name)  { u.name      = name; state.user.name = name; }
  if(spec)  { u.specialty = spec; state.user.specialty = spec; }
  if(promo) { u.promo     = promo; state.user.promo = promo; }
  if(univ)  { u.university= univ; state.user.university = univ; }
  if(email) { u.email     = email; state.user.email = email; }
  if(encadrant) { u.encadrant = encadrant; state.user.encadrant = encadrant; }
  if(theme) { u.theme     = theme; state.user.theme = theme; }

  // Met à jour l'avatar et le nom dans la topbar
  document.getElementById('userNameDisplay').textContent = state.user.name;
  document.getElementById('avatarDisplay').textContent =
    state.user.avatar || state.user.name.split(' ').map(w=>w[0]).slice(0,2).join('').toUpperCase();

  showToast('✅ Profil mis à jour');
  navigateTo('profil');
}

function addBinome(){
  const u = etu();
  if (!u) { showToast('⚠️ Connectez-vous avec votre compte étudiant'); return; }
  const name = (document.getElementById('binomeName').value||'').trim();
  const email = (document.getElementById('binomeEmail').value||'').trim();
  if(!name){ showToast('⚠️ Merci de renseigner le nom du binôme'); return; }
  const initials = name.split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0]).join('').toUpperCase() || 'BN';
  u.binome = { name, email: email || '—', specialty: u.specialty, avatar: initials };
  u.groupType = 'binome';
  u.groupMembers = [u.binome];
  if (state.user) Object.assign(state.user, u);
  showToast(`✅ ${name} ajouté(e) comme binôme de stage`);
  refreshCurrentView();
}

function removeBinome(){
  const u = etu();
  if (!u) return;
  u.binome = null;
  u.groupType = 'solo';
  u.groupMembers = [];
  if (state.user) Object.assign(state.user, u);
  showToast('🗑️ Binôme retiré');
  refreshCurrentView();
}

function docRow(name,type,status,size){
  const ico={active:'📄',pending:'⏳',missing:'❌'};
  const safeName = name.replace(/'/g,"\\'");
  return `<div class="flex items-center justify-between" style="padding:10px 0;border-bottom:1px solid var(--border)">
    <div class="flex items-center gap8"><span>${ico[status]}</span><div><div class="text-sm">${name}</div><div class="text-xs text-muted">${type} · ${size}</div></div></div>
    ${status==='active'?`<button class="btn btn-ghost btn-sm" onclick="downloadGenericDocument('${safeName}')">⬇</button>`:status==='pending'?`<span class="status-pill s-pending" style="font-size:10px">En attente</span>`:`<span class="text-xs text-muted">Non disponible</span>`}
  </div>`;
}

const STUDENT_PROFILE_DOC_SLOTS = [
  { category: 'cv', label: 'Curriculum Vitae' },
  { category: 'motivation', label: 'Lettre de motivation' },
  { category: 'notes', label: 'Relevé de notes' },
  { category: 'inscription', label: 'Attestation inscription' },
];

function formatFileSize(bytes) {
  const n = Number(bytes) || 0;
  if (n <= 0) return '—';
  if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + ' MB';
  if (n >= 1024) return Math.round(n / 1024) + ' Ko';
  return n + ' o';
}

function mimeTypeToDocType(mime) {
  const m = String(mime || '').toLowerCase();
  if (m === 'application/pdf') return 'PDF';
  if (m.startsWith('image/')) return m.split('/')[1].toUpperCase();
  return 'Fichier';
}

function getStudentProfileDocsList() {
  return Array.isArray(state.studentProfileDocs) ? state.studentProfileDocs : [];
}

function findStudentProfileDocByCategory(category) {
  return getStudentProfileDocsList().find(function(d) { return d.category === category; }) || null;
}

function renderStudentProfileDocumentsBlock() {
  const docs = getStudentProfileDocsList();
  const otherDocs = docs.filter(function(d) {
    return !STUDENT_PROFILE_DOC_SLOTS.some(function(s) { return s.category === d.category; });
  });

  const slotRows = STUDENT_PROFILE_DOC_SLOTS.map(function(slot) {
    const doc = findStudentProfileDocByCategory(slot.category);
    if (doc) {
      return studentProfileDocRow(doc);
    }
    return `<div class="flex items-center justify-between" style="padding:10px 0;border-bottom:1px solid var(--border)">
      <div class="flex items-center gap8"><span>⏳</span><div><div class="text-sm">${slot.label}</div><div class="text-xs text-muted">Non déposé</div></div></div>
      <button class="btn btn-cyan btn-sm" onclick="openAddStudentDocumentModal('${slot.category}')">📤 Déposer</button>
    </div>`;
  }).join('');

  const otherRows = otherDocs.map(studentProfileDocRow).join('');

  return `${slotRows}${otherRows}
    <p class="text-xs text-muted" style="margin-top:12px;line-height:1.5">Formats acceptés : PDF, JPEG, PNG, WebP — visible par les entreprises lors de vos candidatures.</p>
    <div style="margin-top:12px"><button class="btn btn-ghost w-full" onclick="openAddStudentDocumentModal('other')">+ Ajouter un document</button></div>`;
}

function studentProfileDocRow(doc) {
  const id = String(doc.id || '').replace(/'/g, '');
  const label = (doc.label || 'Document').replace(/</g, '&lt;');
  const typeLabel = mimeTypeToDocType(doc.mimeType);
  const sizeLabel = formatFileSize(doc.size);
  const dateLabel = doc.uploadedAt ? formatStageDate(doc.uploadedAt) : '';
  const meta = [typeLabel, sizeLabel, dateLabel].filter(Boolean).join(' · ');
  return `<div class="flex items-center justify-between" style="padding:10px 0;border-bottom:1px solid var(--border);gap:8px;flex-wrap:wrap">
    <div class="flex items-center gap8"><span>📄</span><div><div class="text-sm">${label}</div><div class="text-xs text-muted">${meta}</div></div></div>
    <div class="flex gap4">
      <button class="btn btn-ghost btn-sm" onclick="downloadStudentProfileDocument('${id}')">⬇</button>
      <button class="btn btn-ghost btn-sm" onclick="openAddStudentDocumentModal('${doc.category || 'other'}', '${id}')">↻</button>
      <button class="btn btn-ghost btn-sm" onclick="deleteStudentProfileDocument('${id}')" title="Supprimer">🗑</button>
    </div>
  </div>`;
}

function studentProfileDocQueryParams() {
  const u = state.user || {};
  const q = new URLSearchParams();
  const mat = typeof normalizeStudentMatricule === 'function'
    ? normalizeStudentMatricule(u.matricule || u.login_id || '')
    : String(u.matricule || '').trim();
  if (mat) q.set('matricule', mat);
  if (u.name) q.set('studentName', u.name.trim());
  return q;
}

function openAddStudentDocumentModal(presetCategory, replaceDocId) {
  const u = state.user;
  if (!u || state.role !== 'etudiant') {
    showToast('⚠️ Connectez-vous avec votre compte étudiant');
    return;
  }
  const cat = presetCategory || 'other';
  const slot = STUDENT_PROFILE_DOC_SLOTS.find(function(s) { return s.category === cat; });
  const modal = document.getElementById('demandeModal');
  const title = document.getElementById('demandeModalTitle');
  const content = document.getElementById('demandeModalContent');
  if (!modal || !content) {
    showToast('⚠️ Modale indisponible');
    return;
  }
  state.pendingStudentDocReplaceId = replaceDocId || null;
  if (title) title.textContent = replaceDocId ? '📄 Remplacer le document' : '📤 Ajouter un document';
  const categoryOptions = STUDENT_PROFILE_DOC_SLOTS.map(function(s) {
    return `<option value="${s.category}" ${s.category === cat ? 'selected' : ''}>${s.label}</option>`;
  }).join('') + `<option value="other" ${cat === 'other' ? 'selected' : ''}>Autre document</option>`;

  content.innerHTML = `
    <div class="form-group">
      <label class="form-label">Type de document *</label>
      <select id="studentDocCategory" class="form-input" onchange="toggleStudentDocCustomLabel()">${categoryOptions}</select>
    </div>
    <div class="form-group" id="studentDocCustomLabelWrap" style="display:${cat === 'other' ? 'block' : 'none'}">
      <label class="form-label">Intitulé du document *</label>
      <input id="studentDocCustomLabel" class="form-input" placeholder="Ex: Certificat de scolarité">
    </div>
    <div class="form-group">
      <label class="form-label">Fichier * (PDF ou image)</label>
      <input type="file" id="studentDocFile" class="form-input" accept=".pdf,application/pdf,image/jpeg,image/png,image/webp">
    </div>
    <p class="text-xs text-muted">${slot ? 'Remplace automatiquement l\'ancien fichier de cette catégorie.' : 'Le document sera enregistré sur votre profil StageFlow.'}</p>
    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px">
      <button class="btn btn-ghost" onclick="closeOverlay('demandeModal')">Annuler</button>
      <button class="btn btn-cyan" onclick="submitStudentDocumentUpload()">📤 Enregistrer</button>
    </div>`;
  modal.classList.add('open');
}

function toggleStudentDocCustomLabel() {
  const cat = document.getElementById('studentDocCategory')?.value || 'other';
  const wrap = document.getElementById('studentDocCustomLabelWrap');
  if (wrap) wrap.style.display = cat === 'other' ? 'block' : 'none';
}

function readFileAsBase64(file) {
  return new Promise(function(resolve, reject) {
    const reader = new FileReader();
    reader.onload = function() {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = function() { reject(new Error('Lecture du fichier impossible')); };
    reader.readAsDataURL(file);
  });
}

async function submitStudentDocumentUpload() {
  const u = state.user;
  if (!u) return;
  const fileInput = document.getElementById('studentDocFile');
  const file = fileInput && fileInput.files && fileInput.files[0];
  if (!file) {
    showToast('⚠️ Choisissez un fichier');
    return;
  }
  const allowed = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
  const mime = file.type || 'application/pdf';
  if (!allowed.includes(mime)) {
    showToast('⚠️ Format non autorisé (PDF, JPEG, PNG, WebP)');
    return;
  }

  const category = document.getElementById('studentDocCategory')?.value || 'other';
  const slot = STUDENT_PROFILE_DOC_SLOTS.find(function(s) { return s.category === category; });
  let label = slot ? slot.label : (document.getElementById('studentDocCustomLabel')?.value || '').trim();
  if (category === 'other' && !label) {
    showToast('⚠️ Indiquez le nom du document');
    return;
  }

  showToast('⏳ Envoi en cours…');
  try {
    const dataBase64 = await readFileAsBase64(file);
    const matricule = typeof normalizeStudentMatricule === 'function'
      ? normalizeStudentMatricule(u.matricule || u.login_id || '')
      : String(u.matricule || '').trim();
    const payload = {
      matricule,
      studentName: u.name,
      category,
      label,
      fileName: file.name,
      mimeType: mime,
      dataBase64,
    };
    const data = await apiJson('/api/etudiant/documents', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    state.studentProfileDocs = data.documents || [];
    if (data.document && typeof persistStudentProfileDocsLocal === 'function') {
      await persistStudentProfileDocsLocal(state.studentProfileDocs, { [data.document.id]: dataBase64 });
    }
    closeOverlay('demandeModal');
    showToast('✅ Document enregistré');
    navigateTo('profil');
  } catch (err) {
    console.warn('[StageFlow] Upload document:', err.message);
    showToast('⚠️ ' + (err.message || 'Échec de l\'envoi'));
  }
}

function normalizeBase64Input(base64) {
  return String(base64 || '').replace(/^data:[^;]+;base64,/, '').replace(/\s/g, '');
}

function base64ToUint8Array(base64) {
  const clean = normalizeBase64Input(base64);
  if (!clean) return new Uint8Array(0);
  const bin = atob(clean);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function downloadBlob(blob, fileName) {
  if (!blob || blob.size < 1) {
    showToast('⚠️ Fichier vide ou illisible — redéposez le document');
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName || 'document.pdf';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(function() { URL.revokeObjectURL(url); }, 120000);
}

function triggerDownloadBase64File(base64, fileName, mimeType) {
  const bytes = base64ToUint8Array(base64);
  if (!bytes.length) {
    showToast('⚠️ Fichier vide — redéposez le document');
    return;
  }
  const mime = mimeType || 'application/octet-stream';
  if (mime === 'application/pdf' && bytes[0] !== 0x25) {
    showToast('⚠️ PDF invalide en base — supprimez et téléversez à nouveau');
    return;
  }
  downloadBlob(new Blob([bytes], { type: mime }), fileName);
}

async function downloadStudentProfileDocument(docId) {
  const u = state.user;
  if (!u || !docId) return;
  const summary = getStudentProfileDocsList().find(function(d) { return d.id === docId; });
  const defaultName = summary?.fileName || 'document.pdf';
  const defaultMime = summary?.mimeType || 'application/pdf';
  showToast('⏳ Téléchargement…');
  const fileUrl = API_BASE + '/api/etudiant/documents/' + encodeURIComponent(docId) + '/file';
  const fileHeaders = {};
  if (typeof getAppAuthToken === 'function') {
    const tok = getAppAuthToken('etudiant');
    if (tok) fileHeaders.Authorization = 'Bearer ' + tok;
  }
  try {
    const res = await fetch(fileUrl, { headers: fileHeaders });
    if (!res.ok) {
      let msg = 'Impossible de télécharger';
      try {
        const errJson = await res.json();
        msg = errJson.error || msg;
      } catch (_) {}
      throw new Error(msg);
    }
    const blob = await res.blob();
    if (blob.size < 50) throw new Error('Fichier vide en base — redéposez le document');
    let name = defaultName;
    const disp = res.headers.get('Content-Disposition') || '';
    const m = /filename\*=UTF-8''([^;]+)|filename="([^"]+)"/i.exec(disp);
    if (m) name = decodeURIComponent(m[1] || m[2] || name);
    downloadBlob(blob, name);
    showToast('✅ Téléchargement lancé');
    return;
  } catch (err) {
    console.warn('[StageFlow] Download document file:', err.message);
  }
  const local = typeof getLocalStudentProfileDocFile === 'function' ? getLocalStudentProfileDocFile(docId) : null;
  if (local) {
    triggerDownloadBase64File(local, defaultName, defaultMime);
    showToast('✅ Téléchargement (copie locale)');
    return;
  }
  try {
    const data = await apiJson('/api/etudiant/documents/' + encodeURIComponent(docId));
    const doc = data.document;
    if (doc && doc.dataBase64) {
      triggerDownloadBase64File(doc.dataBase64, doc.fileName || defaultName, doc.mimeType || defaultMime);
      showToast('✅ Téléchargement lancé');
      return;
    }
  } catch (_) {}
  showToast('⚠️ Document introuvable — redéposez le fichier depuis Mon profil');
}

async function deleteStudentProfileDocument(docId) {
  const u = state.user;
  if (!u || !docId) return;
  if (!confirm('Supprimer ce document de votre profil ?')) return;
  try {
    const data = await apiJson('/api/etudiant/documents/' + encodeURIComponent(docId), {
      method: 'DELETE',
    });
    state.studentProfileDocs = data.documents || [];
    if (typeof persistStudentProfileDocsLocal === 'function') {
      await persistStudentProfileDocsLocal(state.studentProfileDocs);
    }
    showToast('🗑️ Document supprimé');
    navigateTo('profil');
  } catch (err) {
    showToast('⚠️ ' + (err.message || 'Suppression impossible'));
  }
}

function progressRow(label,val){
  const c=val===100?'var(--success)':val===0?'var(--border)':'var(--cyan)';
  return `<div style="margin-bottom:12px">
    <div class="flex justify-between mb8"><span class="text-sm">${label}</span><span class="text-xs text-muted">${val}%</span></div>
    <div class="progress-wrap"><div class="progress-bar" style="width:${val}%;background:${c}"></div></div>
  </div>`;
}

// ──────────────────────────────────
// NOTATION DES ENTREPRISES PAR ÉTOILES
// ──────────────────────────────────
function starRatingHTML(companyId, currentValue, interactive){
  const stars = [1,2,3,4,5].map(i=>{
    const filled = i <= currentValue;
    return interactive
      ? `<span class="star-input ${filled?'filled':''}" onclick="rateCompany(${companyId},${i})" title="${i} étoile${i>1?'s':''}">★</span>`
      : `<span class="star-display ${filled?'filled':''}">★</span>`;
  }).join('');
  const label = currentValue
    ? `<span class="text-xs text-muted" style="margin-left:8px">Votre note : ${currentValue}/5</span>`
    : `<span class="text-xs text-muted" style="margin-left:8px">${interactive?'Cliquez pour noter':'Pas encore noté'}</span>`;
  return `<div class="star-rating">${stars}${label}</div>`;
}

function companyLogoMarkup(companyName, logoUrl, sizePx) {
  const sz = sizePx || 52;
  const url = (logoUrl || '').trim();
  if (url) {
    return '<div class="company-logo-img"><img src="' + url.replace(/"/g, '&quot;') + '" alt="" style="width:' + sz + 'px;height:' + sz + 'px;object-fit:contain;border-radius:8px;background:#fff"></div>';
  }
  const logo = companyLogos[companyName];
  if (logo && logo.svg) return '<div class="company-logo-img">' + logo.svg + '</div>';
  const initials = String(companyName || 'EN').slice(0, 2).toUpperCase();
  return '<div class="company-logo-img fallback" style="background:var(--navy);color:var(--cyan);width:' + sz + 'px;height:' + sz + 'px;display:flex;align-items:center;justify-content:center;border-radius:8px;font-weight:700">' + initials + '</div>';
}

function companyCardHTML(c){
  const logoHTML = companyLogoMarkup(c.name, c.logoUrl, 52);
  const safeName = c.name.replace(/'/g, "\\'");
  const ratingInfo = c.studentRatingsCount
    ? `★ ${c.rating} <span class="text-muted">(${c.studentRatingsCount} avis étudiant${c.studentRatingsCount>1?'s':''})</span>`
    : `★ ${c.rating}`;
  return `<div class="company-card" onclick="openDemande(${c.id},'${safeName}')">
    ${logoHTML}
    <h4>${c.name}</h4>
    <div class="sector">📍 ${c.wilaya} · ${c.sector}</div>
    <div class="text-xs" style="color:var(--cyan2);font-weight:500;margin-bottom:6px">${c.domain||''}</div>
    <div class="flex items-center gap8 mb8">
      <span class="text-xs" style="color:var(--accent)">${ratingInfo}</span>
      <span class="text-xs text-muted">${c.offers} offre(s)</span>
    </div>
    <div class="tags">${c.tags.map(t=>`<span class="tag">${t}</span>`).join('')}</div>
  </div>`;
}

function rateCompany(companyId, value){
  const studentName = etu().name;
  persistCompanyRating(companyId, studentName, value).then(()=>{
    showToast(`⭐ Merci ! Vous avez noté cette entreprise ${value}/5`);
    const widget = document.getElementById('companyRatingWidget');
    if(widget) widget.innerHTML = starRatingHTML(companyId, value, true);
    refreshCurrentView();
  });
}

function universityStudentSearchHaystack(s) {
  return [
    s.name, s.specialty, s.departement, s.faculte, s.company, s.theme, s.matricule, s.email
  ].filter(Boolean).join(' ').toLowerCase();
}

function universityStudentIsPlaced(s) {
  const st = String(s.status || '').toLowerCase();
  if (['accepted', 'active', 'archived', 'signed'].includes(st)) return true;
  const co = String(s.company || '').trim().toLowerCase();
  return co.length > 0 && !co.includes('recherche');
}

function universityStudentIsSearching(s) {
  const co = String(s.company || '').trim().toLowerCase();
  if (co.includes('recherche')) return true;
  if (!co) return true;
  const st = String(s.status || '').toLowerCase();
  return st === 'pending' && !universityStudentIsPlaced(s);
}

function universityStudentTableRowHTML(s, showDept) {
  return `<tr>
          <td><strong>${s.name}</strong></td>
          <td>${s.specialty || '—'}</td>
          ${showDept ? `<td class="text-xs">${s.departement || '—'}</td>` : ''}
          <td>${s.company || '—'}</td>
          <td>${statusPill(s.status)}</td>
        </tr>`;
}

function filterUniversityStudents() {
  const q = (document.getElementById('univStudentSearch')?.value || '').toLowerCase().trim();
  const statusFilter = document.getElementById('univStudentStatusFilter')?.value || '';
  const tbody = document.getElementById('univStudentTableBody');
  if (!tbody || typeof filterByScope !== 'function' || typeof getUniversityStudents !== 'function') return;

  const showDept = state.user && state.user.type !== 'departement';
  const colSpan = showDept ? 5 : 4;
  let list = filterByScope(getUniversityStudents(), state.user);

  list = list.filter(function(s) {
    if (q && !universityStudentSearchHaystack(s).includes(q)) return false;
    if (statusFilter === 'placed') return universityStudentIsPlaced(s);
    if (statusFilter === 'search') return universityStudentIsSearching(s);
    if (statusFilter === 'pending') return String(s.status || '').toLowerCase() === 'pending';
    return true;
  });

  tbody.innerHTML = list.length
    ? list.map(function(s) { return universityStudentTableRowHTML(s, showDept); }).join('')
    : `<tr><td colspan="${colSpan}" style="text-align:center;color:var(--text3);padding:24px">Aucun étudiant ne correspond à votre recherche</td></tr>`;
}

function filterCompanies(){
  const q = (document.getElementById('searchInput')?.value||'').toLowerCase().trim();
  const domain = document.getElementById('domainFilter')?.value || 'Tous les domaines';
  const wilaya = document.getElementById('wilayaFilter')?.value || 'Toutes les wilayas';
  const source = typeof getRegisteredCompanies === 'function' ? getRegisteredCompanies() : companies.filter(function(c) { return c.fromDb; });

  const filtered = source.filter(c=>{
    const matchesQuery = !q || c.name.toLowerCase().includes(q) || c.sector.toLowerCase().includes(q)
      || (c.domain||'').toLowerCase().includes(q) || c.tags.some(t=>t.toLowerCase().includes(q));
    const matchesDomain = domain==='Tous les domaines' || c.domain===domain;
    const matchesWilaya = wilaya==='Toutes les wilayas' || c.wilaya===wilaya;
    return matchesQuery && matchesDomain && matchesWilaya;
  });

  const grid = document.getElementById('companyGrid');
  if(!grid) return;
  if (!source.length) {
    grid.innerHTML = typeof companiesSearchEmptyHTML === 'function' ? companiesSearchEmptyHTML() : '<div class="empty-state" style="grid-column:1/-1"><p>Aucune entreprise inscrite</p></div>';
    return;
  }
  grid.innerHTML = filtered.length
    ? filtered.map(c=>companyCardHTML(c)).join('')
    : `<div class="empty-state" style="grid-column:1/-1"><div class="ico">🔍</div><p>Aucun résultat pour ces critères</p></div>`;
}

function barChart(data){
  const max=Math.max(...data.map(d=>d.v));
  return `<div style="display:flex;flex-direction:column;gap:8px;margin-top:8px">${data.map(d=>`<div>
    <div class="flex justify-between mb4" style="margin-bottom:4px"><span class="text-xs">${d.l}</span><span class="text-xs text-muted">${d.v}%</span></div>
    <div class="progress-wrap"><div class="progress-bar" style="width:${d.v}%;background:${d.v===max?'var(--navy)':'var(--cyan)'}"></div></div>
  </div>`).join('')}</div>`;
}

function buildNotifList(){
  let list = notifications[state.role]||[];
  let dynamicNotifs = [];
  if (state.role === 'etudiant' && state.user && typeof buildStudentDashboardNotifs === 'function') {
    dynamicNotifs = buildStudentDashboardNotifs(state.user);
    list = [];
  } else if (state.role === 'entreprise' && state.user && typeof buildEntrepriseDashboardNotifs === 'function') {
    dynamicNotifs = buildEntrepriseDashboardNotifs();
    list = dynamicNotifs.length ? [] : (notifications.entreprise || []);
  } else if(state.role==='universite' && state.user && state.user.type!=='universite'){
    dynamicNotifs = (sharedData.universityNotifications||[])
      .filter(n=> faculteMatches(state.user.faculte, n.faculte) &&
        (state.user.type==='faculte' || departementMatches(state.user.departement, n.departement)))
      .map(n=>({
        icon: n.conventionGenerated ? '📄' : '🔔',
        color: n.conventionGenerated ? '#D1FAE5' : '#FFF3CD',
        text: n.conventionGenerated
          ? `Convention créée automatiquement — ${n.studentLabel} × ${n.company}${n.conventionReference ? ' ('+n.conventionReference+')' : ''}`
          : `Nouvel accord : ${n.studentLabel} × ${n.company}`,
        time: 'Temps réel',
        read: n.conventionGenerated
      }));
  }
  const allNotifs = [...dynamicNotifs, ...list];
  // Met à jour le badge (point rouge) si notifications non lues
  const notifDot = document.querySelector('.notif-dot');
  if(notifDot) notifDot.style.display = allNotifs.some(n=>!n.read) ? 'block' : 'none';
  document.getElementById('notifList').innerHTML = allNotifs.length
    ? allNotifs.map(n=>`
        <div class="notif-item ${n.read?'':'notif-unread'}">
          <div class="notif-ico" style="background:${n.color}">${n.icon}</div>
          <div><p>${n.text}</p><div class="time">${n.time}</div></div>
        </div>`).join('')
    : `<div class="empty-state" style="padding:24px"><div class="ico">🔔</div><p>Aucune notification</p></div>`;
}

function openDemande(id,name){
  if (studentStageIsLocked()) {
    showToast('🔒 Convention signée — vous ne pouvez plus postuler à un autre stage');
    return;
  }
  const company = companies.find(function(c) { return Number(c.id) === Number(id); });
  if (!company || !company.fromDb) {
    showToast('⚠️ Entreprise indisponible — rechargez la liste depuis le menu Recherche');
    return;
  }
  state.currentCompanyId = company.id;
  state.currentCompanyName = company.name || name;
  const u = etu();
  document.getElementById('demandeModalTitle').textContent = `Postuler chez ${state.currentCompanyName}`;
  document.getElementById('demandeModalContent').innerHTML = `
    <div class="form-group"><label class="form-label">Thème proposé</label><input id="demandeTheme" class="form-input" value="${u.theme || ''}"></div>
    <div class="form-group"><label class="form-label">Durée souhaitée</label><input id="demandeDuree" class="form-input" value="${u.periode || '2 mois'}"></div>
    <div class="form-group"><label class="form-label">Message de motivation</label><textarea id="demandeMessage" class="form-textarea" placeholder="Vos motivations...">${buildLettreEnvoiCourte(u, name)}</textarea></div>
    <div class="sign-info-box">
      <span style="font-size:16px;flex-shrink:0">📝</span>
      <span>Une lettre d'envoi complète sera générée automatiquement à partir de votre profil (${formatStudentGroupLabel(u)}) et envoyée avec votre candidature.</span>
    </div>
    <div style="display:flex;justify-content:flex-end;gap:8px">
      <button class="btn btn-ghost" onclick="closeOverlay('demandeModal')">Annuler</button>
      <button class="btn btn-cyan" onclick="submitDemande('${state.currentCompanyName.replace(/'/g, "\\'")}')">📩 Envoyer la candidature</button>
    </div>`;
  document.getElementById('demandeModal').classList.add('open');
}

// Génère une lettre d'envoi courte (aperçu dans le formulaire de candidature)
function buildLettreEnvoiCourte(u, companyName){
  return `Madame, Monsieur,\n\nJe suis ${u.name}${formatStudentGroupShort(u) ? ' (' + formatStudentGroupShort(u) + ')' : ''}, étudiant(e) en ${u.specialty||'spécialité non précisée'} à ${u.university||'mon université'}. Je sollicite un stage de fin d'études chez ${companyName} dans le cadre de mon PFE portant sur : « ${u.theme||'thème à préciser'} ».\n\nDans l'attente de votre retour favorable, je vous prie d'agréer mes salutations distinguées.`;
}

function buildDemandeMotivationFallback(d) {
  const name = d.studentLabel || d.studentName || 'Étudiant(e)';
  const company = d.company || 'votre entreprise';
  const theme = d.theme || '—';
  const lines = [
    'Madame, Monsieur,',
    '',
    'Je suis ' + name + ', et je sollicite un stage de fin d\'études au sein de ' + company + '.',
    '',
    'Thème proposé : « ' + theme + ' ».',
    'Durée souhaitée : ' + (d.duree || '2 mois') + '.',
  ];
  if (d.faculte) lines.push('Faculté : ' + d.faculte + '.');
  if (d.departement) lines.push('Spécialité / département : ' + d.departement + '.');
  lines.push('', 'Cordialement,', name);
  return lines.join('\n');
}

function resolveDemandeMotivationText(d) {
  const msg = String(d.message || '').trim();
  if (msg) return msg;
  const cached = typeof sharedData !== 'undefined' && sharedData.demandeStates && sharedData.demandeStates[d.id];
  if (cached && String(cached.message || '').trim()) return String(cached.message).trim();
  return buildDemandeMotivationFallback(d);
}

function openEntrepriseDemandeView(demandeId) {
  const d = demandes.find(function(x) { return x.id === demandeId; });
  if (!d) {
    showToast('⚠️ Demande introuvable');
    return;
  }
  const modal = document.getElementById('demandeModal');
  const title = document.getElementById('demandeModalTitle');
  const content = document.getElementById('demandeModalContent');
  if (!modal || !content) {
    showToast('⚠️ Impossible d\'ouvrir la candidature');
    return;
  }
  const label = d.studentLabel || d.studentName || 'Étudiant(e)';
  if (title) title.textContent = '📩 Candidature — ' + label;
  const motivationRaw = resolveDemandeMotivationText(d);
  const fromFallback = !String(d.message || '').trim();
  const safeMsg = String(motivationRaw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const safeTheme = String(d.theme || '—').replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const acad = [d.faculte, d.departement].filter(Boolean).join(' · ');
  content.innerHTML = `
    <div class="text-xs text-muted mb12">Reçue le ${d.date || '—'} · ${statusPill(d.status)}</div>
    <div class="form-row mb12">
      <div class="form-group"><label class="form-label">Étudiant(e)</label><div class="form-input" style="background:var(--bg2)">${label}</div></div>
      <div class="form-group"><label class="form-label">Durée souhaitée</label><div class="form-input" style="background:var(--bg2)">${d.duree || '—'}</div></div>
    </div>
    <div class="form-group"><label class="form-label">Thème PFE</label><div class="form-input" style="background:var(--bg2)">${safeTheme}</div></div>
    ${acad ? `<p class="text-xs text-muted mb12">${acad}</p>` : ''}
    ${fromFallback ? '<p class="text-xs text-muted mb8">Le message original n\'était pas archivé en base — texte reconstitué à partir de la candidature. Les prochains envois incluront le message complet.</p>' : ''}
    <div class="form-group"><label class="form-label">Lettre / message de motivation</label><div class="form-textarea" style="background:var(--bg2);min-height:200px;white-space:pre-wrap;line-height:1.6">${safeMsg}</div></div>
    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px;flex-wrap:wrap">
      <button class="btn btn-ghost" onclick="closeOverlay('demandeModal')">Fermer</button>
      ${d.status === 'pending' ? `
        <button class="btn btn-cyan btn-sm" onclick="closeOverlay('demandeModal');openAcceptDemandeModal(${d.id})">✓ Accepter</button>
        <button class="btn btn-danger btn-sm" onclick="closeOverlay('demandeModal');refuserDemandeById(${d.id})">Refuser</button>
      ` : ''}
    </div>`;
  modal.classList.add('open');
}

async function submitDemande(companyName){
  const u = etu();
  const theme = document.getElementById('demandeTheme')?.value.trim() || u.theme;
  const message = document.getElementById('demandeMessage')?.value.trim();
  const entId = state.currentCompanyId;

  if (!entId) {
    showToast('⚠️ Entreprise invalide — rechargez la liste');
    return;
  }
  if (!theme) {
    showToast('⚠️ Indiquez un thème de stage');
    return;
  }
  if (studentStageIsLocked()) {
    showToast('🔒 Convention signée (entreprise + université) — un seul stage autorisé');
    return;
  }

  const duree = document.getElementById('demandeDuree')?.value.trim() || '2 mois';

  try {
    const data = await apiJson('/api/demandes', {
      method: 'POST',
      body: JSON.stringify({
        entrepriseId: entId,
        entrepriseNom: companyName,
        studentName: u.name,
        studentLabel: formatStudentGroupLabel(u),
        studentId: u.id || null,
        theme,
        message,
        duree,
        faculte: (u.faculte || '').trim(),
        departement: (u.departement || u.dept || u.specialty || '').trim(),
      }),
    });
    demandes.push(data.demande);
    persistDemandeState(data.demande.id);
    closeOverlay('demandeModal');
    showToast(`📩 Candidature envoyée à ${companyName} — transmise immédiatement à l'entreprise`);
    refreshCurrentView();
  } catch (err) {
    showToast('❌ ' + (err.message || 'Envoi impossible — vérifiez que le Backend tourne'));
  }
}

function annulerDemande(id){
  annulerDemandeById(id);
}

async function annulerDemandeById(id){
  const d = demandes.find(x=>x.id===id);
  if(!d){ showToast('⚠️ Demande introuvable'); return; }
  if(d.status !== 'pending'){
    showToast('ℹ️ Seules les demandes en attente peuvent être annulées');
    return;
  }
  const u = etu();
  if(!u || !u.name){
    showToast('⚠️ Connectez-vous en tant qu\'étudiant');
    return;
  }

  try {
    const data = await apiJson('/api/demandes/' + id + '/cancel', {
      method: 'PATCH',
      body: JSON.stringify({}),
    });
    mergeDemandeFromApi(id, data.demande);
    persistDemandeState(id);
    showToast(`🗑️ Demande à ${d.company} annulée — enregistrée en base`);
    refreshCurrentView();
  } catch (err) {
    showToast('❌ ' + (err.message || 'Annulation impossible'));
  }
}

// Annule automatiquement toutes les demandes en attente une fois qu'un accord est trouvé
async function annulerAutresDemandes(){
  const u = etu();
  if(!u || !u.name){ showToast('⚠️ Connectez-vous en tant qu\'étudiant'); return; }
  const pendingOnes = (typeof getStudentDemandes === 'function' ? getStudentDemandes(u) : demandes.filter(d=>(d.studentName||'')===u.name))
    .filter(d=>d.status==='pending');
  if(!pendingOnes.length){ showToast('ℹ️ Aucune autre demande en attente'); return; }

  try {
    for (const d of pendingOnes) {
      const data = await apiJson('/api/demandes/' + d.id + '/cancel', {
        method: 'PATCH',
        body: JSON.stringify({}),
      });
      mergeDemandeFromApi(d.id, data.demande);
      persistDemandeState(d.id);
    }
    showToast(`🗑️ ${pendingOnes.length} demande(s) en attente annulée(s) — vous avez déjà un accord`);
    refreshCurrentView();
  } catch (err) {
    showToast('❌ ' + (err.message || 'Annulation impossible'));
  }
}

function accepterDemande(n){
  // Lien réel : la demande étudiante en attente (Djezzy) côté entreprise/université
  const d = demandes.find(x=>x.status==='pending');
  if(d){
    d.status = 'accepted';
    persistDemandeState(d.id);
    // Notifie l'université (faculté/département de l'étudiant) du nouvel accord
    notifyUniversityOfAccord(d);
    showToast(`✅ Demande acceptée — visible côté étudiant et université`);
  } else {
    showToast(`✅ Demande de ${n} acceptée — convention en cours de génération`);
  }
  refreshCurrentView();
}

function escapeHtmlAttr(value) {
  return String(value || '').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

// Ouvre la modale pour désigner l'encadrant entreprise avant acceptation
function openAcceptDemandeModal(demandeId) {
  const d = demandes.find(x => x.id === demandeId);
  if (!d) { showToast('⚠️ Demande introuvable'); return; }
  if (d.status !== 'pending') { showToast('ℹ️ Cette demande a déjà été traitée'); return; }

  state.pendingAcceptDemandeId = demandeId;
  const defaultEnc = state.user?.encadrant_stage || state.user?.encadrant_ent || '';
  const modal = document.getElementById('childAccountModal');
  const title = document.getElementById('childAccountModalTitle');
  const content = document.getElementById('childAccountModalContent');
  if (!modal || !content) {
    accepterDemandeById(demandeId, defaultEnc);
    return;
  }

  if (title) title.textContent = '✅ Accepter la candidature';
  content.innerHTML = `
    <p class="text-sm text-muted mb16">Indiquez l'encadrant entreprise. Dès validation, la demande est acceptée et la convention est créée automatiquement.</p>
    <div style="background:var(--bg2);border-radius:var(--r2);padding:12px 14px;margin-bottom:14px">
      <div class="text-sm"><strong>${d.studentLabel || d.studentName || '—'}</strong></div>
      <div class="text-xs text-muted mt4">${d.theme || '—'}</div>
      ${d.duree ? `<div class="text-xs text-muted">Durée : ${d.duree}</div>` : ''}
    </div>
    <div class="form-group">
      <label class="form-label">Encadrant entreprise *</label>
      <input id="acceptDemandeEncadrant" class="form-input" value="${escapeHtmlAttr(defaultEnc)}" placeholder="Ex: M. Hamouchi — Directeur Marketing">
    </div>
    <p class="text-xs text-muted">Cet encadrant sera mentionné sur la convention de stage.</p>
    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px">
      <button class="btn btn-ghost" onclick="closeOverlay('childAccountModal')">Annuler</button>
      <button class="btn btn-success" onclick="submitAcceptDemande()">✓ Accepter</button>
    </div>`;
  modal.classList.add('open');
  setTimeout(() => document.getElementById('acceptDemandeEncadrant')?.focus(), 100);
}

async function submitAcceptDemande() {
  const demandeId = state.pendingAcceptDemandeId;
  const encadrant = (document.getElementById('acceptDemandeEncadrant')?.value || '').trim();
  if (!demandeId) return;
  if (!encadrant) {
    showToast('⚠️ L\'encadrant entreprise est obligatoire pour accepter la demande');
    return;
  }
  closeOverlay('childAccountModal');
  state.pendingAcceptDemandeId = null;
  await accepterDemandeById(demandeId, encadrant);
}

// Accepte une demande précise par son id — enregistre en base + convention auto
async function accepterDemandeById(demandeId, encadrant){
  const d = demandes.find(x=>x.id===demandeId);
  if(!d){ showToast('⚠️ Demande introuvable'); return; }

  const entId = state.user && state.user.entrepriseId;
  if (!entId) {
    showToast('⚠️ Connectez-vous avec un compte entreprise');
    return;
  }

  const enc = (encadrant || '').trim();
  if (!enc) {
    openAcceptDemandeModal(demandeId);
    return;
  }

  try {
    const data = await apiJson('/api/demandes/' + demandeId + '/accept', {
      method: 'PATCH',
      body: JSON.stringify({
        entrepriseId: entId,
        encadrant: enc,
      }),
    });
    mergeDemandeFromApi(demandeId, data.demande);
    mergeConventionFromApi(data.convention);
    persistDemandeState(demandeId);
    await notifyUniversityOfAccord(data.demande, data.convention);
    const ref = data.convention && data.convention.reference ? data.convention.reference : '';
    showToast(ref
      ? `✅ Candidature acceptée — convention ${ref} créée automatiquement`
      : `✅ Candidature acceptée — ${data.demande.studentLabel||data.demande.studentName}`);
    refreshCurrentView();
    if (data.convention && data.convention.id) {
      setTimeout(() => openConventionById(data.convention.id), 400);
    }
  } catch (err) {
    const detail = err.details && err.details.detail;
    showToast('❌ ' + (err.message || 'Acceptation impossible') + (detail ? ' — ' + detail : ''));
  }
}

// Refuse une demande précise par son id — enregistre en base
async function refuserDemandeById(demandeId){
  const d = demandes.find(x=>x.id===demandeId);
  if(!d){ showToast('⚠️ Demande introuvable'); return; }

  const entId = state.user && state.user.entrepriseId;
  if (!entId) {
    showToast('⚠️ Connectez-vous avec un compte entreprise');
    return;
  }

  try {
    const data = await apiJson('/api/demandes/' + demandeId + '/reject', {
      method: 'PATCH',
      body: JSON.stringify({ entrepriseId: entId }),
    });
    mergeDemandeFromApi(demandeId, data.demande);
    persistDemandeState(demandeId);
    showToast(`❌ Demande de ${data.demande.studentLabel||data.demande.studentName} refusée — enregistrée en base`);
    refreshCurrentView();
  } catch (err) {
    showToast('❌ ' + (err.message || 'Refus impossible'));
  }
}

// Notifie l'université lorsqu'un accord étudiant/entreprise est trouvé (convention déjà créée si apiConvention)
async function notifyUniversityOfAccord(demande, apiConvention){
  const studentName  = demande.studentName;
  const studentLabel = demande.studentLabel || studentName;
  const studentProfile = Object.values(registeredAccounts.etudiant).find(s=>s.name===studentName) || null;
  const conv = apiConvention || null;
  if (conv && typeof mergeConventionFromApi === 'function') {
    mergeConventionFromApi(conv);
  }
  const notif = {
    id: 'accord-'+demande.id+'-'+Date.now(),
    demandeId: demande.id,
    studentName,
    studentLabel,
    studentEmail: studentProfile?.email || '',
    studentSpecialty: studentProfile?.specialty || '',
    studentUniversity: studentProfile?.university || 'Université Abderrahmane Mira — Béjaïa',
    studentMatricule: studentProfile?.matricule || '',
    company: demande.company,
    theme: demande.theme,
    encadrantEntreprise: demande.encadrant || ent().encadrant_stage || '',
    faculte: (conv && conv.faculte) || demande.faculte || studentProfile?.faculte || 'Faculté SHS',
    departement: (conv && conv.departement) || demande.departement || studentProfile?.dept || studentProfile?.departement || '',
    conventionGenerated: !!(conv && conv.id),
    generatedConventionId: conv && conv.id ? conv.id : null,
    conventionReference: conv && conv.reference ? conv.reference : null,
    read: !!(conv && conv.id),
  };
  sharedData.universityNotifications = sharedData.universityNotifications || [];
  sharedData.universityNotifications.push(notif);
  await persistSharedData();
}

// Génère la convention de stage suite à un accord — articles conformes au
// Décret exécutif n° 13-306 du 16 septembre 2013
async function genererConvention(notifId){
  const notif = (sharedData.universityNotifications||[]).find(n=>n.id===notifId);
  if(!notif){ showToast('⚠️ Notification introuvable'); return; }
  if(notif.conventionGenerated){ showToast('ℹ️ Convention déjà générée pour cet accord'); return; }

  const nextId = Math.max(...conventions.map(c=>c.id), ...(sharedData.generatedConventions||[]).map(c=>c.id), 0) + 1;
  const newConv = {
    id: nextId,
    etudiant: notif.studentLabel,
    studentEmail: notif.studentEmail || '',
    studentSpecialty: notif.studentSpecialty || '',
    studentUniversity: notif.studentUniversity || 'Université Abderrahmane Mira — Béjaïa',
    studentMatricule: notif.studentMatricule || '',
    company: notif.company,
    theme: notif.theme,
    encadrant_entreprise: notif.encadrantEntreprise || '',
    periode: 'À définir (Convention SF-2026-0' + (nextId+46) + ')',
    status: 'pending',
    signed_etudiant:false, signed_entreprise:false, signed_univ:false,
    faculte: notif.faculte, departement: notif.departement,
    legalBasis: "Décret exécutif n° 13-306 du 16 septembre 2013 fixant les conditions et modalités d'organisation des stages pratiques en milieu professionnel au profit des étudiants de l'enseignement supérieur"
  };

  conventions.push(newConv);
  sharedData.generatedConventions = sharedData.generatedConventions || [];
  sharedData.generatedConventions.push(JSON.parse(JSON.stringify(newConv)));
  notif.conventionGenerated = true;
  notif.read = true;
  notif.generatedConventionId = nextId;
  await persistSharedData();

  showToast(`📄 Convention SF-2026-0${nextId+46} générée — conforme au Décret exécutif n° 13-306 du 16/09/2013 — en attente de signatures`);
  refreshCurrentView();
}

function refuserDemande(n){
  const d = demandes.find(x=>x.status==='pending');
  if(d){
    d.status = 'rejected';
    persistDemandeState(d.id);
    showToast(`❌ Demande refusée — visible côté étudiant`);
  } else {
    showToast(`❌ Demande de ${n} refusée`);
  }
  refreshCurrentView();
}

function validerConvention(n){
  const conv = conventions.find(c=>c.etudiant===n);
  if(!conv){ showToast('⚠️ Convention introuvable'); return; }
  openConventionById(conv.id);
}

async function archiverConventionById(conventionId) {
  const conv = conventions.find(function(c) { return Number(c.id) === Number(conventionId); });
  if (!conv) {
    showToast('⚠️ Convention introuvable');
    return;
  }
  if (conv.status === 'archived') {
    showToast('ℹ️ Cette convention est déjà archivée');
    refreshCurrentView();
    return;
  }

  try {
    if (conv.fromDb && typeof apiJson === 'function') {
      const data = await apiJson('/api/conventions/' + conv.id + '/archive', { method: 'PATCH' });
      if (data.convention && typeof mergeConventionFromApi === 'function') {
        mergeConventionFromApi(data.convention);
      } else {
        conv.status = 'archived';
        if (!conv.archivedAt) conv.archivedAt = new Date().toISOString();
      }
    } else {
      conv.status = 'archived';
      if (!conv.archivedAt) conv.archivedAt = new Date().toISOString();
    }
    if (typeof persistConventionArchive === 'function') {
      await persistConventionArchive(conv.id);
    }
    if (state.role === 'entreprise' && state.user && typeof syncEntrepriseDataFromDb === 'function') {
      await syncEntrepriseDataFromDb(state.user);
    }
    if (state.role === 'universite' && typeof syncUniversiteFromDb === 'function') {
      await syncUniversiteFromDb();
    }
    const role = state.role === 'entreprise' ? 'entreprise' : 'université';
    const dest = role === 'entreprise' ? 'Archives conventions' : 'Archives GED';
    showToast('🗄️ Dossier de stage de ' + conv.etudiant + ' archivé — consultez « ' + dest + ' »');
    refreshCurrentView();
  } catch (err) {
    showToast('❌ ' + (err.message || 'Archivage impossible'));
  }
}

function archiverConvention(n){
  const conv = conventions.find(function(c) { return c.etudiant === n; });
  if (!conv && typeof studentNamesMatch === 'function') {
    const match = conventions.find(function(c) { return studentNamesMatch(c.etudiant, n); });
    if (match) return archiverConventionById(match.id);
  }
  if (conv) return archiverConventionById(conv.id);
  showToast('⚠️ Convention introuvable');
}
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// GÃ‰NÃ‰RATION PDF â€” helper partagÃ©
// Styles identiques Ã  l'aperÃ§u convention (html2pdf ne rÃ©sout pas les var CSS)
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function conventionPdfStyles() {
  return `
.pdf-preview{background:#fff;padding:32px 40px;font-family:Georgia,serif;line-height:1.8;font-size:13px;color:#0B1E3D;box-sizing:border-box}
.pdf-header{text-align:center;margin-bottom:28px;border-bottom:2px double #000;padding-bottom:16px}
.pdf-header .uni-name{font-size:12px;font-weight:bold;text-transform:uppercase;letter-spacing:.5px}
.pdf-header .doc-title{font-size:17px;font-weight:bold;margin:12px 0 4px}
.pdf-header .doc-ref{font-size:11px;color:#666;margin-top:6px}
.pdf-section{margin-bottom:18px}
.pdf-section h4{font-size:12px;font-weight:bold;text-transform:uppercase;margin-bottom:8px;background:#EBF0F8;padding:4px 8px;border-left:3px solid #0B1E3D}
.pdf-field{display:flex;gap:8px;margin-bottom:5px}
.pdf-field label{width:190px;flex-shrink:0;color:#555;font-size:12px}
.pdf-field .val{border-bottom:1px solid #999;flex:1;min-height:18px;color:#0B1E3D;font-weight:500;font-size:12px}
.pdf-sign-row{display:flex;justify-content:space-between;gap:40px;margin-top:28px}
.pdf-sign-row .sign-box-pdf{flex:0 0 42%}
.sign-box-pdf{border:1px solid #ccc;border-radius:6px;padding:12px;text-align:center}
.sign-box-pdf .role-lbl{font-size:10px;font-weight:bold;text-transform:uppercase;letter-spacing:.5px;color:#666;margin-bottom:6px}
.sign-box-pdf .sign-name{font-size:11px;color:#333;margin-bottom:8px}
.sign-box-pdf .sign-result{min-height:56px;border:1px dashed #ccc;border-radius:4px;display:flex;align-items:center;justify-content:center;font-size:10px;color:#aaa;background:#fafafa;padding:4px;flex-direction:column;gap:4px}
.sign-box-pdf .sign-result.done{background:#f0fff8;border-color:#00C48C;color:#00C48C}
.sign-box-pdf .sign-date{font-size:10px;color:#888;margin-top:4px}
.cert-badge{display:inline-flex;align-items:center;gap:6px;background:#D1FAE5;border-radius:20px;padding:4px 12px;font-size:11px;color:#065F46;font-weight:500;margin-top:8px}`;
}

function isCanvasMostlyBlank(canvas) {
  try {
    const ctx = canvas.getContext('2d');
    const w = Math.min(100, canvas.width);
    const h = Math.min(100, canvas.height);
    if (w < 1 || h < 1) return true;
    const data = ctx.getImageData(0, 0, w, h).data;
    let white = 0;
    const pixels = data.length / 4;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] > 248 && data[i + 1] > 248 && data[i + 2] > 248) white++;
    }
    return white / pixels > 0.97;
  } catch (e) {
    return false;
  }
}

function exportConventionPdfViaIframe(innerHtml, filename, title, stylesFn) {
  const styles = typeof stylesFn === 'function' ? stylesFn() : conventionPdfStyles();
  const useAttestation = stylesFn === attestationOfficialStyles;
  const bodyInner = useAttestation
    ? innerHtml
    : '<div class="pdf-preview">' + innerHtml + '</div>';
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText = 'position:fixed;left:0;top:0;width:794px;border:0;margin:0;padding:0;z-index:2147483647;background:#fff;';
  document.body.appendChild(iframe);

  const iwin = iframe.contentWindow;
  const idoc = iwin.document;
  idoc.open();
  idoc.write('<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>' + (title || 'Document') + '</title><style>' + styles + '</style></head><body style="margin:0;padding:' + (useAttestation ? '12px' : '0') + ';background:#fff;">' + bodyInner + '</body></html>');
  idoc.close();

  let done = false;
  const cleanup = function() {
    if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
  };
  const fallback = function() {
    if (done) return;
    done = true;
    cleanup();
    printFallback(innerHtml, title, useAttestation ? 'attestation' : 'convention');
  };

  const attempt = function() {
    if (done) return;
    const target = idoc.querySelector(useAttestation ? '.attestation-sheet' : '.pdf-preview') || idoc.body;
    if (!target || target.scrollHeight < 20) {
      fallback();
      return;
    }
    if (typeof html2pdf === 'undefined') {
      fallback();
      return;
    }
    const canvasOpts = {
      scale: 2,
      useCORS: true,
      allowTaint: true,
      backgroundColor: '#ffffff',
      scrollX: 0,
      scrollY: 0,
      width: target.scrollWidth || 794,
      height: target.scrollHeight,
      windowWidth: target.scrollWidth || 794,
      windowHeight: target.scrollHeight
    };
    const pdfOpts = {
      margin: [8, 8, 8, 8],
      filename: filename,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: canvasOpts,
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      pagebreak: { mode: ['css', 'legacy'] }
    };

    const savePdf = function() {
      html2pdf().set(pdfOpts).from(target).save().then(function() {
        if (done) return;
        done = true;
        showToast('âœ… ' + filename + ' tÃ©lÃ©chargÃ©');
        cleanup();
      }).catch(function(err) {
        console.error('html2pdf error:', err);
        fallback();
      });
    };

    const h2c = (typeof html2canvas !== 'undefined') ? html2canvas : (iwin && iwin.html2canvas);
    if (h2c) {
      h2c(target, canvasOpts).then(function(canvas) {
        if (isCanvasMostlyBlank(canvas)) {
          console.warn('PDF canvas blank â€” fallback impression');
          fallback();
          return;
        }
        savePdf();
      }).catch(function() { savePdf(); });
    } else {
      savePdf();
    }
  };

  iframe.onload = function() { setTimeout(attempt, 200); };
  setTimeout(attempt, 500);
}

function generatePdfFromElement(innerHtml, filename, title, options){
  options = options || {};
  const isAttestation = options.attestationPdf || (innerHtml && innerHtml.includes('attestation-sheet'));
  const isConvention = !isAttestation && (options.conventionPdf || (innerHtml && innerHtml.includes('pdf-header')));
  const runPrintFallback = function() { printFallback(innerHtml, title, isConvention || isAttestation); };

  if (!innerHtml || !String(innerHtml).trim()) {
    showToast('âš ï¸ Contenu PDF vide â€” ouvrez l\'aperÃ§u de la convention');
    return;
  }

  if (isConvention) {
    exportConventionPdfViaIframe(innerHtml, filename, title);
    return;
  }

  if (isAttestation) {
    printFallback(innerHtml, title || filename, 'attestation');
    return;
  }

  const wrapper = document.createElement('div');
  wrapper.id = 'sfPdfExportRoot';
  wrapper.className = 'pdf-preview';
  wrapper.setAttribute('aria-hidden', 'true');
  wrapper.style.cssText = 'position:fixed;left:0;top:0;width:794px;max-width:794px;background:#fff;z-index:2147483646;padding:0;margin:0;overflow:visible;';
  wrapper.innerHTML = innerHtml;
  document.body.appendChild(wrapper);

  const cleanup = function() {
    if (wrapper.parentNode) wrapper.parentNode.removeChild(wrapper);
  };

  const exportPdf = function() {
    if (wrapper.offsetHeight < 20) {
      cleanup();
      runPrintFallback();
      return;
    }
    if (typeof html2pdf === 'undefined') {
      cleanup();
      runPrintFallback();
      return;
    }
    const opts = {
      margin: [8, 8, 8, 8],
      filename: filename,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        backgroundColor: '#ffffff',
        scrollX: 0,
        scrollY: 0,
        width: 794,
        windowWidth: 794
      },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      pagebreak: { mode: ['css', 'legacy'] }
    };
    html2pdf().set(opts).from(wrapper).save().then(function() {
      showToast('âœ… ' + filename + ' tÃ©lÃ©chargÃ©');
      cleanup();
    }).catch(function(err) {
      console.error('html2pdf error:', err);
      cleanup();
      runPrintFallback();
    });
  };

  requestAnimationFrame(function() {
    requestAnimationFrame(function() {
      setTimeout(exportPdf, 120);
    });
  });
}

function printFallback(innerHtml, title, mode){
  const isAttestation = mode === 'attestation';
  const isConvention = mode === 'convention' || mode === true;
  const styles = isAttestation && typeof attestationOfficialStyles === 'function'
    ? attestationOfficialStyles()
    : isConvention ? conventionPdfStyles() : `
      body{font-family:Georgia,serif;line-height:1.8;font-size:13px;color:#1b2a48;padding:32px 40px;margin:0}
      .pdf-header{text-align:center;margin-bottom:28px;border-bottom:2px double #000;padding-bottom:16px}
      .pdf-header .uni-name{font-size:12px;font-weight:bold;text-transform:uppercase;letter-spacing:.5px}
      .pdf-header .doc-title{font-size:17px;font-weight:bold;margin:12px 0 4px}
      .pdf-header .doc-ref{font-size:11px;color:#666;margin-top:6px}
      .pdf-section{margin-bottom:18px}
      .pdf-section h4{font-size:12px;font-weight:bold;text-transform:uppercase;margin-bottom:8px;background:#EBF0F8;padding:4px 8px;border-left:3px solid #0B1E3D}
      .pdf-field{display:flex;gap:8px;margin-bottom:5px}
      .pdf-field label{width:190px;flex-shrink:0;color:#555;font-size:12px}
      .pdf-field .val{border-bottom:1px solid #999;flex:1;min-height:18px;color:#0B1E3D;font-weight:500;font-size:12px}
      .pdf-sign-row{display:flex;justify-content:space-between;gap:40px;margin-top:28px}.pdf-sign-row .sign-box-pdf{flex:0 0 42%}
      .sign-box-pdf{border:1px solid #ccc;border-radius:6px;padding:12px;text-align:center}
      .sign-box-pdf .role-lbl{font-size:10px;font-weight:bold;text-transform:uppercase;letter-spacing:.5px;color:#666;margin-bottom:6px}
      .sign-box-pdf .sign-name{font-size:11px;color:#333;margin-bottom:8px}
      .sign-box-pdf .sign-result{min-height:56px;border:1px dashed #ccc;border-radius:4px;display:flex;align-items:center;justify-content:center;font-size:10px;color:#aaa;background:#fafafa;padding:4px}
      .sign-box-pdf .sign-result.done{background:#f0fff8;border-color:#00C48C;color:#00C48C}
      .sign-box-pdf .sign-date{font-size:10px;color:#888;margin-top:4px}
      .cert-badge{display:inline-flex;align-items:center;gap:6px;background:#D1FAE5;border-radius:20px;padding:4px 12px;font-size:11px;color:#065F46;font-weight:500;margin-top:8px}
      @media print{ body{padding:16px 24px} }`;
  const bodyHtml = isAttestation
    ? innerHtml
    : isConvention
      ? '<div class="pdf-preview">' + innerHtml + '</div>'
      : innerHtml;
  const win = window.open('', '_blank');
  if(!win){
    showToast('âš ï¸ Veuillez autoriser les fenÃªtres pop-up pour gÃ©nÃ©rer le PDF');
    return;
  }
  win.document.write(`<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">
    <title>${title||'StageFlow'}</title>
    <style>${styles}</style></head><body>${bodyHtml}
    <scr` + `ipt>window.onload=function(){ setTimeout(function(){ window.print(); }, 300); };</scr` + `ipt>
    </body></html>`);
  win.document.close();
  showToast("ðŸ–¨ï¸ Choisissez \"Enregistrer en PDF\" dans la fenÃªtre d'impression");
}

async function downloadConvention(convId){
  convId = convId || state.openConventionId;
  if (!convId && state.role === 'etudiant' && typeof getStudentConvention === 'function' && state.user) {
    const sc = getStudentConvention(state.user);
    if (sc) convId = sc.id;
  }
  if (!convId) {
    showToast('âš ï¸ Aucune convention Ã  tÃ©lÃ©charger');
    return;
  }
  if (typeof loadConventionFromDb === 'function') {
    await loadConventionFromDb(convId);
  }
  const conv = conventions.find(c => c.id === convId);
  if (!conv) {
    showToast('âš ï¸ Convention introuvable');
    return;
  }
  const ref = conv.reference || ('SF-2026-0' + (conv.id + 46));
  const filename = `Convention-${ref}.pdf`;
  showToast('â³ GÃ©nÃ©ration du PDF en cours...');

  let innerHtml;
  if (typeof buildConventionPdfHtml === 'function') {
    const tmp = document.createElement('div');
    tmp.innerHTML = buildConventionPdfHtml(convId, true);
    innerHtml = tmp.querySelector('.pdf-preview') ? tmp.querySelector('.pdf-preview').innerHTML : tmp.innerHTML;
  } else {
    const preview = document.getElementById('conventionContent')?.querySelector('.pdf-preview');
    if (!preview) {
      showToast('âš ï¸ Ouvrez d\'abord l\'aperÃ§u de la convention');
      return;
    }
    innerHtml = preview.innerHTML;
  }
  if (!innerHtml || innerHtml.trim().length < 50) {
    showToast('âš ï¸ Impossible de gÃ©nÃ©rer la convention â€” rÃ©essayez aprÃ¨s l\'aperÃ§u');
    return;
  }
  generatePdfFromElement(innerHtml, filename, filename, { conventionPdf: true });
}


function entrepriseDossierForConvention(convId) {
  const cid = Number(convId);
  const conv = conventions.find(function(x) { return Number(x.id) === cid; });
  if (!conv) return null;
  const report = (state.entrepriseRapports || []).find(function(r) { return Number(r.conventionId) === cid; }) || null;
  const attestation = (state.entrepriseAttestations || []).find(function(a) { return Number(a.conventionId) === cid; }) || null;
  return { conv: conv, report: report, attestation: attestation };
}

function canEntrepriseArchiveConvention(conv) {
  if (!conv) return false;
  if (!conv.signed_entreprise || !conv.signed_univ) return false;
  const cid = Number(conv.id);
  const hasReport = (state.entrepriseRapports || []).some(function(r) { return Number(r.conventionId) === cid; });
  const hasAtt = (state.entrepriseAttestations || []).some(function(a) { return Number(a.conventionId) === cid; });
  return hasReport && hasAtt;
}

function downloadEntrepriseReportByConv(convId) {
  const dossier = entrepriseDossierForConvention(convId);
  if (!dossier || !dossier.report) {
    showToast('⚠️ Rapport introuvable');
    return;
  }
  downloadStudentStageReportFile(dossier.report);
}

function openArchivedDossierModal(convId) {
  const dossier = entrepriseDossierForConvention(convId);
  if (!dossier) {
    showToast('⚠️ Dossier introuvable');
    return;
  }
  const conv = dossier.conv;
  const ref = conv.reference || ('SF-2026-0' + (Number(conv.id) + 46));
  const modal = document.getElementById('demandeModal');
  const title = document.getElementById('demandeModalTitle');
  const content = document.getElementById('demandeModalContent');
  if (title) title.textContent = '📁 Dossier de stage — ' + (conv.etudiant || '');
  const piece = function(icon, label, ok, onView, onDl) {
    return '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border:1px solid var(--border);border-radius:var(--r2);margin-bottom:8px;flex-wrap:wrap">'
      + '<div><span style="margin-right:8px">' + icon + '</span><strong class="text-sm">' + label + '</strong>'
      + (ok ? ' <span class="text-xs" style="color:var(--success)">✓</span>' : ' <span class="text-xs text-muted">—</span>') + '</div>'
      + '<div style="display:flex;gap:6px">' + (onView ? '<button class="btn btn-ghost btn-sm" onclick="' + onView + '">Voir</button>' : '')
      + (onDl ? '<button class="btn btn-cyan btn-sm" onclick="' + onDl + '">⬇ PDF</button>' : '') + '</div></div>';
  };
  if (content) {
    content.innerHTML = '<p class="text-xs text-muted mb12">Réf. ' + ref + ' · Archivé le ' + formatConventionArchiveDate(conv) + '</p>'
      + piece('📄', 'Convention de stage', true, 'openConventionById(' + conv.id + ')', 'downloadArchivedConvention(' + conv.id + ')')
      + piece('📝', 'Rapport de fin de stage', Boolean(dossier.report), dossier.report ? ('openRapportViewById(\'' + dossier.report.id + '\')') : '', dossier.report ? 'downloadEntrepriseReportByConv(' + conv.id + ')' : '')
      + piece('📋', 'Attestation de stage', Boolean(dossier.attestation), dossier.attestation ? ('openAttestationViewById(\'' + dossier.attestation.id + '\')') : '', dossier.attestation ? 'downloadAttestationPdfByConv(' + conv.id + ')' : '')
      + '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px;flex-wrap:wrap">'
      + '<button class="btn btn-navy btn-sm" onclick="downloadArchivedStageDossier(' + conv.id + ')">⬇ Télécharger tout le dossier</button>'
      + '<button class="btn btn-ghost btn-sm" onclick="closeOverlay(\'demandeModal\')">Fermer</button></div>';
  }
  if (modal) modal.classList.add('open');
}

async function downloadArchivedStageDossier(convId) {
  const dossier = entrepriseDossierForConvention(convId);
  if (!dossier) {
    showToast('⚠️ Dossier introuvable');
    return;
  }
  showToast('⏳ Téléchargement du dossier (convention, rapport, attestation)…');
  downloadArchivedConvention(convId);
  await new Promise(function(r) { setTimeout(r, 900); });
  if (dossier.report) downloadEntrepriseReportByConv(convId);
  await new Promise(function(r) { setTimeout(r, 900); });
  if (dossier.attestation) downloadAttestationPdfByConv(convId);
  showToast('✅ Dossier téléchargé (3 documents si disponibles)');
}

// Génère et télécharge le PDF d'une convention archivée (depuis la liste des archives)
function downloadArchivedConvention(convId){
  const conv = conventions.find(c=>c.id===convId);
  if(!conv){ showToast('⚠️ Convention introuvable'); return; }
  const sigCount = [conv.signed_entreprise,conv.signed_univ].filter(Boolean).length;
  const innerHtml = `
    <div class="pdf-header">
      <div class="uni-name">République Algérienne Démocratique et Populaire<br>Ministère de l'Enseignement Supérieur et de la Recherche Scientifique</div>
      <div style="margin-top:8px;font-size:11px;color:#555">${conv.faculte||'Université Abderrahmane Mira — Béjaïa'} · ${conv.departement||''}</div>
      <div class="doc-title">CONVENTION DE STAGE DE FIN D'ÉTUDES (PFE)</div>
      <div style="font-size:10px;color:#777;margin-top:4px">Conforme au Décret exécutif n° 13-306 du 16 septembre 2013</div>
      <div class="doc-ref">Réf. : <strong>SF-2026-0${conv.id+46}</strong> · Année universitaire 2025-2026 · Archivée</div>
    </div>
    <div class="pdf-section">
      <h4>Article 1 — Les parties</h4>
      <div class="pdf-field"><label>Étudiant(e) :</label><div class="val">${conv.etudiant}</div></div>
      <div class="pdf-field"><label>Entreprise d'accueil :</label><div class="val">${conv.company}</div></div>
      <div class="pdf-field"><label>Faculté / Département :</label><div class="val">${conv.faculte||'—'} / ${conv.departement||'—'}</div></div>
    </div>
    <div class="pdf-section">
      <h4>Article 2 — Objet et durée du stage</h4>
      <div class="pdf-field"><label>Thème du PFE :</label><div class="val">${conv.theme}</div></div>
      <div class="pdf-field"><label>Période :</label><div class="val">${conv.periode}</div></div>
    </div>
    <div class="pdf-section">
      <h4>Article 3 — État des signatures</h4>
      <div class="pdf-field"><label>Entreprise :</label><div class="val">${conv.signed_entreprise?'✅ Signée':'⏳ Non signée'}</div></div>
      <div class="pdf-field"><label>Université — Doyenne (Chef de doyennat) :</label><div class="val">${conv.signed_univ?'✅ Signée':'⏳ Non signée'}</div></div>
    </div>
    <div style="text-align:center;margin-top:16px"><span class="cert-badge">🔒 ${sigCount}/2 signature(s) certifiée(s) · SHA-256 · Statut : ${conv.status}</span></div>`;

  const filename = `Convention-SF-2026-0${conv.id+46}-${conv.etudiant.replace(/\s+/g,'-')}.pdf`;
  showToast('⏳ Génération du PDF en cours...');
  generatePdfFromElement(innerHtml, filename, filename);
}

// Télécharge un PDF simple pour un document du dossier (CV, attestation, etc.)
function downloadGenericDocument(name){
  const u = etuOrEmpty();
  const innerHtml = `
    <div class="pdf-header">
      <div class="uni-name">StageFlow — Dossier étudiant</div>
      <div class="doc-title">${name}</div>
      <div class="doc-ref">Document généré le ${new Date().toLocaleDateString('fr-DZ')}</div>
    </div>
    <div class="pdf-section">
      <h4>Informations</h4>
      <div class="pdf-field"><label>Étudiant(e) :</label><div class="val">${u.name}</div></div>
      <div class="pdf-field"><label>Spécialité :</label><div class="val">${u.specialty}</div></div>
      <div class="pdf-field"><label>Université :</label><div class="val">${u.university}</div></div>
      <div class="pdf-field"><label>Document :</label><div class="val">${name}</div></div>
    </div>
    <div class="pdf-section">
      <p style="font-size:12px;color:#444;line-height:1.7">Ce document fait partie du dossier de stage PFE de ${u.name}, géré via la plateforme StageFlow.</p>
    </div>`;

  const filename = `${name.replace(/[^a-zA-Z0-9À-ÿ\s-]/g,'').replace(/\s+/g,'-')}.pdf`;
  showToast('⏳ Génération du PDF en cours...');
  generatePdfFromElement(innerHtml, filename, filename);
}

function closeOverlay(id){ document.getElementById(id).classList.remove('open'); }

// ──────────────────────────────────
// RAPPORT DE STAGE (fin de période)
// ──────────────────────────────────
function parseStageDurationMonths(text) {
  const t = String(text || '').toLowerCase();
  const match = t.match(/(\d+)\s*mois/);
  if (match) return parseInt(match[1], 10);
  return 2;
}

function formatStageDate(iso) {
  if (!iso) return '—';
  try {
    const s = String(iso);
    const d = s.includes('T') ? new Date(s) : new Date(s.slice(0, 10) + 'T12:00:00');
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  } catch (e) { return '—'; }
}

function formatStageDateShort(iso) {
  if (!iso) return '';
  try {
    const s = String(iso);
    const d = s.includes('T') ? new Date(s) : new Date(s.slice(0, 10) + 'T12:00:00');
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch (e) { return ''; }
}

/** Dates réelles de stage (convention ou calcul depuis durée + date de création). */
function resolveConventionStageDates(conv) {
  const c = conv || {};
  let dateDebut = c.dateDebut || c.date_debut || null;
  let dateFin = c.dateFin || c.date_fin || null;
  const dureeLabel = String(c.periode || c.duree || '2 mois').trim();
  if (!dateDebut || !dateFin) {
    const months = parseStageDurationMonths(dureeLabel);
    const startRaw = dateDebut || c.createdAt || c.created_at || null;
    const start = startRaw
      ? new Date(String(startRaw).slice(0, 10) + 'T12:00:00')
      : new Date();
    if (!dateDebut) dateDebut = start.toISOString().slice(0, 10);
    if (!dateFin) {
      const end = new Date(start);
      end.setMonth(end.getMonth() + months);
      dateFin = end.toISOString().slice(0, 10);
    }
  }
  const periodeLabel = formatStageDate(dateDebut) + ' au ' + formatStageDate(dateFin);
  return { dateDebut, dateFin, dureeLabel, periodeLabel };
}

function formatAttestationStagePlace(t) {
  const nom = String(t.entrepriseNom || t.company || '').trim();
  const wil = String(t.entrepriseWilaya || '').trim();
  const adr = String(t.entrepriseAdresse || '').trim();
  if (nom && wil) return nom + ' — ' + wil;
  if (nom && adr) return nom + ' — ' + adr;
  return nom || wil || adr || '—';
}

function formatConventionArchiveDate(conv) {
  if (!conv) return '—';
  const raw = conv.archivedAt || conv.updatedAt || conv.updated_at || conv.createdAt || conv.created_at;
  if (raw) return formatStageDate(raw);
  return '—';
}

function estimateConventionArchiveSize(conv) {
  if (!conv) return '—';
  try {
    const sigLen = conv.signatures ? JSON.stringify(conv.signatures).length : 0;
    const hashLen = (conv.documentHash || '').length + (conv.finalIntegrityHash || '').length;
    const kb = Math.max(80, Math.round((sigLen + hashLen + 6000) / 1024));
    if (kb >= 1024) return (kb / 1024).toFixed(1) + ' MB';
    return kb + ' Ko';
  } catch (_) {
    return '—';
  }
}

function canSubmitStageReport(conv) {
  if (!conv || !conv.id) return false;
  if (!conv.signed_entreprise || !conv.signed_univ) return false;
  if (getStudentStageReport(conv)) return false;
  return true;
}

function isStagePeriodEnded(conv) {
  if (!conv) return false;
  if (!conv.signed_entreprise || !conv.signed_univ) return false;
  if (conv.dateFin || conv.date_fin) {
    const fin = conv.dateFin || conv.date_fin;
    const end = new Date(String(fin).slice(0, 10) + 'T23:59:59');
    return new Date() >= end;
  }
  const months = parseStageDurationMonths(conv.periode || conv.duree || '2 mois');
  const startRaw = conv.dateDebut || conv.date_debut;
  if (startRaw) {
    const start = new Date(String(startRaw).slice(0, 10) + 'T12:00:00');
    const end = new Date(start);
    end.setMonth(end.getMonth() + months);
    return new Date() >= end;
  }
  return false;
}

function getStudentStageReport(conv) {
  if (typeof resolveStudentStageReport === "function") return resolveStudentStageReport(conv);
  if (!conv || !conv.id) return null;
  return state.stageReports && state.stageReports[conv.id] ? state.stageReports[conv.id] : null;
}

const STAGE_REPORT_DRAFT_KEY = 'sf_stage_report_draft';

function isEditingStageReportDraft() {
  if (state.currentPage !== 'dossier') return false;
  const wrap = document.getElementById('dossier-rapport-espace');
  if (!wrap) return false;
  const ae = document.activeElement;
  if (ae && wrap.contains(ae)) return true;
  const content = document.getElementById('dossierRapport_Content');
  const title = document.getElementById('dossierRapport_Title');
  if (content && (content.value || '').trim()) return true;
  if (title && (title.value || '').trim() && title !== document.activeElement) {
    const def = (u => u && u.theme ? u.theme : '')(typeof etu === 'function' ? etu() : null);
    if ((title.value || '').trim() !== (def || '').trim()) return true;
  }
  return false;
}

function saveStageReportDraftFromDom() {
  if (typeof readStageReportForm !== 'function') return;
  const form = readStageReportForm('dossierRapport_');
  if (!form.convId) return;
  if (!form.title && !form.summary && !form.content) return;
  try {
    sessionStorage.setItem(STAGE_REPORT_DRAFT_KEY, JSON.stringify({
      convId: form.convId,
      title: form.title,
      summary: form.summary,
      content: form.content,
    }));
  } catch (e) {}
}

function restoreStageReportDraft() {
  const convIdEl = document.getElementById('dossierRapport_ConvId');
  if (!convIdEl) return;
  let saved;
  try {
    saved = sessionStorage.getItem(STAGE_REPORT_DRAFT_KEY);
    if (!saved) return;
    saved = JSON.parse(saved);
  } catch (e) { return; }
  const convId = parseInt(convIdEl.value, 10);
  if (!saved.convId || saved.convId !== convId) return;
  const set = function(id, val) {
    const el = document.getElementById(id);
    if (el && val != null && val !== '') el.value = val;
  };
  set('dossierRapport_Title', saved.title);
  set('dossierRapport_Summary', saved.summary);
  set('dossierRapport_Content', saved.content);
}

function clearStageReportDraft() {
  try { sessionStorage.removeItem(STAGE_REPORT_DRAFT_KEY); } catch (e) {}
}

function bindStageReportDraftForm() {
  restoreStageReportDraft();
  const ids = ['dossierRapport_Title', 'dossierRapport_Summary', 'dossierRapport_Content'];
  ids.forEach(function(id) {
    const el = document.getElementById(id);
    if (!el || el.dataset.sfDraftBound) return;
    el.dataset.sfDraftBound = '1';
    el.addEventListener('input', function() {
      if (typeof saveStageReportDraftFromDom === 'function') saveStageReportDraftFromDom();
    });
  });
}

function stageReportFormHtml(conv, u, prefix) {
  const id = function(name) { return prefix + name; };
  const ref = conv.reference || ('SF-2026-0' + (conv.id + 46));
  const titleDefault = (u.theme || 'Rapport de stage PFE').replace(/"/g, '&quot;');
  return `
    <p class="text-sm text-muted mb12">Convention <strong>${ref}</strong> · Entreprise <strong>${conv.company}</strong></p>
    <div class="form-group"><label class="form-label">Titre du rapport *</label><input id="${id('Title')}" class="form-input" value="${titleDefault}"></div>
    <div class="form-group"><label class="form-label">Résumé (optionnel)</label><input id="${id('Summary')}" class="form-input" placeholder="Synthèse en une phrase"></div>
    <div class="form-group"><label class="form-label">Synthèse / contenu</label><textarea id="${id('Content')}" class="form-textarea" rows="8" style="min-height:160px" placeholder="Introduction, missions, compétences acquises, conclusion…" autocomplete="off"></textarea></div>
    <div class="form-group">
      <label class="form-label">Fichier PDF du rapport</label>
      <input id="${id('File')}" type="file" class="form-input" accept=".pdf,application/pdf,image/jpeg,image/png,image/webp">
      <p class="text-xs text-muted" style="margin-top:6px">PDF ou image — visible par l'entreprise d'accueil</p>
    </div>
    <input type="hidden" id="${id('ConvId')}" value="${conv.id}">`;
}

function readStageReportForm(prefix) {
  const title = (document.getElementById(prefix + 'Title')?.value || '').trim();
  const summary = (document.getElementById(prefix + 'Summary')?.value || '').trim();
  const content = (document.getElementById(prefix + 'Content')?.value || '').trim();
  const convId = parseInt(document.getElementById(prefix + 'ConvId')?.value, 10);
  const fileInput = document.getElementById(prefix + 'File');
  const file = fileInput && fileInput.files && fileInput.files[0] ? fileInput.files[0] : null;
  return { title, summary, content, convId, file };
}

function inferUploadMimeFromFileName(name, fallbackMime) {
  const n = String(name || '').toLowerCase();
  if (n.endsWith('.pdf')) return 'application/pdf';
  if (/\.(jpe?g)$/.test(n)) return 'image/jpeg';
  if (n.endsWith('.png')) return 'image/png';
  if (n.endsWith('.webp')) return 'image/webp';
  return fallbackMime || 'application/pdf';
}

async function buildStageReportPayload(form) {
  if (!form.title) return { error: 'Titre du rapport obligatoire' };
  let fileDataBase64 = null;
  let fileMime = null;
  let fileName = null;
  if (form.file) {
    fileName = form.file.name;
    const rawMime = (form.file.type || '').trim().toLowerCase();
    fileMime = (!rawMime || rawMime === 'application/octet-stream')
      ? inferUploadMimeFromFileName(fileName, 'application/pdf')
      : rawMime;
    fileDataBase64 = await readFileAsBase64(form.file);
  }
  if (!fileDataBase64 && !form.content && !form.summary) {
    return { error: 'Ajoutez une synthèse, un résumé ou joignez un fichier' };
  }
  return {
    payload: {
      title: form.title,
      summary: form.summary,
      content: form.content,
      fileName,
      fileDataBase64,
      fileMime,
    },
    convId: form.convId,
  };
}

function openSubmitRapportModal(convId) {
  const conv = conventions.find(c => c.id === convId);
  const u = etu();
  if (!conv || !u) { showToast('⚠️ Convention introuvable'); return; }
  if (!canSubmitStageReport(conv)) {
    showToast(getStudentStageReport(conv) ? 'ℹ️ Rapport déjà envoyé' : '⚠️ Convention non signée (entreprise + université)');
    return;
  }

  state.pendingRapportConvId = convId;
  const modal = document.getElementById('demandeModal');
  const title = document.getElementById('demandeModalTitle');
  const content = document.getElementById('demandeModalContent');
  if (title) title.textContent = '📝 Déposer mon rapport de stage';
  content.innerHTML = stageReportFormHtml(conv, u, 'rapport')
    + `<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">
      <button class="btn btn-ghost" onclick="closeOverlay('demandeModal')">Annuler</button>
      <button class="btn btn-cyan" onclick="submitStageReport()">📤 Envoyer à l'entreprise</button>
    </div>`;
  modal.classList.add('open');
}

async function submitStageReportFromDossier() {
  const form = readStageReportForm('dossierRapport_');
  let convId = form.convId;
  if (!convId || Number.isNaN(convId)) {
    const conv = typeof resolveStudentConv === 'function' ? resolveStudentConv(etu()) : null;
    convId = conv && conv.id;
  }
  if (!convId) {
    showToast('⚠️ Convention introuvable — rechargez la page');
    return;
  }
  const built = await buildStageReportPayload({ ...form, convId });
  if (built.error) { showToast('⚠️ ' + built.error); return; }
  await postStageReport(convId, built.payload, { closeModal: false });
}

async function postStageReport(convId, payload, opts) {
  const options = opts || {};
  showToast('⏳ Envoi du rapport à l\'entreprise…');
  try {
    const data = await apiJson('/api/rapports/' + convId, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const cid = Number(convId);
    state.stageReports[cid] = data.report;
    if (data.report && data.report.conventionId != null) {
      state.stageReports[Number(data.report.conventionId)] = data.report;
    }
    const conv = conventions.find(c => c.id === convId);
    if (options.closeModal !== false) closeOverlay('demandeModal');
    state.pendingRapportConvId = null;
    if (typeof clearStageReportDraft === 'function') clearStageReportDraft();
    showToast('✅ Rapport envoyé à ' + (data.report.entrepriseNom || conv?.company || 'l\'entreprise'));
    if (typeof buildNotifList === 'function') buildNotifList();
    if (typeof buildSidebar === 'function') buildSidebar();
    refreshCurrentView();
  } catch (err) {
    showToast('❌ ' + (err.message || 'Envoi impossible'));
  }
}

async function submitStageReport() {
  const convId = state.pendingRapportConvId;
  if (!convId) return;
  const built = await buildStageReportPayload(readStageReportForm('rapport'));
  if (built.error) { showToast('⚠️ ' + built.error); return; }
  await postStageReport(convId, built.payload, { closeModal: true });
}

function downloadStudentStageReportFile(reportOrConv) {
  let report = reportOrConv;
  if (reportOrConv && reportOrConv.id != null && !reportOrConv.title) {
    report = getStudentStageReport(reportOrConv);
  }
  if (!report) { showToast('⚠️ Rapport introuvable'); return; }
  if (report.fileDataBase64) {
    triggerDownloadBase64File(report.fileDataBase64, report.fileName || 'rapport_stage.pdf', report.fileMime || 'application/pdf');
    return;
  }
  if (!report.hasFile) {
    openRapportViewModal(report);
    showToast('ℹ️ Ce rapport n\'a pas de PDF joint — lecture à l\'écran');
    return;
  }
  const convId = report.conventionId || reportOrConv.id;
  apiJson('/api/rapports/' + convId)
    .then(function(data) {
      const r = data.report;
      if (!r || !r.fileDataBase64) {
        showToast('⚠️ Fichier introuvable');
        return;
      }
      if (report.conventionId) state.stageReports[report.conventionId] = r;
      triggerDownloadBase64File(r.fileDataBase64, r.fileName || 'rapport_stage.pdf', r.fileMime || 'application/pdf');
    })
    .catch(function(err) {
      showToast('❌ ' + (err.message || 'Téléchargement impossible'));
    });
}

function openRapportViewModal(report) {
  if (!report) return;
  state.pendingRapportView = report;
  const modal = document.getElementById('demandeModal');
  const title = document.getElementById('demandeModalTitle');
  const content = document.getElementById('demandeModalContent');
  if (title) title.textContent = '📝 Rapport de stage — ' + report.studentName;
  const safeContent = String(report.content || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  content.innerHTML = `
    <div class="text-xs text-muted mb12">${report.entrepriseNom || '—'} · Déposé le ${formatStageDate(report.submittedAt)}</div>
    <div class="form-group"><label class="form-label">Titre</label><div class="form-input" style="background:var(--bg2)">${report.title}</div></div>
    ${report.summary ? `<div class="form-group"><label class="form-label">Résumé</label><div class="form-input" style="background:var(--bg2)">${report.summary}</div></div>` : ''}
    <div class="form-group"><label class="form-label">Contenu</label><div class="form-textarea" style="background:var(--bg2);min-height:200px;white-space:pre-wrap">${safeContent}</div></div>
    ${report.fileName ? `<p class="text-xs text-muted">Fichier : ${report.fileName}</p>` : ''}
    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px;flex-wrap:wrap">
      ${report.hasFile ? `<button class="btn btn-cyan btn-sm" onclick="downloadStudentStageReportFile({id:${report.conventionId}})">⬇ Télécharger PDF</button>` : ''}
      <button class="btn btn-ghost" onclick="closeOverlay('demandeModal')">Fermer</button>
    </div>`;
  modal.classList.add('open');
}

function openRapportViewById(reportId) {
  const report = (state.entrepriseRapports || []).find(r => r.id === reportId)
    || Object.values(state.stageReports || {}).find(r => r.id === reportId);
  openRapportViewModal(report);
}

function openRapportViewByConv(convId) {
  openRapportViewModal(getStudentStageReport({ id: convId }));
}

// ──────────────────────────────────
// ATTESTATION DE STAGE (modèle pré-rempli)
// ──────────────────────────────────
function buildAttestationTemplateLocal(conv, u) {
  const cached = state.stageAttestationTemplates && state.stageAttestationTemplates[conv.id];
  if (cached) return cached;
  const university = u.university || conv.studentUniversity || 'Université Abderrahmane Mira — Béjaïa';
  const branding = typeof getAttestationUniversityBranding === 'function'
    ? getAttestationUniversityBranding(university)
    : { enrolledAt: university, city: 'Béjaïa', headerNameFr: university.toUpperCase() };
  const dates = resolveConventionStageDates(conv);
  return {
    studentName: u.name || conv.etudiant,
    matricule: u.matricule || conv.studentMatricule || '',
    specialty: u.specialty || conv.studentSpecialty || conv.departement || '',
    university,
    branding,
    faculte: conv.faculte || u.faculte || '',
    departement: conv.departement || u.departement || '',
    promotion: u.promo || conv.studentPromotion || '',
    encadrantUniversitaire: u.encadrant || conv.studentEncadrant || '',
    theme: conv.theme || u.theme || '',
    periode: dates.dureeLabel,
    duree: dates.dureeLabel,
    dateDebut: dates.dateDebut,
    dateFin: dates.dateFin,
    conventionRef: conv.reference || ('SF-2026-0' + (conv.id + 46)),
    entrepriseNom: conv.company || conv.entreprise_nom || '',
    entrepriseWilaya: conv.entrepriseWilaya || conv.entreprise_wilaya || '',
    entrepriseAdresse: conv.entrepriseAdresse || conv.entreprise_adresse || '',
    encadrantEntreprise: conv.encadrant_entreprise || '—',
    issuerTitle: conv.faculte ? ('Le Doyen de la ' + conv.faculte) : 'Le Chef de service des enseignements, des stages et de l\'évaluation',
  };
}

function getStudentStageAttestation(conv) {
  if (!conv || !conv.id) return null;
  return state.stageAttestations && state.stageAttestations[conv.id] ? state.stageAttestations[conv.id] : null;
}

function attestationPrefilledFieldsHtml(t) {
  const esc = (v) => String(v || '—').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `
    <div class="grid-2 gap12 mb12">
      <div class="form-group"><label class="form-label">Étudiant(e)</label><div class="form-input" style="background:var(--bg2)">${esc(t.studentName)}</div></div>
      <div class="form-group"><label class="form-label">Matricule</label><div class="form-input" style="background:var(--bg2)">${esc(t.matricule)}</div></div>
      <div class="form-group"><label class="form-label">Spécialité</label><div class="form-input" style="background:var(--bg2)">${esc(t.specialty)}</div></div>
      <div class="form-group"><label class="form-label">Promotion</label><div class="form-input" style="background:var(--bg2)">${esc(t.promotion)}</div></div>
      <div class="form-group"><label class="form-label">Université</label><div class="form-input" style="background:var(--bg2)">${esc(t.university)}</div></div>
      <div class="form-group"><label class="form-label">Faculté / Département</label><div class="form-input" style="background:var(--bg2)">${esc(t.faculte)} · ${esc(t.departement)}</div></div>
      <div class="form-group"><label class="form-label">Entreprise d'accueil</label><div class="form-input" style="background:var(--bg2)">${esc(t.entrepriseNom)}${t.entrepriseWilaya ? ' · ' + esc(t.entrepriseWilaya) : ''}</div></div>
      <div class="form-group"><label class="form-label">Encadrant entreprise</label><div class="form-input" style="background:var(--bg2)">${esc(t.encadrantEntreprise)}</div></div>
      <div class="form-group"><label class="form-label">Encadrant universitaire</label><div class="form-input" style="background:var(--bg2)">${esc(t.encadrantUniversitaire)}</div></div>
      <div class="form-group"><label class="form-label">Thème du stage</label><div class="form-input" style="background:var(--bg2)">${esc(t.theme)}</div></div>
      <div class="form-group"><label class="form-label">Période</label><div class="form-input" style="background:var(--bg2)">${esc(t.periode || t.duree)}${t.dateDebut ? ' · Du ' + esc(formatStageDate(t.dateDebut)) : ''}${t.dateFin ? ' au ' + esc(formatStageDate(t.dateFin)) : ''}</div></div>
      <div class="form-group"><label class="form-label">Réf. convention</label><div class="form-input" style="background:var(--bg2)">${esc(t.conventionRef)}</div></div>
    </div>`;
}

function buildAttestationPdfHtml(att, template) {
  const raw = Object.assign({}, att && att.prefilled ? att.prefilled : {}, template || {});
  const dates = resolveConventionStageDates({
    dateDebut: raw.dateDebut,
    dateFin: raw.dateFin,
    periode: raw.periode,
    duree: raw.duree,
    createdAt: raw.createdAt,
  });
  const dureeLabel = raw.duree || raw.periode || dates.dureeLabel;
  const t = Object.assign({}, raw, {
    dateDebut: dates.dateDebut,
    dateFin: dates.dateFin,
    periode: String(dureeLabel).includes(' au ') ? dates.dureeLabel : dureeLabel,
    duree: dates.dureeLabel,
  });
  const branding = getAttestationUniversityBranding(t.university);
  const b = Object.assign({}, branding, t.branding || {});
  if (!b.logoHtml && b.logoUrl) {
    b.logoHtml = typeof universityLogoHtml === 'function'
      ? universityLogoHtml(b.logoUrl, b.displayName || t.university)
      : '<img src="' + b.logoUrl + '" alt="" style="max-height:78px;max-width:220px;object-fit:contain">';
  }
  const esc = (v) => String(v || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const missions = att ? att.missions : '';
  const competences = att ? att.competences : '';
  const commentaire = att ? att.commentaire : '';
  const periodFrom = formatStageDateShort(t.dateDebut) || formatStageDate(t.dateDebut);
  const periodTo = formatStageDateShort(t.dateFin) || formatStageDate(t.dateFin);
  const stagePlace = formatAttestationStagePlace(t);
  const faitLe = new Date().toLocaleDateString('fr-FR');
  const issuer = t.issuerTitle || t.encadrantUniversitaire || 'Le Chef de service des enseignements, des stages et de l\'évaluation';

  let annexe = '';
  if (missions && !String(missions).startsWith('(')) {
    annexe += '<div class="att-annexe"><h5>Missions réalisées</h5><p style="white-space:pre-wrap;margin:0">' + esc(missions) + '</p></div>';
  }
  if (competences && !String(competences).startsWith('(')) {
    annexe += '<div class="att-annexe"><h5>Compétences acquises</h5><p style="white-space:pre-wrap;margin:0">' + esc(competences) + '</p></div>';
  }
  if (commentaire) {
    annexe += '<div class="att-annexe"><h5>Commentaire</h5><p style="white-space:pre-wrap;margin:0">' + esc(commentaire) + '</p></div>';
  }

  return `
  <div class="attestation-sheet">
    <div class="att-rep">République Algérienne Démocratique et Populaire</div>
    <div class="att-header-grid">
      <div class="att-header-side left">
        <div class="att-ministry">Ministère de l'Enseignement Supérieur et de la Recherche Scientifique</div>
        <div class="att-uni-name">${esc(b.headerNameFr || t.university)}</div>
        ${b.taglineAmazigh ? `<div style="font-size:9px;margin-top:4px;color:#1B365D">${esc(b.taglineAmazigh)}</div>` : ''}
      </div>
      <div class="att-logo-center">${b.logoHtml || ''}</div>
      <div class="att-header-side right">
        <div class="att-ministry">${esc(b.ministryAr || '')}</div>
        <div class="att-uni-name">${esc(b.universityAr || b.displayName || t.university)}</div>
      </div>
    </div>
    <div class="att-title">Attestation de Stage</div>
    <div class="att-body">
      <div class="att-line">Je, soussigné(e) : ${attestationBlankLine(issuer, 200)}</div>
      <div class="att-line">Que l'étudiant(e) : ${attestationBlankLine(t.studentName, 220)}</div>
      <div class="att-line">né(e) le : ${attestationBlankLine('', 90)} à ${attestationBlankLine('', 90)}</div>
      <div class="att-line">Inscrit(e) à ${attestationBlankLine(b.enrolledAt || t.university, 240)}</div>
      <div class="att-line">A effectué un stage dans la filière ${attestationBlankLine(t.specialty || t.departement, 180)}</div>
      <div class="att-line">A ${attestationBlankLine(stagePlace, 260)}</div>
      <div class="att-line">Durant la période de ${attestationBlankLine(periodFrom, 80)} à ${attestationBlankLine(periodTo, 80)}</div>
      <div class="att-line">Fait à ${attestationBlankLine(b.city || 'Béjaïa', 80)} Le ${attestationBlankLine(faitLe, 90)}</div>
    </div>
    <div class="att-footer">
      <div class="att-footer-col">Le Chef de Service des Enseignements des Stages et de l'Evaluation</div>
      <div class="att-footer-col">Le Responsable de l'Etablissement ou l'Administration d'accueil</div>
    </div>
    <div class="att-legal">Cette attestation est délivrée pour servir et faire valoir ce que de droit</div>
    ${annexe}
  </div>`;
}

function openAttestationPreviewModal(convId) {
  const conv = conventions.find(c => c.id === convId);
  const u = etu();
  if (!conv || !u) { showToast('⚠️ Convention introuvable'); return; }
  if (!conv.signed_entreprise || !conv.signed_univ) {
    showToast('⏳ Attestation disponible après signature de la convention');
    return;
  }
  const t = buildAttestationTemplateLocal(conv, u);
  const modal = document.getElementById('demandeModal');
  const title = document.getElementById('demandeModalTitle');
  const content = document.getElementById('demandeModalContent');
  if (title) title.textContent = '📋 Attestation de stage — modèle pré-rempli';
  content.innerHTML = `
    <p class="text-sm text-muted mb12">Les champs ci-dessous sont pré-remplis depuis votre convention. Complétez et envoyez à la fin du stage.</p>
    ${attestationPrefilledFieldsHtml(t)}
    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px;flex-wrap:wrap">
      <button class="btn btn-ghost" onclick="closeOverlay('demandeModal')">Fermer</button>
      <button class="btn btn-ghost" onclick="downloadAttestationTemplatePdf(${convId})">⬇ Télécharger le modèle (PDF officiel)</button>
      ${isStagePeriodEnded(conv) && !getStudentStageAttestation(conv) ? `<button class="btn btn-cyan" onclick="openSubmitAttestationModal(${convId})">✏️ Compléter et envoyer</button>` : ''}
    </div>`;
  modal.classList.add('open');
}

function openSubmitAttestationModal(convId) {
  const conv = conventions.find(c => c.id === convId);
  const u = etu();
  if (!conv || !u) { showToast('⚠️ Convention introuvable'); return; }
  if (!isStagePeriodEnded(conv)) {
    const fin = conv.dateFin || conv.date_fin;
    showToast(fin ? `⏳ Envoi possible à partir du ${formatStageDate(fin)}` : '⏳ Le stage n\'est pas encore terminé');
    return;
  }
  if (getStudentStageAttestation(conv)) {
    showToast('ℹ️ Attestation déjà envoyée pour ce stage');
    return;
  }
  state.pendingAttestationConvId = convId;
  const t = buildAttestationTemplateLocal(conv, u);
  const modal = document.getElementById('demandeModal');
  const title = document.getElementById('demandeModalTitle');
  const content = document.getElementById('demandeModalContent');
  if (title) title.textContent = '📋 Compléter mon attestation de stage';
  content.innerHTML = `
    <p class="text-sm text-muted mb12">Stage chez <strong>${conv.company}</strong> — les informations administratives sont déjà pré-remplies.</p>
    ${attestationPrefilledFieldsHtml(t)}
    <div class="form-group"><label class="form-label">Missions réalisées *</label><textarea id="attestationMissions" class="form-textarea" rows="5" placeholder="Décrivez les principales missions confiées et réalisées durant le stage…"></textarea></div>
    <div class="form-group"><label class="form-label">Compétences acquises *</label><textarea id="attestationCompetences" class="form-textarea" rows="4" placeholder="Techniques, méthodologiques, relationnelles…"></textarea></div>
    <div class="form-group"><label class="form-label">Commentaire (optionnel)</label><textarea id="attestationCommentaire" class="form-textarea" rows="2" placeholder="Appréciation globale du stage"></textarea></div>
    <p class="text-xs text-muted">L'attestation sera transmise à <strong>${conv.company}</strong> et téléchargeable en PDF.</p>
    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">
      <button class="btn btn-ghost" onclick="closeOverlay('demandeModal')">Annuler</button>
      <button class="btn btn-cyan" onclick="submitStageAttestation()">📤 Envoyer à l'entreprise</button>
    </div>`;
  modal.classList.add('open');
}

async function submitStageAttestation() {
  const convId = state.pendingAttestationConvId;
  const u = etu();
  if (!convId || !u) return;

  const missions = (document.getElementById('attestationMissions')?.value || '').trim();
  const competences = (document.getElementById('attestationCompetences')?.value || '').trim();
  const commentaire = (document.getElementById('attestationCommentaire')?.value || '').trim();

  if (!missions || !competences) {
    showToast('⚠️ Missions et compétences sont obligatoires');
    return;
  }
  if (missions.length < 50) {
    showToast('⚠️ Décrivez les missions réalisées (minimum 50 caractères)');
    return;
  }
  if (competences.length < 30) {
    showToast('⚠️ Décrivez les compétences acquises (minimum 30 caractères)');
    return;
  }

  try {
    const data = await apiJson('/api/attestations/' + convId, {
      method: 'POST',
      body: JSON.stringify({
        missions,
        competences,
        commentaire,
      }),
    });
    state.stageAttestations[convId] = data.attestation;
    closeOverlay('demandeModal');
    state.pendingAttestationConvId = null;
    showToast('✅ Attestation envoyée — ' + (data.attestation.entrepriseNom || 'entreprise'));
    refreshCurrentView();
  } catch (err) {
    showToast('❌ ' + (err.message || 'Envoi impossible'));
  }
}

function openAttestationViewModal(att) {
  if (!att) return;
  const t = att.prefilled || {};
  const modal = document.getElementById('demandeModal');
  const title = document.getElementById('demandeModalTitle');
  const content = document.getElementById('demandeModalContent');
  if (title) title.textContent = '📋 Attestation de stage — ' + att.studentName;
  const safeMissions = String(att.missions || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const safeComp = String(att.competences || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  content.innerHTML = `
    <div class="text-xs text-muted mb12">${att.entrepriseNom || '—'} · Envoyée le ${formatStageDate(att.submittedAt)}</div>
    ${attestationPrefilledFieldsHtml(t)}
    <div class="form-group"><label class="form-label">Missions réalisées</label><div class="form-textarea" style="background:var(--bg2);min-height:120px;white-space:pre-wrap">${safeMissions}</div></div>
    <div class="form-group"><label class="form-label">Compétences acquises</label><div class="form-textarea" style="background:var(--bg2);min-height:80px;white-space:pre-wrap">${safeComp}</div></div>
    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px;flex-wrap:wrap">
      <button class="btn btn-ghost" onclick="closeOverlay('demandeModal')">Fermer</button>
      <button class="btn btn-cyan" onclick="downloadAttestationPdfByConv(${att.conventionId})">⬇ Télécharger PDF</button>
    </div>`;
  modal.classList.add('open');
}

function openAttestationViewById(attId) {
  const att = (state.entrepriseAttestations || []).find(a => a.id === attId)
    || Object.values(state.stageAttestations || {}).find(a => a.id === attId);
  openAttestationViewModal(att);
}

function openAttestationViewByConv(convId) {
  openAttestationViewModal(getStudentStageAttestation({ id: convId }));
}

function downloadAttestationPdfByConv(convId) {
  const att = getStudentStageAttestation({ id: convId })
    || (state.entrepriseAttestations || []).find(a => a.conventionId === convId);
  if (!att) { showToast('⚠️ Attestation introuvable'); return; }
  const t = att.prefilled || {};
  const slug = (att.studentName || 'stagiaire').replace(/\s+/g, '-');
  const filename = `Attestation-stage-${slug}.pdf`;
  showToast('⏳ Génération du PDF en cours...');
  generatePdfFromElement(buildAttestationPdfHtml(att, t), filename, filename);
}

function downloadAttestationTemplatePdf(convId) {
  const conv = conventions.find(c => c.id === convId);
  const u = etuOrEmpty();
  if (!conv) { showToast('⚠️ Convention introuvable'); return; }
  const t = buildAttestationTemplateLocal(conv, u);
  const draft = { missions: '(À compléter par le stagiaire)', competences: '(À compléter par le stagiaire)', commentaire: '' };
  const filename = `Modele-attestation-${(t.studentName || 'stage').replace(/\s+/g, '-')}.pdf`;
  showToast('⏳ Génération du PDF en cours...');
  generatePdfFromElement(buildAttestationPdfHtml(draft, t), filename, filename);
}

function openAbout(){ document.getElementById('aboutModal').classList.add('open'); }
