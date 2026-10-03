// Slideshow selection. Two lanes keep the show feeling random while
// guaranteeing coverage:
//  - the freshness lane draws randomly, weighting recent uploads up to 10x so
//    guests quickly see their own photo;
//  - the fairness lane picks the least-shown photo (oldest last display first),
//    so every photo is eventually shown however many new ones arrive.
// Display counts and last-shown times are event-global (all screens report to
// the server), while `history` is this screen's own rolling memory.

export type SlideCandidate = Readonly<{
  id: string
  createdAt: string
  displayCount: number
  lastShownAt: string | null
}>

const FAIRNESS_SHARE = 0.35
const FRESH_MINUTES = 20
const GLOBAL_REPEAT_MS = 60_000

export function historySize(photoCount: number): number {
  return Math.min(Math.floor(photoCount / 2), 12)
}

export function pickNextSlide(
  photos: readonly SlideCandidate[],
  history: readonly string[],
  now = Date.now(),
  random: () => number = Math.random,
): string | null {
  if (photos.length <= 1) return photos[0]?.id ?? null

  const recent = new Set(history.slice(-historySize(photos.length)))
  const last = history.at(-1)
  let pool = photos.filter((photo) => !recent.has(photo.id))
  if (pool.length === 0) pool = photos.filter((photo) => photo.id !== last)

  if (random() < FAIRNESS_SHARE) {
    return [...pool].sort(
      (a, b) =>
        a.displayCount - b.displayCount ||
        (a.lastShownAt ? Date.parse(a.lastShownAt) : 0) - (b.lastShownAt ? Date.parse(b.lastShownAt) : 0),
    )[0]!.id
  }

  const weights = pool.map((photo) => {
    const ageMinutes = Math.max(0, now - Date.parse(photo.createdAt)) / 60_000
    const shownElsewhere = photo.lastShownAt && now - Date.parse(photo.lastShownAt) < GLOBAL_REPEAT_MS
    return (1 + 9 * Math.exp(-ageMinutes / FRESH_MINUTES)) * (shownElsewhere ? 0.1 : 1)
  })
  let target = random() * weights.reduce((sum, weight) => sum + weight, 0)
  for (const [index, weight] of weights.entries()) {
    target -= weight
    if (target <= 0) return pool[index]!.id
  }
  return pool.at(-1)!.id
}
