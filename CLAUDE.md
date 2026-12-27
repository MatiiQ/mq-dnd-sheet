# D&D Character Sheet

Interactive D&D 2024 (Player's Handbook 2024) character sheet for iPad. It's a static React web app hosted on GitHub Pages and installed from Safari with "Add to Home Screen". It runs offline, and all character data stays on the device.

- Live: https://matiiq.github.io/mq-dnd-sheet/
- Repo: https://github.com/MatiiQ/mq-dnd-sheet (public, branch `main`)
- Design source: Claude Design canvas https://claude.ai/code/artifact/14f009f2-87d8-4f14-8590-3c89bac0558f (`project/Main.dc.html` = landscape sheet, `project/Portrait.dc.html` = portrait). The app reproduces its behaviour; read it with the Artifact tool, not WebFetch. Since the 2026-10-24 restyle the app's look (Tabletop tokens, Midnight & candlelight) no longer follows the canvas, which still documents behaviour.

## Layout

The git repo is `mq-dnd-sheet/`: the app sits at its root, and all npm commands run here. The project tree is in `../CLAUDE.md`; `README.md` is the user-facing overview and setup.

In this file and the README, `reference/` and `resources/` mean `../dnd-sheet-resources/reference/` and `../dnd-sheet-resources/resources/`; `docs/` means `../docs/` (in the private outer repo). `reference/` and `resources/` are copyrighted book material and must never be committed here, because this repo is public. `.gitignore` still lists them, in case one is copied into the repo. What `reference/` holds and how it is built: `../dnd-sheet-resources/CLAUDE.md`.

## Commands (from the repo root)

```sh
npm run dev      # Vite dev server on :5173, --host so the iPad can open it over Wi-Fi
npm test         # Vitest, every *.test.ts(x) (rules, catalog, storage, UI, scripts)
npm run build    # tsc --noEmit, tsc -p scripts (typechecks scripts/), then vite build into dist/
npm run preview  # serve dist/ with the service worker active
npm run icons    # regenerate public/icons/*.png (dependency-free PNG writer)
npm run srd      # rebuild src/data/srd/*.json and src/catalog/names.ts from the SRD 5.2.1 text (scripts/srd/README.md)
npm run pack     # build reference/build/phb-pack.json (PHB, Arcana Unleashed, DMG, Heroes of Faerûn, Bolo: HomeBrew, Tasha, AAG, MPMM and Xanathar data for the device) and the check phrases, from reference/
npm run audit-catalog  # rebuild the pack, then catalog against the SRD text, reference/ and the app's code; fails on a missing input, a discrepancy not in reference/audit-known.json, a known one whose note changed or that is gone, or a changed grant hash
npm run check-phb  # build, then fail if dist/ or a tracked file holds PHB description text (needs reference/ and npm run pack)
npm run hooks    # once per clone: install the pre-push hook: it checks that a push to main raises the version, then runs audit-catalog (when reference/ exists) and check-phb on every pushed commit
```

### Catalog audit

- `scripts/audit/`: `catalog-audit.test.ts` also runs in `npm test`, and is skipped without the built pack and `resources/srd/srd.txt`, so CI runs only its fixture tests (`checks.test.ts`).
- After `npm run srd` or `npm run pack`, run `npm run audit-catalog`, then read `reference/build/audit-report.txt`.
- `AUDIT_UPDATE=1 npm run audit-catalog` accepts the current findings and grant hashes: it prints keys added, removed and changed, backs up the old list to `audit-known.json.bak`, and puts new keys in `todo`.
- The known list `reference/audit-known.json` holds `accepted` (fine as they are), `todo` (real defects still to fix), each key with its note and a reason, and `grants` (a hash per entry). A green audit means nothing new, not a clean catalog: read `todo`.
- The list is in the private outer repo with the rest of `reference/` (it can quote PHB content), so it is not in the app repo or in CI.
- `class-no-spells`, `class-step-missing`, `class-feature-other-book`: a class that casts but no spell names, one without a step feature, and a later book's feature that every character of another book's class would get.
- `reprint|<src>:<kind>` lists the entries the build dropped, `reprint-similar|<src>:<kind>` the names that share a rare word with an earlier entry's. The second is a hint, not a proof: a renamed reprint among them needs a `REPRINT_OF` row.
- `dmg-srd-item`: each DMG magic item the build drops as an SRD reprint, compared field by field (rarity, attunement, base, `magic`, charges and their regain) with the SRD entry that is kept. The 258 reprints are known answers for the DMG parser: a difference is a parser bug or a real difference between the books.
- The README's "The catalog audit" and "How `npm run check-phb` works" sections describe both checks for the user.

### `scripts/`

| Path | Role |
|---|---|
| `srd/` | `npm run srd`: SRD 5.2.1 text → `src/data/srd/`, `src/catalog/names.ts` |
| `pack/` | `npm run pack`: `reference/` → `reference/build/phb-pack.json`. `reference.ts` holds `buildReference`, which the pack and the audit both use |
| `audit/` | the catalog audit above |
| `lib/` | helpers shared by `srd/` and `pack/` (overlays, text, writers) |
| `check-version.ts`, `check-phb.ts`, `hooks/pre-push` | the version check, the book-text leak check and the push hook |
| `sw-source.ts` | service worker source, written to `dist/sw.js` by `vite.config.ts` |
| `local/` | gitignored PHB-side tests that need `reference/`; they don't exist in CI or on a clone without it, so a green CI says nothing about them |

### Books in the pack

All books go into one pack. `SOURCES` in `src/catalog/schema.ts` is the one table of books, in order of precedence: the first book that has an entry wins, the SRD and the PHB before all others. Only the PHB may set `replace: true`, which beats the SRD entry. A row's `rules` is its edition: a 2014 book is hidden until the player turns it on (`Character.books`, `src/catalog/books.ts`), and stands below every 2024 book. A row with `off` (a homebrew book) is hidden by default too, and stands below the published 2024 books; the Books screen labels it "(homebrew)".

`scripts/pack/reference.ts`:
- `buildReference` parses the files (`parseReference`), adds the whole entries from `reference/authored/entries/`, then runs `dropReprints` and `bookBases`. The pack build and the audit both call it.
- `dropReprints` leaves out a later book's entry whose id the SRD or an earlier book has, with its features or traits. `REPRINT_OF` names the reprints that have another name (its id → the id that is kept); a row that matches nothing stops the build. A later book's entry that won gets `also`, the other later books that print it, and so does what belongs to it (a subclass's features, a species's traits): it stays on offer while any of them is shown.
- `bookBases` gives a later book's weapons and armor the fields of their SRD base.
- `PARSED` lists the books that have a parser. The audit's `parser-short` counts only these.
- `checkRefs` stops the build on an id that no book has in a class's `spellList`, a grant's `spell` or `casts`, or a background's `feat`.

Overlays are `reference/authored/*.json`. The file name says the book: `<src>-*.json`, or the PHB without a prefix. A file can't change another book's entry (`bookOverlays`).

Arcana Unleashed (AU): `scripts/pack/parse-au.ts` reads `reference/arcana-unleashed/`. The four Vestige domains are whole entries in `reference/authored/entries/au-vestige-domains.json` (ids `feature/warlock/vestige-patron/<domain>-domain`, so they gate on the Warlock level).

Astral Adventurer's Guide (AAG, 2014 rules): whole entries in `reference/authored/entries/aag-*.json` (backgrounds, species, spells, items); no parser.

Heroes of Faerûn (HoF, 2024 rules): one whole entry in `reference/authored/entries/hof-backgrounds.json` (Mulhorandi Tomb Raider); no parser.

Monsters of the Multiverse (MPMM, 2014 rules): 30 species with their traits as whole entries in `reference/authored/entries/mpmm-species.json`; no parser. Aasimar, Goliath and Orc are left out (the 2024 versions stay).

Dungeon Master's Guide (DMG, 2024 rules, on by default): `scripts/pack/parse-dmg.ts` reads the magic items in the five `reference/dmg/01-items-*.md`. The type line gives rarity, attunement and the base: an "Any …" phrase maps to the same `base`/`baseOf` the SRD overlay writes, a named weapon or armor to its id (`ALIAS` holds the names the book shortens, `Half Plate`), and a staff, rod or wand "wielded as a magic Quarterstaff or Mace" gets that base from its text. Charges come only from a "N charges" or "N doses" phrase (the first one is the count, later ones are costs) and a dawn regain; an unknown base phrase or a sentence that regains charges in a way the parser doesn't know stops the build. The build drops the 258 SRD reprints (nine renamed ones through `REPRINT_OF`), which the audit's `dmg-srd-item` checks; the four items Tasha also prints are the DMG's, with `also: 'tce'`. A `weapon` base may list ammunition in its `baseOf` (Adamantine Weapon): an ammunition pick is kept by id only, and `ammoType` reads a magic ammunition's type from its base. Grants and weights are in `reference/authored/dmg-items.json`.

Bolo: HomeBrew (bHB, homebrew, 2024 rules, off by default through `off` on its row): `scripts/pack/parse-bhb.ts` reads `reference/bolo-homebrew/01-witch.md`, `02-witch-covens.md`, `03-charms-and-curses.md`, `04-other-subclasses.md`, `05-spells.md`, `06-magic-items.md` and `07-origins.md`. The Witch (`parseBhbClassMd`): the traits, the 20-level table, the features and the spell list, which becomes the class's `spellList`; the build stops on a missing trait or column, a multiclass prerequisite other than 13 in the primary ability, and a level of the spell list whose count differs from its heading. Its Covens are parsed like the other subclasses, and the 56 Charms and Curses (`parseBhbHexesMd`) are options (`of: 'hex'`) with their Witch level as `prereq`. Subclasses: `## <Name> (<Class> subclass)`, then `### Level N: <Feature>`; the Artificer section is skipped, another unknown class stops the build, and a subclass takes the name of its first feature, its level 3 introduction (`subclass/barbarian/path-of-the-medium`). Spells, items and origins: `##` entries in the first two; in the third, `###` entries under `## Species`, `## Background` and `## Feat`, a species's `####` are its traits, any other deeper heading belongs to the entry above it, and Islander's Suggested Characteristics are left out. The homebrew has no pages: cite file and heading, `(bHB, 07-origins.md, Carcosian)`. `DERIVED` appends the app's readings of what the text leaves open as a last line "Derived: …", and `build.ts` stops on a row with no entry (`checkDerived`). `SHEET_NOTES` adds a line "On this sheet: …" to the subclass features the sheet handles in part, and `build.ts` stops on a note with no feature (`checkSheetNotes`). An unknown class in a spell's classes stops the build. Islander's feat and equipment and all grants are in `reference/authored/bhb-*.json` (the Witch's and the subclasses' in `bhb-classes.json`, the hexes' in `bhb-hexes.json`). The 7 spells the subclass tables name from books the project lacks are whole entries in `reference/authored/entries/bhb-other-spells.json`, with empty `classes` and a one-line description that names the book and says the rules text isn't in the app.

Tasha's Cauldron of Everything (TCE, 2014 rules): `scripts/pack/parse-tce.ts` reads `reference/tasha/01-feats.md`, `03-spells.md`, `04-magic-items.md` and the twelve `tasha/classes/*.md` other than `artificer.md`. In a class file a `##` is a subclass when its `###` headings have a level ("(3rd level)"); the optional class features and the Beast Master's companions have levels too, and `parseTceSubclassesMd` skips them by name. `parseTceOptionalMd` reads the optional class features named in `OPTIONAL` (ten, with `optional: true`); a name without a heading stops the build. `parseTceOptionsMd` reads the options named in `OPTIONS` (ten): three Battle Master maneuvers, the Pact of the Talisman and five invocations (`of: 'invocation'`), and the fighting style feat Superior Technique; a name without an option, an invocation without a row in the invocation table and an unknown prerequisite stop the build. The Rune Knight's runes are options (`of: 'rune'`), and `REPRINT_OF` has the four subclasses that the 2024 PHB renamed. `SHEET_NOTES` adds a line "On this sheet: …" to the features that the app handles differently from the book. The 2014 text stays as printed, and only `time`, `school`, `dtype` and `rarity` take the catalog's spelling, because code reads them (`econOf` files "1 action" under "other"). The Artificer isn't in the app: its feat, its item and its name in a spell's class list are left out. The paragraphs that the file prints once for many items (tattoo attunement and coverage, the wizard spellbooks, the sorcerer shards) are appended to the items that use them, and one that is missing or unused stops the build.

Xanathar's Guide to Everything (XGE, 2014 rules): `scripts/pack/parse-xge.ts` reads `reference/xanathar/07-spells.md` (only `###` after `## Spell Descriptions`; the one upgrade field is a cantrip's upgrade or a leveled spell's higher levels), `03-racial-feats.md`, the Common Magic Items table of `06-magic-items.md`, and the subclasses in `01-subclasses-a.md` and `-b.md` (`parseXgeSubclassesMd`: `#### Level N: <Feature>`, Domain and Oath Spells at the subclass's first level, `SHEET_NOTES` as Tasha's; an unused note stops `npm run pack`, which checks the notes in `build.ts` because they span both files), and the Eldritch Invocations table in `01-subclasses-b.md` (`parseXgeInvocationsMd`: a level or a pact becomes a `prereq` term, a spell term stays text in the description, anything else stops the build). Only what no earlier book prints is kept: the 16 reprinted spells, 45 reprinted common items and 5 reprinted subclasses drop (The Celestial through `REPRINT_OF` onto the Celestial Patron); AU's Arcane Archer and six AU spells get `also: 'xge'`, the DMG items `also` too. Racial feats map the printed race to a `species=` prerequisite (`RACE_PREREQ`; an unknown race stops the build); a `+1` bullet is an `abil` grant or a choice of one. Grants are in `reference/authored/xge-*.json`.

Every later book's text is under the same rule as PHB text: never in this repo or `dist/`. Parser fixtures use invented text.

A class needs three features that the level engine finds by id: ids ending in `-subclass`, `/ability-score-improvement` and `/epic-boon`. A subclass pick with a name of its own ("Coven") is therefore still named `<Class> Subclass`, and its description says the book's word.

Adding a book:
1. A `SOURCES` row with its `rules`, placed by precedence (2014 books last). A homebrew row gets `off: true`.
2. Its entries: a parser in `parseReference` (then add the book to `PARSED`), or whole entries in `reference/authored/entries/`.
3. A word in `OPTION_KINDS` for a new kind of pick.
4. Overlays in `reference/authored/<src>-*.json`.
5. `npm run pack`.
6. `npm run audit-catalog`: read `reprint` and `reprint-similar`, and add `REPRINT_OF` rows for renamed reprints.
7. `npm run audit-catalog` again, until only findings to accept are left.

Toolchain: Node 22+ (CI uses 22), React 19, Vite 8, TypeScript 7, Vitest 5. The app has no other runtime dependencies besides `@fontsource` (Fraunces and Figtree, latin subsets, bundled so they work offline).

## Deploy

Every push to `main` runs `.github/workflows/deploy.yml` (test → build → deploy-pages). Every push to `main` needs a higher version in `package.json`, committed (`npm version <x.y.z> --no-git-tag-version`), including docs-only and test-only pushes. The check runs only in the hook, so `git push --no-verify` skips it. Push only from the machine that holds `reference/`: the pre-push hook (`npm run hooks`) checks every pushed commit for PHB text, and on a clone without `reference/` it lets the push through unchecked. Pages source is "GitHub Actions". Vite uses `base: './'`, so the build works under any repo path. Installed Home Screen apps get the new version on their next online launch.

## App architecture (`src/`)

| File | Role |
|---|---|
| `types.ts`, `defaults.ts` | `Character` model; `sampleCharacter()` (Ilyra Moonbrook, Wood Elf Ranger 5), `blankCharacter()`, `SAVE_VERSION` |
| `logic.ts` | Pure rules (`Character → Character`) and every derived number with its grants. Owns `normalize()` (the single clamp, run by `update()` and at the end of `migrate()`), `removeRef` (the one removal path), `addGrants`, `maxOf` and the cast functions. A feature's Hit Point Dice go through `spendFeatureDie`/`regainFeatureDie`, never `spendHitDie`. A value reads the class level of what it belongs to, the Proficiency Bonus the total character level |
| `migrate.ts` | `migrate()`: a full, valid character from any save or backup. Version steps (`STEPS`) first, then one cleaner per entry list with its field tables (`SPELL_FIELDS`, `ITEM_FIELDS`, `ATTACK_FIELDS`, `FEATURE_FIELDS`, `CREATURE_FIELDS`) and `isEntry`. Never changes the object it reads. Imports `logic.ts`, never the reverse |
| `links.ts` | The `from` format (`'feature:<id>' \| 'item:<id>' \| 'spell:<id>' \| 'class:<row id>'`) and when a grant or entry counts (`inactiveReason`, `isActive`, `activeGrants`). `isEquipped` (`eq` and not inside a container) is the one test every rule reads. Imports types only |
| `hands.ts` | Weapons in hand. `setHands` is the only writer of `c.hands` (`normalize()` trims it); it ends Shillelagh-like effects when their weapon is let go. Imports types, `links.ts` and `slug` only |
| `inventory.ts` | Item sections and containers (`isContainer` = extradimensional, one level deep; `removeContainer` `'out'` vs `'remove'`). Imports types, `logic.ts` and `hands.ts`; only components and tests import it |
| `creatures.ts` | Companions and forms (`Character.creatures`). `assumeForm` is the only way a form turns on. `fixCreatures` runs in `normalize()` before `fixCastFx`. `logic.ts` calls only `fixCreatures`; `longRest` and `removeRef` handle cards inline (unlink, never delete) |
| `actions.ts` | The Actions tab, computed at render time, never stored (weapon/unarmed/spell/feature rows, masteries, `diceText` with a real minus). It also owns the changes to `Character.actionLabels` (the player's labels), the one stored thing in it |
| `levelup.ts` | The level engine: `levelPlan`, `applyLevel` (the class level rises only through `withLevel`), `undoLevel`, `levelScreens`/`levelStepReady`. Step keys are built from catalog ids and the class level only, so stored answers replay on a fresh sheet. A level and its undo never mark a grant as counted; `acBonusLine` warns in the Summary instead. No spell or option may be picked twice in a level (`takenSpells`, `hexTaken`). A grant is copied onto the sheet when its feature is added, so a Bard who had Magical Secrets before its `lists` grant existed keeps Bard-only steps until the feature is added again (accepted) |
| `respell.ts` | Replacing known spells on a level-up, pure. Which class or feature may replace what is catalog data, never a list of names here. Imports nothing from `levelup.ts` |
| `creator.ts` | The creator's answers (`CreatorAnswers`: catalog ids and step keys only, never a generated id), `replaySteps`/`replay` (what Create builds; never throws, what no longer fits goes in `dropped`), `creatorScreens` (readiness from the same rules as Next) and the draft. `setBooks` removes and names the answers that go with a hidden book, because the replay would skip them without a report |
| `originSearch.ts` | The creator's search for backgrounds and species, the level's feat search, and the ability filters: pure matching (`featAbilities` reads the three ways a feat writes an increase), and `withPicked`, which keeps a selected entry visible |
| `castText.ts` | The text of the message a cast shows, per kind of cast (`CastHow`), from the character after the cast |
| `layout.ts` | Layout mode (`auto`/`one`/`two`, `dnd-layout`) and the wide-screen query; `styles.css` keys two-column rules on `.sheet.wide` |
| `storage.ts` | `useCharacters()`: multi-character list, localStorage, JSON backup; `applyPatch()` (patch, then `normalize()`) behind `update()`. `savedIds()` reads only the index and key names, never a sheet, because the crash screen calls it |
| `sheet.ts` | `Sheet` context (`c`, `update`, `edit`, `form`, transient `focus`/`reveal`) and `useEntryForm()` (one add/edit form open at a time) |
| `App.tsx` | `App`: the store, the welcome screen, the creator and the draft prompt. `SheetApp`: page assembly and UI-only state (edit mode, menu, active section, level-up), scroll-spy |
| `components/` | One file per panel or screen. `LevelScreen` is shared by the level-up wizard and the creator, `WizardBar` is the bar of both, `Overlay` holds any full-screen layer or pop-up. `UndoLevelPrompt` holds its own `Overlay`, inside its check that the level it asked about can still be undone. `SpellTabs` is the one list of spells to choose from; give it a `key` per list. `nav.ts`: `jumpTo`, `revealOf` |
| `components/pickers/` | Catalog pickers, each an in-place panel opened as a `pick-*` form. `ChoiceFlow` asks an entry's choices, then hands `AddChoices` to `addFromCatalog`; it is controlled when `at` (a step's `choiceKey`) is given, which the creator and level-up screens use. The creator's `OriginChoice` is such a controlled flow |
| `components/tabs/` | `ActionsTab`, `SpellsTab`, `InventoryTab`, `FeaturesTab` (features waiting for a later level sit in a folded "Later levels" group), `NotesTab` |
| `components/ui.tsx` | Shared bits: icons, `RemoveButton` (tap twice to confirm), `ChoiceTile` (select button plus a sibling More button, both 44 px; `held` struck through, tapped out never in; `more` is text or `MoreSection[]`, opened over the full width of the grid), `Stepper` (the step circles only), `SectionMenu` (a section's Rename, Move and Remove: Inventory sections, Actions labels), `ListFilter` (search field, ability buttons and the no-match row above a list), `useCast`, form fields |
| `styles.css` | Colour tokens on `:root` (Tabletop tokens, Midnight & candlelight), layout utilities, component classes |
| `catalog/` | Rules catalog. `schema.ts`: entry types, the grant vocabulary (each field's meaning is in its comment), the id rule, `SOURCES`, `OPTION_KINDS`. `value.ts`: formulas and level tables. `merge.ts`/`load.ts`/`useCatalog.ts`: SRD + PHB pack. `copy.ts`: catalog entry → character (`addFromCatalog`, `poolOptions`, `prereqMet`). `flow.ts`: ChoiceFlow's answers. `books.ts`: hidden books change only what is offered. `repick.ts`: picks changed on the sheet. `pack.ts`/`pack-db.ts`: pack import, IndexedDB. `names.ts` is generated. What a level may replace (`replaces`, `replaceOn`, `swapOn`) is data on entries and choices, never on a grant: a sheet would store it, and an older app would drop the grant. Grant kinds that only catalog features set (`prepLimit`, `repick`, `soulCast`, `attune`, `casting`) are left out of the grant form |
| `data/srd/` | SRD 5.2.1 data built by `npm run srd` (CC-BY-4.0, see `SRD-ATTRIBUTION.md`); loaded as its own chunk |

Tests: `*.test.ts` sit next to the code (`logic.test.ts`, `logic.hp.test.ts`, `logic.spells.test.ts`, `logic.ac.test.ts`, `logic.grants.test.ts`, `hands.test.ts`, `actions.test.ts`, `inventory.test.ts`, `levelup.test.ts`, `migrate.test.ts`). Add one whenever rules behaviour changes, in the file of its topic. Shared helpers: `test-fixtures.ts` (items, `withClass`, the `make`/`sp`/`ac` shorthands, `noIds`) and `test-dom.ts` (happy-dom: `mount`, `tap`, `btn`, `label`, `type`, `later`, which moves the clock past the bar's double-tap wait). `fixtures/save-v<N>-*.json` are frozen saves: never regenerate or edit one.

Conventions:
- State changes go through `update(patch)` from `useSheet()`. A patch is a partial `Character` or a function of the current one. Put rule logic in `logic.ts`, not in components.
- Persisted data is the `Character` object. Transient UI state (open forms, armed buttons, menu) lives in React state and is never saved.
- Styling: CSS classes and tokens in `styles.css`. Inline `style` only for one-off or computed values. Icons are inline stroke SVGs, not emoji.
- Touch targets are at least 44 px. Use real `<button>`/`<a>`/`<input>` elements, with `aria-label` on icon-only buttons.
- Numbers show a real minus sign (`fmt()` → `−1`).
- A comment explains the code on its own. Never point to a plan, spec or task number: those files go away. Book page citations stay.

## Storage and offline

- localStorage keys: `dnd-index-v3` (`{active, list:[{id,name,info}]}`) and `dnd-sheet-v3:<id>` (one `Character` per key). `dnd-layout` (`auto`/`one`/`two`) is a per-device layout override, not part of a `Character` or the backup. `dnd-backup` (`YYYY-MM-DD`) is the local day of the last export of all characters, shown in the menu; per device, in no backup. `dnd-draft` (`{ v, step, answers, passed? }`, `DRAFT_VERSION` 1) holds the creator's one unfinished draft; not a `Character`, never in a backup; a draft that doesn't parse or has another `v` is dropped with a notice. `step` is a screen key (`'origin/background'`). `DRAFT_VERSION` stayed 1 for the string step, so an older offline copy discards a new draft as damaged (accepted).
- Existing saves are merged over `blankCharacter()`, so a missing or damaged field reads as blank. Real saves exist, and the app writes `migrate()`'s result back on launch, so anything it drops is gone.
- Adding a field: a new top-level key every save must have needs `blankCharacter()`, both samples, a type and a version step (the frozen v2 fixture lacks it and must load unchanged). A later key is optional instead: absent by default, copied by `migrate()`, cleaned by `normalize()`, read as `c.castFx ?? {}`; `castFx`, `creatures`, `books`, `soulCost` and `actionLabels` are not in `blankCharacter()` or the samples (an older offline copy drops them, accepted; without `books` the defaults apply). `fixActionLabels` keeps a row's label by its entry's id, never by the rows `actions.ts` computes: those come and go in play. A new optional field needs no version, but add it to its field table (`SPELL_FIELDS`, `ITEM_FIELDS`, `ATTACK_FIELDS`, `FEATURE_FIELDS`, `CREATURE_FIELDS`) so `migrate()` checks it (a bad value goes, never the entry), as `Feature.locked` and `Feature.pickId` (the state of a `repick`) and `Spell.noSlot` are; a field of the level history goes in `cleanLevel` (`LevelRecord.respells`, checked by `RESPELL_FIELDS`). A function that clears an optional top-level key returns it as `undefined`: `applyPatch` merges the patch over the character, so a key only left out keeps its old value; `normalize()` then removes it.
- `Sense.rangeV` is a Value (a level table) read on every render (`senseRange`); `range` keeps the value at adding time for an older copy. Typing another range in the sense form clears `rangeV`; `cleanSense` drops a bad one.
- Version bump: reshaping, renaming or removing a saved value, or taking a value out of a list `migrate()` checks (grant kinds and fields, `PROF_CATS`, defense kinds…), needs one. Adding a grant kind, a grant field or a list value doesn't: every existing save stays valid, and an older offline copy drops what it doesn't know. A bump means: bump `SAVE_VERSION` in `defaults.ts`, add `STEPS[old]` in `migrate.ts` (old save → new, before the repair), add a fixture of the new format in `src/fixtures/`, and keep every old fixture passing. A save without `v` is version 1. Save v2 (`SAVE_VERSION` 2, fixture `save-v2-multiclass.json`) replaced `ch.cls/sub/level/hdDie/prepMax` with `classes` (`ClassRow`; the first row is the starting class, the character level is their sum), `levels` (`LevelRecord` history, oldest first; `base` records cannot be undone; records that don't add up to the rows collapse to one base record with a notice), `conBase` (the CON modifier already inside `maxHp`/`origHp`), `hdUsed` per die size and the Pact pool (`pactMax`/`pactLvl`/`pactUsed`). Grants from a class row use `from: 'class:<row id>'`. Save v3 (fixture `save-v3-ammo-weight.json`) made the weight of catalog ammunition per piece, not per bundle.
- `load()` keeps the raw text of a save from an older version in `<key>:unreadable` before its first (one-way) upgrade, and does the same for a save with a `v` above `SAVE_VERSION` (a newer app's, opened by an older offline copy), with a notice.
- Entries that can be granted carry `from` (and `srcKind`/`srcName`, `when`, `minLvl`, `minSlot`, `needEq`/`needAtt`, `linked`); grants that aren't entries of a list live in `c.grants`.
- Two windows of the app share localStorage. A `storage` event makes `useCharacters` take over the other window's change (`afterOutsideChange`: the open sheet, its deletion, the list), and a store taken over that way is never written back.
- Backup file: `{app:'dnd-character-sheet', version:1, exportedAt, characters:[Character…], unreadable?:[{key,text}…]}`. A sheet key holding anything but a character opens blank with a notice, after its raw text is copied once to `dnd-sheet-v3:<id>:unreadable` (never listed as a character, kept when the character is deleted; a backup carries it, import ignores it). `initialStore()` lists every sheet key, so a damaged index loses no character. Launch: with no character of your own the welcome screen opens (`Store.c` null, `EMPTY_STORE`; `persistStore` then writes only the index with `active: ''`, and `update` does nothing); else an open example reopens, else the last character of your own. Import adds characters next to the existing ones (new ids). Export uses the share sheet on iPad, or a download elsewhere.
- Cast results: `castSpell`, `castFree`, `castFromItem`, `castRitual` return `null` when the rules refuse the cast and a patch (possibly `{}`) when it happened; `castFromScroll` returns `null` instead of `c`. `refundFree` is the free-cast give-back at 0. A caller that acts on success (the summon step) computes the cast from the render's `c` in the click handler and applies it as a plain patch (`useCast` in `ui.tsx`, which also shows the cast message), never inside an `update` function.
- An inline plugin in `vite.config.ts` writes `dist/sw.js` from `scripts/sw-source.ts` (tested in `sw-source.test.ts`). That service worker precaches every built file plus `public/` files (listed in `PUBLIC_FILES`). Pages load network-first, and an error page or a failed fetch falls back to the cached page; only a worker's install writes the offline copy, so it always matches its files. Hashed assets are served cache-first. Add new `public/` files to `PUBLIC_FILES`.

## Rules reference

When implementing or checking a rule, use `reference/` (start at `reference/README.md`) instead of memory.
- **Every new or changed piece of rules logic must be checked against the ruleset in `reference/` before it is committed.** This covers `logic.ts`, rule text shown in the UI (conditions, death saves, rest summaries) and any number the sheet derives (bonuses, DCs, speeds). Cite the page in a comment, as the existing code does (`// ... (PHB p.29)`), and add a test in the matching `logic*.test.ts`. If the app deliberately simplifies a rule, say so in the comment.
- Citations use book pages: `(PHB p.N)`, `(AU p.N)`. Page offsets for every book are in `../dnd-sheet-resources/CLAUDE.md`.
- `reference/source/phb2024-fulltext.txt` is the raw OCR text, with `===== PHB page N (pdf page M) =====` markers. Grep it for exact wording.
- Spell entries in `07-spells-*.md` use a fixed field layout, so they can be parsed into data later.
