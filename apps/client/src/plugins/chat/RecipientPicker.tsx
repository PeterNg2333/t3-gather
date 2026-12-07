import type { ComposerModel } from './composer.hook.ts'

const RecipientPicker = ({ composer, listId }: { composer: ComposerModel; listId: string }) => {
  const { choices, index, choose } = composer
  return (
    <div
      id={listId}
      role="listbox"
      aria-label="Recipients"
      className="gather-recipient-list gather-conversation-preview"
    >
      {choices.map((item, i) => (
        <button
          key={item.id}
          type="button"
          role="option"
          aria-selected={index === i}
          className={`rounded-xl px-3 py-3 text-left text-base ${index === i ? 'bg-sky-400/20' : 'hover:bg-white/10'}`}
          onClick={() => choose(item)}
        >
          @{item.label}
          <span className="mt-0.5 block text-sm text-white/60">
            {item.kind === 'chat' ? (item.uid ? 'Direct message' : 'Team chat') : 'Ask a question'}
          </span>
        </button>
      ))}
      {!choices.length && <p className="p-2 text-sm opacity-60">No matching recipient</p>}
    </div>
  )
}
export { RecipientPicker }
