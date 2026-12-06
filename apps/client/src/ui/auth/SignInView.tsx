import { FlaskConical, LayoutGrid, LoaderCircle } from 'lucide-react'
import { useTransition } from 'react'
import { useShell } from '@/ui/shell.hooks.ts'

const GoogleMark = () => (
  <svg aria-hidden viewBox="0 0 48 48" className="size-5">
    <path
      fill="#EA4335"
      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
    />
    <path
      fill="#4285F4"
      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
    />
    <path
      fill="#FBBC05"
      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
    />
    <path
      fill="#34A853"
      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
    />
  </svg>
)

const SignInView = ({ error }: { error: string | null }) => {
  const { auth, mode } = useShell()
  const [isSigningIn, startSignIn] = useTransition()

  return (
    <main className="relative grid h-full place-items-center overflow-hidden bg-(--surface) p-4 text-(--text)">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_15%,color-mix(in_srgb,var(--accent)_28%,transparent),transparent_45%),radial-gradient(circle_at_85%_85%,color-mix(in_srgb,var(--accent)_18%,transparent),transparent_40%)]"
      />
      <section
        aria-labelledby="sign-in-title"
        className="relative w-[min(420px,100%)] rounded-3xl border border-white/10 bg-black/30 p-8 shadow-2xl backdrop-blur"
      >
        {mode === 'emulator' && (
          <span className="absolute top-5 right-5 inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2.5 py-1 text-xs font-medium text-amber-300">
            <FlaskConical aria-hidden size={12} />
            Emulator mode
          </span>
        )}
        <span className="grid size-12 place-items-center rounded-2xl bg-(--accent) text-slate-950">
          <LayoutGrid aria-hidden size={24} />
        </span>
        <h1 id="sign-in-title" className="mt-6 text-3xl font-bold tracking-tight">
          T3 Gather
        </h1>
        <p className="mt-2 text-sm text-white/70">
          Your team&apos;s pixel office. Walk over to say hi, start a chat, or tend the farm
          together.
        </p>
        <button
          type="button"
          aria-busy={isSigningIn}
          disabled={isSigningIn}
          onClick={() => startSignIn(() => auth.signInWithGoogle())}
          className="mt-8 flex w-full items-center justify-center gap-3 rounded-xl bg-white px-4 py-3 text-sm font-semibold text-slate-800 shadow-lg transition hover:bg-slate-100 disabled:cursor-wait disabled:opacity-70"
        >
          {isSigningIn ? (
            <LoaderCircle aria-hidden className="size-5 animate-spin" />
          ) : (
            <GoogleMark />
          )}
          Sign in with Google
        </button>
        {error && (
          <p
            role="alert"
            className="mt-4 rounded-lg bg-rose-500/15 px-3 py-2 text-sm text-rose-200"
          >
            {error}
          </p>
        )}
        <p className="mt-6 text-xs text-white/50">Only teammates on the allowlist can come in.</p>
      </section>
    </main>
  )
}

export { SignInView }
