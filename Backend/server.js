require('dotenv').config({ quiet: true });

const express = require('express');
const cors = require('cors');
const { securityHeaders, buildCorsOptions } = require('./lib/http-security');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(securityHeaders);
app.use(cors(buildCorsOptions()));

const studentDocumentsRouter = require('./routes/student-documents').studentDocumentsRouter;
const stageReportsRouter = require('./routes/stage-reports').stageReportsRouter;

/** PDF / pièces jointes (base64) — avant le parseur JSON 1 Mo global */
app.use('/api/etudiant/documents', express.json({ limit: '150mb' }), studentDocumentsRouter);
app.use('/api/rapports', express.json({ limit: '150mb' }), stageReportsRouter);

app.use(express.json({ limit: '1mb' }));

app.use('/api/auth/entreprise', require('./routes/auth-entreprise'));
app.use('/api/auth/etudiant', require('./routes/auth-etudiant'));
app.use('/api/auth/universite', require('./routes/auth-universite'));
app.use('/api/auth/site', require('./routes/auth-site'));
app.use('/api/auth', require('./routes/auth-email'));
app.use('/api/entreprise', require('./routes/entreprise-data'));
app.use('/api/universite', require('./routes/universite-data'));
const { entreprisesRouter, demandesRouter, conventionsRouter } = require('./routes/entreprises-list');
app.use('/api/entreprises', entreprisesRouter);
app.use('/api/demandes', demandesRouter);
app.use('/api/conventions', conventionsRouter);
app.use('/api/attestations', require('./routes/stage-attestations').stageAttestationsRouter);
app.use('/api/stats', require('./routes/platform-stats'));
app.use('/api/universities', require('./routes/universities-structure'));

app.get('/', (req, res) => {
  res.json({
    message: 'StageFlow API',
    health: '/api/health',
    auth: {
      register: 'POST /api/auth/entreprise/register',
      login: 'POST /api/auth/entreprise/login',
      ping: 'GET /api/auth/entreprise/ping',
    },
    entreprise: {
      dashboard: 'GET /api/entreprise/:entrepriseId/dashboard',
      profile: 'GET|PATCH /api/entreprise/:entrepriseId/profile',
    },
    etudiant: {
      entreprises: 'GET /api/entreprises',
      demandes: 'GET|POST /api/demandes',
      acceptDemande: 'PATCH /api/demandes/:id/accept',
      rejectDemande: 'PATCH /api/demandes/:id/reject',
      cancelDemande: 'PATCH /api/demandes/:id/cancel',
      conventions: 'GET /api/conventions?studentName=...',
    },
  });
});

app.get('/api/health', async (req, res) => {
  const { isJwtConfigured } = require('./lib/session-jwt');
  const status = {
    server: 'ok',
    postgres: { connected: false },
    authEntreprise: 'ready',
    jwtSessions: isJwtConfigured() ? 'ready' : 'missing_secret',
  };

  if (!process.env.DATABASE_URL) {
    status.postgres = { connected: false, error: 'DATABASE_URL manquant dans .env' };
    return res.status(503).json(status);
  }

  try {
    const { getPool } = require('./lib/db');
    const pool = getPool();
    const result = await pool.query('SELECT NOW() AS now, current_database() AS db');
    status.postgres = {
      connected: true,
      database: result.rows[0].db,
      serverTime: result.rows[0].now,
    };
    res.status(200).json(status);
  } catch (err) {
    const { describeDatabaseError } = require('./lib/db');
    status.postgres = {
      connected: false,
      error: err.message,
      hint: describeDatabaseError(err),
    };
    res.status(503).json(status);
  }
});

app.use((err, req, res, next) => {
  if (err && (err.type === 'entity.too.large' || err.status === 413)) {
    return res.status(413).json({
      error: 'Fichier trop volumineux pour le serveur — réduisez légèrement le PDF ou réessayez plus tard.',
      code: 'PAYLOAD_TOO_LARGE',
    });
  }
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Corps de requête invalide', code: 'BAD_JSON' });
  }
  next(err);
});

async function startStageFlowServer() {
  if (process.env.DATABASE_URL) {
    const { runStartupSchemaPatches } = require('./lib/schema-patches');
    await runStartupSchemaPatches();
  } else {
    console.warn('⚠ DATABASE_URL absent — copiez .env.example vers .env');
  }

  const server = app.listen(PORT, () => {
    console.log(`StageFlow API — http://localhost:${PORT}`);
    console.log(`Health        — http://localhost:${PORT}/api/health`);
    console.log(`Inscription   — POST http://localhost:${PORT}/api/auth/entreprise/register`);
    console.log(`Connexion     — POST http://localhost:${PORT}/api/auth/entreprise/login`);
    const { startSupabaseWakeScheduler } = require('./lib/supabase-restore');
    startSupabaseWakeScheduler();
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`Erreur : le port ${PORT} est déjà utilisé.`);
      console.error('Fermez l\'autre terminal ou exécutez : npm run stop');
    } else {
      console.error('Erreur serveur :', err.message);
    }
    process.exit(1);
  });
}

startStageFlowServer().catch((err) => {
  console.error('Démarrage impossible:', err.message);
  process.exit(1);
});
