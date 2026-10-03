import { useCallback, useEffect, useRef, useState } from 'react'

export type Resource<T> = Readonly<{
  data: T | undefined
  error: unknown
  loading: boolean
  reload: () => void
  setData: (data: T) => void
}>

/** Loads data for the given dependencies, optionally re-polling in the background. */
export function useResource<T>(load: () => Promise<T>, deps: readonly unknown[], pollMs?: number): Resource<T> {
  const [state, setState] = useState<{ data?: T; error?: unknown; loading: boolean; deps: readonly unknown[] }>({ loading: true, deps: [...deps] })
  const [version, setVersion] = useState(0)
  const requestVersion = useRef(0)
  const currentDependencies = useRef(deps)
  currentDependencies.current = deps
  const matches = state.deps.length === deps.length && state.deps.every((value, index) => Object.is(value, deps[index]))

  useEffect(() => {
    let active = true
    let timer: number | undefined
    const dependencies = [...deps]
    const run = async () => {
      const request = ++requestVersion.current
      try {
        const data = await load()
        if (active && request === requestVersion.current) setState({ data, loading: false, deps: dependencies })
      } catch (error) {
        if (active && request === requestVersion.current) setState((current) => ({ ...current, error, loading: false }))
      } finally {
        // The next poll starts only after this request settles, avoiding out-of-order snapshots.
        if (active && pollMs) timer = window.setTimeout(() => void run(), pollMs)
      }
    }
    setState((current) => {
      const same = current.deps.length === dependencies.length && current.deps.every((value, index) => Object.is(value, dependencies[index]))
      return same ? { ...current, error: undefined, loading: true } : { deps: dependencies, loading: true }
    })
    void run()
    return () => {
      active = false
      window.clearTimeout(timer)
    }
    // `load` is intentionally excluded: callers pass inline closures.
  }, [...deps, version, pollMs])

  return {
    // A new account or event must never render the previous dependency's data, even before its effect runs.
    data: matches ? state.data : undefined,
    error: matches ? state.error : undefined,
    loading: !matches || state.loading,
    reload: useCallback(() => setVersion((value) => value + 1), []),
    setData: useCallback((data: T) => {
      const current = currentDependencies.current
      if (current.length !== deps.length || current.some((value, index) => !Object.is(value, deps[index]))) return
      // A pending read cannot overwrite a newer mutation result.
      requestVersion.current += 1
      setState({ data, loading: false, deps: [...deps] })
    }, deps),
  }
}
