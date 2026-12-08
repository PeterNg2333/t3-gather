import { useEffect, useId, useRef, useState, type ClipboardEvent, type FormEvent } from 'react'
import { Camera, Check, Copy, Download, ExternalLink, Trash2, Upload } from 'lucide-react'
import type { KernelContext } from '@/kernel/sdk.ts'
import { BUG_REPORT_CONFIG } from './constants.ts'
import {
  buildGitHubIssueUrl,
  summarizeUserAgent,
  type BugReportDiagnostics,
} from './bug-report.helper.ts'
import {
  captureCurrentScreen,
  copyScreenshotToClipboard,
  downloadScreenshot,
  normalizeImageFile,
  type CapturedScreenshot,
} from './screen-capture.helper.ts'

interface BugReportPanelProps {
  ctx: KernelContext
}

interface SubmitFeedback {
  issueUrl: string
  screenshotDelivery: 'clipboard' | 'download' | 'none'
  popupBlocked: boolean
}

const collectDiagnostics = (ctx: KernelContext): BugReportDiagnostics => {
  const hostState = ctx.host.getState()
  const activeGame = hostState.activeGame
  const area = activeGame ? `game:${activeGame.gameId}` : 'office-lobby'
  return {
    buildId: import.meta.env.VITE_BUILD_ID || 'dev',
    skinId: hostState.skinId,
    area,
    displayMode: document.documentElement.dataset.displayMode || 'webpage',
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    reporter: ctx.session.get()?.me.displayName || 'Unknown',
    userAgent: summarizeUserAgent(navigator.userAgent),
  }
}

