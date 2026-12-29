const CampusHorizonArt = () => (
  <svg className="radio-tv-bg" viewBox="0 0 728 340" preserveAspectRatio="none" aria-hidden="true">
    <g className="radio-tv-stars">
      <circle cx="96" cy="54" r="1.8" fill="#fef3c7" opacity="0.65" />
      <circle cx="220" cy="36" r="1.4" fill="#fef3c7" opacity="0.5" />
      <circle cx="510" cy="44" r="1.8" fill="#fef3c7" opacity="0.6" />
      <circle cx="645" cy="70" r="1.5" fill="#fef3c7" opacity="0.55" />
    </g>
    <circle className="radio-tv-sun" cx="628" cy="64" r="24" fill="#fde68a" opacity="0.9" />
    <path
      d="M0 185 Q140 155 290 180 T610 172 T728 182 L728 210 L0 210 Z"
      fill="#466238"
      opacity="0.55"
    />
    <rect x="46" y="182" width="12" height="28" rx="3" fill="#5c4028" />
    <circle cx="52" cy="172" r="24" fill="#3f6234" />
    <circle cx="42" cy="178" r="16" fill="#4f773f" />
    <rect x="668" y="156" width="5" height="58" rx="2" fill="#3a2d24" />
    <circle cx="670.5" cy="152" r="20" fill="#fde68a" opacity="0.18" />
    <circle cx="670.5" cy="152" r="7" fill="#fef3c7" stroke="#3a2d24" strokeWidth="2" />
  </svg>
)

const RadioMascotStage = ({ hopping }: { hopping: boolean }) => (
  <div className="radio-mascot-wrap">
    <div className="radio-deck-shadow" />
    <svg
      className={hopping ? 'radio-bot-svg is-hop' : 'radio-bot-svg'}
      viewBox="0 0 64 64"
      aria-hidden="true"
    >
      <rect x="30" y="5" width="4" height="8" rx="2" fill="#3a2d24" />
      <circle cx="32" cy="5" r="4" fill="#fbbf24" stroke="#3a2d24" strokeWidth="2.5" />
      <path
        d="M12 31 C12 16, 52 16, 52 31"
        fill="none"
        stroke="#f59e0b"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      <rect
        x="7"
        y="26"
        width="8"
        height="14"
        rx="4"
        fill="#f59e0b"
        stroke="#3a2d24"
        strokeWidth="2.5"
      />
      <rect
        x="49"
        y="26"
        width="8"
        height="14"
        rx="4"
        fill="#f59e0b"
        stroke="#3a2d24"
        strokeWidth="2.5"
      />
      <rect
        x="14"
        y="15"
        width="36"
        height="34"
        rx="11"
        fill="#fffaf0"
        stroke="#3a2d24"
        strokeWidth="3"
      />
      <rect x="20" y="22" width="24" height="15" rx="5" fill="#2d241e" />
      <circle cx="27" cy="29" r="2.5" fill="#fde68a" />
      <circle cx="37" cy="29" r="2.5" fill="#fde68a" />
      <path
        d="M29 33 Q32 36 35 33"
        fill="none"
        stroke="#fde68a"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="22.5" cy="33" r="1.8" fill="#fb7185" opacity="0.8" />
      <circle cx="41.5" cy="33" r="1.8" fill="#fb7185" opacity="0.8" />
      <rect x="21" y="49" width="8" height="7" rx="3.5" fill="#3a2d24" />
      <rect x="35" y="49" width="8" height="7" rx="3.5" fill="#3a2d24" />
    </svg>

    <svg className="radio-jukebox-svg" viewBox="0 0 64 72" aria-hidden="true">
      <path
        d="M10 30 A22 22 0 0 1 54 30 L54 64 Q54 68 50 68 L14 68 Q10 68 10 64 Z"
        fill="#b45309"
        stroke="#3a2d24"
        strokeWidth="3"
      />
      <path
        d="M15 30 A17 17 0 0 1 49 30"
        fill="none"
        stroke="#fde68a"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M20 30 A12 12 0 0 1 44 30 L44 40 L20 40 Z"
        fill="#fef3c7"
        stroke="#3a2d24"
        strokeWidth="2.5"
      />
      <rect
        x="18"
        y="45"
        width="28"
        height="16"
        rx="4"
        fill="#2d241e"
        stroke="#3a2d24"
        strokeWidth="2"
      />
      <line
        x1="22"
        y1="50"
        x2="42"
        y2="50"
        stroke="#f59e0b"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <line
        x1="22"
        y1="55"
        x2="42"
        y2="55"
        stroke="#f59e0b"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>

    <div className="radio-notes" aria-hidden="true">
      <span className="radio-note-1">♪</span>
      <span className="radio-note-2">♫</span>
    </div>
  </div>
)

export { CampusHorizonArt, RadioMascotStage }
