import { useState, type FormEvent, type ReactNode } from 'react'

import {
  INVITE_MODES,
  LIMITS,
  TEXT_EFFECTS,
  TEXT_STYLES,
  type InviteMode,
  type ModerationMode,
  type TextEffect,
  type TextStyle,
} from '../../../shared/rules'
import type { EventSettings } from '../../../shared/types'
import { useI18n } from '../../i18n'
import type { MessageKey } from '../../i18n/en'
import { browserTimeZone, formatTime, fromLocalInput, timeZones, toLocalInput } from '../../lib/time'
import { Icon, type IconName } from '../../ui/Icon'
import './editor.css'

// The form edits wall-clock times in the event timezone plus minute offsets.
// Changing the timezone keeps the entered clock times; the UTC instants are
// recomputed on submit, as the product brief requires.
type FormState = Omit<EventSettings, 'startsAt' | 'endsAt' | 'uploadsStartAt' | 'uploadsEndAt'> & {
  startLocal: string
  durationMinutes: number
  uploadOpenMinutes: number
  uploadCloseMinutes: number
}

const MINUTE = 60_000

export function defaultSettings(): EventSettings {
  const start = new Date(Math.ceil((Date.now() + MINUTE) / (60 * MINUTE)) * 60 * MINUTE)
  const end = new Date(start.getTime() + 4 * 60 * MINUTE)
  return {
    internalName: '',
    publicTitle: null,
    publicSubtitle: null,
    timezone: browserTimeZone(),
    startsAt: start.toISOString(),
    endsAt: end.toISOString(),
    uploadsStartAt: start.toISOString(),
    uploadsEndAt: end.toISOString(),
    enabled: true,
    moderationMode: 'automatic',
    allowCamera: true,
    allowLibrary: true,
    slideSeconds: LIMITS.slideSeconds.default,
    inviteMode: 'both',
    titleStyle: 'modern',
    subtitleStyle: 'modern',
    titleEffect: 'shadow',
    subtitleEffect: 'shadow',
    guestCooldownSeconds: LIMITS.guestCooldownSeconds.default,
    guestPhotoLimit: LIMITS.guestPhotoLimit.default,
  }
}

function toForm(settings: EventSettings): FormState {
  const { startsAt, endsAt, uploadsStartAt, uploadsEndAt, ...rest } = settings
  const start = Date.parse(startsAt)
  return {
    ...rest,
    startLocal: toLocalInput(startsAt, settings.timezone),
    durationMinutes: Math.round((Date.parse(endsAt) - start) / MINUTE),
    uploadOpenMinutes: Math.round((Date.parse(uploadsStartAt) - start) / MINUTE),
    uploadCloseMinutes: Math.round((Date.parse(uploadsEndAt) - start) / MINUTE),
  }
}

function fromForm(form: FormState): EventSettings {
  const { startLocal, durationMinutes, uploadOpenMinutes, uploadCloseMinutes, ...rest } = form
  const start = fromLocalInput(startLocal, form.timezone).getTime()
  const at = (minutes: number) => new Date(start + minutes * MINUTE).toISOString()
  return {
    ...rest,
    publicTitle: rest.publicTitle?.trim() || null,
    publicSubtitle: rest.publicSubtitle?.trim() || null,
    startsAt: at(0),
    endsAt: at(durationMinutes),
    uploadsStartAt: at(uploadOpenMinutes),
    uploadsEndAt: at(uploadCloseMinutes),
  }
}

/** Comparable snapshot of the editable values. Availability is managed outside the form. */
function snapshot(form: FormState): string {
  const { enabled, ...rest } = form
  void enabled
  return JSON.stringify({ ...rest, publicTitle: rest.publicTitle ?? '', publicSubtitle: rest.publicSubtitle ?? '' })
}

function Field({ id, label, help, children }: Readonly<{ id?: string; label: string; help?: string; children: ReactNode }>) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {help ? <p className="field-help">{help}</p> : null}
    </div>
  )
}

type Tone = 'coral' | 'violet' | 'cyan' | 'green' | 'amber'

/** A titled card; the fieldset keeps the group semantics, the legend is its visible header. */
function Section({
  icon,
  tone,
  title,
  disabled,
  children,
}: Readonly<{ icon: IconName; tone: Tone; title: string; disabled?: boolean; children: ReactNode }>) {
  return (
    <fieldset className="panel form-card" disabled={disabled}>
      <legend className="form-card-head">
        <span className={`form-card-icon form-card-icon--${tone}`} aria-hidden="true">
          <Icon name={icon} size="sm" />
        </span>
        {title}
      </legend>
      <div className="form-card-body">{children}</div>
    </fieldset>
  )
}

