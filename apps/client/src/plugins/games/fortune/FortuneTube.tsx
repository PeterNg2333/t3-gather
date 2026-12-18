import type { CSSProperties } from 'react'
import { FortuneTubeDefs } from './FortuneTubeDefs.tsx'
import type { FortuneTone } from './fortune.reducer.ts'

interface FortuneTubeProps {
  shaking?: boolean
  revealing?: boolean
  revealSeal?: string
  revealTone?: FortuneTone
}

interface StickSpec {
  x: number
  baseY: number
  angle: number
  len: number
  label: string
  delay: number
  dur: number
  hop: number
  dx: number
  tilt: number
  layer: 'back' | 'mid' | 'front'
}

const BACK_STICKS: readonly StickSpec[] = [
  { x: 206, baseY: 300, angle: -12, len: 214, label: '', delay: 0.05, dur: 0.82, hop: 16, dx: 5, tilt: 3, layer: 'back' },
  { x: 238, baseY: 298, angle: -4, len: 234, label: '', delay: 0.24, dur: 0.88, hop: 20, dx: -4, tilt: -2.6, layer: 'back' },
  { x: 274, baseY: 296, angle: 1, len: 244, label: '', delay: 0.12, dur: 0.74, hop: 18, dx: 5, tilt: 2.4, layer: 'back' },
  { x: 312, baseY: 297, angle: 6, len: 236, label: '', delay: 0.32, dur: 0.9, hop: 21, dx: -5, tilt: -3.2, layer: 'back' },
  { x: 348, baseY: 300, angle: 11, len: 218, label: '', delay: 0.17, dur: 0.84, hop: 16, dx: -5, tilt: 2.8, layer: 'back' },
]

const MID_STICKS: readonly StickSpec[] = [
  { x: 196, baseY: 306, angle: -14, len: 224, label: '甲子', delay: 0.14, dur: 0.85, hop: 21, dx: 6, tilt: 3.6, layer: 'mid' },
  { x: 232, baseY: 304, angle: -6, len: 246, label: '丙寅', delay: 0.03, dur: 0.75, hop: 24, dx: -5, tilt: -3, layer: 'mid' },
  { x: 278, baseY: 303, angle: 2, len: 254, label: '戊辰', delay: 0.27, dur: 0.89, hop: 26, dx: 4, tilt: 2.5, layer: 'mid' },
  { x: 322, baseY: 304, angle: 7, len: 244, label: '庚午', delay: 0.09, dur: 0.79, hop: 23, dx: -6, tilt: -3.4, layer: 'mid' },
  { x: 360, baseY: 307, angle: 14, len: 226, label: '壬申', delay: 0.29, dur: 0.92, hop: 20, dx: -5, tilt: 3.2, layer: 'mid' },
]

const FRONT_STICKS: readonly StickSpec[] = [
  { x: 204, baseY: 312, angle: -11, len: 216, label: '甲子', delay: 0.08, dur: 0.8, hop: 22, dx: 5, tilt: 3.2, layer: 'front' },
  { x: 238, baseY: 311, angle: -3, len: 238, label: '乙丑', delay: 0.24, dur: 0.72, hop: 26, dx: -5, tilt: -2.8, layer: 'front' },
  { x: 272, baseY: 310, angle: 2, len: 248, label: '丁卯', delay: 0.04, dur: 0.87, hop: 25, dx: 4, tilt: 2.3, layer: 'front' },
  { x: 308, baseY: 311, angle: -3, len: 236, label: '己巳', delay: 0.19, dur: 0.76, hop: 27, dx: -5, tilt: -3.1, layer: 'front' },
  { x: 344, baseY: 312, angle: 9, len: 222, label: '癸酉', delay: 0.34, dur: 0.86, hop: 22, dx: 5, tilt: 3, layer: 'front' },
]

const stickCapFront = (tone: FortuneTone | undefined): string => {
  if (tone === 'steady') return 'url(#stickGoldFront)'
  if (tone === 'reminder') return 'url(#stickBlueFront)'
  return 'url(#stickRedFront)'
}

