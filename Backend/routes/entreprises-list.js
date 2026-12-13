const express = require('express');
const { getPool } = require('../lib/db');
const { mapConventionRow, parseSignaturesJson } = require('../lib/convention-map');
const { parseEntrepriseLogoUrl } = require('../lib/entreprise-logo');
const {
  computeDocumentHash,
  computeFinalIntegrityHash,
  buildStoredSignature,
  verifyConventionIntegrity,
  HASH_ALGORITHM,
} = require('../lib/convention-hash');
const {
  createOrUpdateConventionForDemand,
  ensureConventionsForStudent,
} = require('../lib/convention-service');
const {
  queryConventions,
  updateConventionSign,
  mapConventionRows,
} = require('../lib/convention-query');
const {
  requireEtudiantSession,
  requireEntrepriseSession,
  requireAppSessionAny,
  getBearerToken,
  sessionFromToken,
  attachSession,
} = require('../lib/require-app-auth');
const { requireUniversiteSession } = require('../lib/require-universite-auth');
const { verifyAppToken } = require('../lib/session-jwt');
const {
  canAccessConvention,
  canAccessDemandeAsEntreprise,
  canAccessDemandeAsEtudiant,
  loadEtudiantIdentity,
} = require('../lib/resource-access');

const entreprisesRouter = express.Router();
const demandesRouter = express.Router();
const conventionsRouter = express.Router();

function mapEntrepriseListRow(row) {
  const tags = Array.isArray(row.tags) ? row.tags : [];
  return {
    id: Number(row.id),
    name: row.nom,
    domain: row.domaine || 'Commerce & Distribution',
    sector: row.secteur || 'À définir',
    wilaya: row.wilaya || '—',
    offers: Number(row.offres) || 0,
    rating: row.note != null ? Number(row.note) : 0,
    tags: tags.length ? tags : [row.secteur || 'Stage'].filter(Boolean),
    identifiant: row.identifiant || '',
    logoUrl: parseEntrepriseLogoUrl(row.logo),
    fromDb: true,
  };
}

function mapDemandeRow(row) {
  const date = row.demand_date
    ? (row.demand_date instanceof Date
        ? row.demand_date.toISOString().slice(0, 10)
        : String(row.demand_date).slice(0, 10))
    : new Date().toISOString().slice(0, 10);
  return {
    id: Number(row.id),
    company: row.entreprise_nom,
    entrepriseId: row.entreprise_id ? Number(row.entreprise_id) : null,
    status: row.status,
    date,
    theme: row.theme || '',
    message: row.message || '',
    encadrant: row.encadrant || '—',
    studentName: row.student_name || '—',
    studentLabel: row.student_name || '—',
    duree: row.duree || '',
    faculte: row.faculte || '',
    departement: row.departement || '',
    fromDb: true,
  };
}

function normalizeStudentUserId(studentId) {
  if (studentId == null || studentId === '') return null;
  const raw = String(studentId).trim();
  if (!raw) return null;
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidRe.test(raw) ? raw : null;
}

async function loadStudentDemandMeta(pool, userId) {
  let faculteVal = '';
  let deptVal = '';
  if (!userId) return { faculteVal, deptVal };
  try {
    const meta = await pool.query(
      `SELECT s.faculte, s.departement, s.specialty, u.student_data
       FROM users u
       LEFT JOIN students s ON s.user_id = u.id
       WHERE u.id = $1 AND u.role = 'etudiant'
       LIMIT 1`,
      [userId]
    );
    if (meta.rows.length) {
      const sd = meta.rows[0].student_data && typeof meta.rows[0].student_data === 'object'
        ? meta.rows[0].student_data
        : {};
      faculteVal = (meta.rows[0].faculte || sd.faculte || '').trim();
      deptVal = (meta.rows[0].departement || sd.departement || sd.dept || meta.rows[0].specialty || sd.specialty || '').trim();
    }
  } catch (err) {
    console.warn('loadStudentDemandMeta (schéma étendu) — repli:', err.message);
    const meta = await pool.query(
      `SELECT s.faculte, s.departement, s.specialty
       FROM users u
       LEFT JOIN students s ON s.user_id = u.id
       WHERE u.id = $1 AND u.role = 'etudiant'
       LIMIT 1`,
      [userId]
    );
    if (meta.rows.length) {
      faculteVal = (meta.rows[0].faculte || '').trim();
      deptVal = (meta.rows[0].departement || meta.rows[0].specialty || '').trim();
    }
  }
  return { faculteVal, deptVal };
}

