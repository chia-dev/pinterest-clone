import { useSyncExternalStore } from 'react'

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
let waiting: PromptEvent | null = null
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((l) => l())

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  waiting = e as PromptEvent
  tell()
})
window.addEventListener('appinstalled', () => {
  waiting = null
  tell()
})

const standalone = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

/** 'prompt' can install in one tap, 'ios' needs the Share menu, null means nothing to offer. */
export function useInstall() {
  const way = useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l) },
    () => (standalone() ? null : waiting ? 'prompt' : isIos() ? 'ios' : null),
  )
  const install = async () => {
    if (!waiting) return
    await waiting.prompt()
    await waiting.userChoice
    waiting = null
    tell()
  }
  return { way, install }
}
