# UI overhaul worklist

Branch `feature/ui-overhaul`. Approved style: local mockups in `design/mockups/`
(gitignored; open `index.html`). Slate base, coral/violet/cyan gradient tiles, 3D donut
rings, glass surfaces, Plus Jakarta Sans; dark/light following the OS with a remembered
toggle; the slideshow is always dark. Mobile first; honour `prefers-reduced-motion`.
Remaining screens without mockups follow the same system.

Decisions: no "moments shared" counter on the slideshow. The venue/time line uses the
public subtitle (no location field). The guest cover uses a brand gradient, not event
photos, because join links must not reveal accepted photos.

## 0. Foundation
- [x] Self-hosted Plus Jakarta Sans (no Google Fonts request)
- [x] Design tokens, light/dark themes, base elements and shared components in `src/styles.css`
- [x] Theme preference (system/light/dark): pre-paint script, toggle, storage; privacy copy updated
- [x] Shared UI: `Icon`, `Donut`, `ThemeToggle`, restyled `LanguageSwitch`
- [x] Host shell: desktop sidebar (pending badge), mobile app bar and floating tab bar with
      create button, "Photos" shortcut route to the most relevant event's moderation
- [x] API contract for new data (types and client) so screens can build in parallel

## 1. Data and API
- [x] Event list: `deleteAfter`, `publicSubtitle`, cover thumbnail of the latest accepted photo
- [x] Admin daily photo statistics endpoint (uploaded/accepted/rejected per day; 1/3/6/12 months)
      Migration `20261003160000_admin_daily_activity.sql` must be applied before deploy.
- [x] Admin hosts: owned event count
- [x] Recent uploads for the "Just arrived" feed (existing photo list, newest first)

## 2. Public site
- [x] Landing: near-full-screen hero with Ken Burns, glass header, scene chips with progress,
      floating live card (desktop), gradient step tiles, retention note with donut
- [x] Legal pages (privacy, terms) in the new style
- [x] Not-found, configuration and loading states

## 3. Guest
- [x] Join: gradient cover, large camera action, library action, upload progress, usage donut
      with cooldown, photo history with status chips
- [x] Privacy gate as a bottom sheet; in-app browser warning; closed/not-yet-open/unavailable states
- [x] Slideshow: blurred backdrop fill for any aspect ratio, Ken Burns, glass QR invite,
      progress line, restyled title effects, waiting/offline states

## 4. Host
- [x] Sign-in and auth callback
- [x] Events: live spotlight tile, upcoming/ended groups, event cards with cover/date,
      deletion countdown, desktop stat tiles, "Just arrived" feed and share card
- [x] Photo moderation: segmented tabs with counts, photo tiles with approve/reject,
      selection, floating bulk bar, undo toast, similar-photo grouping
- [x] Event editor and form (create/manage, sharing, QR, co-hosts, lifecycle, display preview)
- [x] Account (invitations)

## 5. Admin
- [x] Overview: daily photo chart with tooltip, donut tiles (hosts, photos, storage),
      host list with status
- [x] Hosts, invitations and events views

## 6. Finish
- [x] `npm run verify` (typecheck, lint, 38 tests, build) passes
- [ ] Cross-screen review on a real device. Public pages were reviewed in both themes;
      login/token screens (join, slideshow, host, admin) only against stubbed data.
- [ ] Accessibility audit: touch targets were measured per screen (no target under 44 px
      found), but focus order, contrast and screen-reader behaviour are not audited.
- [ ] Apply migration `20261003160000_admin_daily_activity.sql`, then test the events-list
      cover thumbnails and admin daily chart against a real Supabase project.
- [ ] Physical-phone test of join/upload, the privacy sheet and the slideshow on a projector.