async function insertStageDemandRow(pool, payload) {
  const {
    studentUserId,
    nameTrim,
    entId,
    companyName,
    themeTrim,
    faculteVal,
    deptVal,
    dureeTrim,
    messageTrim,
  } = payload;

  const attempts = [
    {
      name: 'schéma complet avec message',
      run: (sid) => pool.query(
        `INSERT INTO stage_demands (
           student_id, student_name, entreprise_id, entreprise_nom,
           theme, encadrant, status, demand_date, faculte, departement, duree, message
         ) VALUES ($1, $2, $3, $4, $5, $6, 'pending', CURRENT_DATE, $7, $8, $9, $10)
         RETURNING id, student_name, entreprise_id, entreprise_nom, theme, status, demand_date, encadrant, faculte, departement, duree, message`,
        [sid, nameTrim, entId, companyName, themeTrim, null, faculteVal || null, deptVal || null, dureeTrim, messageTrim || null]
      ),
    },
    {
      name: 'schéma complet',
      run: (sid) => pool.query(
        `INSERT INTO stage_demands (
           student_id, student_name, entreprise_id, entreprise_nom,
           theme, encadrant, status, demand_date, faculte, departement, duree
         ) VALUES ($1, $2, $3, $4, $5, $6, 'pending', CURRENT_DATE, $7, $8, $9)
         RETURNING id, student_name, entreprise_id, entreprise_nom, theme, status, demand_date, encadrant, faculte, departement, duree`,
        [sid, nameTrim, entId, companyName, themeTrim, null, faculteVal || null, deptVal || null, dureeTrim]
      ),
    },
    {
      name: 'sans faculte/departement',
      run: (sid) => pool.query(
        `INSERT INTO stage_demands (
           student_id, student_name, entreprise_id, entreprise_nom,
           theme, encadrant, status, demand_date, duree
         ) VALUES ($1, $2, $3, $4, $5, $6, 'pending', CURRENT_DATE, $7)
         RETURNING id, student_name, entreprise_id, entreprise_nom, theme, status, demand_date, encadrant, duree`,
        [sid, nameTrim, entId, companyName, themeTrim, null, dureeTrim]
      ),
    },
    {
      name: 'sans student_id',
      run: () => pool.query(
        `INSERT INTO stage_demands (
           student_name, entreprise_id, entreprise_nom,
           theme, encadrant, status, demand_date
         ) VALUES ($1, $2, $3, $4, $5, 'pending', CURRENT_DATE)
         RETURNING id, student_name, entreprise_id, entreprise_nom, theme, status, demand_date, encadrant`,
        [nameTrim, entId, companyName, themeTrim, null]
      ),
    },
  ];

  let sid = studentUserId;
  let lastErr;
  for (const attempt of attempts) {
    try {
      const result = await attempt.run(sid);
      return result.rows[0];
    } catch (err) {
      lastErr = err;
      console.warn(`Insert demande (${attempt.name}) — échec:`, err.message);
      if (err.code === '23503' && sid) {
        sid = null;
      }
    }
  }
  throw lastErr || new Error('Insert demande impossible');
}

async function isStudentStageLocked(pool, studentName) {
  const result = await pool.query(
    `SELECT id FROM conventions
     WHERE student_name = $1
       AND signed_entreprise = TRUE
       AND signed_universite = TRUE
     LIMIT 1`,
    [studentName]
  );
  return result.rows.length > 0;
}

/**
 * GET /api/entreprises
 * Liste publique des entreprises inscrites en base
 */
entreprisesRouter.get('/', async (req, res) => {
  try {
    const pool = getPool();
    const result = await pool.query(
      `SELECT id, nom, domaine, secteur, wilaya, offres, note, tags, identifiant, logo
       FROM entreprises
       WHERE is_active IS NOT FALSE
       ORDER BY nom ASC`
    );
    res.json({
      entreprises: result.rows.map(mapEntrepriseListRow),
      total: result.rows.length,
    });
  } catch (err) {
    console.error('List entreprises error:', err.message);
    res.status(500).json({ error: 'Erreur lors du chargement des entreprises' });
  }
});

