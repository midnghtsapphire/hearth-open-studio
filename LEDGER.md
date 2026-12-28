# Ledger

## 2026-12-28 — Project created: Hearth

- Purpose: entry for the Nebius AI Builder Hackathon (https://nebiusaibuilderhackathon.devpost.com/). Deadline verified live: Mar 11, 2027, 12:00 PM PST = 1:00 PM MT.
- Rule applied: hosted inference must call Nebius Token Factory directly. Hearth's default upstream is `https://api.tokenfactory.nebius.com/v1/`.
- Model choice: `nvidia/Nemotron-3.5-Super-VL` as default, which also qualifies for the Best Use of NVIDIA prize (must meaningfully use Nemotron 3.5 Super VL). Source: model page, Library/token-factory-notes.md.
- Idea: a personal open-model studio for people who want control over their AI, because some providers restrict access.
- Verification: `npm test` 6/6 passing; UI exercised in headless Chrome against a local Token Factory stand-in (streaming reply rendered, follow-up turn, new conversation, export). Not yet run against the live Token Factory API because no Nebius API key is available yet.
- Status: repository private until checked for secrets and unwanted signatures, then made public as the hackathon requires a public repository.

## 2026-12-28 — Repository made public

- Checked the repository for secrets and unwanted signatures: none found. GitHub detects the MIT LICENSE.
- Visibility changed from private to public (commit e002d32), as the hackathon requires a public code repository. Audrey approved entering the contests on 2026-12-28.
- Superseded: the earlier status line "repository private until checked..." is superseded by this entry.

## Superseded — do not use

- 2026-12-28 status "repository private until checked for secrets and unwanted signatures, then made public" — superseded by the public-visibility entry above.


## 2026-12-28 — Submission draft added

- docs/submission/devpost-submission-draft.md holds the Devpost field drafts and the demo video script. Video not recorded; live Token Factory run still needs a Nebius API key.
