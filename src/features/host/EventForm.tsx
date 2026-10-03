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

function Field({ id, label, help, children }: Readonly<{ id?: string; label: string; help?: string; children: ReactNode }>) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {help ? <p className="field-help">{help}</p> : null}
    </div>
  )
}

type Props = Readonly<{
  initial: EventSettings
  scheduleLocked: boolean
  busy: boolean
  submitLabel: string
  onSubmit: (settings: EventSettings) => void
}>

export function EventForm({ initial, scheduleLocked, busy, submitLabel, onSubmit }: Props) {
  const { t, locale } = useI18n()
  const [form, setForm] = useState(() => toForm(initial))
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((current) => ({ ...current, [key]: value }))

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

  return (
    <form onSubmit={submit} className="panel stack-form event-form">
      <fieldset>
        <legend>{t('form.details')}</legend>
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
      </fieldset>

      <fieldset disabled={scheduleLocked}>
        <legend>{t('form.schedule')}</legend>
        {scheduleLocked ? <p className="field-help">{t('form.scheduleLocked')}</p> : null}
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
      </fieldset>

      <fieldset>
        <legend>{t('form.guests')}</legend>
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
        <label className="radio-row">
          <input
            type="checkbox"
            checked={form.allowCamera}
            disabled={form.allowCamera && !form.allowLibrary}
            onChange={(event) => set('allowCamera', event.target.checked)}
          />
          <span>{t('form.allowCamera')}</span>
        </label>
        <label className="radio-row">
          <input
            type="checkbox"
            checked={form.allowLibrary}
            disabled={form.allowLibrary && !form.allowCamera}
            onChange={(event) => set('allowLibrary', event.target.checked)}
          />
          <span>{t('form.allowLibrary')}</span>
        </label>
        <div className="field-pair">
          <Field id="cooldown" label={t('form.cooldown')}>
            <input
              id="cooldown"
              type="number"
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
              min={LIMITS.guestPhotoLimit.min}
              max={LIMITS.guestPhotoLimit.max}
              required
              value={form.guestPhotoLimit}
              onChange={(event) => set('guestPhotoLimit', Number(event.target.value))}
            />
          </Field>
        </div>
      </fieldset>

      <fieldset>
        <legend>{t('form.slideshow')}</legend>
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
        <Field id="invite-mode" label={t('form.invite')} help={t('form.inviteHelp')}>
          <select id="invite-mode" value={form.inviteMode} onChange={(event) => set('inviteMode', event.target.value as InviteMode)}>
            {INVITE_MODES.map((mode) => (
              <option key={mode} value={mode}>
                {t(`invite.${mode}` as MessageKey)}
              </option>
            ))}
          </select>
        </Field>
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
        <div className="style-preview" aria-hidden="true">
          <span className={`show-text show-text--${form.titleStyle} show-effect--${form.titleEffect}`}>
            {form.publicTitle || t('form.previewTitle')}
          </span>
          <span className={`show-text show-text--sub show-text--${form.subtitleStyle} show-effect--${form.subtitleEffect}`}>
            {form.publicSubtitle || t('form.previewSubtitle')}
          </span>
        </div>
      </fieldset>

      <button type="submit" disabled={busy}>
        {busy ? t('common.saving') : submitLabel}
      </button>
    </form>
  )
}
