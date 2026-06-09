# kanbos Board — Visual Design

## Design philosophy

**Observe, don't manage.** The board is a window into what Claude is doing.
Dense information, minimal chrome. Dark, professional — closer to Linear than Jira.

Every pixel earns its place. If it's not helping you understand the state of the project,
it shouldn't be there.

---

## Color system

### Backgrounds

```
#0a0a0a  — page background (near-black, not pure black)
#111111  — card / panel surface
#161616  — card hover state
#1a1a1a  — column surface (slight lift above background)
#1f1f1f  — borders, dividers
#2a2a2a  — muted fill (subtask bars, empty states)
```

### Text

```
#e5e7eb  — primary text (titles, values)
#9ca3af  — body text (descriptions, secondary labels)
#6b7280  — muted text (IDs, timestamps, column counts)
#374151  — faint text (placeholders)
```

### Accent

```
#3b82f6  — primary blue (active state, links, progress)
#2563eb  — blue hover
#1d4ed8  — blue pressed
```

### Priority

```
#ef4444  — critical   (red)
#f97316  — high       (orange)
#eab308  — medium     (amber)
#6b7280  — low        (muted gray)
```

### Ticket type

```
#6366f1  — feature    (indigo)
#ef4444  — bug        (red — same as critical, intentional)
#3b82f6  — task       (blue)
#8b5cf6  — subtask    (violet)
#06b6d4  — epic       (cyan)
```

### Epic palette (6 rotating colors, muted)

```
#4f46e5  — epic-0  indigo
#0284c7  — epic-1  sky
#0891b2  — epic-2  cyan
#059669  — epic-3  emerald
#d97706  — epic-4  amber
#db2777  — epic-5  pink
```

Each epic gets a color by `epicIndex % 6`. Same color used for:
- Left border on swimlane header
- Background of epic tag pill on card (at 15% opacity)
- Dot in filter dropdown

---

## Typography

```
Font stack:  'Inter', 'system-ui', sans-serif
Mono stack:  'JetBrains Mono', 'Fira Code', monospace
```

| Role | Size | Weight | Color | Notes |
|------|------|--------|-------|-------|
| Column header | 11px | 600 | #6b7280 | uppercase, 0.08em letter-spacing |
| Ticket ID | 11px | 500 | #6b7280 | monospace |
| Ticket title | 13px | 500 | #e5e7eb | 2-line clamp |
| Epic tag | 11px | 500 | epic-color | uppercase |
| Body text | 13px | 400 | #9ca3af | descriptions, log entries |
| Timestamp | 11px | 400 | #6b7280 | |
| Panel heading | 12px | 600 | #6b7280 | uppercase, section labels |
| Panel title | 18px | 600 | #e5e7eb | ticket title in detail panel |
| Count badge | 11px | 600 | #9ca3af | column count, subtask count |

---

## Component specs

### Ticket Card

```
Width:       100% of column (column is 220px)
Min-height:  72px
Background:  #111111
Border:      1px solid #1f1f1f
Border-left: 4px solid {type color}
Border-radius: 6px
Padding:     10px 12px
Gap between cards: 6px

Hover:
  background: #161616
  border-color: #2a2a2a
  cursor: grab

Dragging:
  opacity: 0.5
  shadow: 0 8px 32px rgba(0,0,0,0.4)
  rotate: 2deg
```

**Card layout (top → bottom):**

```
Row 1:  [KAN-042]  [◆ feature pill]          [⬆]
Row 2:  Ticket title here, max 2 lines
        wrapping onto second line if needed
Row 3:  [auth-system epic tag]
Row 4:  [███░░░ 3/5] [subtask count]    [2d ago]
```

Row 1 — flex, space-between:
- Left: ticket ID, monospace, 11px, #6b7280
- Center: type pill — `border: 1px solid {type-color}30`, `color: {type-color}`, 10px, 400
- Right: priority icon only (no label) — 14px

Row 3 — only shown if ticket has an epic:
- Pill: `background: {epic-color}18`, `color: {epic-color}`, 10px uppercase, border-radius 4px, padding 2px 6px

Row 4 — flex, space-between, only shown if subtasks exist:
- Progress bar: 48px wide, 3px tall, rounded, `bg: #2a2a2a`, fill `bg: #3b82f6`
- Subtask count: `3/5`, 11px, #6b7280
- Flush right: time-ago, 11px, #6b7280