/**
 * POST /api/demandes
 * Envoi d'une demande de stage par un étudiant
 */
demandesRouter.post('/', requireEtudiantSession, async (req, res) => {
  const {
    entrepriseId,
    entrepriseNom,
    studentLabel,
    theme,
    message,
    faculte,
    departement,
    duree,
  } = req.body || {};

  const entId = parseInt(entrepriseId, 10);
  const nomTrim = (entrepriseNom || '').trim();
  const themeTrim = (theme || '').trim();

  if (!entId || Number.isNaN(entId)) {
    return res.status(400).json({ error: 'Entreprise requise' });
  }
  if (!themeTrim) {
    return res.status(400).json({ error: 'Thème de stage requis' });
  }

  try {
    const pool = getPool();
    const identity = await loadEtudiantIdentity(pool, req.appSession.userId);
    const nameTrim = (identity?.display_name || req.appSession.displayName || '').trim();
    if (!nameTrim) {
      return res.status(400).json({ error: 'Profil étudiant introuvable' });
    }

    if (await isStudentStageLocked(pool, nameTrim)) {
      return res.status(403).json({
        error: 'Convention signée (entreprise + université) — vous ne pouvez plus effectuer un autre stage',
      });
    }

    const ent = await pool.query(
      'SELECT id, nom FROM entreprises WHERE id = $1 AND is_active IS NOT FALSE',
      [entId]
    );
    if (!ent.rows.length) {
      return res.status(404).json({ error: 'Entreprise introuvable' });
    }

    const companyName = nomTrim || ent.rows[0].nom;

    const duplicate = await pool.query(
      `SELECT id FROM stage_demands
       WHERE entreprise_id = $1 AND student_name = $2 AND status IN ('pending', 'accepted')
       LIMIT 1`,
      [entId, nameTrim]
    );
    if (duplicate.rows.length) {
      return res.status(409).json({
        error: 'Vous avez déjà une demande en cours ou acceptée chez cette entreprise',
      });
    }

    const dureeTrim = (duree || '').trim() || '2 mois';

    let faculteVal = (faculte || '').trim();
    let deptVal = (departement || '').trim();
    const studentUserId = req.appSession.userId;
    if (studentUserId && (!faculteVal || !deptVal)) {
      const meta = await loadStudentDemandMeta(pool, studentUserId);
      if (!faculteVal) faculteVal = meta.faculteVal;
      if (!deptVal) deptVal = meta.deptVal;
    }

    const motivation = message ? String(message).trim() : '';

    const row = await insertStageDemandRow(pool, {
      studentUserId,
      nameTrim,
      entId,
      companyName,
      themeTrim,
      faculteVal,
      deptVal,
      dureeTrim,
      messageTrim: motivation,
    });

    res.status(201).json({
      message: 'Demande envoyée — visible immédiatement par l\'entreprise',
      demande: {
        ...mapDemandeRow({ ...row, message: row.message != null ? row.message : motivation }),
        studentLabel: studentLabel || nameTrim,
      },
    });
  } catch (err) {
    console.error('Create demande error:', err.message, err.stack);
    res.status(500).json({ error: 'Erreur lors de l\'envoi de la demande' });
  }
});

/**
 * PATCH /api/demandes/:demandeId/accept
 * Accepte une demande et crée automatiquement une convention en base
 */
