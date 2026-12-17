# ValeMind OS — Design System (2.0)

## Visual Direction
**Warm Studio Operate UI** — calm, crisp, high-signal light workspace inspired by precision productivity tools (Linear / Notion / Attio light mode). The interface recedes so projects, deadlines, and money read effortlessly at a glance.

## Color Tokens
- **Canvas Ground:** `#F7F7F5` (`--bg-canvas`)
- **Sidebar / Rail Surface:** `#F1F1ED` (`--bg-rail`)
- **Card / Sheet Surface:** `#FFFFFF` (`--bg-surface`)
- **Subtle Surface / Hover:** `#F3F3EF` (`--bg-subtle`)
- **Hairline Border:** `#E6E6E0` (`--border-subtle`), stronger `#D6D6CE` (`--border-strong`)
- **Primary Ink:** `#141413` (`--ink-primary`)
- **Secondary Ink:** `#575751` (`--ink-secondary`)
- **Muted Ink:** `#87877F` (`--ink-muted`)
- **Brand Accent (ValeMind Petrol Teal):** `#0F766E` (`--accent`), hover `#115E59`, soft tint `#ECFDF5` / `#F0FDFA`
- **Semantic States (reserved strictly for status/feedback):**
  - Success / Production: `#059669`
  - Warning / Attention: `#D97706`
  - Danger / Overdue: `#DC2626`
  - In Progress / Info: `#0284C7`

## Typography
- **Font Family:** `Inter` (`--font-inter`) across all UI text.
- **Scale:** Fixed rem scale (`22px` page heading, `15px` section title, `13–14px` primary rows, `12px` metadata).
- **Numbers:** Always apply `tabular-nums` to currencies, counters, percentages, and dates.
- **No kickers/eyebrows** above headings. Headings stand on their own.

## Surfaces & Interaction Rules
- No nested bordered cards inside cards; use subtle background shifts or hairline dividers instead.
- No one-sided colored accent stripes (`border-l-*`) on rounded cards.
- Prefer **inline actions** (1-click checkboxes, inline quick-add, inline status selects) and **slide-over drawers** over blocking modals.
- Consistent 150ms transitions for state changes; no decorative entrance choreography.
- Theme browser surfaces: text selection, focus rings, and subtle scrollbars.
