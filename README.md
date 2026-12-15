# TaskBoard — Docker & Kubernetes

Application de gestion de tâches (Node.js + PostgreSQL), conteneurisée avec Docker
et déployée sur Kubernetes (minikube) dans le namespace `taskboard`.

![Architecture](docs/architecture.png)

| Composant | Objet Kubernetes | Fichier |
|---|---|---|
| Application web (Node.js / Express) | Deployment `web` (2 réplicas) | `k8s/30-web-deployment.yaml` |
| Accès à l'application | Service `web` NodePort 30080 | `k8s/31-web-service.yaml` |
| Base PostgreSQL 16 | StatefulSet `db` (1 réplica) + PVC 1 Gi | `k8s/20-db-statefulset.yaml` |
| Accès à la base | Service `db` ClusterIP | `k8s/21-db-service.yaml` |
| Configuration | ConfigMap `web-config` | `k8s/10-configmap.yaml` |
| Mot de passe | Secret `db-credentials` (créé à la main) | `k8s/11-secret.example.yaml` (modèle) |
| Schéma SQL | ConfigMap `db-init` | `k8s/12-db-init-configmap.yaml` |
| Bonus | Ingress, NetworkPolicy, HPA | `k8s/40-…`, `50-…`, `60-…` |

---

## 1. Prérequis et versions

| Outil | Version utilisée |
|---|---|
| minikube | `minikube version` → **À COMPLÉTER** |
| kubectl | `kubectl version` → **À COMPLÉTER** (même version mineure que le cluster, ±1) |
| Docker | `docker version` → **À COMPLÉTER** |
| Cluster | Kubernetes **À COMPLÉTER** (driver docker) |

Images utilisées : `node:22-alpine` (build et exécution), `postgres:16-alpine`.

## 2. Arborescence

```
taskboard/
├── app/                      # code Node.js
│   ├── src/                  # server.js (API + sondes), db.js, config.js
│   ├── public/index.html     # interface web
│   ├── Dockerfile            # multi-étapes, non-root
│   └── .dockerignore
├── db/init.sql               # schéma pour docker compose
├── compose.yaml              # lancement local
├── k8s/                      # manifestes, appliqués dans l'ordre des numéros
├── scripts/deploy.sh         # déploiement automatique (étapes 3.1 à 3.5)
└── docs/                     # schéma + rapport PDF
```

## 3. Déploiement pas à pas (cluster vierge)

### 3.0 Démarrer le cluster

```bash
minikube start --cni=calico          # calico : nécessaire pour la NetworkPolicy (bonus)
minikube addons enable ingress        # bonus Ingress (facultatif)
minikube addons enable metrics-server # bonus HPA (facultatif)
```

### 3.1 Construire l'image

```bash
docker build --build-arg APP_VERSION=1.0.0 -t taskboard-web:1.0.0 ./app
```

### 3.2 Charger l'image dans le cluster

```bash
minikube image load taskboard-web:1.0.0
```

### 3.3 Créer le namespace et le Secret

Le mot de passe n'est jamais écrit dans le dépôt : on le donne directement à `kubectl`.

```bash
kubectl apply -f k8s/00-namespace.yaml
kubectl create secret generic db-credentials -n taskboard \
  --from-literal=DB_PASSWORD='choisir-un-mot-de-passe'
```

### 3.4 Déployer tout le reste (une seule commande)

```bash
kubectl apply -f k8s/
```

Le fichier `11-secret.example.yaml` est entièrement commenté : il est ignoré par cette commande
et ne risque donc pas d'écraser le vrai Secret.

### 3.5 Accéder à l'application

```bash
minikube service web -n taskboard      # ouvre le navigateur
# ou : http://$(minikube ip):30080
```

> Sous Windows/macOS avec le driver docker, l'IP de minikube n'est pas joignable directement :
> utiliser `minikube service web -n taskboard` (qui ouvre un tunnel) et garder le terminal ouvert.

Bonus Ingress : ajouter `taskboard.local` dans le fichier hosts
(`<minikube ip> taskboard.local`, ou `127.0.0.1 taskboard.local` + `minikube tunnel` avec le driver docker),
puis ouvrir http://taskboard.local.

**Raccourci** : `./scripts/deploy.sh` enchaîne les étapes 3.1 à 3.5.

## 4. Développement local (docker compose)

```bash
cp .env.example .env        # puis choisir un mot de passe dans .env
docker compose up --build
# http://localhost:3000
```

## 5. API

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/api/tasks` | lister les tâches |
| GET | `/api/tasks/:id` | lire une tâche |
| POST | `/api/tasks` `{"titre": "..."}` | créer |
| PUT | `/api/tasks/:id` `{"titre"?, "terminee"?}` | modifier |
| PATCH | `/api/tasks/:id/terminer` | terminer |
| DELETE | `/api/tasks/:id` | supprimer |
| GET | `/healthz` | liveness : 200 si le processus tourne (ne touche pas la base) |
| GET | `/readyz` | readiness : 200 si la base répond, 503 sinon |
| GET | `/api/info` | nom du Pod et version |

Variables d'environnement lues : `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `APP_PORT`
(l'application refuse de démarrer s'il en manque une).

