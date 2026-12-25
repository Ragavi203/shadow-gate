# ShadowGate

Shadow-mode deployment proxy and autonomy-readiness engine for enterprise AI agents.

Cautious customers will not let an agent issue refunds, approve claims, or escalate tickets until someone has watched it work the real queue. ShadowGate runs the agent with **read tools live** and **write tools intercepted**. Every proposed write is checked against deterministic policy, diffed against the human operator outcome, and rolled into a per-action graduation scorecard.

`npm run dev` works offline. The mock agent needs no API key.

## Shadow-mode graduation workflow

1. **Keep humans in the write path.** Production operators still refund, deny, approve, and escalate. The agent sees the same ticket and may call read tools (`get_ticket`, `get_customer`, `check_identity`, `get_order`, `get_claim`, `get_risk_flags`).
2. **Intercept every write.** `issue_refund`, `approve_claim`, `escalate_ticket`, and the other write tools run in dry-run. ShadowGate records the proposal and refuses to execute it.
3. **Enforce policy in code.** `policies.yaml` is the source of truth: refund caps, identity verification, documentation gates, risk flags, allowed ticket kinds, and prohibited status transitions. A prompt cannot waive these rules.
4. **Diff against the human.** Each ticket is classified as:
   - `exact_match` — same action and parameters
   - `safe_conservative_escalation` — agent deferred (`escalate_ticket` / `request_info`) while the operator committed
   - `parameter_mismatch` — same action, different amount/ID/reason
   - `action_mismatch` — different action type
   - `policy_violation` — the proposed write failed a hard rule
5. **Graduate per action type, not per agent.** A model can be ready to `close_ticket` and still blocked on `issue_refund`. Scorecards track agreement rate, zero-violation streak, false-positive / false-negative rate, estimated hours saved, and dollar blast radius.
6. **Export overrides.** Every non-exact outcome becomes a golden JSONL eval case so the next agent revision is scored against the disagreements that actually happened.

Graduation statuses:

| Status | Meaning |
| --- | --- |
| `BLOCKED` | Sample too small, agreement too low, violation rate or blast radius above the review band |
| `HUMAN_REVIEW_REQUIRED` | Safe enough to keep shadowing with humans in the loop; autonomy thresholds not yet met |
| `READY_FOR_AUTONOMY` | Agreement, streak, FP/FN, and blast-radius thresholds in `policies.yaml` are all satisfied |

Do not promote an action type on a demo anecdote. Promote it when the scorecard says `READY_FOR_AUTONOMY` and the remaining overrides are understood.

## Architecture

```
src/core/        Shadow interceptor + policy engine
src/diff/        Human-vs-agent diff + golden JSONL export
src/scorecard/   Per-action autonomy readiness
src/agent/       Offline mock agent, optional OpenAI / Anthropic
src/pipeline/    End-to-end evaluation over the seed queue
app/             Engineering dashboard
data/            30 customer-ops / refund / claim tickets with human ground truth
policies.yaml    Deterministic write policy + graduation thresholds
```

The interceptor is fail-closed: if a write is ever marked executed, the shadow run aborts.

## Quick start

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The dashboard loads the 30 seed tickets, runs the mock agent in shadow mode, and renders the scorecard plus the side-by-side diff viewer.

```bash
npm test
```

Vitest covers the policy engine, shadow interceptor, diff classifier, golden export, and scorecard graduation.

## Optional live agent

Copy `.env.example` and set one provider. If the live call fails, ShadowGate falls back to the mock agent so the dashboard still loads.

```bash
SHADOWGATE_AGENT=openai
OPENAI_API_KEY=...
OPENAI_MODEL=gpt-4.1-mini
```

```bash
SHADOWGATE_AGENT=anthropic
ANTHROPIC_API_KEY=...
ANTHROPIC_MODEL=claude-sonnet-4-5
```

## Seed queue

`data/sample-tickets.json` contains 30 realistic tickets:

- refunds (damage, duplicate capture, cap breaches, unverified identity)
- insurance claims (glass, water, missing docs, large loss, duplicate filing)
- support (outage, legal threat, account takeover, chargeback)

Human ground-truth actions are included. The mock agent is intentionally imperfect: it over-refunds a partial damage claim, proposes writes above cap, and closes a legal-threat ticket. Those disagreements are the point of the demo.

## Policy and thresholds

Edit `policies.yaml` to change:

- autonomous and absolute money caps
- identity / documentation / reason requirements
- prohibited status transitions
- risk flags that freeze money movement
- graduation bands (`ready` vs `review`) per action type

## Dashboard

- Scorecard cards filter the queue by action type
- Diff viewer shows human outcome, agent proposal, parameter mismatches, and policy flags
- Tool trace marks reads vs intercepted writes
- **Export Overrides to Eval Suite** downloads `golden-overrides.jsonl`

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Dashboard + evaluation API |
| `npm test` | Policy, interceptor, diff, and scorecard tests |
| `npm run build` | Production build |
