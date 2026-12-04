# GDHUB-267 — Local browser inspection for checkpoint artifacts

## Want

Give the curator the rendered text and screenshots of a shared project page when direct reading misses its contents.

## How it works

```mermaid
flowchart LR
  A[Artifact] --> B{Direct reader}
  B -->|Complete| E[Curator]
  B -->|Browser needed| C[Redis queue]
  C --> D[Isolated browser]
  D -->|Rendered| F[Text and screenshots]
  F --> E
  D -->|Unavailable| G[Unread reason]
  G --> E
```

## Acceptance

- The existing local Compose stack can run a worker consuming browser jobs with at most two active inspections. Each job has isolated browser state and a time limit.
- Submitting a JavaScript-rendered artifact through the checkpoint evidence path supplies visible page text and screenshots to the curator. Inaccessible pages carry an unread reason.
- Browser requests can reach public artifact hosts while local services and private addresses are blocked. Existing file readers and build handling retain their behavior.

## Verification

Run the local worker, submit a shared Fibery page and check the evidence input. Submit several jobs together and verify the concurrency limit. Check an inaccessible page and a blocked local address. Shut down the services started for verification.

## Scope

Local development and verification only. VPS and Vercel rollout follow separately.