---

### Column

```
Width:       220px (fixed)
Background:  #1a1a1a
Border:radius: 8px
Padding:     8px
Max-height:  100vh - header - filterbar
Overflow-y:  auto (hidden scrollbar, shows on hover)
```

**Column header:**
```
Layout: flex, space-between, padding 4px 4px 8px
Left:   COLUMN NAME  [count badge]
        — 11px uppercase, #6b7280, letter-spacing 0.08em
        — count: 11px, #6b7280 in #2a2a2a pill, 4px border-radius
Right:  [+] button (add ticket — human override, rarely used)
        — 18px, #374151, hover #6b7280
```

---

### Ticket Detail Panel

```
Position:    fixed right-0, top-0, h-full
Width:       440px
Background:  #111111
Border-left: 1px solid #1f1f1f
Z-index:     50
Transform:   translateX(100%) → translateX(0) on open
Transition:  200ms ease-out
```

**Panel header:**
```
Height: 56px
Padding: 0 20px
Layout: flex, align-center, space-between

Left:
  [KAN-042]  [◆ feature]  [In Progress ▾]
  — ID: monospace 12px #6b7280
  — Type pill: same as card
  — Status dropdown: inline pill, click to change

Right:
  [⬆ High ▾]  [×]
  — Priority dropdown
  — Close button: 20px, #6b7280
```

**Section layout:**
```
Each section:
  Header: 12px uppercase, #6b7280, letter-spacing, padding 16px 20px 8px
          + right-aligned collapse chevron
  Content: padding 0 20px 16px
  Separator: 1px solid #1f1f1f between sections
```

**Sections in order:**
1. Title (editable inline, 18px/600)
2. Epic + assigned fields (2-col grid)
3. Description (markdown — `react-markdown`, body text)
4. Subtasks (checklist — visual only, Claude owns status)
5. Work Log (session-grouped timeline)

---

### Work Log Timeline

```
Per session block:
  Header:  ── Session #4 · Jun 9 · 14:23 (12 min) ──
           — 11px, #6b7280, dashes are #2a2a2a
           — click to collapse/expand

  Per entry (indented 16px):
  [icon]  [14:28]  Moved ticket to In Progress
  — icon: 16px, colored by event type
  — time: 11px monospace, #6b7280
  — text: 13px, #9ca3af

Entry icons by type:
  ✓ (green  #10b981)  — completed / done
  ▶ (blue   #3b82f6)  — started / moved
  ◆ (indigo #6366f1)  — created
  ⚡ (amber  #f59e0b)  — session event
  ⬡ (red    #ef4444)  — bug raised
  ✎ (muted  #6b7280)  — work logged
```

---

### Epic Swimlane

```
Swimlane header row:
  Height: 32px
  Background: transparent
  Padding: 0 8px
  Layout: flex, align-center, gap 8px

  [▼] [● epic-color dot, 8px] [Epic Name] [count pill]
  — chevron: 12px, #6b7280, rotates on collapse
  — dot: 8px circle, epic color
  — name: 13px/500, #e5e7eb
  — count: 11px, #6b7280 in muted pill

  Collapsed: shows header only, hides card rows

Horizontal card rows (when expanded):
  Each column gets equal width section in the swimlane row
  Cards within each column section: same card component, stacked vertically
  
Left sidebar (sticky): epic label rotated 90° OR just the dot+name header above each row
```

---

### Filter Bar

```
Height: 44px
Background: #0a0a0a
Border-bottom: 1px solid #1f1f1f
Padding: 0 16px
Layout: flex, align-center, gap 8px
Position: sticky top-0, z-index 10
```

**Search input:**
```
Width: 220px
Background: #111111
Border: 1px solid #1f1f1f
Border-radius: 6px
Height: 30px
Padding: 0 10px 0 32px (icon left)
Font: 13px, #9ca3af
Placeholder: "Search tickets…" #374151
Focus: border-color #3b82f6, no outline
```

