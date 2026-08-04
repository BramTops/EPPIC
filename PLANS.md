# Execution Plans (Plans) Specification

Requirements for execution plans ("plans"). A plan is a self-contained specification and progress log enabling any agent or human novice to deliver a feature or system change end-to-end without prior repo context.

All plan files MUST be created in: `.agents/plans/<plan-name>.md`

---

## Core Rules

* **Storage Location:** Save all plan files under `.agents/plans/` (e.g., `.agents/plans/m2-host-access.md`).
* **Zero-Context Self-Containment:** Include all necessary repository context, file paths, and behavioral contracts. Point to specific documentation under `/docs` when applicable.
* **Token Efficiency & High Density:** Keep plans lean. Use compact bullet lists, tables, and clickable `file://` links. Do not paste raw multi-line stdout dumps, code blocks, or full interface definitions.
* **Implicit Standard Verification:** Omit per-step standard build/test commands (e.g., `Run: npm test`). Rely on the project-level `Verification Gate` (e.g., `npm run verify`). Only specify explicit commands if non-standard or custom (e.g., `npm run supabase:reset`).
* **Living Document:** Continuously update `Living Log` (timestamps, single-line decisions, discoveries) and `Outcomes & Retrospective`.
* **Observable Outcomes:** Define acceptance by verifiable system behavior, API contracts, or HTTP responses.

---

## Required Plan Structure

Each plan MUST contain these 5 consolidated sections:

1. `Purpose & References`: 2-sentence user value summary + direct links to relevant `/docs` specifications.
2. `Context & Architecture`: High-level starting state, key file/type links, and primary project `Verification Gate`.
3. `Execution Plan & Contracts`: Task breakdown by component, target files, exact behavioral contracts/invariants, and custom non-standard commands (if any).
4. `Living Log`: Checkbox list of tasks with timestamps (`[x] (YYYY-MM-DD HH:MMZ) Task`), plus single-line decision and surprise entries.
5. `Outcomes & Retrospective`: Summary of results, remaining gaps, and lessons learned upon milestone completion.

---

## Skeleton Template

```md
# <Short, Action-Oriented Title>

## Purpose & References
* **Goal**: Explain user value in 2-3 sentences. Describe user-visible behavior enabled and how to verify it.
* **Doc References**:
  * Product Spec: [`docs/product-brief.md#section`](file:///c:/Users/bram/OneDrive/Projects/EPPIC/docs/product-brief.md)
  * Architecture Roadmap: [`docs/implementation-roadmap.md`](file:///c:/Users/bram/OneDrive/Projects/EPPIC/docs/implementation-roadmap.md)

## Context & Architecture
* **Current State**: Brief summary of starting codebase state and architecture.
* **Key Files & Types**:
  * [`src/foo/bar.ts`](file:///c:/Users/bram/OneDrive/Projects/EPPIC/src/foo/bar.ts): Handler / component logic.
  * [`api/v1/endpoint.ts`](file:///c:/Users/bram/OneDrive/Projects/EPPIC/api/v1/endpoint.ts): Endpoint handler.
* **Verification Gate**: `npm run verify`

## Execution Plan & Contracts

1. **[Component / Module Name]**: Description of task.
   * **Target**: [`path/to/file.ext`](file:///c:/Users/bram/OneDrive/Projects/EPPIC/path/to/file.ext)
   * **Behavioral Contract**: Inputs, state transitions, HTTP status codes, error handling rules.
   * **Custom Action**: `<command>` *(Only if non-standard / custom action required)*

2. **[Component / Module Name]**: Description of task.
   * **Target**: [`path/to/file.ext`](file:///c:/Users/bram/OneDrive/Projects/EPPIC/path/to/file.ext)
   * **Behavioral Contract**: Explicit behavior, parameters, response format.

## Living Log

- [x] (2026-08-04 18:00Z) Initial baseline gate passed.
- [ ] Example incomplete step.
  > Decision: Single-line choice & rationale.
  > Surprise: Single-line observation & evidence snippet.

## Outcomes & Retrospective

Summary of results, gaps, and lessons learned upon milestone completion.
```