function Switch({
  icon,
  label,
  checked,
  disabled,
  onChange,
}: Readonly<{ icon: IconName; label: string; checked: boolean; disabled: boolean; onChange: (checked: boolean) => void }>) {
  return (
    <label className="switch-row">
      <Icon name={icon} size="sm" />
      <span>{label}</span>
      <input
        type="checkbox"
        role="switch"
        className="switch"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  )
}

const INVITE_ICONS: Record<InviteMode, IconName> = { url: 'link', qr: 'qr', both: 'sparkle', hidden: 'x' }

type Props = Readonly<{
  initial: EventSettings
  scheduleLocked: boolean
  busy: boolean
  submitLabel: string
  onSubmit: (settings: EventSettings) => void
  /** Managing an existing event: tracks unsaved changes; true right after a successful save. */
  saved?: boolean
}>

export function EventForm({ initial, scheduleLocked, busy, submitLabel, onSubmit, saved }: Props) {
  const { t, locale } = useI18n()
  const [form, setForm] = useState(() => toForm(initial))
  const [baseline] = useState(() => snapshot(toForm(initial)))
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((current) => ({ ...current, [key]: value }))
  const managing = saved !== undefined
  const dirty = managing && snapshot(form) !== baseline

  const duration = (minutes: number) => t('form.durationValue', { hours: Math.floor(minutes / 60), minutes: minutes % 60 })
  const clock = (offset: number) => {
    try {
      return formatTime(
        new Date(fromLocalInput(form.startLocal, form.timezone).getTime() + offset * MINUTE).toISOString(),
        locale,
        form.timezone,
      )
    } catch {
      return '—'
    }
  }

  function setDuration(minutes: number) {
    setForm((current) => ({
      ...current,
      durationMinutes: minutes,
      // Keep the upload window inside the envelope; a window that covered
      // the whole event keeps covering it.
      uploadCloseMinutes:
        current.uploadCloseMinutes >= current.durationMinutes ? minutes : Math.min(current.uploadCloseMinutes, minutes),
      uploadOpenMinutes: Math.min(current.uploadOpenMinutes, minutes - LIMITS.minDurationMinutes),
    }))
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      onSubmit(fromForm(form))
    } catch {
      const start = event.currentTarget.querySelector<HTMLInputElement>('#starts-at')
      start?.setCustomValidity(t('schedule.invalid_time'))
      start?.reportValidity()
    }
  }

  const styleOptions = TEXT_STYLES.map((style) => (
    <option key={style} value={style}>
      {t(`style.${style}` as MessageKey)}
    </option>
  ))
  const effectOptions = TEXT_EFFECTS.map((effect) => (
    <option key={effect} value={effect}>
      {t(`effect.${effect}` as MessageKey)}
    </option>
  ))

  const share = (minutes: number) => `${(Math.max(0, minutes) / Math.max(1, form.durationMinutes)) * 100}%`
  const status = busy
    ? { tone: 'busy', icon: 'clock' as const, text: t('common.saving') }
    : dirty
      ? { tone: 'dirty', icon: 'edit' as const, text: t('editor.unsaved') }
      : saved
        ? { tone: 'saved', icon: 'check' as const, text: t('editor.saved') }
        : { tone: 'clean', icon: 'check' as const, text: t('editor.noChanges') }

  return (
    <form onSubmit={submit} className="event-form">
      <Section icon="edit" tone="coral" title={t('form.details')}>
        <Field id="internal-name" label={t('form.internalName')} help={t('form.internalNameHelp')}>
          <input
            id="internal-name"
            required
            maxLength={LIMITS.nameLength}
            value={form.internalName}
            onChange={(event) => set('internalName', event.target.value)}
          />
        </Field>
        <Field id="public-title" label={t('form.publicTitle')} help={t('form.publicTitleHelp')}>
          <input
            id="public-title"
            maxLength={LIMITS.nameLength}
            value={form.publicTitle ?? ''}
            onChange={(event) => set('publicTitle', event.target.value)}
          />
        </Field>
        <Field id="public-subtitle" label={t('form.publicSubtitle')}>
          <input
            id="public-subtitle"
            maxLength={LIMITS.subtitleLength}
            value={form.publicSubtitle ?? ''}
            onChange={(event) => set('publicSubtitle', event.target.value)}
          />
        </Field>
      </Section>

      <Section icon="calendar" tone="violet" title={t('form.schedule')} disabled={scheduleLocked}>
        {scheduleLocked ? (
          <p className="form-card-note">
            <Icon name="lock" size="sm" />
            {t('form.scheduleLocked')}
          </p>
        ) : null}
        <div className="field-pair">
          <Field id="timezone" label={t('form.timezone')}>
            <input
              id="timezone"
              list="timezones"
              required
              value={form.timezone}
              onChange={(event) => {
                event.target.form?.querySelector<HTMLInputElement>('#starts-at')?.setCustomValidity('')
                set('timezone', event.target.value)
              }}
            />
            <datalist id="timezones">
              {timeZones().map((zone) => (
                <option key={zone} value={zone} />
              ))}
            </datalist>
          </Field>
          <Field id="starts-at" label={t('form.start')}>
            <input
              id="starts-at"
              type="datetime-local"
              required
              value={form.startLocal}
              onChange={(event) => {
                event.target.setCustomValidity('')
                set('startLocal', event.target.value)
              }}
            />
          </Field>
        </div>
        <Field
          id="duration"
          label={`${t('form.duration')}: ${duration(form.durationMinutes)}`}
          help={t('form.endsAt', { time: clock(form.durationMinutes) })}
        >
          <input
            id="duration"
            type="range"
            min={LIMITS.minDurationMinutes}
            max={LIMITS.maxDurationMinutes}
            step={15}
            value={form.durationMinutes}
            onChange={(event) => setDuration(Number(event.target.value))}
          />
        </Field>

        {/* The event envelope with the guest upload window highlighted inside it. */}
        <div className="window-bar" aria-hidden="true">
          <span
            style={{
              left: share(form.uploadOpenMinutes),
              width: share(form.uploadCloseMinutes - form.uploadOpenMinutes),
            }}
          />
        </div>
        <div className="window-ends" aria-hidden="true">
          <span>{clock(0)}</span>
          <span>{clock(form.durationMinutes)}</span>
        </div>

        <Field id="upload-open" label={t('form.uploadsOpen', { time: clock(form.uploadOpenMinutes) })}>
          <input
            id="upload-open"
            type="range"
            min={0}
            max={form.uploadCloseMinutes - 15}
            step={15}
            value={form.uploadOpenMinutes}
            onChange={(event) => set('uploadOpenMinutes', Number(event.target.value))}
          />
        </Field>
        <Field
          id="upload-close"
          label={t('form.uploadsClose', { time: clock(form.uploadCloseMinutes) })}
          help={t('form.uploadWindowHelp')}
        >
          <input
            id="upload-close"
            type="range"
            min={form.uploadOpenMinutes + 15}
            max={form.durationMinutes}
            step={15}
            value={form.uploadCloseMinutes}
            onChange={(event) => set('uploadCloseMinutes', Number(event.target.value))}
          />
        </Field>
      </Section>

      <Section icon="shield" tone="green" title={t('form.moderation')}>
        {(['automatic', 'manual'] as const satisfies readonly ModerationMode[]).map((mode) => (
          <label className="radio-row" key={mode}>
            <input
              type="radio"
              name="moderation"
              checked={form.moderationMode === mode}
              onChange={() => set('moderationMode', mode)}
            />
            <span>
              <strong>{t(mode === 'automatic' ? 'form.automatic' : 'form.manual')}</strong>
              <small>{t(mode === 'automatic' ? 'form.automaticHelp' : 'form.manualHelp')}</small>
            </span>
          </label>
        ))}
      </Section>

      <Section icon="camera" tone="cyan" title={t('form.guests')}>
        <div className="switch-list">
          <Switch
            icon="camera"
            label={t('form.allowCamera')}
            checked={form.allowCamera}
            disabled={form.allowCamera && !form.allowLibrary}
            onChange={(checked) => set('allowCamera', checked)}
          />
          <Switch
            icon="image"
            label={t('form.allowLibrary')}
            checked={form.allowLibrary}
            disabled={form.allowLibrary && !form.allowCamera}
            onChange={(checked) => set('allowLibrary', checked)}
          />
        </div>
        <div className="field-pair">
          <Field id="cooldown" label={t('form.cooldown')}>
            <input
              id="cooldown"
              type="number"
              inputMode="numeric"
              min={LIMITS.guestCooldownSeconds.min}
              max={LIMITS.guestCooldownSeconds.max}
              required
              value={form.guestCooldownSeconds}
              onChange={(event) => set('guestCooldownSeconds', Number(event.target.value))}
            />
          </Field>
          <Field id="photo-limit" label={t('form.photoLimit')}>
            <input
              id="photo-limit"
              type="number"
              inputMode="numeric"
              min={LIMITS.guestPhotoLimit.min}
              max={LIMITS.guestPhotoLimit.max}
              required
              value={form.guestPhotoLimit}
              onChange={(event) => set('guestPhotoLimit', Number(event.target.value))}
            />
          </Field>
        </div>
      </Section>

      <Section icon="screen" tone="amber" title={t('form.slideshow')}>
        <div className="display-preview" aria-hidden="true">
          <span className="chip chip--glass display-preview-tag">{t('form.preview')}</span>
          <span className={`show-text show-text--${form.titleStyle} show-effect--${form.titleEffect}`}>
            {form.publicTitle || t('form.previewTitle')}
          </span>
          <span className={`show-text show-text--sub show-text--${form.subtitleStyle} show-effect--${form.subtitleEffect}`}>
            {form.publicSubtitle || t('form.previewSubtitle')}
          </span>
          {form.inviteMode !== 'hidden' ? (
            <span className="display-preview-invite">
              {form.inviteMode !== 'url' ? <Icon name="qr" /> : null}
              {form.inviteMode !== 'qr' ? <Icon name="link" size="sm" /> : null}
            </span>
          ) : null}
          <span className="display-preview-progress" style={{ animationDuration: `${form.slideSeconds}s` }} />
        </div>

        <div className="field-pair">
          <Field id="title-style" label={t('form.titleStyle')}>
            <select id="title-style" value={form.titleStyle} onChange={(event) => set('titleStyle', event.target.value as TextStyle)}>
              {styleOptions}
            </select>
          </Field>
          <Field id="title-effect" label={t('form.titleEffect')}>
            <select id="title-effect" value={form.titleEffect} onChange={(event) => set('titleEffect', event.target.value as TextEffect)}>
              {effectOptions}
            </select>
          </Field>
          <Field id="subtitle-style" label={t('form.subtitleStyle')}>
            <select
              id="subtitle-style"
              value={form.subtitleStyle}
              onChange={(event) => set('subtitleStyle', event.target.value as TextStyle)}
            >
              {styleOptions}
            </select>
          </Field>
          <Field id="subtitle-effect" label={t('form.subtitleEffect')}>
            <select
              id="subtitle-effect"
              value={form.subtitleEffect}
              onChange={(event) => set('subtitleEffect', event.target.value as TextEffect)}
            >
              {effectOptions}
            </select>
          </Field>
        </div>

        <Field id="slide-seconds" label={t('form.slideSeconds', { seconds: form.slideSeconds })}>
          <input
            id="slide-seconds"
            type="range"
            min={LIMITS.slideSeconds.min}
            max={LIMITS.slideSeconds.max}
            value={form.slideSeconds}
            onChange={(event) => set('slideSeconds', Number(event.target.value))}
          />
        </Field>

        <fieldset className="plain-fieldset">
          <legend>{t('form.invite')}</legend>
          <p className="field-help">{t('form.inviteHelp')}</p>
          <div className="choice-grid">
            {INVITE_MODES.map((mode) => (
              <label key={mode} className="radio-row choice">
                <input type="radio" name="invite-mode" checked={form.inviteMode === mode} onChange={() => set('inviteMode', mode)} />
                <Icon name={INVITE_ICONS[mode]} size="sm" />
                <span>{t(`invite.${mode}` as MessageKey)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </Section>

      <div className={`save-bar glass${managing ? '' : ' save-bar--create'}`}>
        {managing ? (
          <p className={`save-status save-status--${status.tone}`} role="status" aria-live="polite">
            <Icon name={status.icon} size="sm" />
            <span>{status.text}</span>
          </p>
        ) : null}
        <button type="submit" className="btn btn--primary" disabled={busy || (managing && !dirty)}>
          {busy ? <span className="save-spinner" aria-hidden="true" /> : <Icon name="check" size="sm" />}
          {busy ? t('common.saving') : submitLabel}
        </button>
      </div>
    </form>
  )
}
