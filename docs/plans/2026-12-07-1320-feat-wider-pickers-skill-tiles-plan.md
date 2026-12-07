---
title: Wider Pickers and Skill Tiles - Plan
type: feat
date: 2026-12-07
topic: wider-pickers-skill-tiles
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Wider Pickers and Skill Tiles - Plan

## Goal Capsule

- **Objective:** On a desktop screen, people choosing skills, genres and moods see a picker sized for the screen, with instrument icons large enough to read at a glance, while the pickers stay usable on a phone.
- **Means:** Widen the column on pages that hold a picker, turn skill choices into icon tiles, and enlarge genre and mood chips (Key Decisions; KTD1, KTD2, KTD6).
- **Product authority:** raburt3 chose the width, tile and chip options from a live mockup of the real app on 2026-12-07, and chose to include Contribute's "What did you add?" chooser during planning.
- **Execution profile:** Client-only CSS and markup change, shipped as one PR from a feature branch in a worktree. No server, API or data change.
- **Stop conditions:** Stop and ask if a test that pins visible text (`label.textContent`, `button.textContent`) would have to change, or if any page outside the ones R1, R6 and R9 name changes appearance (the Feed genre filter in particular).
- **Who finishes:** `ce-work` implements and verifies; raburt3 reviews and asks for the merge.
- **Open blockers:** None.

---

## Product Contract

The Product Contract below comes from the brainstorm. Planning changed it in two places, both confirmed by the user: R6 now includes Contribute's "What did you add?" chooser, with AE6 covering it, and R4 allows a compact tile size in the version card's needs editor.

### Summary

Pages with a skill, genre or mood picker get an 880px column instead of a 520 to 576px one. Skill choices become tiles with a 40px icon above the name, in an even grid. Genre and mood choices, which have no icons, stay rounded chips but larger.

### Problem Frame

On a wide display the pickers sit in a strip about 500px wide in the middle of the screen, so the pages read as phone layouts stretched onto a monitor. The skill chips use 14px text and roughly 20px icons, so the instrument icons are hard to tell apart. That matters most during sign-up and when starting a project, where the picker is the main thing on the page.

### Key Decisions