const stickCapSide = (tone: FortuneTone | undefined): string => {
  if (tone === 'steady') return '#7a5212'
  if (tone === 'reminder') return '#2c4258'
  return '#7b2016'
}

const STICK_LAYER: Record<StickSpec['layer'], { front: number; side: number; wood: string }> = {
  back: { front: 14, side: 4.5, wood: 'url(#stickWoodBack)' },
  mid: { front: 16, side: 5.5, wood: 'url(#stickWoodMid)' },
  front: { front: 18, side: 6, wood: 'url(#stickWoodFront)' },
}

const Stick = ({ spec }: { spec: StickSpec }) => {
  const layerSpec = STICK_LAYER[spec.layer]
  const isBack = spec.layer === 'back'
  const frontW = layerSpec.front
  const sideW = layerSpec.side
  const totalH = spec.len + 74
  const half = frontW / 2
  const style = {
    '--stick-delay': `${spec.delay}s`,
    '--stick-dur': `${spec.dur}s`,
    '--stick-hop': `-${spec.hop}px`,
    '--stick-dx': `${spec.dx}px`,
    '--stick-tilt': `${spec.tilt}deg`,
  } as CSSProperties

  return (
    <g transform={`translate(${spec.x} ${spec.baseY}) rotate(${spec.angle})`}>
      <g className="fortune-stick-motion" style={style}>
        <rect
          x={-half + 4}
          y={-spec.len + 4}
          width={frontW + sideW}
          height={totalH}
          rx={6}
          fill="rgba(34, 14, 4, 0.34)"
        />
        <rect
          x={half - 1}
          y={-spec.len + 3}
          width={sideW + 1}
          height={totalH - 3}
          rx={3}
          fill={isBack ? '#5f3b1b' : '#85572c'}
          stroke="#46250e"
          strokeWidth={1.1}
        />
        <rect
          x={half - 1}
          y={-spec.len + 3}
          width={sideW + 1}
          height={42}
          rx={3}
          fill="#7c2015"
        />
        <rect
          x={-half}
          y={-spec.len}
          width={frontW}
          height={totalH}
          rx={6}
          fill={STICK_LAYER[spec.layer].wood}
          stroke="#4a2810"
          strokeWidth={1.25}
        />
        <rect
          x={-half + 2}
          y={-spec.len + 4}
          width={2.5}
          height={totalH - 8}
          rx={1.2}
          fill="rgba(255, 246, 224, 0.42)"
        />
        <rect
          x={-half}
          y={-spec.len}
          width={frontW}
          height={42}
          rx={6}
          fill="url(#stickRedFront)"
          stroke="#4a2810"
          strokeWidth={1.1}
        />
        <path
          d={`M ${-half + 3} ${-spec.len + 6} Q 0 ${-spec.len + 3} ${half - 3} ${-spec.len + 6}`}
          fill="none"
          stroke="rgba(255, 226, 212, 0.48)"
          strokeWidth={1.6}
          strokeLinecap="round"
        />
        <line x1={-half + 0.5} y1={-spec.len + 47} x2={half - 0.5} y2={-spec.len + 47} stroke="#9c291b" strokeWidth={2.2} />
        <line x1={-half + 0.5} y1={-spec.len + 53} x2={half - 0.5} y2={-spec.len + 53} stroke="#b67b35" strokeWidth={1.4} />
        {spec.label && (
          <>
            <text x={0} y={-spec.len + 82} textAnchor="middle" className="fortune-stick-label">
              {spec.label[0]}
            </text>
            <text x={0} y={-spec.len + 104} textAnchor="middle" className="fortune-stick-label">
              {spec.label[1]}
            </text>
          </>
        )}
      </g>
    </g>
  )
}

