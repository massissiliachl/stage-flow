/**
 * Migrations légères au démarrage (idempotent).
 */
const fs = require('fs');
const path = require('path');

async function ensureStageDemandMessageColumn(pool) {
  if (!pool) return;
  try {
    await pool.query('ALTER TABLE stage_demands ADD COLUMN IF NOT EXISTS message TEXT');
  } catch (err) {
    console.warn('[StageFlow] Migration stage_demands.message:', err.message);
  }
}

async function ensureStudentProfileDocumentsColumn(pool) {
  if (!pool) return;
  try {
    await pool.query(
      `ALTER TABLE students ADD COLUMN IF NOT EXISTS profile_documents JSONB NOT NULL DEFAULT '[]'::jsonb`
    );
  } catch (err) {
    console.warn('[StageFlow] Migration students.profile_documents:', err.message);
  }
}

async function ensureStageReportsAndAttestationsTables(pool) {
  if (!pool) return;
  try {
    await pool.query(`
      ALTER TABLE conventions
        ADD COLUMN IF NOT EXISTS date_debut DATE,
        ADD COLUMN IF NOT EXISTS date_fin DATE
    `);
  } catch (err) {
    console.warn('[StageFlow] Migration conventions dates:', err.message);
  }

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS stage_reports (
        id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        convention_id   BIGINT NOT NULL REFERENCES conventions(id) ON DELETE CASCADE,
        student_id      UUID REFERENCES users(id) ON DELETE SET NULL,
        student_name    TEXT NOT NULL,
        entreprise_id   BIGINT REFERENCES entreprises(id) ON DELETE SET NULL,
        entreprise_nom  TEXT,
        title           TEXT NOT NULL,
        summary         TEXT,
        content         TEXT NOT NULL,
        file_name       TEXT,
        file_data_base64 TEXT,
        file_mime       TEXT,
        submitted_at    TIMESTAMPTZ DEFAULT NOW(),
        status          TEXT DEFAULT 'submitted' CHECK (status IN ('submitted', 'reviewed', 'validated')),
        created_at      TIMESTAMPTZ DEFAULT NOW(),
        updated_at      TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE (convention_id)
      )
    `);
    await pool.query(
      'CREATE INDEX IF NOT EXISTS idx_stage_reports_entreprise ON stage_reports(entreprise_id)'
    );
    await pool.query(
      'CREATE INDEX IF NOT EXISTS idx_stage_reports_student ON stage_reports(student_name)'
    );
    console.log('[StageFlow] Table stage_reports — OK');
  } catch (err) {
    console.warn('[StageFlow] Table stage_reports:', err.message);
  }

  try {
    await pool.query(
      'ALTER TABLE stage_reports ADD COLUMN IF NOT EXISTS file_data_base64 TEXT'
    );
    await pool.query('ALTER TABLE stage_reports ADD COLUMN IF NOT EXISTS file_mime TEXT');
  } catch (err) {
    console.warn('[StageFlow] Colonnes stage_reports fichiers:', err.message);
  }

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS stage_attestations (
        id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        convention_id   BIGINT NOT NULL REFERENCES conventions(id) ON DELETE CASCADE,
        student_id      UUID REFERENCES users(id) ON DELETE SET NULL,
        student_name    TEXT NOT NULL,
        entreprise_id   BIGINT REFERENCES entreprises(id) ON DELETE SET NULL,
        entreprise_nom  TEXT,
        prefilled       JSONB NOT NULL DEFAULT '{}',
        missions        TEXT NOT NULL,
        competences     TEXT NOT NULL,
        commentaire     TEXT,
        file_name       TEXT,
        submitted_at    TIMESTAMPTZ DEFAULT NOW(),
        status          TEXT DEFAULT 'submitted' CHECK (status IN ('submitted', 'reviewed', 'validated')),
        created_at      TIMESTAMPTZ DEFAULT NOW(),
        updated_at      TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE (convention_id)
      )
    `);
    await pool.query(
      'CREATE INDEX IF NOT EXISTS idx_stage_attestations_entreprise ON stage_attestations(entreprise_id)'
    );
    await pool.query(
      'CREATE INDEX IF NOT EXISTS idx_stage_attestations_student ON stage_attestations(student_name)'
    );
    console.log('[StageFlow] Table stage_attestations — OK');
  } catch (err) {
    console.warn('[StageFlow] Table stage_attestations:', err.message);
  }
}

async function ensureUniversityStaffUsers(pool) {
  if (!pool) return;
  const filePath = path.join(__dirname, '..', 'supabase', 'patches', '008-university-staff-users.sql');
  if (!fs.existsSync(filePath)) return;
  try {
    const sql = fs.readFileSync(filePath, 'utf8');
    await pool.query(sql);
    console.log('[StageFlow] Patch 008 comptes université — OK');
  } catch (err) {
    console.warn('[StageFlow] Patch 008 comptes université:', err.message);
  }
}

async function runStartupSchemaPatches() {
  if (!process.env.DATABASE_URL) return;
  try {
    const { getPool } = require('./db');
    const pool = getPool();
    await ensureStageDemandMessageColumn(pool);
    await ensureStudentProfileDocumentsColumn(pool);
    await ensureStageReportsAndAttestationsTables(pool);
    await ensureUniversityStaffUsers(pool);
  } catch (err) {
    console.warn('[StageFlow] Patches schéma au démarrage:', err.message);
  }
}

module.exports = {
  runStartupSchemaPatches,
  ensureStageDemandMessageColumn,
  ensureStudentProfileDocumentsColumn,
  ensureStageReportsAndAttestationsTables,
};
