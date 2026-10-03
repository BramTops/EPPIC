import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

import { storedLanguage, storeLanguage } from '../lib/local'
import { en, type MessageKey } from './en'
import { nl } from './nl'

export type Language = 'en' | 'nl'
export type Translate = (key: MessageKey, values?: Record<string, string | number>) => string

const dictionaries: Record<Language, Record<MessageKey, string>> = { en, nl }
const LOCALES: Record<Language, string> = { en: 'en-GB', nl: 'nl-NL' }

/** A remembered manual choice wins; otherwise the first supported browser language. */
function detect(): Language {
  const stored = storedLanguage()
  if (stored === 'en' || stored === 'nl') return stored
  for (const language of navigator.languages ?? [navigator.language]) {
    const base = language.slice(0, 2).toLowerCase()
    if (base === 'en' || base === 'nl') return base
  }
  return 'en'
}

type I18n = Readonly<{ lang: Language; locale: string; t: Translate; setLang: (lang: Language) => void }>

const I18nContext = createContext<I18n | null>(null)

export function I18nProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [lang, setLanguage] = useState<Language>(detect)

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  const t = useCallback<Translate>(
    (key, values) =>
      (dictionaries[lang][key] ?? en[key]).replace(/\{(\w+)\}/g, (match, name: string) => String(values?.[name] ?? match)),
    [lang],
  )

  const value = useMemo<I18n>(
    () => ({
      lang,
      locale: LOCALES[lang],
      t,
      setLang: (next) => {
        storeLanguage(next)
        setLanguage(next)
      },
    }),
    [lang, t],
  )
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18n {
  const value = useContext(I18nContext)
  if (!value) throw new Error('useI18n must be used inside I18nProvider')
  return value
}

export function LanguageSwitch() {
  const { lang, setLang, t } = useI18n()
  return (
    <div className="language-switch" role="group" aria-label={t('language.label')}>
      {(['en', 'nl'] as const).map((option) => (
        <button
          key={option}
          type="button"
          className="text-button"
          aria-pressed={lang === option}
          onClick={() => setLang(option)}
        >
          {option.toUpperCase()}
        </button>
      ))}
    </div>
  )
}
