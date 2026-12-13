const express = require('express');
const { getPool } = require('../lib/db');
const { isStagePeriodEnded } = require('../lib/stage-dates');
const { requireAppSessionAny, requireEtudiantSession } = require('../lib/require-app-auth');
const { canAccessConvention, loadEtudiantIdentity } = require('../lib/resource-access');
const { ensureStageReportsAndAttestationsTables } = require('../lib/schema-patches');

const router = express.Router();

function mapReportRow(row) {
  const hasFile = Boolean(row.file_data_base64);
  return {
    id: row.id,
    conventionId: Number(row.convention_id),
    studentId: row.student_id,
    studentName: row.student_name,
    entrepriseId: row.entreprise_id ? Number(row.entreprise_id) : null,
    entrepriseNom: row.entreprise_nom || '',
    title: row.title,
    summary: row.summary || '',
    content: row.content,
    fileName: row.file_name || null,
    fileMime: row.file_mime || null,
    hasFile,
    fileDataBase64: row.file_data_base64 || null,
    submittedAt: row.submitted_at,
    status: row.status,
  };
}

const MAX_REPORT_FILE_BYTES = 100 * 1024 * 1024;
const ALLOWED_REPORT_MIME = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

function normalizeReportFile(body) {
  const raw = String(body?.fileDataBase64 || '').replace(/^data:[^;]+;base64,/, '').replace(/\s/g, '');
  if (!raw) return { base64: null, mime: null, size: 0 };
  let size = 0;
  try {
    size = Buffer.from(raw, 'base64').length;
  } catch (_) {
    return { error: 'Fichier PDF illisible' };
  }
  if (size > MAX_REPORT_FILE_BYTES) {
    return { error: 'Fichier trop volumineux pour le serveur' };
  }
  let mime = String(body?.fileMime || '').trim().toLowerCase();
  const fileName = String(body?.fileName || '').toLowerCase();
  if (!mime || mime === 'application/octet-stream') {
    if (fileName.endsWith('.pdf')) mime = 'application/pdf';
    else if (/\.(jpe?g)$/.test(fileName)) mime = 'image/jpeg';
    else if (fileName.endsWith('.png')) mime = 'image/png';
    else if (fileName.endsWith('.webp')) mime = 'image/webp';
  }
  if (!mime) mime = 'application/pdf';
  if (!ALLOWED_REPORT_MIME.has(mime)) {
    return { error: 'Format non autorisé (PDF ou image)' };
  }
  return { base64: raw, mime, size };
}

async function loadConvention(client, conventionId) {
  const result = await client.query('SELECT * FROM conventions WHERE id = $1', [conventionId]);
  return result.rows[0] || null;
}

router.get('/:conventionId', requireAppSessionAny(['etudiant', 'entreprise', 'universite']), async (req, res) => {
  const conventionId = parseInt(req.params.conventionId, 10);
  if (!conventionId || Number.isNaN(conventionId)) {
    return res.status(400).json({ error: 'Identifiant convention invalide' });
  }
  try {
    const pool = getPool();
    const conv = await loadConvention(pool, conventionId);
    if (!conv) {
      return res.status(404).json({ error: 'Convention introuvable' });
    }
    if (!canAccessConvention(req.appSession, conv)) {
      return res.status(403).json({ error: 'Accès refusé à ce rapport' });
    }
    const result = await pool.query(
      'SELECT * FROM stage_reports WHERE convention_id = $1 LIMIT 1',
      [conventionId]
    );
    res.json({ report: result.rows.length ? mapReportRow(result.rows[0]) : null });
  } catch (err) {
    console.error('Get rapport error:', err.message);
    res.status(500).json({ error: 'Erreur lors du chargement du rapport' });
  }
});