const WinningStick = ({ seal, tone }: { seal: string; tone: FortuneTone }) => (
  <g transform="translate(280 302)">
    <g className="fortune-winning-stick">
      <ellipse cx="0" cy="-190" rx="38" ry="96" fill="url(#winningGlow)" />
      <rect x="-11" y="-304" width="32" height="314" rx="8" fill="rgba(34, 14, 4, 0.36)" transform="translate(5 5)" />
      <rect x="8" y="-302" width="10" height="312" rx="4" fill="#825429" stroke="#46250e" strokeWidth="1.2" />
      <rect x="8" y="-302" width="10" height="58" rx="4" fill={stickCapSide(tone)} />
      <rect x="-15" y="-306" width="26" height="316" rx="8" fill="url(#stickWoodFront)" stroke="#46250e" strokeWidth="1.4" />
      <rect x="-12" y="-300" width="3.5" height="304" rx="1.7" fill="rgba(255, 248, 226, 0.56)" />
      <rect x="-15" y="-306" width="26" height="58" rx="8" fill={stickCapFront(tone)} stroke="#46250e" strokeWidth="1.3" />
      <path d="M -10 -298 Q -2 -302 6 -298" fill="none" stroke="rgba(255, 236, 226, 0.5)" strokeWidth="2" strokeLinecap="round" />
      <line x1="-14" y1="-242" x2="10" y2="-242" stroke="#d4a546" strokeWidth="3.2" />
      <line x1="-14" y1="-235" x2="10" y2="-235" stroke="#9c291b" strokeWidth="2" />
      <text x="-2" y="-194" textAnchor="middle" className="fortune-winning-seal">
        {seal}
      </text>
    </g>
  </g>
)

const Tassel = () => (
  <g transform="translate(364 378)">
    <g className="fortune-tassel">
      <ellipse cx="0" cy="6" rx="16" ry="9" fill="rgba(28, 10, 4, 0.36)" />
      <path d="M -4 0 C -34 -12 -32 18 -6 6 Z" fill="none" stroke="#5b100d" strokeWidth="6.5" strokeLinecap="round" />
      <path d="M -4 0 C -34 -12 -32 18 -6 6 Z" fill="none" stroke="url(#cordWrap3D)" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M 4 0 C 34 -12 32 18 6 6 Z" fill="none" stroke="#5b100d" strokeWidth="6.5" strokeLinecap="round" />
      <path d="M 4 0 C 34 -12 32 18 6 6 Z" fill="none" stroke="url(#cordWrap3D)" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M -3 4 C -14 22 -14 38 -8 50" fill="none" stroke="#8d1e19" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M 3 4 C 14 22 14 38 8 50" fill="none" stroke="#b92a22" strokeWidth="4.5" strokeLinecap="round" />
      <rect x="-8" y="-8" width="16" height="14" rx="6" fill="url(#cordWrap3D)" stroke="#4c100d" strokeWidth="1.4" />
      <circle cx="0" cy="24" r="14" fill="url(#jadePendant)" stroke="#1d4d3a" strokeWidth="1.4" />
      <ellipse cx="-4.5" cy="18" rx="4.2" ry="2.6" transform="rotate(-28 -4.5 18)" fill="rgba(255, 255, 255, 0.78)" />
      <circle cx="0" cy="42" r="4.2" fill="url(#goldTrim)" stroke="#5c3d12" strokeWidth="1.2" />
      <g stroke="#5b100d" strokeWidth="0.9">
        <path d="M -3 46 L -14 114 Q -8 122 -2 114 L -1 46 Z" fill="url(#tasselStrand)" />
        <path d="M -1 46 L -4 118 Q 1 125 6 117 L 2 46 Z" fill="url(#cordWrap3D)" />
        <path d="M 2 46 L 6 115 Q 11 121 15 112 L 4 46 Z" fill="url(#tasselStrand)" />
      </g>
    </g>
  </g>
)