- **The whole column widens, not just the picker.** Text fields and file pickers on those pages widen with it, keeping one consistent edge. Governs R1. (session-settled: user-directed — chosen over keeping today's width, widening only the picker while text fields stay narrow, and a column that grows with the screen up to 1100px: picked after comparing all four in the mockup at 2560px)
- **Skills become tiles with the icon above the name.** Tiles give the icons room to be legible. Governs R4, R5, R6, R7. (session-settled: user-directed — chosen over keeping today's chips, medium chips with a 24px icon, and large chips with a 32px icon: picked from the mockup)
- **Genres and moods stay chips, at a larger size.** They have no icons, so tiles would be tall boxes holding one word. Governs R9. (session-settled: user-directed — chosen over tall tiles matching the skill tiles and short text-only tiles in the same grid: picked from the mockup)
- **Contribute's "What did you add?" chooser becomes tiles too.** It sits directly above the "Your version will need" picker, so pills above tiles would look like two different controls. Governs R6. (session-settled: user-directed — chosen over leaving it as pills: asked during planning, the user picked tiles)
- **The needs editor uses a compact tile.** Its card is 300px wide and its height sets the height of the version-tree pane, so full-size tiles would stretch the pane to about 3,000px. Governs R4. (session-settled: user-approved — chosen over full-size tiles in the card: proposed in the planning summary with the pane-height tradeoff, and the user confirmed)
- **Only the steps that hold a picker get the wider column.** Sign-in and the email and password step of sign-up keep their narrow form. Governs R1, R2.
- **One look everywhere a picker appears.** The skill tiles and the larger genre and mood chips apply on every surface that uses those pickers, including the project page's needs editor and Edit project form. Governs R6, R9.

### Requirements

**Page width**

- R1. The Skills page, the skills step of sign-up, every step of Start a project, and the Contribute form use a column up to 880px wide, the same width as the feed.
- R2. Sign-in and the account-details step of sign-up keep today's 520px column.
- R3. Below 880px of available width the column fills the space as it does today, and no page scrolls sideways at a 390px phone width.

**Skill tiles**

- R4. Each skill choice is a tile with its icon, about 40px, above the skill name, laid out in an even grid that fills each row; inside a version card's needs editor the tile and icon are smaller.
- R5. Each tile keeps a visible checkbox, a chosen tile is filled as chips are today, and keyboard focus stays visible, so a choice is never shown by colour alone.
- R6. Tiles appear wherever skills are picked: sign-up, the Skills page, Start a project, both pickers on Contribute ("What did you add?" and "Your version will need"), and the needs editor on a project's version cards; the number of tiles per row adapts to the space available.
- R7. Long skill names, such as "Other percussion", wrap between words inside the tile instead of overflowing it or breaking mid-word.
- R8. Choosing an "Other" skill still shows its description field, as it does today.

**Genre and mood chips**

- R9. Genre and mood choices are rounded chips with about 16px text and correspondingly larger padding, wrapping onto new lines, on both Start a project and Edit project.

### Acceptance Examples

- AE1. **Covers R1, R4.** **Given** a 2560px-wide window, **when** a signed-in user opens the Skills page, **then** the column is 880px wide and the skill tiles fill its rows evenly.
- AE2. **Covers R3, R6, R7.** **Given** a 390px phone width, **when** the user opens the sign-up skills step, **then** three tiles fit per row, no name breaks mid-word, and the page does not scroll sideways.
- AE3. **Covers R2.** **Given** a 2560px-wide window, **when** someone opens Sign in or the first sign-up step, **then** the form is the same 520px width as today.
- AE4. **Covers R5.** **Given** the Skills page, **when** the user ticks Bass with the keyboard, **then** the Bass tile is filled, its checkbox shows the tick, and the focus outline is visible.
- AE5. **Covers R6.** **Given** a project owner editing a version's needs on the project page, **when** the editor opens inside the version card, **then** the same tiles appear, with fewer per row than on the full-width pages.
- AE6. **Covers R5, R6.** **Given** the Contribute form, **when** the contributor presses Bass under "What did you add?", **then** the Bass tile fills and shows a tick in its corner, matching the tiles in "Your version will need" below it.

### Success Criteria

- At 2560px wide, the pickers no longer read as a phone-width strip, and each instrument icon is recognisable without zooming.
- At phone width the pickers stay usable without sideways scrolling, even though the skill list is longer to scroll than today.

### Scope Boundaries

- The small "needs" chips on feed cards and project pages, which display choices rather than pick them, are unchanged.
- The Feed's genre filter keeps its pills, although it uses the same chip markup as Contribute's chooser.
- No icons are added for genres or moods.
- The static mockup under `prototype/` is unchanged.
- Other pages keep their current widths; this is not a site-wide layout change.

### Dependencies / Assumptions

- On phones, tiles are taller than today's chips, so the skill list becomes roughly twice as long to scroll. This was accepted as the cost of legible icons.
- The mockup's numbers (880px column, 40px icon) hold. Its 112px minimum tile width gave two tiles per row on a phone, so KTD3 lowers it.

### Sources / Research

- Picker surfaces: `client/src/components/SkillPicker.tsx` is used by `client/src/auth/SignUpPage.tsx`, `client/src/skills/SkillsPage.tsx`, `client/src/projects/NewProjectPage.tsx`, `client/src/projects/ContributePage.tsx` and `client/src/projects/VersionNeedsEditor.tsx`. `client/src/components/TagPicker.tsx` (genres, moods) is used through `ProjectDetailsFields` on `NewProjectPage.tsx` and `client/src/projects/EditProjectForm.tsx`.
- Both pickers share the chip styles in `client/src/components/skillPicker.css` and the markup `fieldset.skill-picker > div.skill-choices > label.skill-choice > input + [SkillIcon] + text`, so an unscoped change reaches genres and moods.
- Contribute's chooser is `div.chips > button.chip[aria-pressed]` with a `SkillIcon` (`client/src/projects/ContributePage.tsx:475-491`), styled by `.chip` in `client/src/index.css:492-514`. The Feed genre filter uses the same markup (`client/src/feed/FeedPage.tsx:140-155`).
- Column widths: `.auth-page` 520px (`client/src/index.css:591`, used by Sign in, both sign-up steps and Skills), `.new-project` 36rem (`client/src/projects/newProjectPage.css:4`), `.contribute` 520px for every Contribute state (`client/src/projects/contributePage.css:7`); `--page: 880px` in `client/src/index.css`.
- Mockup (machine-local, best effort; not a blocker if missing, and this plan governs any disagreement): `C:\Users\User\AppData\Local\Temp\claude\8eeb967062a64003\e98c1602-5de1-48cb-b5cf-ad09189e70d7\scratchpad\ec-mock\client\src\mockVariants.css` holds the variant styles the user compared (width B, size 4, genre/mood iii).

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Variants are modifier classes in the component JSX, not structural `:has()` selectors.** SkillPicker always renders tiles and TagPicker always renders large chips (Key Decision "One look everywhere"), so each hard-codes its modifier and no prop is added. This matches the repo's convention (`.chip.need`, `.btn.primary`, `.contribute.sent`), where `:has()` is used only for state. The mockup's `:not(:has(.icon))` scoping is not carried over, because `SkillIcon` returns `null` for an unknown name.
- KTD2. **One tile class serves both kinds of skill tile.** A `.skill-tile` class goes on SkillPicker's `label.skill-choice` and on Contribute's `button.chip`, inside a `.tiles` grid container (`div.skill-choices.tiles`, `div.chips.tiles`). All tile rules live once in `client/src/components/skillPicker.css`. The filled state covers both `:has(input:checked)` and `[aria-pressed='true']`. The Feed's `.chips` has no `.tiles` class, so it is untouched.
- KTD3. **Grid: `repeat(auto-fill, minmax(100px, 1fr))` with an 8px gap.** At 390px the fieldset has exactly 316px (390 minus 32px of body padding and 42px of panel padding and border), so three 100px columns fit with no slack. At 880px the fieldset has about 838px, which gives seven columns of about 113px. `auto-fill` rather than `auto-fit` keeps a lone tile (the "Other" group) at normal width, so columns line up across groups.
- KTD4. **The checkbox sits in the tile's top-left corner.** The tile is `position: relative` and the checkbox is absolutely placed, so the icon and name stay centred and the tile stays short enough for three per row. Contribute tiles have an empty outlined box in the same corner, which shows a `check` icon when pressed (AE6). The mark is an `aria-hidden` `span.tile-mark` wrapping the check icon and holds no text, so `button.textContent` stays exact. `Icon` and `SkillIcon` both render `span.icon`, so tile icon rules (here and in KTD8) select only the skill icon as a direct child (`.skill-tile > .icon`), and the mark's icon is sized by its own `.tile-mark .icon` rule.
- KTD5. **Tile names wrap only between words.** The name is wrapped in a `span.skill-name` with `overflow-wrap: normal`, which overrides the body's `overflow-wrap: anywhere` (`client/src/index.css:87`). The span leaves `label.textContent` unchanged.
- KTD6. **Width modifiers on the page `<main>` elements.** `.auth-page.wide { max-width: var(--page) }` next to `.auth-page` in `client/src/index.css`, applied to the sign-up skills step (`SignUpPage.tsx:87`) and `SkillsPage.tsx:50`. `.new-project` becomes `var(--page)` for every step. Contribute adds a `.ct-wide` modifier to the form state's `<main>` only (`ContributePage.tsx:417`), so the sent, loading, not-found and error states stay at 520px. `.contribute.sent` uses `justify-items: start`, which would leave the confirmation hugging the left of an 880px box.
- KTD7. **Buttons in the wide auth form keep their natural width, side by side.** `.auth-page form` is a flex column that stretches its children, so on `.auth-page.wide` the action buttons sit in a left-aligned row ("Create account", then "Back"; "Save skills" alone), in DOM order. Sign in and the first sign-up step (email and password) are unchanged (R2).
- KTD8. **Compact tiles inside the version card's needs editor.** A context override in `client/src/projects/projectPage.css`, scoped to `.vc-needs-editor`: a minimum tile width of 80px, a 28px icon, a 0.8rem name, a lower minimum height and `hyphens: auto` (the page has `lang="en"`). The card's content is about 269px at 900px and above, so this gives three tiles per row. Full-size tiles would make the open editor about 2,700px tall, and the card's height sets the height of the tree pane (`VersionTree.tsx:81-87,102`). This resolves the brainstorm's deferred question and carries out the needs-editor Key Decision (R4).
- KTD9. **Tile selectors are at least two classes deep.** `.auth-page label` (`client/src/index.css:607`) is (0,1,1), and `.chip` and its pressed rule come from `index.css`, which loads before component CSS. Rules such as `.tiles > .skill-tile` (0,2,0) beat both on specificity or load order. Do not add tile rules with a single class.
- KTD10. **Disabled tiles and chips get a dimmed, inactive look.** No disabled style exists today, and large tiles make a live-looking locked control more obvious. Disabled tiles and genre/mood chips get reduced opacity, `cursor: not-allowed` and no hover border change. Busy states that disable them: Start a project's `fieldset disabled={busy}`, Contribute while sending, and the needs editor while saving.
- KTD11. **Tile and large-chip borders use `--control-line`.** `--line` is well under 3:1 against the surface in both themes, and a larger control makes the faint edge more noticeable. `--control-line` is the 3:1 border that inputs and `.btn` already use.
- KTD12. **One focus ring per tile.** The tile's outline comes from `:has(input:focus-visible)` (and `:focus-visible` on Contribute's button). Inside a tile the checkbox's own global focus outline is suppressed, so keyboard users see one ring, not two.

### Implementation Constraints

- Keep exact visible text. `client/src/components/SkillPicker.test.tsx:13,25,32` and `client/src/projects/ContributePage.test.tsx:136,148,159,704,753` assert `label.textContent`, `button.textContent` and an `aria-hidden` `.icon` inside each label. Add no visible glyphs or text to tiles.
- Keep DOM order. The grid must not reorder choices; reading order and Tab order follow the markup.
- `client/src/components/skillPicker.css` began as srinathvenkatesh25's skeleton (d3ad59c) and has since been reworked by raburt3. Extend it in place; don't reformat existing rules.

### Sequencing

U1 (widths) and U2 (tile foundation) come first and are independent. U3 and U4 build on U2's tile class. U5 is independent of the rest. One PR holds all five.

---

## Implementation Units

### U1. Wider columns on picker pages

- **Goal:** The picker pages use the 880px column and narrow pages stay narrow.
- **Requirements:** R1, R2, R3; KTD6, KTD7.
- **Dependencies:** None.
- **Files:** `client/src/index.css`, `client/src/auth/SignUpPage.tsx`, `client/src/skills/SkillsPage.tsx`, `client/src/projects/newProjectPage.css`, `client/src/projects/ContributePage.tsx`, `client/src/projects/contributePage.css`.
- **Approach:** Add `wide` to the `<main>` className on the sign-up skills step and the Skills page, with the `.auth-page.wide` rule and its button row in `index.css`. Set `.new-project` to `var(--page)`. Add `ct-wide` to the Contribute form's `<main>` and a `.contribute.ct-wide` width rule.
- **Test scenarios:** Existing sign-up, Skills, Start a project and Contribute tests pass unchanged. Add a test that the first sign-up step's (email and password) `<main>` lacks `wide` and step 2 has it, and that Contribute's sent state lacks `ct-wide`.
- **Verification:** In the browser at 2560px, the four picker pages measure 880px and Sign in and the first sign-up step (email and password) measure 520px (AE1, AE3). At 390px no page scrolls sideways.

### U2. Skill tiles in SkillPicker

- **Goal:** Every SkillPicker renders its choices as tiles.
- **Requirements:** R4, R5, R6, R7, R8; KTD1, KTD2, KTD3, KTD4, KTD5, KTD9, KTD10, KTD11, KTD12.
- **Dependencies:** None.
- **Files:** `client/src/components/SkillPicker.tsx`, `client/src/components/skillPicker.css`, `client/src/components/SkillPicker.test.tsx`.
- **Approach:** Add `tiles` to each group's `.skill-choices` and `skill-tile` to each `label.skill-choice`, and wrap the skill name in `span.skill-name`. In `skillPicker.css`, add the grid, tile, corner checkbox, 40px icon, name wrapping, filled state, focus, disabled and forced-colours rules. Leave the existing `.skill-choice` chip rules for TagPicker. The Other description field keeps its place after the group's grid.
- **Test scenarios:** Each skill's `label.textContent` equals its label and contains an `aria-hidden` `.icon`, as today. Each choice is a `.skill-tile` inside a `.tiles` container. A disabled SkillPicker disables every checkbox. Ticking Other instrument still shows its description field.
- **Verification:** AE2 and AE4 in the browser, in light and dark mode. "Tambourine", "percussion" and "Other percussion" wrap between words at 390px.

### U3. "What did you add?" tiles on Contribute

- **Goal:** Contribute's chooser looks and behaves like the tiles below it, and the Feed genre filter keeps its pills.
- **Requirements:** R5, R6; KTD2, KTD4, KTD10, KTD12.
- **Dependencies:** U2.
- **Files:** `client/src/projects/ContributePage.tsx`, `client/src/components/skillPicker.css`, `client/src/projects/ContributePage.test.tsx`.
- **Approach:** Add `tiles` to the chooser's `div.chips` and `skill-tile` to each `button.chip`. Put the `span.tile-mark` corner mark (KTD4) holding the `check` icon from `client/src/components/Icon.tsx` before the skill icon, and wrap the name in `span.skill-name`. Add the `[aria-pressed='true']` fill and the corner mark's pressed and unpressed looks to the shared tile rules.
- **Test scenarios:** Each chooser button's `textContent` is still exactly its skill label. Pressing a button sets `aria-pressed="true"` and the needs picker below updates as today. Buttons are disabled while sending. The Feed genre filter's buttons have no `skill-tile` class.
- **Verification:** AE6 in the browser. The Feed genre filter at 1280px looks as it does on `main`.

### U4. Compact tiles in the needs editor

- **Goal:** The version card's needs editor shows tiles without stretching the tree pane.
- **Requirements:** R4, R6, R7; KTD8.
- **Dependencies:** U2.
- **Files:** `client/src/projects/projectPage.css`.
- **Approach:** Add the `.vc-needs-editor` override for tile width, icon, name size, minimum height and hyphenation.
- **Test scenarios:** Test expectation: none. The change is CSS only and jsdom cannot measure layout; the needs-editor tests in `client/src/projects/ProjectPage.test.tsx` must still pass.
- **Verification:** At 900px and 1280px, the open editor shows three tiles per row inside the 300px card, the page scrolls to Save and Cancel, and no name breaks mid-word. At 899px, the editor runs full width under the tree (AE5).

### U5. Larger genre and mood chips

- **Goal:** Genre and mood chips are larger on Start a project and Edit project.
- **Requirements:** R9; KTD1, KTD9, KTD10, KTD11.
- **Dependencies:** None.
- **Files:** `client/src/components/TagPicker.tsx`, `client/src/components/skillPicker.css`, `client/src/components/TagPicker.test.tsx`.
- **Approach:** Add a `tag-chips` modifier to TagPicker's fieldset. Style its chips at 1rem text with padding of 10px 18px 10px 14px and a 10px gap, starting from the mockup's large-chip variant.
- **Test scenarios:** The TagPicker fieldset has `tag-chips`. The existing checkbox count, order, fifth-pick confirm and note tests pass unchanged.
- **Verification:** On Start a project's details step and in Edit project, genre and mood chips show about 16px text and wrap; a disabled form dims them.

---

## Verification Contract

| Gate | Command or check | Applies to | Done signal |
|---|---|---|---|
| Types | `npm run typecheck` | All units | Exit 0 |
| Lint | `npm run lint` | All units | Exit 0, no new warnings |
| Tests | `npm test` | All units | Server and client suites pass, including the new markup tests |
| Build | `npm run build` | All units | Exit 0 |
| Browser check | Run the app as `docs/solutions/developer-experience/review-pr-in-running-app-without-env-or-s3.md` describes, and drive it with the Playwright MCP | U1 to U5 | AE1 to AE6 hold at 390, 899, 900, 1280 and 2560px, in light and dark mode |
| Regression check | Same session | U1, U3 | Sign in, the first sign-up step (email and password), Contribute's sent state and the Feed genre filter look as they do on `main` |

Layout cannot be tested in jsdom, so the browser check is required. Before judging the 390px checks, confirm `document.documentElement.clientWidth` is 390 (headless, or with scrollbars hidden); a classic Windows scrollbar takes about 15px and drops the grid to two tiles per row. Save screenshots inside the project folder (`.playwright-mcp/`), which the Playwright MCP can write to, and delete them before committing.

---

## Definition of Done

- U1 to U5 are implemented and every gate in the Verification Contract passes.
- AE1 to AE6 were checked in the running app, and the PR description says which widths and themes were checked.
- No visible text changed in any picker, and no page outside R1, R6 and R9 changed appearance.
- Abandoned attempts, mockup code and screenshots are removed from the diff; nothing from the `ec-mock` worktree is copied in.
- `llm_logs_raburt3.csv` is updated only by the pre-commit hook.
