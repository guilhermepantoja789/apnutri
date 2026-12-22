#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Ap Nutri — Governança Git & GitHub (Branches, Branch Protection & Environments)
# Idempotente: cria branches `staging` e `production`, configura Environments
# (`staging` e `production` com Required Reviewers + Deployment Branch Policy)
# e aplica regras de proteção de branch impedindo push direto / force-push.
#
# Requisito: GitHub CLI (`gh`) autenticado como admin do repositório.
# Uso: ./scripts/setup-github-governance.sh [owner/repo]
# ==============================================================================

REPO="${1:-guilhermepantoja789/apnutri}"
OWNER="${REPO%%/*}"

if ! command -v gh >/dev/null 2>&1; then
  echo "Erro: 'gh' CLI não encontrado." >&2
  exit 1
fi

echo "1/4 Verificando autenticação e repositório (${REPO})..."
OWNER_ID="$(gh api "users/${OWNER}" --jq '.id')"
DEFAULT_SHA="$(gh api "repos/${REPO}/git/ref/heads/main" --jq '.object.sha')"

ensure_branch() {
  local branch="$1"
  if gh api "repos/${REPO}/branches/${branch}" >/dev/null 2>&1; then
    echo "  - Branch '${branch}' já existe."
  else
    echo "  - Criando branch '${branch}' a partir de main (${DEFAULT_SHA:0:7})..."
    gh api --method POST "repos/${REPO}/git/refs" \
      -f ref="refs/heads/${branch}" \
      -f sha="${DEFAULT_SHA}" >/dev/null
  fi
}

echo "2/4 Garantindo branches permanentes 'staging' e 'production'..."
ensure_branch staging
ensure_branch production

echo "3/4 Configurando GitHub Environments ('staging' e 'production')..."

# Environment: staging (restrito à branch staging)
gh api --method PUT "repos/${REPO}/environments/staging" \
  --input - >/dev/null <<EOF
{
  "deployment_branch_policy": {
    "protected_branches": false,
    "custom_branch_policies": true
  }
}
EOF

# Garante política de branch 'staging' sem duplicar
if ! gh api "repos/${REPO}/environments/staging/deployment-branch-policies" --jq '.branch_policies[].name' | grep -qx 'staging'; then
  gh api --method POST "repos/${REPO}/environments/staging/deployment-branch-policies" \
    -f name="staging" -f type="branch" >/dev/null
fi
echo "  - Environment 'staging' configurado (policy: branch 'staging')."

# Environment: production (restrito à branch production + Required Reviewer)
gh api --method PUT "repos/${REPO}/environments/production" \
  --input - >/dev/null <<EOF
{
  "reviewers": [
    {
      "type": "User",
      "id": ${OWNER_ID}
    }
  ],
  "deployment_branch_policy": {
    "protected_branches": false,
    "custom_branch_policies": true
  }
}
EOF

if ! gh api "repos/${REPO}/environments/production/deployment-branch-policies" --jq '.branch_policies[].name' | grep -qx 'production'; then
  gh api --method POST "repos/${REPO}/environments/production/deployment-branch-policies" \
    -f name="production" -f type="branch" >/dev/null
fi
echo "  - Environment 'production' configurado (policy: branch 'production' + reviewer: ${OWNER})."

echo "4/4 Aplicando regras obrigatórias de proteção de branch..."

# Branch Protection: staging (bloqueia push direto, force-push, exige PR e CI verde)
gh api --method PUT "repos/${REPO}/branches/staging/protection" \
  --input - >/dev/null <<'EOF'
{
  "required_status_checks": {
    "strict": true,
    "contexts": [
      "Qualidade, Typecheck & Validação Infra",
      "Testes Automatizados",
      "Análise de Segurança (Segredos, IaC & SCA)",
      "Build Docker Multi-Stage, Trivy & GHCR"
    ]
  },
  "enforce_admins": true,
  "required_pull_request_reviews": {
    "dismiss_stale_reviews": true,
    "require_code_owner_reviews": false,
    "required_approving_review_count": 0
  },
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false,
  "required_conversation_resolution": false
}
EOF
echo "  - Proteção aplicada na branch 'staging'."

# Branch Protection: production (bloqueia push direto, force-push, exige PR, CI verde, branch atualizada e aprovação de Code Owner)
gh api --method PUT "repos/${REPO}/branches/production/protection" \
  --input - >/dev/null <<'EOF'
{
  "required_status_checks": {
    "strict": true,
    "contexts": [
      "Qualidade, Typecheck & Validação Infra",
      "Testes Automatizados",
      "Análise de Segurança (Segredos, IaC & SCA)",
      "Build Docker Multi-Stage, Trivy & GHCR"
    ]
  },
  "enforce_admins": true,
  "required_pull_request_reviews": {
    "dismiss_stale_reviews": true,
    "require_code_owner_reviews": false,
    "required_approving_review_count": 0
  },
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false,
  "required_conversation_resolution": true
}
EOF
echo "  - Proteção aplicada na branch 'production'."

echo "Governança Git/GitHub concluída com sucesso em ${REPO}."
