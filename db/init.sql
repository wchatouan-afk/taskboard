-- Schéma TaskBoard + données d'exemple.
-- Exécuté UNE SEULE FOIS par l'image postgres, au premier démarrage
-- (quand le répertoire de données est vide).
-- Ce fichier sert pour docker compose ; la même requête est dans
-- k8s/12-db-init-configmap.yaml pour Kubernetes.

CREATE TABLE IF NOT EXISTS tasks (
    id            SERIAL       PRIMARY KEY,
    titre         VARCHAR(200) NOT NULL,
    terminee      BOOLEAN      NOT NULL DEFAULT FALSE,
    date_creation TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

INSERT INTO tasks (titre, terminee) VALUES
    ('Écrire le Dockerfile multi-étapes', TRUE),
    ('Déployer PostgreSQL avec un StatefulSet', FALSE),
    ('Tester la suppression d''un Pod', FALSE);
