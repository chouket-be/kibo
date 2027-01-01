# Tiwi Visual Collection — Licensing & Redistribution Notice

This notice defines the three-tier redistribution boundary for Tiwi assets and
companion foundations. It keeps the open-source `chouket-be/tiwi` repository
100% buildable offline without private registry access while preserving Chouket
trademarks.

## 1. Public Foundations (`@chouket-be/tokens`)

- **License**: `Apache-2.0` (CSS tokens, variables, motion and documentation)
  and `SIL Open Font License 1.1` (`OFL-1.1`, bundled webfonts — retain `fonts/OFL.txt`).
- **Distribution**: Public anonymous install from `https://registry.chouket.be/`.

## 2. Tiwi Stylesheets, Icon Sprites & Pedagogical Illustrations (`Apache-2.0`)

The following files under `projects/tiwi/` (`@chouket-be/identity/tiwi/*`) are
cleared for public synchronization and redistribution inside `chouket-be/tiwi`
under **`Apache-2.0`**:

- **Stylesheets**: `lesson.css`, `carnet.css`, `pedagogy.css`, `motion.css`, `activities.css`, `activities-standalone.css`, `landing.css`
- **Iconography sprites**: `artwork/tiwi-glyphs-sprite.svg`, `artwork/tiwi-status-sprite.svg`, `artwork/tiwi-activities-sprite.svg`, `sprites-inline.html`, `sprites-inline.js`
- **Pedagogical illustrations**: `artwork/normal-distribution.svg`, `artwork/tangent-function.svg`, `artwork/queue-fifo.svg`, `artwork/network-topology.svg`, `artwork/cloud-architecture.svg`, `artwork/binary-search.svg`

## 3. Tiwi Brand Marks & Name (Reserved Chouket Trademark)

- **Files**: `artwork/t-pupitre.svg`, `artwork/t-pupitre-dark.svg`,
  `artwork/t-pupitre-ink.svg`, `artwork/t-pupitre-white.svg`,
  `artwork/t-pupitre-mono.svg`, `artwork/t-pupitre-small.svg`,
  `artwork/tiwi-bookmark.svg`, and the **Tiwi** product name.
- **Status**: **Reserved Chouket trademark** (not licensed under `Apache-2.0`).
- **Permission**: Authorized for bundling inside the official `chouket-be/tiwi`
  repository so it builds offline without private registry access. Modified
  third-party forks must replace the Tiwi name, T Pupitre mark and copper
  bookmark with their own branding.

## 4. Private Chouket Assets (Not Redistributable)

All other brands and collections in `@chouket-be/identity` (`chouket/`, `desk/`,
`atlas/`, `studio/`, `site/`) remain private (`UNLICENSED`) and must never be
copied into the public `tiwi` repository.