## 6. Recette : scénarios T1 à T9

Préparer l'URL une fois pour toutes :

```bash
URL=$(minikube service web -n taskboard --url)   # laisser ce terminal ouvert si demandé
```

**T1 — Déploiement complet**
```bash
kubectl apply -f k8s/
kubectl get all -n taskboard
kubectl wait --for=condition=Ready pod --all -n taskboard --timeout=120s
```
Attendu : tous les Pods `Running` et `1/1` en moins de 2 minutes.

**T2 — Accès externe**
```bash
minikube service web -n taskboard
```
Attendu : la page TaskBoard s'ouvre avec les 3 tâches d'exemple.

**T3 — Écriture et lecture**
```bash
for t in "Tâche A" "Tâche B" "Tâche C"; do
  curl -s -X POST "$URL/api/tasks" -H 'Content-Type: application/json' -d "{\"titre\":\"$t\"}"; echo
done
curl -s "$URL/api/tasks"
```
Attendu : les 3 tâches apparaissent (aussi dans le navigateur après rafraîchissement).

**T4 — Persistance**
```bash
kubectl delete pod db-0 -n taskboard
kubectl get pods -n taskboard -w          # attendre db-0 1/1, puis Ctrl+C
curl -s "$URL/api/tasks"
kubectl get pvc -n taskboard              # db-data-db-0 toujours Bound
```
Attendu : db-0 est recréé, il retrouve le même PVC, les tâches sont toujours là.

**T5 — Auto-réparation**
```bash
# Terminal 1 : requêtes en continu (le nom du Pod qui répond change)
while true; do curl -s "$URL/api/info"; echo; sleep 0.5; done
# Terminal 2 :
POD=$(kubectl get pod -n taskboard -l tier=web -o jsonpath='{.items[0].metadata.name}')
kubectl delete pod "$POD" -n taskboard
kubectl get pods -n taskboard -l tier=web -w
```
Attendu : un nouveau Pod remplace l'ancien, les requêtes continuent d'aboutir (le 2e réplica répond).

**T6 — Readiness**
```bash
kubectl scale statefulset db --replicas=0 -n taskboard
kubectl get pods -n taskboard -l tier=web -w     # READY passe à 0/1, RESTARTS reste à 0
kubectl scale statefulset db --replicas=1 -n taskboard
```
Attendu : les Pods web deviennent « non prêts » sans redémarrer (la liveness `/healthz`
ne dépend pas de la base), puis redeviennent `1/1` dès que db-0 est prêt.

**T7 — Isolation de la base**
```bash
kubectl get svc -n taskboard
```
Attendu : `db` est de type `ClusterIP`, sans NodePort. Seul `web` a un port `80:30080`.

Bonus NetworkPolicy (avec calico) :
```bash
# Pod sans le label tier=web : bloqué
kubectl run test-np --rm -it -n taskboard --image=postgres:16-alpine --restart=Never -- \
  pg_isready -h db -p 5432 -t 3        # -> "no response"
```

**T8 — Secrets**
```bash
git grep -n 'le-vrai-mot-de-passe'                               # aucun résultat
docker history --no-trunc taskboard-web:1.0.0 | grep -i pass     # aucun résultat
docker image inspect taskboard-web:1.0.0 --format '{{.Config.Env}}'   # pas de DB_PASSWORD
```
Attendu : le mot de passe n'apparaît ni dans le dépôt ni dans l'image
(il n'existe que dans le Secret du cluster).

**T9 — Mise à jour et retour arrière**
```bash
docker build --build-arg APP_VERSION=1.1.0 -t taskboard-web:1.1.0 ./app
minikube image load taskboard-web:1.1.0
# Terminal 1 : while true; do curl -s "$URL/api/info"; echo; sleep 0.5; done
kubectl set image deployment/web web=taskboard-web:1.1.0 -n taskboard
kubectl rollout status deployment/web -n taskboard
kubectl rollout history deployment/web -n taskboard
kubectl rollout undo deployment/web -n taskboard          # retour en 1.0.0
kubectl rollout status deployment/web -n taskboard
```
Attendu : la version passe progressivement de 1.0.0 à 1.1.0 sans aucune erreur dans le
terminal 1 (`maxUnavailable: 0`), puis revient en 1.0.0 avec `rollout undo`.

**Bonus — analyse de vulnérabilités (DOC-7)**
```bash
trivy image taskboard-web:1.0.0
```

## 7. Nettoyage

```bash
kubectl delete namespace taskboard      # supprime tous les objets, PVC compris
minikube image rm taskboard-web:1.0.0 taskboard-web:1.1.0
docker compose down -v                  # environnement local
```

## 8. Équipe

| Membre | Responsabilités |
|---|---|
| Waël Chatouan | Docker (Dockerfile, .dockerignore, compose), sécurité (Secret, securityContext, NetworkPolicy), trivy |
| Thomas | Application Node.js (API, sondes), base de données (StatefulSet, PVC, script SQL) |
| Mehdi | Déploiement web (Deployment, Services, Ingress, HPA), recette T1–T9, README |

Le rapport (`docs/rapport.pdf`) a été rédigé à trois.