demandesRouter.patch('/:demandeId/accept', requireEntrepriseSession, async (req, res) => {
  const demandeId = parseInt(req.params.demandeId, 10);
  const { encadrant } = req.body || {};
  const entrepriseId = req.appSession.entrepriseId;

  if (!demandeId || Number.isNaN(demandeId)) {
    return res.status(400).json({ error: 'Identifiant demande invalide' });
  }

  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const demandRes = await client.query(
      'SELECT * FROM stage_demands WHERE id = $1 FOR UPDATE',
      [demandeId]
    );
    if (!demandRes.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Demande introuvable' });
    }

    const demand = demandRes.rows[0];

    if (demand.status !== 'pending') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Cette demande a déjà été traitée' });
    }

    if (!canAccessDemandeAsEntreprise(req.appSession, demand)) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Cette demande n\'appartient pas à votre entreprise' });
    }

    let enc = (encadrant || '').trim();
    if (!enc) {
      const encRes = await client.query(
        `SELECT encadrant_ent FROM users WHERE entreprise_id = $1 AND role = 'entreprise' LIMIT 1`,
        [entrepriseId || demand.entreprise_id]
      );
      enc = encRes.rows[0]?.encadrant_ent || null;
    }

    // Require a valid encadrant when accepting a demand
    if (!enc || enc === '—') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Encadrant entreprise requis pour accepter la demande' });
    }

    await client.query(
      `UPDATE stage_demands SET status = 'accepted', encadrant = $2, updated_at = NOW() WHERE id = $1`,
      [demandeId, enc]
    );

    const convention = await createOrUpdateConventionForDemand(client, { ...demand, encadrant: enc }, enc);

    await client.query('COMMIT');

    const updated = await pool.query('SELECT * FROM stage_demands WHERE id = $1', [demandeId]);
    const row = updated.rows[0];

    res.json({
      message: 'Demande acceptée — convention créée en base',
      demande: {
        ...mapDemandeRow(row),
        studentLabel: row.student_name,
      },
      convention,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Accept demande error:', err.message, err.stack);
    res.status(500).json({
      error: 'Erreur lors de l\'acceptation de la demande',
      detail: err.message,
    });
  } finally {
    client.release();
  }
});

/**
 * PATCH /api/demandes/:demandeId/reject
 * Refuse une demande de stage
 */
demandesRouter.patch('/:demandeId/reject', requireEntrepriseSession, async (req, res) => {
  const demandeId = parseInt(req.params.demandeId, 10);

  if (!demandeId || Number.isNaN(demandeId)) {
    return res.status(400).json({ error: 'Identifiant demande invalide' });
  }

  try {
    const pool = getPool();
    const existing = await pool.query('SELECT * FROM stage_demands WHERE id = $1', [demandeId]);
    if (!existing.rows.length) {
      return res.status(404).json({ error: 'Demande introuvable' });
    }

    const demand = existing.rows[0];
    if (demand.status !== 'pending') {
      return res.status(409).json({ error: 'Cette demande a déjà été traitée' });
    }

    if (!canAccessDemandeAsEntreprise(req.appSession, demand)) {
      return res.status(403).json({ error: 'Cette demande n\'appartient pas à votre entreprise' });
    }

    const result = await pool.query(
      `UPDATE stage_demands SET status = 'rejected', updated_at = NOW() WHERE id = $1
       RETURNING *`,
      [demandeId]
    );
    const row = result.rows[0];

    res.json({
      message: 'Demande refusée',
      demande: {
        ...mapDemandeRow(row),
        studentLabel: row.student_name,
      },
    });
  } catch (err) {
    console.error('Reject demande error:', err.message);
    res.status(500).json({ error: 'Erreur lors du refus de la demande' });
  }
});

/**
 * PATCH /api/demandes/:demandeId/cancel
 * Annulation d'une demande en attente par l'étudiant
 */
demandesRouter.patch('/:demandeId/cancel', requireEtudiantSession, async (req, res) => {
  const demandeId = parseInt(req.params.demandeId, 10);

  if (!demandeId || Number.isNaN(demandeId)) {
    return res.status(400).json({ error: 'Identifiant demande invalide' });
  }

  try {
    const pool = getPool();
    const identity = await loadEtudiantIdentity(pool, req.appSession.userId);
    const existing = await pool.query('SELECT * FROM stage_demands WHERE id = $1', [demandeId]);
    if (!existing.rows.length) {
      return res.status(404).json({ error: 'Demande introuvable' });
    }

    const demand = existing.rows[0];
    if (!canAccessDemandeAsEtudiant(req.appSession, demand, identity?.display_name)) {
      return res.status(403).json({ error: 'Cette demande ne vous appartient pas' });
    }
    if (demand.status !== 'pending') {
      return res.status(409).json({ error: 'Seules les demandes en attente peuvent être annulées' });
    }

    const result = await pool.query(
      `UPDATE stage_demands SET status = 'cancelled', updated_at = NOW() WHERE id = $1
       RETURNING *`,
      [demandeId]
    );
    const row = result.rows[0];

    res.json({
      message: 'Demande annulée',
      demande: {
        ...mapDemandeRow(row),
        studentLabel: row.student_name,
      },
    });
  } catch (err) {
    console.error('Cancel demande error:', err.message);
    res.status(500).json({ error: 'Erreur lors de l\'annulation de la demande' });
  }
});

