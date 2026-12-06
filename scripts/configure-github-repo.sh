#!/usr/bin/env bash
# Applies the repo's merge settings and main-branch protection on GitHub.
# Run by a human (or with their approval); CI never runs this.
#
#   scripts/configure-github-repo.sh [owner/repo]
#
# - Squash merges only (PR title + body become the commit).
# - Delete head branches on merge.
# - Auto-merge enabled (renovate relies on it).
# - main requires the CI job "checks" (.github/workflows/ci.yml) to pass, branch up to date.
#
# Note: branch protection on a private repo needs a paid GitHub plan.
set -euo pipefail

repo="${1:-MartinBernstorff/web-monorepo}"

gh api --method PATCH "repos/${repo}" \
  -F allow_squash_merge=true \
  -F allow_merge_commit=false \
  -F allow_rebase_merge=false \
  -F allow_auto_merge=true \
  -F delete_branch_on_merge=true \
  -f squash_merge_commit_title=PR_TITLE \
  -f squash_merge_commit_message=PR_BODY

gh api --method PUT "repos/${repo}/branches/main/protection" --input - <<'EOF'
{
  "required_status_checks": {
    "strict": true,
    "checks": [{ "context": "checks" }]
  },
  "enforce_admins": false,
  "required_pull_request_reviews": null,
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false
}
EOF
