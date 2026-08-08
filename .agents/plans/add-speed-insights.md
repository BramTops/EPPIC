# Add Vercel Speed Insights

## Purpose & References
* **Goal**: Add Vercel Speed Insights to the existing Vite/React client so Core Web Vitals are collected for real users without changing application routing or behavior.
* **Doc References**:
  * [Vercel Speed Insights](https://vercel.com/docs/speed-insights)

## Context & Architecture
* **Current State**: `src/main.tsx` is the React bootstrap entry point. `@vercel/analytics` is already installed and rendered by `src/app/App.tsx`.
* **Key Files & Types**:
  * `package.json` / `package-lock.json`: npm dependency manifests.
  * `src/main.tsx`: top-level React render boundary.
* **Verification Gate**: `npm run verify`

## Execution Plan & Contracts

1. **Dependency**: Install `@vercel/speed-insights` with npm and update the lockfile.
   * **Behavioral Contract**: The package is a production dependency resolvable by the existing client build.

2. **Client instrumentation**: Render `SpeedInsights` from `src/main.tsx` using the React entry point documented by Vercel.
   * **Behavioral Contract**: The component mounts once with the app and does not alter existing routes or application UI behavior.

3. **Verification**: Run the project's typecheck, lint, and build-oriented verification available in the workspace.
   * **Behavioral Contract**: The new import resolves and the production bundle builds successfully.

## Living Log

- [x] (2026-08-08 09:55Z) Inspect entry point and package manager.
- [x] (2026-08-08 09:58Z) Install dependency and add component.
- [x] (2026-08-08 10:00Z) Run focused verification: typecheck, lint, and production build.
  > Decision: Use `src/main.tsx` because it is the actual React bootstrap file requested by the user.
  > Surprise: The repository already had Vercel Analytics in `App`, but no Speed Insights package or component.

## Outcomes & Retrospective

Implemented `@vercel/speed-insights` in `package.json` and `package-lock.json`, and mounted `SpeedInsights` in `src/main.tsx`. Typecheck, lint, and production build all pass; no additional verification gaps remain for this focused change.
