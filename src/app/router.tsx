import { useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent } from 'react'

// A tiny History API router: the app has a handful of routes, so a routing
// library would add more code than it saves.

const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  window.addEventListener('popstate', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('popstate', listener)
  }
}

export function navigate(to: string, replace = false): void {
  if (replace) history.replaceState(null, '', to)
  else history.pushState(null, '', to)
  window.scrollTo(0, 0)
  listeners.forEach((listener) => listener())
}

export function usePath(): string {
  return useSyncExternalStore(subscribe, () => location.pathname.replace(/\/$/, '') || '/')
}

export function useHash(): string {
  return useSyncExternalStore(
    (listener) => {
      window.addEventListener('hashchange', listener)
      window.addEventListener('popstate', listener)
      listeners.add(listener)
      return () => {
        window.removeEventListener('hashchange', listener)
        window.removeEventListener('popstate', listener)
        listeners.delete(listener)
      }
    },
    () => location.hash.slice(1),
  )
}

export function Link({ href = '/', onClick, ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) {
  function handle(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event)
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || props.target || props.download !== undefined) return
    const url = new URL(href, location.href)
    if (url.origin !== location.origin) return
    event.preventDefault()
    navigate(href)
  }
  return <a href={href} onClick={handle} {...props} />
}