demandesRouter.get('/', requireEtudiantSession, async (req, res) => {
  try {
    const pool = getPool();
    const identity = await loadEtudiantIdentity(pool, req.appSession.userId);
    const studentName = (identity?.display_name || req.appSession.displayName || '').trim();
    if (!studentName) {
      return res.status(400).json({ error: 'Profil étudiant introuvable' });
    }
    const result = await pool.query(
      `SELECT id, student_name, entreprise_id, entreprise_nom, theme, status, demand_date, encadrant, duree, faculte, departement
       FROM stage_demands
       WHERE student_name = $1
       ORDER BY demand_date DESC NULLS LAST, id DESC`,
      [studentName]
    );
    res.json({
      demandes: result.rows.map((row) => ({
        ...mapDemandeRow(row),
        studentLabel: row.student_name,
      })),
    });
  } catch (err) {
    console.error('List demandes étudiant error:', err.message);
    res.status(500).json({ error: 'Erreur lors du chargement des demandes' });
  }
});

/**
 * GET /api/conventions?studentName=...
 * Conventions d'un étudiant (depuis la base)
 */
conventionsRouter.get('/stage-locked', requireEtudiantSession, async (req, res) => {
  try {
    const pool = getPool();
    const identity = await loadEtudiantIdentity(pool, req.appSession.userId);
    const studentName = (identity?.display_name || req.appSession.displayName || '').trim();
    if (!studentName) {
      return res.status(400).json({ error: 'Profil étudiant introuvable' });
    }
    const locked = await isStudentStageLocked(pool, studentName);
    res.json({ locked });
  } catch (err) {
    res.status(500).json({ error: 'Erreur vérification stage' });
  }
});

/**
 * PATCH /api/conventions/:conventionId/sign
 * Enregistre une signature en base (entreprise / université / étudiant)
 */
