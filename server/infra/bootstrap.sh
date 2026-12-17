#!/usr/bin/env bash
# Run once per app, in Cloud Shell, after shared.sh. Makes the app's database and login on the
# shared Postgres instance, its secrets, and two service accounts: one the app runs as, one that
# GitHub Actions deploys as (only from the given repository's main branch).
#
#   bash bootstrap.sh <project-id> <app> <github-owner/repo>
#
# Safe to run again. Prints the lines to give Claude at the end.
set -euo pipefail

PROJECT="${1:?project id}"
APP="${2:?app name, like marblemoose}"
GH_REPO="${3:?github owner/repo}"
REGION=us-central1
SQL=apps-db

gcloud config set project "$PROJECT" >/dev/null
NUMBER=$(gcloud projects describe "$PROJECT" --format 'value(projectNumber)')
RUN_SA="$APP-run@$PROJECT.iam.gserviceaccount.com"
DEPLOY_SA="$APP-deploy@$PROJECT.iam.gserviceaccount.com"

secret() { # name, value: create once, never overwrite
  if ! gcloud secrets describe "$1" >/dev/null 2>&1; then
    printf '%s' "$2" | gcloud secrets create "$1" --data-file - --replication-policy automatic >/dev/null
  fi
}

echo "== Database and login for $APP"
gcloud sql databases describe "$APP" --instance "$SQL" >/dev/null 2>&1 || gcloud sql databases create "$APP" --instance "$SQL"
if ! gcloud secrets describe "$APP-db-password" >/dev/null 2>&1; then
  PW=$(openssl rand -hex 24)
  gcloud sql users create "$APP" --instance "$SQL" --password "$PW" >/dev/null
  secret "$APP-db-password" "$PW"
fi

echo "== Secrets"
secret "$APP-django-secret" "$(openssl rand -base64 48)"
secret "$APP-checker-key" "$(openssl rand -hex 24)"

echo "== Service accounts"
gcloud iam service-accounts describe "$RUN_SA" >/dev/null 2>&1 ||
  gcloud iam service-accounts create "$APP-run" --display-name "$APP (runs the app)"
gcloud iam service-accounts describe "$DEPLOY_SA" >/dev/null 2>&1 ||
  gcloud iam service-accounts create "$APP-deploy" --display-name "$APP (GitHub deploys)"

# The app may reach Cloud SQL and read its own secrets, nothing else.
gcloud projects add-iam-policy-binding "$PROJECT" --member "serviceAccount:$RUN_SA" --role roles/cloudsql.client --condition None >/dev/null
for s in db-password django-secret checker-key; do
  gcloud secrets add-iam-policy-binding "$APP-$s" --member "serviceAccount:$RUN_SA" --role roles/secretmanager.secretAccessor >/dev/null
done

# The deployer may push images, deploy Cloud Run services and jobs, and run them as the app's account.
for role in roles/run.admin roles/artifactregistry.writer; do
  gcloud projects add-iam-policy-binding "$PROJECT" --member "serviceAccount:$DEPLOY_SA" --role "$role" --condition None >/dev/null
done
gcloud iam service-accounts add-iam-policy-binding "$RUN_SA" --member "serviceAccount:$DEPLOY_SA" --role roles/iam.serviceAccountUser >/dev/null
# Only this repository's workflows may act as the deployer.
gcloud iam service-accounts add-iam-policy-binding "$DEPLOY_SA" --role roles/iam.workloadIdentityUser \
  --member "principalSet://iam.googleapis.com/projects/$NUMBER/locations/global/workloadIdentityPools/github/attribute.repository/$GH_REPO" >/dev/null

echo
echo "Done. Copy these lines back to Claude:"
echo "  project number: $NUMBER"
echo "  app URL will be: https://$APP-server-$NUMBER.$REGION.run.app"