const FortuneTube = ({
  shaking = false,
  revealing = false,
  revealSeal = '吉',
  revealTone = 'auspicious',
}: FortuneTubeProps) => (
  <svg
    className="fortune-svg"
    viewBox="0 0 560 596"
    role="img"
    aria-label="立體木紋籤筒"
    data-shaking={shaking || undefined}
    data-revealing={revealing || undefined}
  >
    <FortuneTubeDefs />

    <ellipse cx="280" cy="306" rx="230" ry="215" fill="url(#stageHalo)" />
    <ellipse className="fortune-floor-shadow" cx="280" cy="574" rx="154" ry="20" fill="url(#floorShadow)" />

    <g className="fortune-sparkles" fill="#E4BE64">
      <circle cx="118" cy="212" r="3" />
      <circle cx="96" cy="264" r="3.6" />
      <circle cx="128" cy="322" r="2.4" />
      <circle cx="442" cy="204" r="3" />
      <circle cx="464" cy="266" r="3.6" />
      <circle cx="434" cy="328" r="2.4" />
    </g>

    <g className="fortune-motion-arcs" fill="none" stroke="#B79E77" strokeWidth="2.2" strokeLinecap="round">
      <path d="M 116 128 Q 102 158 114 190" opacity="0.55" />
      <path d="M 103 136 Q 92 158 102 182" opacity="0.35" />
      <path d="M 444 128 Q 458 158 446 190" opacity="0.55" />
      <path d="M 457 136 Q 468 158 458 182" opacity="0.35" />
    </g>

    <g className="fortune-tube-rig">
      <ellipse cx="280" cy="296" rx="128" ry="26" fill="url(#rimWoodTop)" stroke="#3f210d" strokeWidth="2.4" />
      <ellipse cx="280" cy="296" rx="113" ry="18" fill="url(#cavityShadow)" stroke="#4c2810" strokeWidth="1.5" />

      <g clipPath="url(#sticksMouthClip)">
        {BACK_STICKS.map((spec, index) => (
          <Stick key={`b-${index}`} spec={spec} />
        ))}
        {MID_STICKS.map((spec, index) => (
          <Stick key={`m-${index}`} spec={spec} />
        ))}
        {FRONT_STICKS.map((spec, index) => (
          <Stick key={`f-${index}`} spec={spec} />
        ))}
        {revealing && <WinningStick seal={revealSeal} tone={revealTone} />}
      </g>

      <path
        d="M 152 296 L 152 532 C 148 542 147 550 148 558 A 132 28 0 0 0 412 558 C 413 550 412 542 408 532 L 408 296 A 128 26 0 0 1 152 296 Z"
        fill="url(#cupBody3D)"
        stroke="#3f210d"
        strokeWidth="2.4"
      />
      <path
        d="M 152 296 L 152 532 C 148 542 147 550 148 558 A 132 28 0 0 0 412 558 C 413 550 412 542 408 532 L 408 296 A 128 26 0 0 1 152 296 Z"
        fill="url(#cupVerticalShade)"
      />

      <g clipPath="url(#cupBodyClip)">
        <g stroke="#4c2810" strokeWidth="1.5" fill="none" opacity="0.28">
          <path d="M 176 318 L 176 566" />
          <path d="M 206 322 L 206 574" />
          <path d="M 240 324 L 240 580" />
          <path d="M 274 326 L 274 584" />
          <path d="M 310 324 L 310 580" />
          <path d="M 346 322 L 346 574" />
          <path d="M 380 318 L 380 566" />
        </g>
        <g stroke="rgba(255, 224, 180, 0.18)" strokeWidth="1.4" fill="none">
          <path d="M 188 320 L 188 570" />
          <path d="M 220 323 L 220 577" />
          <path d="M 254 325 L 254 582" />
        </g>
        <g stroke="#4a260e" strokeWidth="1.2" fill="none" opacity="0.24">
          <path d="M 224 410 Q 228 438 224 466" />
          <path d="M 290 426 Q 286 458 291 490" />
          <path d="M 332 396 Q 336 426 332 456" />
        </g>

        <path d="M 152 346 A 128 26 0 0 0 408 346" fill="none" stroke="rgba(34, 14, 4, 0.34)" strokeWidth="3.5" />
        <path d="M 152 344 A 128 26 0 0 0 408 344" fill="none" stroke="url(#goldTrim)" strokeWidth="2.2" />
        <g fill="none" stroke="url(#goldTrim)" strokeWidth="2" strokeLinecap="round">
          <path d="M 164 328 c 8 -6 16 -2 18 4 c 5 -5 14 -4 17 2 c 6 -5 15 -2 16 4" />
          <path d="M 222 335 c 7 -6 16 -3 19 3 c 6 -5 15 -4 18 2 c 7 -6 16 -3 18 3" />
          <path d="M 282 337 c 8 -6 17 -3 19 3 c 6 -5 15 -4 18 1 c 7 -6 16 -3 18 3" />
          <path d="M 340 333 c 7 -6 16 -3 18 2 c 5 -5 14 -5 17 1 c 6 -6 14 -4 16 2" />
        </g>

        <path d="M 152 512 A 128 26 0 0 0 408 512" fill="none" stroke="url(#goldTrim)" strokeWidth="2" />
        <g stroke="url(#goldTrim)" strokeWidth="1.7" fill="none" opacity="0.92">
          <path d="M 160 520 a 22 14 0 0 1 44 0" />
          <path d="M 167 522 a 15 9 0 0 1 30 0" />
          <path d="M 206 528 a 22 14 0 0 1 44 0" />
          <path d="M 213 530 a 15 9 0 0 1 30 0" />
          <path d="M 258 532 a 22 14 0 0 1 44 0" />
          <path d="M 265 534 a 15 9 0 0 1 30 0" />
          <path d="M 310 528 a 22 14 0 0 1 44 0" />
          <path d="M 317 530 a 15 9 0 0 1 30 0" />
          <path d="M 356 520 a 22 14 0 0 1 44 0" />
          <path d="M 363 522 a 15 9 0 0 1 30 0" />
        </g>

        <path d="M 148 536 A 132 28 0 0 0 412 536" fill="none" stroke="rgba(34, 14, 4, 0.45)" strokeWidth="3.2" />
        <path d="M 148 538 A 132 28 0 0 0 412 538" fill="none" stroke="rgba(255, 224, 180, 0.25)" strokeWidth="1.8" />
        <path d="M 212 558 L 210 576 M 336 558 L 338 576" stroke="#3f210d" strokeWidth="1.6" />

        <path d="M 152 356 A 128 26 0 0 0 408 356" fill="none" stroke="rgba(26, 8, 4, 0.45)" strokeWidth="9.5" />
        <path d="M 152 365 A 128 26 0 0 0 408 365" fill="none" stroke="rgba(26, 8, 4, 0.42)" strokeWidth="9.5" />
        <path d="M 152 353 A 128 26 0 0 0 408 353" fill="none" stroke="url(#cordWrap3D)" strokeWidth="7" />
        <path d="M 152 362 A 128 26 0 0 0 408 362" fill="none" stroke="url(#cordWrap3D)" strokeWidth="7" />
        <path d="M 152 353 A 128 26 0 0 0 408 353" fill="none" stroke="rgba(255, 198, 186, 0.35)" strokeWidth="2.4" strokeDasharray="4 6" />
        <path d="M 152 362 A 128 26 0 0 0 408 362" fill="none" stroke="rgba(255, 198, 186, 0.32)" strokeWidth="2.4" strokeDasharray="4 6" />
        <path d="M 152 354 A 128 26 0 0 0 408 354" fill="none" stroke="#5b100d" strokeWidth="1.8" strokeDasharray="3 7" strokeDashoffset="3" />
        <path d="M 152 363 A 128 26 0 0 0 408 363" fill="none" stroke="#5b100d" strokeWidth="1.8" strokeDasharray="3 7" strokeDashoffset="3" />
      </g>

      <path d="M 156 297 A 124 24 0 0 0 404 297" fill="none" stroke="rgba(255, 230, 188, 0.45)" strokeWidth="2.2" />
      <path d="M 224 316 L 222 325 M 334 316 L 336 325" stroke="#3f210d" strokeWidth="1.5" />

      <Tassel />
    </g>
  </svg>
)

export { FortuneTube }
export default FortuneTube
