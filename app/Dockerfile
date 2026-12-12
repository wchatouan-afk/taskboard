# syntax=docker/dockerfile:1
# =============================================================================
# TaskBoard - image de l'application web
# Build multi-étapes (DOC-2) : npm et le cache restent dans l'étape "deps",
# l'image finale ne contient que node, node_modules (prod) et le code.
# =============================================================================

# --- Étape 1 : installation des dépendances de production --------------------
FROM node:22-alpine AS deps
WORKDIR /build
COPY package.json package-lock.json ./
# npm ci : installation reproductible depuis le lockfile, sans devDependencies
RUN npm ci --omit=dev --no-audit --no-fund \
 && npm cache clean --force

# --- Étape 2 : image finale ---------------------------------------------------
# Image officielle légère avec une version précise, jamais "latest" (DOC-1)
FROM node:22-alpine AS runtime

# Version affichée par l'application (1.0.0, 1.1.0... utile pour T9)
ARG APP_VERSION=1.0.0
ENV NODE_ENV=production \
    APP_VERSION=${APP_VERSION}

LABEL org.opencontainers.image.title="taskboard-web" \
      org.opencontainers.image.version="${APP_VERSION}"

WORKDIR /app

# On copie avec le propriétaire root et en lecture seule pour l'utilisateur :
# le processus ne peut pas modifier son propre code.
COPY --from=deps /build/node_modules ./node_modules
COPY package.json ./
COPY src ./src
COPY public ./public

# npm n'est pas utile à l'exécution : on le retire pour réduire la surface d'attaque
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

# Utilisateur non-root (DOC-3). UID numérique (1000 = utilisateur "node" de
# l'image) pour que Kubernetes puisse vérifier runAsNonRoot.
USER 1000:1000

EXPOSE 3000

# Pas de valeur de connexion ici : tout arrive par variables d'environnement.
# On lance node directement (et pas "npm start") pour recevoir SIGTERM.
CMD ["node", "src/server.js"]
