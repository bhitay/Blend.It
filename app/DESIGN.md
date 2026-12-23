# BlendIt design

Written with the `frontend-design` skill (`.claude/skills/frontend-design`, from Anthropic's public skills repository). Keep new screens in this direction.

**Subject:** a shared money picture for one Israeli family (two partners, on their phones). **Main job:** "where do we stand, and what needs our attention." Hebrew, right to left.

## Tokens (components/ui.tsx)

| Role | Light | Dark |
|---|---|---|
| Canvas | `#F2F4F3` mist | `#0F1312` |
| Surface | `#FFFFFF` | `#181D1C` |
| Ink | `#14181B` | `#E8ECEA` |
| Pine (money, actions, the net-worth panel) | `#12564A` | `#5FC4AC` / panel `#123F36` |
| Negative | `#C23B22` | `#F2836C` |

**Type:**
- **Rubik** (`display`) for screen titles, headings and every amount, with even-width digits.
- **Assistant** for all other text.
- Both are self-hosted in `public/fonts` (OFL).

## Principles

- **One bold element:** the net worth on a solid pine panel on Home. Everything else stays quiet: flat white surfaces on the mist canvas, no shadows, and borders only in dark mode.
- **Hierarchy through type, not boxes:** section headings are Rubik 18 in ink, not small grey labels.
- **Radii follow the hierarchy:** hero 22, cards 16, buttons 14, chips fully round.
- **Avoid the templated tells:**
  - no cream paper with a serif display (the previous look),
  - no middle-dot meta strings ("A · B": write "A, B"),
  - no ALL-CAPS labels,
  - no identical shadowed cards,
  - no gradients as decoration,
  - no sparkle icons for AI.
- **Amounts always go through `PrivateText`**, so hiding amounts hides all of them. The smoke test checks this on the insurance screen.

## Navigation

- **Bottom bar, five places:** בית, הון, [+], תזרים, ביטוחים.
  - הון: the things with a balance (pension, השתלמות, גמל, investments, property, mortgage).
  - תזרים: the money that moves each month. It doesn't change the net worth.
- **The "+"** (`components/AddSheet.tsx`) is the one way to add anything. It's a raised pine circle, a little bigger than the tabs.
  - The sheet asks whose first (the person adding, by default), then what: "זהה לבד" or a type, grouped as הון / תזרים / ביטוח.
  - A file is never saved before the confirm card's "yes".
- **The three-line menu** at the top right (`components/HeaderMenu.tsx`) holds the places you visit now and then: future plans, family members, reminders, settings.

