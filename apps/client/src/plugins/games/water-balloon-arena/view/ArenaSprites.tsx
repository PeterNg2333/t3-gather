const ArenaSprites = () => (
  <>
    <symbol id="water-arena-crate" viewBox="0 0 32 32">
      <rect x="2" y="5" width="28" height="26" rx="5" fill="#093356" opacity=".24" />
      <path
        d="M2 7 5 2H27L30 7V26Q30 29 27 29H5Q2 29 2 26Z"
        fill="#884328"
        stroke="#572d29"
        strokeWidth="1.6"
      />
      <path d="M3 7 6 2.8H26L29 7" fill="#ffdb85" />
      <rect x="3" y="6" width="26" height="21" rx="2" fill="#ee9846" stroke="#9a4822" />
      <rect x="6" y="9" width="20" height="15" rx="1" fill="#b55b2c" stroke="#743621" />
      <path d="M7 11H25M7 16H25M7 21H25" stroke="#e58136" strokeWidth="3" />
      <path d="M5 8 27 25M27 8 5 25" stroke="#91401f" strokeWidth="5" />
      <path d="M5 7.5 27 24.5M27 7.5 5 24.5" stroke="#ffc263" strokeWidth="3.5" />
      <path d="M4 6H28M4 26H28M7 24 25 10" stroke="#ffe38d" />
      <path
        d="M5 8H6M26 8H27M5 24H6M26 24H27"
        stroke="#633427"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </symbol>
    <symbol id="water-arena-reef" viewBox="0 0 32 32">
      <ellipse cx="16" cy="25" rx="15" ry="6" fill="#084664" opacity=".32" />
      <path
        d="M2 21 5 13 11 10 22 11 28 16 30 24 24 28 11 29 3 26Z"
        fill="#245073"
        stroke="#163951"
        strokeWidth="1.4"
      />
      <path d="M3 21 6 14 12 11 21 12 27 16 23 21 12 23Z" fill="#689db2" />
      <path d="m4 20 8 3 2 5-10-3zm15 2 6-2 3-3 1 6-6 3z" fill="#417791" />
      <path
        d="M15 19Q3 18 3 6Q11 6 15 19M17 18Q18 6 29 5Q29 15 17 18"
        fill="#169781"
        stroke="#10625e"
      />
      <path d="m6 9 6 7m14-8-6 7" stroke="#87e690" strokeWidth="1.5" />
      <path
        d="M15 18V5M15 14 9 10V6M15 11 21 8V3M21 8 25 6"
        stroke="#a44651"
        strokeWidth="4"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M15 17V4M15 13 9 9V5M15 10 21 7V2M21 7 25 5"
        stroke="currentColor"
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M9 5V6M15 4V5M21 2V3M25 5H24"
        stroke="#ffbf91"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M19 20V16M23 19V14M26 20V18"
        stroke="#ffb843"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path d="M6 19Q9 14 12 20T6 19" fill="#b1e865" />
      <circle cx="16" cy="22" r="1.3" fill="#9cd6d1" />
    </symbol>
    <symbol id="water-arena-starfish" viewBox="0 0 12 12">
      <path
        d="m5 4 2-4 1 4 4 1-4 2 1 5-4-4-4 2 2-4-3-3z"
        fill="#f48951"
        stroke="#d46443"
        strokeWidth=".5"
      />
      <circle cx="5.8" cy="5.5" r="1.2" fill="#ffdd95" />
    </symbol>
  </>
)

export { ArenaSprites }
