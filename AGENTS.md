# AGENTS.md — CapMark

## Context

Local-first, multi-platform reading tracker. Single user; public repository.

## Tier and review

- `tier_floor`: L4 (P1)
- `priority`: normal
- `escalation`: auth, Google Play/signing, Supabase secrets or real data → L5/P2; real data → P3
- `review`: exception-or-veto; sensitive changes require an evidence packet
- `lane`: free-first; checker must belong to a different model family

## Gates

- `pnpm typecheck`
- `pnpm test`
- `pnpm build`

## Sensitive surface

- Google Play/Cloud project and signing keys.
- Supabase self-hosted secrets and JWT keys.
- Never commit `.env`, `*.jks`, `*.keystore`, `service-account*.json` or private `google-services.json`.
- `.env.example` contains placeholders only.

## Autonomy

- Branch and commit with gates; merge and deploy require human approval.
- No external effects without explicit approval.

## Rules

- Do not weaken auth, sync or secret-handling checks.
- If a gate fails twice, stop and park the task with the failure output.
- If the risk cannot be evaluated, stop; do not approve blindly.