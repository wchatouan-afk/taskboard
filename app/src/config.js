// Toute la configuration vient des variables d'environnement (APP-3).
// Aucune valeur par défaut pour les paramètres de connexion : si une variable
// manque, l'application refuse de démarrer avec un message clair.

const REQUIRED = ['DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASSWORD', 'APP_PORT'];

const missing = REQUIRED.filter((name) => !process.env[name]);
if (missing.length > 0) {
  console.error(`[config] Variables d'environnement manquantes : ${missing.join(', ')}`);
  process.exit(1);
}

module.exports = {
  db: {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
  },
  appPort: Number(process.env.APP_PORT),
  // Informations d'affichage (non sensibles)
  appVersion: process.env.APP_VERSION || 'dev',
  hostname: process.env.HOSTNAME || require('os').hostname(),
};
