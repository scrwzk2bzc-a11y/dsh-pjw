# Changelog

## 0.2.0 — 2026-12-26

- Replace the long v0.6 pipeline with the **PJW v0.7 self-driving slim workflow** (45 KB → ~8 KB).
- User's task assignment is the authorization. Lead/PM/WH/JC now proceed autonomously inside that scope; no repeated sign-offs or routine “please confirm” stops.
- Only real hard stops go to the user: external login / 2FA / CAPTCHA, payment/quota, irreversible or external publishing without permission, scope change.
- Simplify review: L0/L1 PM self-check; L2/L3 one JC plan gate and one result gate; official-manual-first; one fix + re-review at most.
- Add RUNBOOK/decision-log/auto-resume expectations for unattended operation.
- Align `pjw-decision` with the same authorization model.

## 0.1.0 — 2026-12-25

- Initial public release: 4 agent presets (pjw-lead, pjw-pm, pjw-wh, pjw-jc), bundled PJW skills, zh/en metadata, icon, MIT license.
