import { useEffect, useRef, useState, type RefObject } from 'react'
import type { OfficeRoulette } from '@/kernel/sdk.ts'
import { computeRouletteStopAngle } from '@/shared/helpers/office.helper.ts'
import { OFFICE_HUB_CONFIG } from './constants.ts'
import { playRouletteFanfare, playRouletteTick } from './office-audio.helper.ts'

const TICK_OFFSETS_MS = [160, 340, 560, 820, 1140, 1520, 1980, 2520, 3150] as const

const useOfficeTicker = (active: boolean, nowFn: () => number, intervalMs: number): number => {
  const [now, setNow] = useState(() => nowFn())
  const nowRef = useRef(nowFn)
  useEffect(() => {
    nowRef.current = nowFn
  }, [nowFn])
  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(() => setNow(nowRef.current()), intervalMs)
    return () => window.clearInterval(timer)
  }, [active, intervalMs])
  return now
}

const useModalEscapeFocus = (
  inputRef: RefObject<HTMLInputElement | null>,
  onClose: () => void,
): void => {
  useEffect(() => {
    const opener = document.activeElement
    inputRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onClose()
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      if (opener instanceof HTMLElement && opener.isConnected) {
        opener.focus({ preventScroll: true })
      }
    }
  }, [inputRef, onClose])
}

const useRouletteSpinAnimation = (
  spin: OfficeRoulette,
  now: () => number,
  muted: boolean,
): { initialRemainingMs: number; rotation: number; settled: boolean } => {
  const targetAngle = computeRouletteStopAngle(spin.seed, spin.items.length, spin.winnerIndex)
  const [initialRemainingMs] = useState(() =>
    Math.max(0, OFFICE_HUB_CONFIG.rouletteSpinDurationMs - (now() - spin.startedAt)),
  )
  const [rotation, setRotation] = useState(() => (initialRemainingMs > 0 ? 0 : targetAngle))
  const [settled, setSettled] = useState(() => initialRemainingMs <= 0)
  const mutedRef = useRef(muted)

  useEffect(() => {
    mutedRef.current = muted
  }, [muted])

  useEffect(() => {
    if (initialRemainingMs <= 0) return
    let rafTwo = 0
    const rafOne = requestAnimationFrame(() => {
      rafTwo = requestAnimationFrame(() => setRotation(targetAngle))
    })
    const timers: number[] = []
    for (const offset of TICK_OFFSETS_MS) {
      if (offset < initialRemainingMs - 150) {
        timers.push(
          window.setTimeout(() => {
            if (!mutedRef.current) playRouletteTick()
          }, offset),
        )
      }
    }
    timers.push(
      window.setTimeout(() => {
        setSettled(true)
        if (!mutedRef.current) playRouletteFanfare()
      }, initialRemainingMs),
    )
    return () => {
      cancelAnimationFrame(rafOne)
      cancelAnimationFrame(rafTwo)
      for (const timer of timers) window.clearTimeout(timer)
    }
  }, [initialRemainingMs, targetAngle])

  return { initialRemainingMs, rotation, settled }
}

export { useModalEscapeFocus, useOfficeTicker, useRouletteSpinAnimation }
