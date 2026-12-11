import type { ActionColumn } from './action-lines.helper.ts'

interface ActionLinesProps {
  label: string
  columns: ActionColumn[]
}

const ActionLines = ({ label, columns }: ActionLinesProps) => (
  <section className="holdem-lines" aria-label={label}>
    {columns.map((column) => (
      <div key={column.id} className="holdem-lines-col">
        <h5 className="holdem-lines-head">
          <span>{column.label}</span>
          <span className="holdem-lines-pot">
            {column.pot === null ? '—' : `Pot ${column.pot}`}
          </span>
        </h5>
        <ol className="holdem-lines-list" aria-label={`${column.label} actions`}>
          {column.lines.map((line, index) => (
            <li key={index} className="holdem-act">
              <span className="holdem-act-name">{line.name}</span>
              <span className={`holdem-act-tag holdem-act-${line.kind}`}>{line.text}</span>
            </li>
          ))}
        </ol>
      </div>
    ))}
  </section>
)

export { ActionLines }
