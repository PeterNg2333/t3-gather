import { useEffect, useId, useRef } from 'react'
import type { KernelContext } from '@/kernel/sdk.ts'
import type { ChatService } from './types.ts'
import { useComposer } from './composer.hook.ts'
import { ConversationPreview } from './ConversationPreview.tsx'
import { CommandCard } from './CommandCard.tsx'
import { commandHints } from './command.helper.ts'
import { ComposerForm } from './ComposerForm.tsx'
import './composer.css'

const UnifiedComposer = ({ ctx, chat }: { ctx: KernelContext; chat: ChatService }) => {
  const composer = useComposer(ctx, chat)
  const { open, setOpen, setExpanded, input } = composer
  const showCard =
    composer.fx !== null || composer.run !== null || commandHints(composer.text).length > 0
  const container = useRef<HTMLElement>(null)
  const formId = useId()
  useEffect(() => {
    if (!open || !container.current) return
    const element = container.current
    const place = () =>
      element.style.setProperty(
        '--gather-popup-height',
        `${Math.max(0, element.getBoundingClientRect().top - 24)}px`,
      )
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [open])
  useEffect(() => {
    const closeOutside = (event: PointerEvent | FocusEvent) => {
      if (event.target instanceof Node && !container.current?.contains(event.target)) {
        if (event.type === 'pointerdown') input.current?.blur()
        setOpen(false)
        setExpanded(false)
      }
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('focusin', closeOutside)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('focusin', closeOutside)
    }
  }, [setOpen, setExpanded, input])
  return (
    <section
      ref={container}
      aria-label="Unified input"
      className="gather-composer"
      data-open={open}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false)
          setExpanded(false)
        }
      }}
    >
      {open &&
        (showCard ? (
          <CommandCard composer={composer} />
        ) : (
          <ConversationPreview composer={composer} />
        ))}
      <ComposerForm composer={composer} formId={formId} />
    </section>
  )
}

export { UnifiedComposer }
