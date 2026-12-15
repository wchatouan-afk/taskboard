const { Pool } = require('pg');
const config = require('./config');

// Pool de connexions PostgreSQL.
// Le pool ne se connecte qu'à la première requête : l'application démarre
// même si la base n'est pas encore prête (important pour le scénario T6).
const pool = new Pool({
  ...config.db,
  max: 10,
  connectionTimeoutMillis: 2000,
  idleTimeoutMillis: 30000,
});

// Sans ce handler, une coupure de la base ferait planter le processus Node.
pool.on('error', (err) => {
  console.error('[db] Erreur sur une connexion inactive :', err.message);
});

module.exports = pool;