const BugReportPanel = ({ ctx }: BugReportPanelProps) => {
  const titleId = useId()
  const descriptionId = useId()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const screenshotRef = useRef<CapturedScreenshot | null>(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [screenshot, setScreenshot] = useState<CapturedScreenshot | null>(null)
  const [capturing, setCapturing] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [feedback, setFeedback] = useState<SubmitFeedback | null>(null)

  const replaceScreenshot = (next: CapturedScreenshot | null) => {
    const previous = screenshotRef.current
    if (previous) URL.revokeObjectURL(previous.previewUrl)
    screenshotRef.current = next
    setScreenshot(next)
    setCopied(false)
  }

  useEffect(() => {
    return () => {
      if (screenshotRef.current) {
        URL.revokeObjectURL(screenshotRef.current.previewUrl)
        screenshotRef.current = null
      }
    }
  }, [])

  const handleCaptureScreen = async () => {
    setError(null)
    setCapturing(true)
    try {
      const captured = await captureCurrentScreen()
      replaceScreenshot(captured)
      ctx.host.toast('Screenshot captured.', { tone: 'success' })
    } catch (captureError) {
      const cancelled =
        captureError instanceof DOMException &&
        (captureError.name === 'NotAllowedError' || captureError.name === 'AbortError')
      setError(
        cancelled
          ? 'Screen capture cancelled. You can also upload or paste a screenshot.'
          : captureError instanceof Error
            ? captureError.message
            : 'Could not capture the screen.',
      )
    } finally {
      setCapturing(false)
    }
  }

  const handleFile = async (file: File, source: 'file' | 'paste') => {
    setError(null)
    try {
      const normalized = await normalizeImageFile(file, source)
      replaceScreenshot(normalized)
      ctx.host.toast(source === 'paste' ? 'Screenshot pasted.' : 'Screenshot attached.', {
        tone: 'success',
      })
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Could not load image.')
    }
  }

  const handlePaste = (event: ClipboardEvent<HTMLElement>) => {
    const items = Array.from(event.clipboardData.items)
    const imageItem = items.find((item) => item.type.startsWith('image/'))
    if (!imageItem) return
    const file = imageItem.getAsFile()
    if (!file) return
    event.preventDefault()
    void handleFile(file, 'paste')
  }

  const handleCopyScreenshot = async () => {
    if (!screenshot) return
    const ok = await copyScreenshotToClipboard(screenshot.blob)
    if (ok) {
      setCopied(true)
      ctx.host.toast('Screenshot copied to clipboard.', { tone: 'success' })
    } else {
      downloadScreenshot(screenshot)
      ctx.host.toast('Clipboard unavailable — downloaded screenshot PNG instead.')
    }
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    const cleanTitle = title.trim()
    const cleanDescription = description.trim()
    if (!cleanTitle) {
      setError('Please enter a short bug summary.')
      return
    }
    if (!cleanDescription) {
      setError('Please describe what happened or how to reproduce the issue.')
      return
    }
    setSubmitting(true)
    try {
      let screenshotDelivery: SubmitFeedback['screenshotDelivery'] = 'none'
      if (screenshot) {
        const copiedOk = await copyScreenshotToClipboard(screenshot.blob)
        if (copiedOk) {
          screenshotDelivery = 'clipboard'
          setCopied(true)
        } else {
          downloadScreenshot(screenshot)
          screenshotDelivery = 'download'
        }
      }
      const issueUrl = buildGitHubIssueUrl({
        title: cleanTitle,
        description: cleanDescription,
        hasScreenshot: Boolean(screenshot),
        screenshotAction: screenshotDelivery,
        diagnostics: collectDiagnostics(ctx),
      })
      const opened = window.open(issueUrl, '_blank', 'noopener,noreferrer')
      const popupBlocked = opened === null
      setFeedback({ issueUrl, screenshotDelivery, popupBlocked })
      if (screenshotDelivery === 'clipboard') {
        ctx.host.toast('Screenshot copied — press Ctrl+V in the GitHub issue.', {
          tone: 'success',
        })
      } else if (screenshotDelivery === 'download') {
        ctx.host.toast('Screenshot downloaded — attach it to the GitHub issue.', {
          tone: 'success',
        })
      } else {
        ctx.host.toast('Opened pre-filled GitHub issue.', { tone: 'success' })
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section
      aria-label="Report bug"
      onPaste={handlePaste}
      className="flex h-full flex-col gap-3 overflow-y-auto bg-(--surface) p-4 text-(--text)"
    >
      <p className="text-xs opacity-75">
        Attach a screenshot and submit to open a pre-filled GitHub issue. You can also paste an
        image anywhere in this panel.
      </p>

      <form onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor={titleId} className="text-xs font-medium opacity-85">
            Summary
          </label>
          <input
            id={titleId}
            type="text"
            value={title}
            maxLength={BUG_REPORT_CONFIG.maxTitleLength}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Short summary of the bug"
            className="rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-(--text) outline-none focus-visible:border-sky-400"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={descriptionId} className="text-xs font-medium opacity-85">
            Details
          </label>
          <textarea
            id={descriptionId}
            rows={4}
            value={description}
            maxLength={BUG_REPORT_CONFIG.maxDescriptionLength}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="What happened? Steps to reproduce and what you expected."
            className="resize-y rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-(--text) outline-none focus-visible:border-sky-400"
          />
        </div>

        <div className="flex flex-col gap-2 rounded-xl border border-white/10 bg-white/5 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium opacity-85">Screenshot (optional)</span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={capturing}
                onClick={() => void handleCaptureScreen()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-medium hover:bg-white/15 disabled:opacity-40"
              >
                <Camera size={14} aria-hidden />
                {capturing ? 'Capturing...' : 'Capture screen'}
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-medium hover:bg-white/15"
              >
                <Upload size={14} aria-hidden />
                Upload
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                aria-label="Upload screenshot"
                className="sr-only"
                onChange={(event) => {
                  const selected = event.target.files?.[0]
                  event.target.value = ''
                  if (selected) void handleFile(selected, 'file')
                }}
              />
            </div>
          </div>

          {screenshot ? (
            <div className="flex flex-col gap-2">
              <img
                src={screenshot.previewUrl}
                alt="Bug report screenshot preview"
                className="max-h-40 w-full rounded-lg border border-white/10 bg-black/30 object-contain"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs opacity-80">
                <span>
                  {screenshot.width} × {screenshot.height} PNG
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void handleCopyScreenshot()}
                    className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-1 hover:bg-white/15"
                  >
                    {copied ? <Check size={12} aria-hidden /> : <Copy size={12} aria-hidden />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadScreenshot(screenshot)}
                    className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-1 hover:bg-white/15"
                  >
                    <Download size={12} aria-hidden />
                    Download
                  </button>
                  <button
                    type="button"
                    aria-label="Remove screenshot"
                    onClick={() => replaceScreenshot(null)}
                    className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-1 text-rose-300 hover:bg-rose-500/20"
                  >
                    <Trash2 size={12} aria-hidden />
                    Remove
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs opacity-60">
              Capture the current tab, upload an image, or press Ctrl+V to paste a screenshot.
            </p>
          )}
        </div>

        {error && (
          <p role="alert" className="rounded-lg bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-500 px-3 py-2.5 text-sm font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
        >
          <ExternalLink size={15} aria-hidden />
          {submitting ? 'Preparing report...' : 'Submit on GitHub'}
        </button>
      </form>

      {feedback && (
        <div
          role="status"
          className="flex flex-col gap-2 rounded-xl border border-emerald-400/25 bg-emerald-500/10 p-3 text-xs"
        >
          <p className="font-medium text-emerald-200">
            {feedback.screenshotDelivery === 'clipboard'
              ? 'Screenshot copied to clipboard. Paste it with Ctrl+V in the GitHub issue.'
              : feedback.screenshotDelivery === 'download'
                ? 'Screenshot downloaded. Drag and drop the PNG into the GitHub issue.'
                : 'Bug report ready on GitHub.'}
          </p>
          {feedback.popupBlocked && (
            <p className="opacity-85">
              Your browser blocked the new tab. Open the pre-filled issue directly below:
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={feedback.issueUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1.5 font-medium hover:bg-white/20"
            >
              <ExternalLink size={13} aria-hidden />
              Open GitHub issue
            </a>
            {screenshot && (
              <button
                type="button"
                onClick={() => downloadScreenshot(screenshot)}
                className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 hover:bg-white/15"
              >
                <Download size={13} aria-hidden />
                Download PNG
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  )
}

export { BugReportPanel }
