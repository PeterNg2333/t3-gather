# Visual Styling & Declarative Theme System

> [!NOTE]
> **Status: Working Draft (Not Finalized)**
> Declarative zero-JS theming with Zod validation is planned; final cabin labels and theme presets remain open.

**t3-gather** ships with an original sci-fi starship command-bridge aesthetic as its default experience while allowing teams to customize colors, HUD frames, cabin labels, and CSS declaratively—with **zero JavaScript execution**.

---

## 1. Default Aesthetic: `seer-starship`

Inspired by classic starship adventure consoles (deep-space cockpit + captain's mission HUD), `seer-starship` is purpose-built for narrow **320px–420px** floating widgets and Preview sidebars:

- **Color System**:
  - Deep-space hull canvas (`#071426`) & instrument deck cards (`#0d213d`)
  - Energy cyan telemetry highlights (`#22d3ee`)
  - Mecha amber callouts & unread Ping beacons (`#f59e0b`)
  - Emerald reactor-ready status indicators (`#10b981`)
- **HUD Details (100% Original Vector/CSS)**:
  - Subtle starfield dot-grid & optional soft CRT scanline overlay
  - Angled bevel-cut panel corners (`sci-fi-bevel`)
  - Collapsed launcher pill styled as a compact glowing **Radar Capsule** displaying online crew count and alert pulses
- **Cabin Navigation Vocabulary (Customizable via Theme JSON)**:
  - `Presence` -> **Bridge** (`艦橋`)
  - `Chat` -> **Comms** (`通訊艙`)
  - `Mini-Games` -> **Rec Deck** (`遊樂艙`)
  - `Skills` -> **Chips** (`晶片庫`)
  - `ACP Gateway` -> **Portal** (`傳送門`)

### Copyright-Clean Assets Policy
No third-party copyrighted characters, sprites, or logos are bundled in this repository. All built-in graphics are original CSS gradients and geometric SVGs. Users who want custom local backgrounds on their own workstations can reference local or self-hosted artwork inside their own `theme.json`.

---

## 2. Declarative `theme.json` Specification (Zero-JS)

Following the safety model of T3 Code themes, every `theme.json` is strictly validated via **Zod**—**never executed as JS/TS**—so teammates can freely share and preview custom theme files without trusting arbitrary code. Optional `css` overrides are sanitized to reject `@import` rules and external `url(...)` references (preventing CSS data exfiltration):

```json
{
  "version": 1,
  "id": "seer-starship",
  "name": "Seer Starship Bridge",
  "appearance": "dark",
  "colors": {
    "background": "#071426",
    "card": "#0d213d",
    "popover": "#0b1b33",
    "foreground": "#e6f4ff",
    "mutedForeground": "#7ea8d6",
    "border": "#1e4b7a",
    "primary": "#22d3ee",
    "accent": "#f59e0b",
    "success": "#10b981",
    "warning": "#fbbf24",
    "destructive": "#f43f5e"
  },
  "surface": {
    "radius": "14px",
    "frameStyle": "sci-fi-bevel",
    "backdrop": "starfield-grid",
    "glow": true,
    "scanlines": true,
    "backgroundImage": ""
  },
  "labels": {
    "brand": "SEER · T3 GATHER",
    "tabs": {
      "presence": "Bridge",
      "chat": "Comms",
      "game": "Rec Deck",
      "skills": "Chips",
      "acp": "Portal"
    }
  },
  "css": ""
}
```

See the full template at [schemas/seer-starship.theme.example.json](../schemas/seer-starship.theme.example.json).

---

## 3. Built-In Theme Presets & Host Synchronization

1. **`seer-starship` (Default)**: High-contrast starship bridge HUD.
2. **`t3-native`**: Neutral workspace slate that automatically inherits live T3 Code CSS variables (`--background`, `--foreground`, `--primary`, `--border`, etc.) via `postMessage` when embedded or popped out from T3.
3. **`minimal-light`**: Clean daylight palette for high-ambient-light environments.
4. **Custom JSON Import (e.g., Pixel Office / Custom Hubs)**: Paste or load any `theme.json` in the T3 Gather theme drawer to customize tokens, frame styles (`rounded` | `sci-fi-bevel` | `sharp`), labels (or even future Gather-style pixel-office themes), and scoped CSS overrides—saved per browser in `localStorage`.
