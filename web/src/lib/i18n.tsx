// Two-language UI: every string is written in place as t("Indonesia", "English").
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react"

export type Lang = "id" | "en"

let current: Lang = (() => {
  try {
    const q = new URLSearchParams(location.search).get("lang")
    if (q === "en" || q === "id") return q
    const saved = localStorage.getItem("dashy-lang")
    if (saved === "en" || saved === "id") return saved
  } catch {
    /* private mode */
  }
  return "id"
})()

/** For code outside React (formatters, toasts in callbacks). */
export const getLang = () => current
export const locale = () => (current === "en" ? "en-US" : "id-ID")
export const tr = (id: string, en: string) => (current === "en" ? en : id)

const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: current, setLang: () => {} })

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(current)
  const setLang = useCallback((l: Lang) => {
    current = l
    try {
      localStorage.setItem("dashy-lang", l)
    } catch {
      /* private mode */
    }
    setLangState(l)
  }, [])
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  return <Ctx.Provider value={{ lang, setLang }}>{children}</Ctx.Provider>
}

export function useLang() {
  return useContext(Ctx)
}

/** const t = useT(); t("Simpan", "Save") */
export function useT() {
  const { lang } = useContext(Ctx)
  return useCallback((id: string, en: string) => (lang === "en" ? en : id), [lang])
}