router.post('/:conventionId', requireEtudiantSession, async (req, res) => {
  try {
    await ensureStageReportsAndAttestationsTables(getPool());
  } catch (_) {}
  const conventionId = parseInt(req.params.conventionId, 10);
  const {
    title,
    summary,
    content,
    fileName,
  } = req.body || {};
  const fileMeta = normalizeReportFile(req.body || {});
  if (fileMeta.error) {
    return res.status(400).json({ error: fileMeta.error });
  }

  if (!conventionId || Number.isNaN(conventionId)) {
    return res.status(400).json({ error: 'Identifiant convention invalide' });
  }

  const titleTrim = (title || '').trim();
  const contentTrim = (content || '').trim();

  if (!titleTrim) {
    return res.status(400).json({ error: 'Titre du rapport obligatoire' });
  }
  if (!fileMeta.base64 && !contentTrim && !(summary || '').trim()) {
    return res.status(400).json({
      error: 'Ajoutez une synthèse, un résumé ou joignez un fichier',
    });
  }

  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const conv = await loadConvention(client, conventionId);
    if (!conv) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Convention introuvable' });
    }

    if (!canAccessConvention(req.appSession, conv)) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Ce rapport ne correspond pas à votre convention' });
    }

    const identity = await loadEtudiantIdentity(client, req.appSession.userId);
    const nameTrim = (identity?.display_name || req.appSession.displayName || conv.student_name || '').trim();

    if (!conv.signed_entreprise || !conv.signed_universite) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'La convention doit être signée (entreprise + université) avant le dépôt du rapport' });
    }

    const strictEnd = process.env.STAGEFLOW_REQUIRE_STAGE_END === 'true';
    if (strictEnd && !isStagePeriodEnded(conv.date_fin)) {
      await client.query('ROLLBACK');
      const finLabel = conv.date_fin ? String(conv.date_fin).slice(0, 10) : '—';
      return res.status(409).json({
        error: `Le dépôt du rapport est possible à partir de la fin du stage (${finLabel})`,
        dateFin: conv.date_fin,
      });
    }

    const existing = await client.query(
      'SELECT id FROM stage_reports WHERE convention_id = $1',
      [conventionId]
    );
    if (existing.rows.length) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Un rapport a déjà été déposé pour cette convention' });
    }

    const bodyText = contentTrim || (fileMeta.base64 ? 'Rapport transmis en pièce jointe PDF.' : '');
    const safeFileName = (fileName || '').trim() || (fileMeta.base64 ? 'rapport_stage.pdf' : null);

    const insertParams = [
      conventionId,
      req.appSession.userId || conv.student_id || null,
      nameTrim,
      conv.entreprise_id,
      conv.entreprise_nom,
      titleTrim,
      (summary || '').trim() || null,
      bodyText,
      safeFileName,
      fileMeta.base64,
      fileMeta.mime,
    ];
    let insert;
    try {
      insert = await client.query(
        `INSERT INTO stage_reports (
           convention_id, student_id, student_name, entreprise_id, entreprise_nom,
           title, summary, content, file_name, file_data_base64, file_mime, status
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'submitted')
         RETURNING *`,
        insertParams
      );
    } catch (colErr) {
      if (colErr.code !== '42703' && !/file_data_base64|file_mime/i.test(colErr.message)) {
        throw colErr;
      }
      if (fileMeta.base64) {
        throw new Error('La base de données doit être mise à jour pour joindre un PDF (redéployez l’API)');
      }
      insert = await client.query(
        `INSERT INTO stage_reports (
           convention_id, student_id, student_name, entreprise_id, entreprise_nom,
           title, summary, content, file_name, status
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'submitted')
         RETURNING *`,
        insertParams.slice(0, 9)
      );
    }

    await client.query('COMMIT');

    res.status(201).json({
      message: 'Rapport de stage déposé — visible par l\'entreprise d\'accueil',
      report: mapReportRow(insert.rows[0]),
    });
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    console.error('Submit rapport error:', err.message);
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Rapport déjà déposé pour cette convention' });
    }
    if (
      err.code === '42P01'
      || /stage_reports.*does not exist|relation "stage_reports"/i.test(err.message || '')
    ) {
      return res.status(503).json({
        error: 'Table des rapports absente — redémarrez l’API Render (mise à jour base automatique), puis réessayez dans 1 minute.',
        code: 'SCHEMA_MIGRATION',
      });
    }
    if (/file_data_base64|mise à jour pour joindre/i.test(err.message || '')) {
      return res.status(503).json({
        error: 'Base de données à mettre à jour pour les PDF — réessayez dans 2 minutes après redéploiement API.',
        code: 'SCHEMA_MIGRATION',
      });
    }
    res.status(500).json({
      error: err.message || 'Erreur lors du dépôt du rapport',
      code: 'REPORT_SUBMIT_FAILED',
    });
  } finally {
    client.release();
  }
});

module.exports = { mapReportRow, stageReportsRouter: router };
