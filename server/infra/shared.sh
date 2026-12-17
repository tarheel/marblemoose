#!/usr/bin/env bash
# Run once per Google Cloud project, in Cloud Shell (it already has gcloud and is signed in).
# Sets up what every app shares: the APIs, one Postgres instance, one image repository,
# and the trust that lets GitHub Actions deploy without a key file.
#
#   bash shared.sh <project-id> <github-owner>
#
# Safe to run again: steps that are already done are skipped.
set -euo pipefail

PROJECT="${1:?project id}"
OWNER="${2:?github owner (user or organization)}"
REGION=us-central1
SQL=apps-db
REPO=apps

gcloud config set project "$PROJECT" >/dev/null
echo "== Turning on the Google Cloud services (a minute or two)"
gcloud services enable run.googleapis.com sqladmin.googleapis.com artifactregistry.googleapis.com \
  secretmanager.googleapis.com iamcredentials.googleapis.com sts.googleapis.com iam.googleapis.com

echo "== Image repository"
gcloud artifacts repositories describe "$REPO" --location "$REGION" >/dev/null 2>&1 ||
  gcloud artifacts repositories create "$REPO" --repository-format docker --location "$REGION"

echo "== Postgres instance (the first time this takes about ten minutes)"
gcloud sql instances describe "$SQL" >/dev/null 2>&1 ||
  gcloud sql instances create "$SQL" --database-version POSTGRES_16 --edition ENTERPRISE \
    --tier db-f1-micro --region "$REGION" --storage-size 10 --storage-auto-increase \
    --backup-start-time 10:00 --retained-backups-count 7

echo "== Trust for GitHub Actions (only repositories owned by $OWNER)"
gcloud iam workload-identity-pools describe github --location global >/dev/null 2>&1 ||
  gcloud iam workload-identity-pools create github --location global --display-name "GitHub Actions"
gcloud iam workload-identity-pools providers describe github --location global --workload-identity-pool github >/dev/null 2>&1 ||
  gcloud iam workload-identity-pools providers create-oidc github --location global --workload-identity-pool github \
    --issuer-uri https://token.actions.githubusercontent.com \
    --attribute-mapping "google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.repository_owner=assertion.repository_owner,attribute.ref=assertion.ref" \
    --attribute-condition "assertion.repository_owner == '$OWNER'"

echo
echo "Shared setup done. Next: bash bootstrap.sh $PROJECT <app> $OWNER/<repo>"