**Filter pill:**
```
Height: 28px
Background: #111111
Border: 1px solid #1f1f1f
Border-radius: 6px
Padding: 0 10px
Font: 12px, #9ca3af
Gap: 6px between icon and label

Active (filters applied):
  Background: #1e2d3d
  Border-color: #3b82f6
  Color: #60a5fa
  [count badge]: #3b82f6 bg, white text, 10px, pill

Dropdown:
  Background: #161616
  Border: 1px solid #1f1f1f
  Border-radius: 8px
  Padding: 8px 0
  Box-shadow: 0 8px 32px rgba(0,0,0,0.5)
  Each option: 13px, #9ca3af, 30px height, checkbox left, hover #1f1f1f
```

---

### Activity Feed (v2)

```
Width: 280px (same as current)
Background: #111111
Border-left: 1px solid #1f1f1f

Session group header:
  "── Session #4 · Jun 9 ──"
  Height: 32px, padding 0 16px
  Font: 11px, #6b7280
  Dashes: pseudo-element borders, #2a2a2a
  Cursor: pointer (collapse)

Entry row:
  Height: auto, min 28px
  Padding: 6px 16px
  Layout: flex, gap 10px

  Left: icon in 20px circle
    — circle bg: {event-color}18
    — icon: 10px, {event-color}

  Right:
    — main text: 12px, #9ca3af
    — ticket reference: monospace, #6b7280
    — time: 11px, #6b7280, pushed right
```

---

## Layout wireframe

```
┌─────────────────────────────────────────────────────────────────────┐
│  kanbos  ·  kanbos-mcp ▾    [ By Epic / Flat ]         [≡ Activity] │
│  ─────────────────────────────────────────────────────────────────  │
│  [🔍 Search tickets…]  [Epic ▾]  [Priority ▾]  [Type ▾]            │
│  ─────────────────────────────────────────────────────────────────  │
│                                                                      │
│  BACKLOG(4)  TO DO(2)  IN PROGRESS(3)  IN REVIEW(1)  QA(1)  DONE   │
│  ─────────────────────────────────────────────────────────────────  │
│  ▼ ● Auth System (8)                                                 │
│  ┌──────┐  ┌──────┐  ┌──────┐                                       │
│  │card  │  │card  │  │card  │                                       │
│  └──────┘  │card  │  └──────┘                                       │
│            └──────┘                                                  │
│                                                                      │
│  ▶ ● Backend API (5)   [collapsed]                                   │
│                                                                      │
│  ▼   No Epic (3)                                                     │
│  ┌──────┐  ┌──────┐                                                  │
│  │card  │  │card  │                                                  │
│  └──────┘  └──────┘                                                  │
│                                                                      │
└─────────────────────────────────────────────────────────────────────┘
                                              ┌────────────────────────┐
                                              │  KAN-042  ◆ feature  × │
                                              │  ─────────────────────  │
                                              │  OAuth2 refresh token  │
                                              │  rotation              │
                                              │                        │
                                              │  ── SUBTASKS ──────    │
                                              │  ████████░░  3/5      │
                                              │  ✓ Endpoint            │
                                              │  ✓ Tests               │
                                              │  ○ Docs                │
                                              │                        │
                                              │  ── WORK LOG ──────    │
                                              │  Session #4 · Jun 9   │
                                              │  ▶ Started work        │
                                              │  ✓ Wrote tests         │
                                              └────────────────────────┘
```

---

## Micro-interactions

**Card hover:** `background` transitions 100ms ease, `border-color` transitions 100ms ease. No scale transform (too playful for a work tool).

**Drag:** Card opacity 0.5, slight rotate(2deg), ghost shows destination column highlight (`background: #3b82f610`, `border: 1px dashed #3b82f640`).

**Detail panel open:** `translateX` 200ms ease-out. Board does NOT shift — panel overlays.

**Swimlane collapse:** `max-height` transition 200ms ease. Cards animate down, not hard-cut.

**Filter active:** Pill border + background transition 150ms.

**Progress bar:** Fill width transitions 300ms ease when value changes (WS update).

**"Live" indicator (Claude active):** Small pulsing green dot `•` next to the ticket Claude is currently working on. Dot pulses using `@keyframes pulse` at 2s interval. Removed when ticket moves to next column.

---

## Dependencies

No new dependencies required. All achievable with:
- Tailwind (already configured)
- `@dnd-kit/core` (already installed)
- Zustand (already installed)
- `react-markdown` — NEW (for description rendering in detail panel, ~12kb gzip)
