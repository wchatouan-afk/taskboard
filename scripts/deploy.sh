#!/usr/bin/env bash
# Déploiement complet de TaskBoard sur minikube, de zéro.
# Usage : ./scripts/deploy.sh            (demande le mot de passe de la base)
#         DB_PASSWORD=xxx ./scripts/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION="${VERSION:-1.0.0}"
IMAGE="taskboard-web:${VERSION}"

echo "==> 1. Construction de l'image ${IMAGE}"
docker build --build-arg APP_VERSION="${VERSION}" -t "${IMAGE}" ./app

echo "==> 2. Chargement de l'image dans minikube"
minikube image load "${IMAGE}"

echo "==> 3. Namespace"
kubectl apply -f k8s/00-namespace.yaml

echo "==> 4. Secret de la base (jamais écrit sur le disque)"
if ! kubectl get secret db-credentials -n taskboard >/dev/null 2>&1; then
  if [ -z "${DB_PASSWORD:-}" ]; then
    read -r -s -p "Mot de passe PostgreSQL à créer : " DB_PASSWORD; echo
  fi
  kubectl create secret generic db-credentials -n taskboard \
    --from-literal=DB_PASSWORD="${DB_PASSWORD}"
else
  echo "    Secret déjà présent, conservé."
fi

echo "==> 5. Déploiement de tous les objets"
kubectl apply -f k8s/

echo "==> 6. Attente que tout soit prêt"
kubectl rollout status statefulset/db -n taskboard --timeout=120s
kubectl rollout status deployment/web -n taskboard --timeout=120s
kubectl get all,pvc -n taskboard

echo
echo "Application : http://$(minikube ip):30080   (ou : minikube service web -n taskboard)"
