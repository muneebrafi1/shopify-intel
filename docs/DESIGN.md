# Design system, v3: the shop window

A _vitrine_ is a shop window. The site is a street of them: real storefronts, shown large and
plain, each with a price ticket that says what it runs. This file is the rule book. The living
reference is **`/design-system`** (run `npm run dev`). If a component's header comment and this file
disagree, the component is right; fix this file. It replaces the v2 "product-grade SaaS" look.

## The idea in five rules

1. **The stores bring the colour.** The interface is white, black and neutral grey. Captures are
   shown edge to edge with a hairline ring, never shrunk inside a grey box, never blurred.
2. **One yellow, one job.** Ticket yellow (`--accent`) marks what a store runs: its theme, an app,
   a section. That is the swing tag, `ui/Tag.astro`, the one bold mark in the design. The same
   yellow may fill the single most important button on a page. Nothing else is yellow. Once, on the
   home page, the tag is as wide as the page (`home/PlanTag.astro`): that is the loudest the site gets.
3. **One typeface, two widths.** Titles are condensed, bold and tight, like a shop sign. All other
   text is normal width. There is no second face, no monospace label, no all-caps label.
4. **Say what it is for.** Every page opens with a sentence that tells a first-time visitor what
   they can do here. Every block has a heading that states its finding or its use, not its category.
5. **Flat and calm.** No card boxes around captures, no soft grey shadows, no gradients, no lift on
   hover, nothing that fades in on scroll. Lines and space do the grouping. Two black bands give the
   page its rhythm: the page inspector on the home page and the footer.

### Never

- Tracked capitals or tiny labels above headings (`eyebrow` only when it adds a fact).
- `A · B · C` strings. Use a comma, a sentence, separate elements, or a table.
- An arrow added to link or button text. Underline is the link signal.
- "New" pills above a headline, two-tone headlines, centred sections, numbered section labels.
- Icon-in-a-circle feature rows, stock art, fake browser buttons, invented numbers or quotes.
- Copy such as "unlock", "supercharge", "seamless", "powerful", "elevate", "discover".

## The brand

- **The mark** is two price tags hung crosswise, which make a V. Its shape is written down once, in
  `src/lib/brand-mark.ts`; the logo, the icons, the share cards and the downloads all read it there.
- `Logo.astro` is the only way to show it in the interface. The footer shows it once more, as wide as
  the page. `/brand` has the files, the colors and the rules for others.
- After a change of name or mark: `node scripts/build-og.mjs`, then `npm run ops:og-images -- --public`.

## Motion

Motion answers something the visitor did, and it is the motion of a tag on a string.

- **Swing** (`--ease-swing`, `--dur-swing`): a tag turns on its hole and settles. When a store is
  picked in the hero, when a section takes over in the inspector, when the plan's total changes, and
  when the pointer reaches the logo. Nothing swings by itself.
- **Glide**: a store card moves slowly down the page it shows while the pointer rests on it
  (`media/client/peek.ts`). In the inspector the page moves with the visitor's own scroll.
- **Everything else** is `--dur-fast` for color and `--dur-base` for things that open.
- Pages cross-fade in 160 ms and are fetched while the pointer rests on their link (speculation rules
  in `BaseLayout.astro`; links that count a click or filter a list are left out).
- With reduced motion nothing swings, glides or fades.

## Tokens (`src/styles/tokens.css`)

| Group    | Tokens                                                                                                                                                                                                                                                                                   |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Surfaces | `--bg` page, `--bg-subtle` quiet bands, `--surface` panels and menus, `--surface-2` inputs and quiet fills, `--surface-3` hover on surface-2                                                                                                                                             |
| Lines    | `--line` hairlines, `--line-strong` outlines of controls                                                                                                                                                                                                                                 |
| Ink      | `--ink` titles, `--ink-2` body, `--ink-3` captions (AA), `--ink-4` disabled and decorative only                                                                                                                                                                                          |
| Yellow   | `--accent` fill with `--accent-fg` on it, `--accent-hover`, `--accent-soft` a pale wash for a highlighted row. Never yellow text on white                                                                                                                                                |
| Focus    | `--focus` (blue): the only outline colour                                                                                                                                                                                                                                                |
| Type     | `--font-sans`; `--font-code` for code samples only; `--stretch-display: 75%` with `--weight-display: 700` for titles. Sizes `--text-display-xl/lg/md`, `--text-h2/h3/h4`, `--text-lead`, `--text-body` 16, `--text-ui` 15, `--text-sm` 14, `--text-xs` 13, `--text-2xs` 12 (the minimum) |
| Weights  | `--weight-regular` 400, `--weight-medium` 500, `--weight-strong` 600, `--weight-semibold` 650, `--weight-display` 700                                                                                                                                                                    |
| Space    | `--space-1` … `--space-32` on a 4px grid. `--section-y` between blocks of a page (56, 80 from 1024)                                                                                                                                                                                      |
| Layout   | `--page-max` 1360 (1560 from 1800): every page shares the header's edges. `--reading-max` 700, `--page-gutter` 16/24/32/40, `--header-h` 56/60                                                                                                                                           |
| Radius   | Different on purpose: tags 3, captures 6 (`--radius-well`), controls 7 (`--radius-control`), panels 10 (`--radius-card`). Pills only for switches and avatars                                                                                                                            |
| Shadow   | Only for things that float: `--shadow-md` menus, `--shadow-lg` dialogs                                                                                                                                                                                                                   |