conventionsRouter.patch('/:conventionId/sign', async (req, res) => {
  const convId = parseInt(req.params.conventionId, 10);
  const { role, signature } = req.body || {};

  if (!convId || Number.isNaN(convId)) {
    return res.status(400).json({ error: 'Identifiant convention invalide' });
  }
  if (!role || !['entreprise', 'universite'].includes(role)) {
    return res.status(400).json({ error: 'Seuls l\'entreprise et la doyenne (université) peuvent signer la convention' });
  }
  const expectedAud = role === 'entreprise' ? 'entreprise' : 'universite';
  const tokenData = verifyAppToken(getBearerToken(req));
  const session = sessionFromToken(tokenData);
  if (!session || session.aud !== expectedAud) {
    return res.status(401).json({ error: 'Session requise pour signer', code: 'APP_AUTH_REQUIRED' });
  }
  attachSession(req, session);
  if (!signature || (signature.type !== 'type' && signature.type !== 'draw')) {
    return res.status(400).json({ error: 'Signature invalide' });
  }
  if (signature.type === 'draw' && !signature.data) {
    return res.status(400).json({ error: 'Signature graphique manquante' });
  }
  if (signature.type === 'type' && !String(signature.text || '').trim()) {
    return res.status(400).json({ error: 'Nom de signature manquant' });
  }

  try {
    const pool = getPool();
    const existing = await pool.query('SELECT * FROM conventions WHERE id = $1', [convId]);
    if (!existing.rows.length) {
      return res.status(404).json({ error: 'Convention introuvable' });
    }

    const row = existing.rows[0];
    if (!canAccessConvention(req.appSession, row)) {
      return res.status(403).json({ error: 'Vous ne pouvez pas signer cette convention' });
    }
    if (role === 'entreprise' && row.signed_entreprise) {
      return res.status(409).json({ error: 'Convention déjà signée par l\'entreprise' });
    }
    if (role === 'universite' && row.signed_universite) {
      return res.status(409).json({ error: 'Convention déjà signée par l\'université' });
    }

    const sig = parseSignaturesJson(row.signatures);
    const documentHash = computeDocumentHash(row, sig);
    sig[role] = buildStoredSignature(convId, role, signature, documentHash);

    let signedEtudiant = Boolean(row.signed_etudiant);
    let signedEntreprise = Boolean(row.signed_entreprise);
    let signedUniversite = Boolean(row.signed_universite);

    if (role === 'entreprise') signedEntreprise = true;
    if (role === 'universite') signedUniversite = true;

    let status = row.status;
    if (signedEntreprise && signedUniversite) {
      status = 'signed';
    } else if (signedEntreprise || signedUniversite) {
      status = status === 'archived' ? status : 'active';
    }

    const finalIntegrityHash = computeFinalIntegrityHash(
      documentHash,
      sig.entreprise,
      sig.universite
    );

    const upd = await updateConventionSign(pool, {
      convId,
      sigJson: JSON.stringify(sig),
      signedEtudiant,
      signedEntreprise,
      signedUniversite,
      status,
      documentHash,
      finalIntegrityHash,
    });

    res.json({
      message: 'Signature enregistrée',
      convention: mapConventionRow(upd.rows[0]),
      integrity: {
        documentHash,
        signatureHash: sig[role].hash,
        finalIntegrityHash,
        algorithm: HASH_ALGORITHM,
      },
      stageLocked: signedEntreprise && signedUniversite,
    });
  } catch (err) {
    console.error('Convention sign error:', err.message);
    res.status(500).json({
      error: 'Erreur lors de l\'enregistrement de la signature',
      detail: err.message,
    });
  }
});

async function conventionHasStageReport(pool, conventionId) {
  const r = await pool.query(
    'SELECT id FROM stage_reports WHERE convention_id = $1 LIMIT 1',
    [conventionId]
  );
  return r.rows.length > 0;
}

async function conventionHasStageAttestation(pool, conventionId) {
  const r = await pool.query(
    'SELECT id FROM stage_attestations WHERE convention_id = $1 LIMIT 1',
    [conventionId]
  );
  return r.rows.length > 0;
}

/**
 * PATCH /api/conventions/:conventionId/archive
 * Archivage GED — université (doyenne) ou entreprise d'accueil
 */
conventionsRouter.patch('/:conventionId/archive', requireAppSessionAny(['universite', 'entreprise']), async (req, res) => {
  const convId = parseInt(req.params.conventionId, 10);
  if (!convId || Number.isNaN(convId)) {
    return res.status(400).json({ error: 'Identifiant convention invalide' });
  }

  try {
    const pool = getPool();
    const existing = await pool.query('SELECT * FROM conventions WHERE id = $1', [convId]);
    if (!existing.rows.length) {
      return res.status(404).json({ error: 'Convention introuvable' });
    }

    const row = existing.rows[0];
    if (!canAccessConvention(req.appSession, row)) {
      return res.status(403).json({ error: 'Convention hors de votre périmètre' });
    }
    if (row.status === 'archived') {
      return res.json({
        message: 'Convention déjà archivée',
        convention: mapConventionRow(row),
      });
    }

    const role = req.appSession?.aud;
    if (role === 'entreprise') {
      if (!row.signed_entreprise || !row.signed_universite) {
        return res.status(409).json({
          error: 'La convention doit être signée (entreprise + université) avant archivage',
        });
      }
      const entReport = await conventionHasStageReport(pool, convId);
      if (!entReport) {
        return res.status(409).json({
          error: 'Le rapport de stage doit être déposé avant l\'archivage entreprise',
        });
      }
      const entAttestation = await conventionHasStageAttestation(pool, convId);
      if (!entAttestation) {
        return res.status(409).json({
          error: 'L\'attestation de stage doit être déposée avant l\'archivage du dossier',
        });
      }
    } else if (role === 'universite') {
      if (!row.signed_entreprise || !row.signed_universite) {
        return res.status(409).json({
          error: 'Signatures incomplètes — archivage impossible',
        });
      }
      const hasReport = await conventionHasStageReport(pool, convId);
      if (!hasReport) {
        return res.status(409).json({
          error: 'Le rapport de stage doit être déposé avant l\'archivage université',
        });
      }
    }

    let upd;
    try {
      upd = await pool.query(
        `UPDATE conventions SET status = 'archived', updated_at = NOW() WHERE id = $1 RETURNING *`,
        [convId]
      );
    } catch (err) {
      console.warn('Convention archive (schéma étendu) — repli:', err.message);
      upd = await pool.query(
        `UPDATE conventions SET status = 'archived' WHERE id = $1 RETURNING *`,
        [convId]
      );
    }

    res.json({
      message: 'Convention archivée',
      convention: mapConventionRow(upd.rows[0]),
    });
  } catch (err) {
    console.error('Convention archive error:', err.message);
    res.status(500).json({ error: 'Erreur lors de l\'archivage de la convention' });
  }
});

