import { createContext, useContext } from 'react'
import { farmText, type FarmLocale } from '@/plugins/games/qq-farm/model/locale.helper.ts'

const FarmLocaleContext = createContext<FarmLocale>('en')
const useFarmLocale = () => {
  const locale = useContext(FarmLocaleContext)
  return {
    locale,
    t: (key: Parameters<typeof farmText>[1], values?: Record<string, string | number>) =>
      farmText(locale, key, values),
  }
}

export { FarmLocaleContext, useFarmLocale }