Dark mode: black page, the same yellow. It applies through `data-theme="dark"` on `<html>` (set
before paint), `prefers-color-scheme` without JS, and any `data-theme="dark"` subtree. Capture
areas use `data-theme="light"` because store pages are light. Never style by theme in a component
if a token can express it. No raw hex values in components.

## Type classes (`src/styles/base.css`)

`.display-xl` home hero, `.display-lg` guides and About, `.display-md` page titles (PageHeader),
`.h2` block titles, `.h3`, `.h4`, `.lead` the sentence under a title, `.text-body`, `.prose` for
long text, `.link` for inline links, `.num` for figures in columns.

## Components

Import from `~/components/{ui,media,domain,site}/X.astro`. Every component takes `class`.

- **Tag**: `label`, `href`, `tone` yellow | ink | plain, `size` sm | md | lg. `Theme: Prestige`,
  `Reviews: Okendo`, a price on a theme. Not for status, counts or filters.
- **Button**: `variant` primary (black) | secondary (outline) | ghost | accent (yellow, once per
  page at most) | link; `size` sm 32 | md 40 | lg 48; `href`, `icon`, `external`, `label`. The label
  says what happens: "Check this store", not "Submit".
- **Chip** (filters, squared, 36px and 44px on phones), **Badge** (status), **Segmented** (2 to 3 way switch),
  **Tabs** (sub-views, 3px underline), **BrowseBar** (search, filters, sort, view on index pages).
- **PageHeader**: `title`, `description` (always pass it), `count`, slots `top` (breadcrumbs),
  `mark`, `meta`, `actions`. **SectionHeader**: `title`, `description`, `href` + `linkLabel`.
- **Shot** (a page capture; `ratio`, default 4/3 desktop, 9/16 mobile), **SectionCrop**,
  **FullPage** (the page viewer with section tags pinned on it).
- **StoreCard**, **ThemeCard**, **SectionCard**, **TeardownCard**: a capture and a caption on the
  plain page, no box around them.
- **Card**: a bordered panel, for forms, facts and tools only. **Facts**.
- **EmptyState**: says what happened and gives one way on. **SourceNote**: source and date.

## Layout

- One container (`.container` = `.container--wide`), `.container--narrow` for reading.
- Left-aligned. Page = PageHeader, then the thing people came for, then what helps them decide,
  then related pages. Reference tables and method notes go last.
- Grids: `.grid.grid--shots` 1/2/3, `.grid--sections` 1/2/3/4.
- Works at 360, 390, 768, 1024, 1440 and 1920 with no sideways scroll of the page. Wide tables
  scroll inside `.table-wrap`, or turn into rows of label and value below 640px. Touch targets are
  at least 44px on phones. Nothing important sits under the bottom bar (`--bnav-h`).

## Copy

- Plain English, sentence case, short. Address the reader as "you". Name things by what they do.
- Lead with the finding: "Klaviyo runs on 6 in 10 stores we scanned", then the table.
- State where a number comes from once per page, near the first use: how many stores we scanned and
  when. Our sample is hand-picked and not all of Shopify; say so where a share is shown as a trend.
- The page's own H1 and the brand never contain "Shopify" (trademark). Titles, descriptions, body
  text and H2s may.
- The brand comes from `SITE_NAME`; the legal entity from `LEGAL_ENTITY`.

## Checking a page

```bash
npm run screens -- --widths 390,768,1024,1440 /your/page      # light
npm run screens -- --theme dark --widths 390,1440 /your/page
```

Look at every picture. The command prints `OVERFLOW` when a page is wider than the screen.
`npm run test:e2e` covers one h1, no overflow, named controls and no console errors.
`npm run size` holds the budgets.