conventionsRouter.get('/', requireEtudiantSession, async (req, res) => {
  try {
    const pool = getPool();
    const identity = await loadEtudiantIdentity(pool, req.appSession.userId);
    const resolvedName = (identity?.display_name || req.appSession.displayName || '').trim();
    if (!resolvedName) {
      return res.status(400).json({ error: 'Étudiant introuvable' });
    }
    await ensureConventionsForStudent(pool, resolvedName);
    const result = await queryConventions(pool, {
      where: 'LOWER(student_name) = LOWER($1)',
      params: [resolvedName],
      orderBy: 'id DESC',
    });
    res.json({ conventions: mapConventionRows(result.rows) });
  } catch (err) {
    console.error('List conventions étudiant error:', err.message);
    res.status(500).json({ error: 'Erreur lors du chargement des conventions' });
  }
});

/**
 * GET /api/conventions/:conventionId/verify
 * Vérifie l'intégrité documentaire (SHA-256)
 */
conventionsRouter.get('/:conventionId/verify', requireAppSessionAny(['etudiant', 'entreprise', 'universite']), async (req, res) => {
  const convId = parseInt(req.params.conventionId, 10);
  if (!convId || Number.isNaN(convId)) {
    return res.status(400).json({ error: 'Identifiant convention invalide' });
  }
  try {
    const pool = getPool();
    const result = await pool.query('SELECT * FROM conventions WHERE id = $1', [convId]);
    if (!result.rows.length) {
      return res.status(404).json({ error: 'Convention introuvable' });
    }
    if (!canAccessConvention(req.appSession, result.rows[0])) {
      return res.status(403).json({ error: 'Accès refusé à cette convention' });
    }
    const verification = verifyConventionIntegrity(result.rows[0]);
    res.json({
      conventionId: convId,
      reference: result.rows[0].reference,
      ...verification,
    });
  } catch (err) {
    console.error('Convention verify error:', err.message);
    res.status(500).json({ error: 'Erreur lors de la vérification de la convention' });
  }
});

/**
 * GET /api/conventions/:conventionId
 * Détail d'une convention (convention signée depuis la base)
 */
conventionsRouter.get('/:conventionId', requireAppSessionAny(['etudiant', 'entreprise', 'universite']), async (req, res) => {
  const convId = parseInt(req.params.conventionId, 10);
  if (!convId || Number.isNaN(convId)) {
    return res.status(400).json({ error: 'Identifiant convention invalide' });
  }
  try {
    const pool = getPool();
    const result = await queryConventions(pool, {
      where: 'id = $1',
      params: [convId],
      orderBy: 'id DESC',
    });
    if (!result.rows.length) {
      return res.status(404).json({ error: 'Convention introuvable' });
    }
    if (!canAccessConvention(req.appSession, result.rows[0])) {
      return res.status(403).json({ error: 'Accès refusé à cette convention' });
    }
    res.json({ convention: mapConventionRow(result.rows[0]) });
  } catch (err) {
    console.error('Get convention error:', err.message);
    res.status(500).json({ error: 'Erreur lors du chargement de la convention' });
  }
});

module.exports = { entreprisesRouter, demandesRouter, conventionsRouter };
