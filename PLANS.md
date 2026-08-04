# Execution Plans (Plans) Specification

Requirements for execution plans ("plans"). A plan is a self-contained specification and progress log enabling any agent or human novice to deliver a feature or system change end-to-end without prior repo context.

---

## Core Rules

* **Zero-context self-containment:** Include all necessary repository context, paths, signatures, and commands. Assume zero prior memory.
* **Living document:** Continuously update `Progress`, `Surprises & Discoveries`, `Decision Log`, and `Outcomes & Retrospective`.
* **Observable outcomes:** Define acceptance by verifiable system behavior, CLI output, or HTTP response—not just compiling code.
* **Plain terminology:** Define technical terms immediately on first use or omit them.
* **Stand-alone Markdown:** Standard `.md` format. Do not wrap entire plan file in outer triple-backtick fences. Use standard indented code blocks for diffs and transcripts inside the plan.
* **High density:** Use concise prose for Purpose/Context. Use bullets, tables, and structured lists for steps, files, and dependencies.

---

## Execution Workflow

1. **Read & Refresh:** Follow `PLANS.md` strictly. Re-read source material and repo files carefully.
2. **Draft Plan:** Start from skeleton below. Populate Purpose, Context, Work Plan, Concrete Steps, and Validation before starting work.
3. **Autonomous Execution:** Work sequentially through milestones. Do not prompt user for "next steps" during execution.
4. **Living Log:** At stopping points or milestone ends, update `Progress` with timestamps, record decisions in `Decision Log`, and document unexpected findings in `Surprises & Discoveries`.
5. **Validation:** Run exact commands. Verify expected outputs and test pass/fail states. Record evidence.

---

## Required Plan Structure

Each plan MUST contain these mandatory sections:

* `Purpose / Big Picture`: 2-3 sentences on user-visible value and verification method.
* `Progress`: Checkbox list of granular tasks with timestamps (`[x] (YYYY-MM-DD HH:MMZ) Task`).
* `Surprises & Discoveries`: Unexpected behavior, bugs, optimizer insights with short evidence snippets.
* `Decision Log`: Log of design choices (Decision, Rationale, Date/Author).
* `Outcomes & Retrospective`: Summary of results, remaining gaps, and lessons learned upon milestone completion.
* `Context and Orientation`: Full repo-relative file paths, key modules, term definitions.
* `Plan of Work`: Edits and additions structured by file and function.
* `Concrete Steps`: Exact CLI commands, working directories, and expected output transcripts.
* `Validation and Acceptance`: Verifiable behavioral inputs/outputs and test command results.
* `Idempotence and Recovery`: Safe retry paths, cleanup, and rollback steps.
* `Artifacts and Notes`: Essential diffs, logs, and transcripts.
* `Interfaces and Dependencies`: Explicit signatures, types, and library paths.

---

## Skeleton Template

```md
# <Short, Action-Oriented Title>

This plan is a living document. Maintain sections `Progress`, `Surprises & Discoveries`, `Decision Log`, and `Outcomes & Retrospective` continuously.

Reference: `PLANS.md`

## Purpose / Big Picture

Explain user value in 2-3 sentences. Describe user-visible behavior enabled and how to see it working.

## Progress

- [x] (2026-08-04 18:00Z) Example completed step.
- [ ] Example incomplete step.
- [ ] Example partially completed step (completed: X; remaining: Y).

## Surprises & Discoveries

- Observation: ...
  Evidence: ...

## Decision Log

- Decision: ...
  Rationale: ...
  Date/Author: ...

## Outcomes & Retrospective

Summary of results, gaps, and lessons learned.

## Context and Orientation

* **Current State:** Brief summary of starting codebase state.
* **Key Files:**
  * `src/foo/bar.ts`: Description of module role.
  * `api/v1/endpoint.ts`: Endpoint handler.
* **Definitions:**
  * `Term`: Plain language definition.

## Plan of Work

### [Component / Module Name]
- **File:** `path/to/file.ext`
- **Action:** Insert/modify function `foo()` to handle `bar`.

## Concrete Steps

* **Working Directory:** `./`
* **Command:** `npm test`
* **Expected Output:**
  ```
  PASS src/foo.test.ts
  ```

## Validation and Acceptance

* **Behavioral Check:** Run `<command>` -> expect `<output>`.
* **Automated Tests:** Run `<test command>` -> `<N> passed`. New test `<name>` fails before change, passes after.

## Idempotence and Recovery

* **Idempotency:** Re-running commands is safe / non-destructive.
* **Rollback:** Step to undo partial changes if command fails.

## Artifacts and Notes

Concise diffs or log transcripts proving success.

## Interfaces and Dependencies

* **Target Module:** `src/types/index.ts`
* **Signatures:**
  ```typescript
  export interface Planner {
    plan(observed: Observed): Action[];
  }
  ```
```

---

## Plan Revisions

When revising a plan:
1. Update affected sections (`Progress`, `Plan of Work`, `Decision Log`).
2. Add revision entry at bottom of plan:
   * **Revision (YYYY-MM-DD):** Summary of change and rationale.
