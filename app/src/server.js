const path = require('path');
const fs = require('fs');
const express = require('express');
const config = require('./config');
const pool = require('./db');

const app = express();
app.use(express.json());

// ---------------------------------------------------------------------------
// Sondes de santé
// ---------------------------------------------------------------------------

// APP-4 : liveness — le processus répond, sans interroger la base.
app.get('/healthz', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

// APP-5 : readiness — 200 seulement si la base répond, 503 sinon.
app.get('/readyz', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.status(200).json({ status: 'ready' });
  } catch (err) {
    res.status(503).json({ status: 'not ready', error: err.message });
  }
});

// ---------------------------------------------------------------------------
// API REST /api/tasks (APP-1, APP-2)
// Ressource « tâche » : id, titre, terminee, date_creation
// ---------------------------------------------------------------------------

const api = express.Router();

// Lister les tâches
api.get('/tasks', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, titre, terminee, date_creation FROM tasks ORDER BY id'
    );
    res.json(rows);
  } catch (err) { next(err); }
});

// Lire une tâche
api.get('/tasks/:id', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, titre, terminee, date_creation FROM tasks WHERE id = $1',
      [req.params.id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Tâche introuvable' });
    res.json(rows[0]);
  } catch (err) { next(err); }
});

// Créer une tâche
api.post('/tasks', async (req, res, next) => {
  const titre = (req.body && typeof req.body.titre === 'string') ? req.body.titre.trim() : '';
  if (!titre) return res.status(400).json({ error: 'Le champ "titre" est obligatoire' });
  try {
    const { rows } = await pool.query(
      'INSERT INTO tasks (titre) VALUES ($1) RETURNING id, titre, terminee, date_creation',
      [titre]
    );
    res.status(201).json(rows[0]);
  } catch (err) { next(err); }
});

// Modifier une tâche (titre et/ou terminee)
api.put('/tasks/:id', async (req, res, next) => {
  const { titre, terminee } = req.body || {};
  if (titre === undefined && terminee === undefined) {
    return res.status(400).json({ error: 'Rien à modifier (titre ou terminee attendu)' });
  }
  try {
    const { rows } = await pool.query(
      `UPDATE tasks
         SET titre    = COALESCE($1, titre),
             terminee = COALESCE($2, terminee)
       WHERE id = $3
       RETURNING id, titre, terminee, date_creation`,
      [titre ?? null, typeof terminee === 'boolean' ? terminee : null, req.params.id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Tâche introuvable' });
    res.json(rows[0]);
  } catch (err) { next(err); }
});

// Marquer une tâche comme terminée (raccourci)
api.patch('/tasks/:id/terminer', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `UPDATE tasks SET terminee = TRUE WHERE id = $1
       RETURNING id, titre, terminee, date_creation`,
      [req.params.id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Tâche introuvable' });
    res.json(rows[0]);
  } catch (err) { next(err); }
});

// Supprimer une tâche
api.delete('/tasks/:id', async (req, res, next) => {
  try {
    const { rowCount } = await pool.query('DELETE FROM tasks WHERE id = $1', [req.params.id]);
    if (rowCount === 0) return res.status(404).json({ error: 'Tâche introuvable' });
    res.status(204).end();
  } catch (err) { next(err); }
});

// Infos du Pod (APP-6) : utile pour voir la répartition de charge
api.get('/info', (req, res) => {
  res.json({ pod: config.hostname, version: config.appVersion });
});

app.use('/api', api);

// ---------------------------------------------------------------------------
// Page HTML (APP-2 + APP-6 : affiche le nom du Pod qui a servi la page)
// ---------------------------------------------------------------------------

const indexTemplate = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

app.get('/', (req, res) => {
  res
    .set('Cache-Control', 'no-store')
    .type('html')
    .send(indexTemplate
      .replaceAll('{{POD_NAME}}', escapeHtml(config.hostname))
      .replaceAll('{{APP_VERSION}}', escapeHtml(config.appVersion)));
});

// ---------------------------------------------------------------------------
// Gestion des erreurs
// ---------------------------------------------------------------------------

app.use((err, req, res, next) => {
  console.error('[api]', err.message);
  // Base injoignable -> 503, sinon 500
  const dbDown = ['ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'EAI_AGAIN'].includes(err.code)
    || /timeout|terminat/i.test(err.message);
  res.status(dbDown ? 503 : 500).json({ error: dbDown ? 'Base de données indisponible' : 'Erreur interne' });
});

// ---------------------------------------------------------------------------
// Démarrage et arrêt propre
// ---------------------------------------------------------------------------

const server = app.listen(config.appPort, () => {
  console.log(`[web] TaskBoard ${config.appVersion} sur le port ${config.appPort} (pod ${config.hostname})`);
});

// Kubernetes envoie SIGTERM avant de supprimer un Pod (rolling update, delete pod).
// On termine les requêtes en cours puis on ferme le pool : pas de coupure côté client.
const shutdown = (signal) => {
  console.log(`[web] ${signal} reçu, arrêt en cours...`);
  server.close(() => {
    pool.end().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(0), 10000).unref();
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
