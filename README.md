# D&D Character Sheet

An interactive character sheet for **D&D 2024** (Player's Handbook 2024), built for the iPad and
other tablets. It is a static web app: you open it once in the browser, add it to the Home Screen, and from
then on it works offline like a native app. Everything is saved on the device. There is no account, no server and no tracking.

**Live:** https://matiiq.github.io/mq-dnd-sheet/

## How it works

The sheet is one page. A bar at the top shows the name, a few pills (HP, Hit Dice, Inspiration or any
resource, you pick them in Edit mode), and two buttons: **Rest · More** (menu) and **Edit**. Below it sit the
core blocks (Hit Points, Abilities, Senses, Defenses, Conditions, Resources) and five tabs: **Actions, Spells,
Inventory, Features & Traits, Notes**. On a wide screen the core sits on the left and the tabs on the right;
on a narrow one everything scrolls in one column. Menu › Layout forces 1 or 2 columns.

- **Play mode** (default) is for use at the table: tap to damage, heal, spend a slot, tick a resource. Nothing
  can be changed by accident.
- **Edit mode** (pencil) unlocks the setup: name, classes (one row per class, for a multiclass character), ability scores, proficiencies, max HP, speeds,
  spell slots, and the add, edit and remove buttons on every list. Tap **Done** to go back. Changes save as you
  type.
- **Everything derived shows its working.** Tap AC, Speed, an ability modifier or a spell DC to see the parts
  that make it up.
- **Sources and grants.** A feature, item or spell can *give* things: a bonus, a speed, a resistance, a sense,
  a resource, a spell, extra damage. The thing it gives shows a "Source" and a chip you can tap to jump to
  it. Unequip the item or remove the feature and what it gave goes too (the remove button lists what else
  will go before you confirm).
- **Destructive buttons ask twice.** Remove, Delete character, Long Rest and Clear need a second tap.
- **Rules data** comes from a built-in catalog. Pick from it (spells, items, features, feats, species,
  backgrounds), or type your own with **Custom**.

## Features

### Hit Points, Hit Dice and death saves
- Type an **Amount**, then tap **Damage**, **Heal** or **Set Temp**. Damage takes temporary HP first, applies
  massive damage and, when it hits 0, starts death saves. **Undo** shows for a few seconds after each.
- Damage while concentrating shows the Constitution save DC to roll.
- **Hit Dice** are counted per die size, so a multiclass character has a pool per die (a d10 pool and a d8
  pool). **Spend Hit Die** uses a die (pick the size when you have several) and tells you what to roll; type the
  total in Amount, then tap Heal. Undo gives back that die.
- At 0 HP the **death saves** appear (successes, failures, Stable and Dead notices).
- Edit mode: base max HP, and an optional "original max" so a reduced maximum shows how far it is from normal.
- HP per level from feats like Tough is added to the maximum; tap the max to see why.
- When your Constitution modifier changes, the maximum follows it: 1 HP per level for each point.

### Characters
- With no character of your own, the app opens on the **Characters** screen: your characters (name, class and levels,
  an HP bar), **+ New character** (**Step by step** or **Blank sheet**, which opens in edit mode), **Import backup**,
  **PHB data** (import or remove the book data), and the two examples. An example opens on launch only next to a character of your own. **Menu › Characters** shows it any
  time, with "Back to" the open sheet; the menu has no new-character button. Delete and duplicate stay in the menu.

### Creating a character
- **Menu › Characters › + New character › Step by step** opens the guided creator: one question per screen. The
  bar on top always stays on screen: a circle per stage (Class, Origin, Abilities, Equipment, Details, one stage per
  level, Summary; above starting level 3 the levels share one stage), **Back**, **Next**, **Close**, where you are, and
  why a button is disabled. Class tiles show the hit die, primary abilities, saves and a short description; a starting
  level from 1 to 20. Origin: background (with a search and an ability filter), its choices, species (with a search),
  two languages besides Common, the class skills. Abilities: Standard Array (filled with your class's suggestion), Point
  Buy (27 points) or rolled totals, then the background bonus (+2 and +1, or +1 to all three). Equipment: your class's
  and your background's packages (the Fighter has two, A and B). Then details, each level from 1 to the starting level (what it gives, its choices,
  multiclassing through "Change class"), the spell or skill of each hex that asks for one, and one summary with
  **Create character**.
- Your answers are saved as a draft after every change: reopening the app offers to continue or discard it. A draft left
  on the summary opens at the first question that still needs an answer.

### Levels and classes
- **Menu › Level up** (or tap the class line in the header) opens a full-screen wizard: pick which class gets the level
  (or add a class: the multiclass prerequisite is checked, with "Do it anyway"), then HP (the fixed value or your roll),
  the new features and their choices, a subclass, an Ability Score Improvement or feat, new cantrips and spells to
  prepare, and Weapon Mastery picks (only weapons you may choose, in Melee and Ranged groups, with what each mastery
  does). A summary shows every change before **Finish**. The same
  bar stays on top as in the creator, and **Close** asks before it discards a level-up with answers. Spell slots, the Pact Magic pool and
  your prepared count follow the class tables, unless you edited them by hand (the summary offers the table).
- **Replace spells** (optional) comes after the new cantrips and spells, when your class or a feature lets you swap one on a
  level: a row for the class's spell, one for its cantrip, and one per feature that gave you spells (Magic Initiate, Mystic
  Arcanum…). Open a row, choose what to **Replace**, then **With** what; **Keep all** clears it. A free cast that a feature
  gave moves to the new spell; one you added by hand goes with the old spell. The summary names every replacement.
- Spell lists have a tab per spell level and a search over all of them.
- The feat list has a search (name and description) and six ability buttons, which show the feats that can raise that
  ability. The creator's levels have them too.
- A Witch (the class from Bolo: HomeBrew) can replace one charm or curse on every level from 3 (optional). This is a house rule, and it needs the current
  book data imported.
- When a level adds an AC bonus and you have custom AC bonuses, the summary names them: the same bonus would count twice,
  so remove the custom one.
- A hex that holds a spell or a skill of its own (the Witch's Adept and Master hexes, Charm of the Ability) asks for it
  right after you pick the hex; **Choose later** leaves it open on the sheet.
- **Undo level** opens as a pop-up over the sheet and takes the last level back, listing what goes first. Replaced spells come
  back. A replaced hex comes back without its pick, and a hex's spell that is too high for your slots goes; the prompt
  says so. Levels set by hand (before the first level-up) are
  the baseline and can't be undone.
- Without the rules data (offline before it ever loaded), level-up still adds the HP and the class level; features are
  then added by hand.

### Armor Class, Initiative, Speed, Proficiency
- AC comes from armor and shield in Inventory, an unarmored formula (Edit), AC spells and your own
  custom bonuses. Armor you aren't trained in is flagged.
- Speed panel: walk, climb, swim, fly, burrow, with exhaustion, armor Strength requirements and conditions
  that set speed to 0 applied for you.

### Abilities and skills
- Six ability cards with modifier, saving throw and the skills under each (2024 layout). Tap the modifier for the
  breakdown.
- In Edit mode: set the original score, use **− / +** for temporary changes (with Reset), tap *Saving Throw*
  to toggle proficiency, and tap a skill to cycle Not proficient → Proficient → Expertise. Proficiency or
  expertise given by a feature shows "from <source>".
- Passive Perception, Investigation and Insight sit in **Senses**, where you can add senses such as Darkvision.

### Defenses and conditions
- **Defenses:** resistances, vulnerabilities, immunities (damage or conditions) and advantage on saves,
  picked from lists. Advantage on saves also takes free text.
- **Conditions:** tap a condition to switch it on and read its rule. Exhaustion goes 0 to 6 and applies its
  penalties.

### Resources and rests
- Counters with a maximum (a number, or a formula such as `pb` or `wis>=1`) that refill on a **Short Rest**,
  **Long Rest**, **Dawn**, or by hand, with optional partial regains such as "1d6+1 at dawn".
- Inspiration is a separate counter.
- **Rest · More › Short Rest / Long Rest / Dawn** apply the 2024 rules in one tap (a rest needs at least 1 HP).
  - *Short Rest* refills what recharges on one and the Pact Magic slots. Then you spend Hit Dice yourself:
    **Spend Hit Die** tells you what to roll.
  - *Long Rest* sets HP to max, clears temp HP, restores all spell slots and Hit Dice, resets death saves, lowers
    exhaustion by 1, restores a reduced HP maximum or ability scores, refills long-rest resources, and ends
    concentration and spell effects such as Mage Armor.
  - *Dawn* refills what recharges at dawn (many magic items).
  - If a counter regains a die roll, the app asks for the roll first. A notice at the top of Hit Points lists
    what changed.

### Actions tab
- Filters: All, Action, Bonus, Reaction, and under them your own labels. A label and a timing work together.
- **Your labels:** in Edit mode, give a weapon, spell, feature action or typed action a label. Each label is a
  section before Other, and its options button renames, moves or removes it. Removing a label deletes no action.
- **Weapon attacks:** only the weapons you hold are listed. Mark a weapon **In hand**, or **1 hand / 2 hands**
  for Versatile ones. The two-hand rules and Shield are handled, and weapons are put away when you pick up
  others. Each row shows the to-hit and damage, expands to show where each number comes from, and covers
  thrown and ranged uses, ammunition, critical range, Dueling, Nick (the extra light attack), and attacks per
  action. With ammunition chosen, its row shows how much is left, with − and + buttons: the same number as on
  the Inventory tab. **Unarmed Strike** is always there, with the Grapple and Shove DC.
- **Weapon Mastery:** choose your mastery weapons (the limit comes from your features).
- **Spells** that deal damage, force saves or heal appear with their numbers and cast buttons, and cantrips
  scale with level.
- **Other** lists feature actions, with their uses.
- **+ Add attack** and **+ Add extra damage** (such as Sneak Attack) for anything the catalog doesn't know.

### Spells tab
- Spellcasting ability, save DC, spell attack and prepared count (tap DC or attack for the breakdown). A
  multiclass caster has one prepared count per casting class ("Ranger 3/5 · Sorcerer 4/6"); Edit mode sets each
  class's maximum and spellcasting ability.
- **Spell slots:** tap a circle to mark one used. Edit mode sets the maximums. **Pact slots** (Warlock) are their
  own pool, at one slot level, refilled by a Short Rest; either kind of slot casts any of your spells.
- **At will** casts a spell that a feature lets you cast without a slot (a Warlock's Armor of Shadows). A character
  who got the feature in a version before 1.1.0 doesn't have this button, nor the Thief's fourth attunement slot from
  Use Magic Device: remove the feature and add it again.
- After every cast a short message says what it used and what is left.
- A spell that a feature lets you cast only with the feature's own uses (Charm of Camouflage's Disguise Self) has its own
  row with only the **Free** button. It doesn't count as known, so you can still learn the same spell.
- **+ Add spell** searches the catalog by list and level or by name; **Custom spell** is the hand form.
- **Prepared spells:** turn on *Track prepared spells*, tap **P** to prepare. Always-prepared spells don't
  count towards the limit. Show all or prepared only, and sort the list.
- On a spell: **Cast** (spends a slot), **Upcast** (a higher one), and a **concentration** toggle that shows in
  the top bar. Spells that raise AC have a switch to turn them on.

### Inventory tab
- Items in **sections** you name and order, plus the default "Other items". Tap an item for **Move up** and
  **Move down** inside its section.
- Each item: **Equipped / Carried**, quantity or charges, and an *Add grant* form for magic effects.
- Containers: tick *Extradimensional* for a Bag of Holding or similar. Use **Move to** to put items in. What is
  inside doesn't count toward your load.
- **Attunement:** three slots for equipped items, four with the Thief's Use Magic Device.
- **Coins** with weight, and **Carried** against your carrying capacity, drag, lift and push limits (from
  Strength and size).
- **+ Add item** searches the catalog, and asks for the base, bonus or charges where a magic item needs it.

### Features & Traits tab
- Class and subclass features, feats, species and background traits. **+ Add feature or trait** walks you
  through the choices (such as a Fighting Style), and asks which of the numbers on your sheet already include it.
- Each entry can *give* things (the grant kinds cover senses, resources, defenses, spells, AC, speed, ability
  scores, proficiencies, bonuses, extra damage, actions and more).
- Proficiencies (armor, weapons, tools, languages and so on) are listed and added here.
- A hex's own spell or skill is on its row: **Choose** or **Change** opens a pop-up, a tap selects and **Confirm** applies.
  An Adept or Master spell then stays until your next Long Rest.
- Charm of Camouflage gives Disguise Self since version 1.3.0. On a character who already has the charm, import the new book
  data first, then remove the charm and add it again. A hex you add by hand fills a free pick of Charms and Curses.

### Notes
Appearance, Personality, Backstory and Session notes.

### Characters and backup (Rest · More menu)
- Several characters; **Characters › + New character** gives the guided creator or a blank sheet, and the two examples
  (Ilyra, Ranger 5, and Seren, Druid 12) open from the Characters screen. **Duplicate** and **Delete** are in the menu.
- **Backup:** *Export this*, *Export all* (a JSON file, shared to Files or iCloud Drive from the iPad, downloaded elsewhere) and
  *Import* (adds the characters next to your own; it never overwrites). The menu shows when all characters were last exported
  from this device.
- **Books for <name>:** which rules books the character is offered, once the book data has a book after the PHB. The SRD, the
  PHB and other 2024 books are on; books with 2014 rules and homebrew are off until you tick them. Hiding a book changes nothing that is
  already on the sheet. The creator's Class screen has the same group.
- If the device refuses to store a change, a red banner at the top tells you to export a backup.

### Offline
The app caches itself the first time you open it, then works with no connection. Open it online now and then
and it picks up new versions.

## Install on iPad

1. Open https://matiiq.github.io/mq-dnd-sheet/ in Safari.
2. Share › **Add to Home Screen** (keep "Open as Web App" on).
3. Launch it from the Home Screen icon. It updates itself on the next online launch.

Data lives only in that Home Screen app. Deleting the icon deletes the characters, so use
Menu › Backup › **Export all** now and then (it saves a JSON file to Files or iCloud Drive).

Use the Home Screen app, not a Safari tab: Safari may delete a website's saved data after 7 days without a
visit, and a tab and the Home Screen app keep separate data.

## Install on an Android tablet or a computer

1. Open https://matiiq.github.io/mq-dnd-sheet/ in Chrome or Edge.
2. Android: browser menu › **Add to Home screen** › Install. Computer: the install icon in the address bar,
   or browser menu › **Install**.
3. Launch it from the icon. It updates itself on the next online launch.

Here the installed app and the browser tabs of that site share the same data, and removing the icon keeps it;
clearing the browser's site data deletes it. Export a backup now and then (Menu › Backup › **Export all**
downloads a JSON file). Firefox on Android installs it the same way; Firefox on a computer can't install it,
but the sheet works in a tab, offline too.

On a wide screen (from about 1060 × 700 points) the sheet shows two columns; Menu › Layout changes that.

## Development

Needs Node 22.18 or newer (the scripts run `.ts` files directly). Run every command from the repo root.

```sh
npm install
npm run dev
```

### Commands

| Command | What it does |
|---|---|
| `npm install` | Installs the dependencies. |
| `npm run dev` | Starts the Vite dev server on port 5173, reachable from the iPad at `http://<your-computer's-IP>:5173` on the same Wi-Fi. No service worker, so changes show on reload. |
| `npm test` | Runs Vitest once: the rules logic (`logic*.test.ts`, `hands.test.ts`, `actions.test.ts`, `inventory.test.ts`), the catalog, the data parsers, the service worker and the component tests. Add a test whenever rules behaviour changes. |
| `npm run build` | Type-checks the app (`tsc --noEmit`) and the scripts (`tsc -p scripts`), then builds the production app into `dist/`, including the service worker `dist/sw.js`. |
| `npm run preview` | Serves `dist/` with the service worker active, to test the offline behaviour and installing as a Home Screen app. Run `npm run build` first. |
| `npm run icons` | Redraws the app icons into `public/icons/*.png` (a gold d20 on a dark ground). A new file in `public/` must also be added to `PUBLIC_FILES` in `vite.config.ts`, or the service worker won't cache it. |
| `npm run srd` | Rebuilds the SRD rules data (`src/data/srd/*.json`) and `src/catalog/names.ts` from the SRD 5.2.1 text. Needs the SRD PDF, see [scripts/srd/README.md](scripts/srd/README.md). |
| `npm run pack` | Builds the private PHB data pack from `reference/`. See below. |
| `npm run audit-catalog` | Rebuilds the PHB pack, then checks the catalog against the SRD text, `reference/` and the app's code. Needs `reference/` and `resources/srd/srd.txt`, and fails without them. |
| `npm run check-phb` | Builds the app, then fails if `dist/` or any tracked file contains Player's Handbook text. See below. |
| `npm run hooks` | Once per clone: points git at `scripts/hooks/`, so the pre-push hook runs the version check (see Deploy), `audit-catalog` (when `reference/` exists) and `check-phb` before every push. |

Stack: React 19, Vite 8, TypeScript 7, Vitest 5. The only other runtime dependency is `@fontsource`
(Fraunces and Figtree, bundled so they work offline).

### How the code is organised

- `src/logic.ts` and its neighbours (`hands.ts`, `inventory.ts`, `actions.ts`, `links.ts`, `migrate.ts`) are
  the rules: pure functions from a character to a character. Components call them through `update()`.
- `src/components/` is the UI: the top bar, the core blocks, the tabs and the catalog pickers.
- `src/catalog/` is the rules catalog (spells, items, features and so on) and how an entry becomes part of
  a character.
- Characters are saved in `localStorage`; a service worker (`dist/sw.js`, generated at build time) caches the app
  for offline use.
- `CLAUDE.md` has the full architecture, the storage format and the conventions.

## Deploy

`.github/workflows/deploy.yml` runs the tests, builds, and publishes to GitHub Pages on every push to `main`.
One-time setup: in the GitHub repo, Settings › Pages › Source: **GitHub Actions**.

Every push to `main` needs a higher version in `package.json`, including docs-only and test-only pushes. Run
`npm version <x.y.z> --no-git-tag-version`, then commit `package.json` and `package-lock.json`. The menu's About
section shows this version. The check runs only in the pre-push hook, so `git push --no-verify` skips it.

## Rules data and the Player's Handbook

The app has two sources of rules data (spells, items, feats, species, class features and so on).

**SRD 5.2.1: built in and public.** `src/data/srd/` holds data from the System Reference Document 5.2.1
(CC-BY-4.0), made by `npm run srd`. It ships in the app, loads as its own chunk the first time a picker opens, and
is what everyone gets. See [SRD-ATTRIBUTION.md](SRD-ATTRIBUTION.md) and `scripts/srd/README.md`.

**Player's Handbook 2024: private and optional.** The Handbook is copyrighted, so its text must never reach this
public repo. `reference/` (a condensed, page-cited copy of the book used to check the rules) and `resources/`
(the PDF) live outside the repo, in the sibling folder `../dnd-sheet-resources/` (and are in `.gitignore` too, in case one
is ever copied in). Every `reference/` and `resources/` path in this README means that folder. The PHB data lives only on the device, as follows:

1. `npm run pack` reads `reference/` (spells, feats, origins, equipment, the twelve classes, and the hand-written
   overlays in `reference/authored/` that add grants and choices the parser can't read). It checks every entry
   and writes two files into `reference/build/`:
   - `phb-pack.json`: the PHB entries the SRD doesn't have, plus those that replace an SRD entry. It prints how many
     entries of each kind were parsed, dropped (already in the SRD) and written.
   - `check-phrases.json`: short phrases (8 words) taken from the start and middle of every PHB description, used
     by the check below.
2. Get `phb-pack.json` onto the iPad (AirDrop or Files) and import it **inside the installed Home Screen app**:
   **PHB data** › *Import PHB data*, on the Characters screen (where the app opens with no character of your own)
   or in the menu. Safari tabs and the Home Screen app keep separate storage,
   so importing in a tab does nothing for the installed app. The file is checked before it is stored; a bad
   file leaves the current data alone.
3. The data is kept in the device's IndexedDB, never in the repo and never in the deployed app. **Remove** in the
   same place takes it out. Without it the pickers show SRD entries only.

**Arcana Unleashed: private and optional, in the same pack.** `npm run pack` also reads
`reference/arcana-unleashed/` (8 subclasses, 10 backgrounds, 29 feats, 33 spells, 66 magic items, with overlays in
`reference/authored/au-*.json`) into the same `phb-pack.json`, so one import brings both. AU entries show an **AU** tag
in the pickers and tiles. Its text is kept out of the repo by the same check phrases. When a later book reprints an
entry that the SRD or an earlier book has, the build prints it and leaves it out.

**Dungeon Master's Guide: private and optional, in the same pack.** `npm run pack` also reads the magic items of
`reference/dmg/` (92 items that the SRD doesn't have, with overlays in `reference/authored/dmg-items.json`). It is a
2024-rules book, so its items are offered without turning anything on; they show a **DMG** tag, and a player can hide the
book in a character's Books group. Load the new app version before you import this pack: an older version refuses it as
an unknown book. What the sheet doesn't do:

- Rod of the Pact Keeper's bonus counts for every spell, not only Warlock spells.
- The spell stored in Enspelled Armor, Staff or Weapon is text: its save DC and attack bonus depend on the spell's level.
- Cube of Summoning lists its six spells; roll the d6 and cast the one it names.
- Rival Coin's and Keoghtom's Ointment's actions don't spend the charge or dose: tap the item's counter down by hand.
- Potion of Fire Breath's three exhalations aren't counted.
- Artifacts, sentient items and curses are text, apart from their weapon base, bonus and charges.

**Xanathar's Guide to Everything: private and optional, in the same pack.** `npm run pack` also reads the spells, racial
feats, common magic items, subclasses and invocations of `reference/xanathar/` (79 spells, 15 racial feats, 3 common items, 26 subclasses and 12 invocations, all that the SRD and
the other books don't have, with overlays in `reference/authored/xge-*.json`). It is a 2014-rules book, so its entries are
off until the player ticks the book in a character's Books group; they show an **XGE** tag. A racial feat asks for the 2024
species that stands in for its race: Half-elf has no species, Half-orc is the Orc, and the kin of an Elf, Gnome or Dwarf
count as it. What the sheet doesn't do:

- The wands' actions don't spend a charge: tick it on the wand.
- Features that spend ki points use the 2024 Focus Points, and sorcery points the Sorcery Points. Storm Aura is switched on by
  hand while you rage, the Hexblade's weapon is changed by hand after a Long Rest, and Improved Pact Weapon's +1 is switched on by hand.
- Spells that summon a creature give a companion card whose stats you type; the Monster Manual stat blocks aren't in the app.

**Tasha's Cauldron of Everything: private and optional, in the same pack.** `npm run pack` also reads the feats, spells,
magic items, subclasses, optional class features and options of `reference/tasha/` (5 feats, 12 spells, 42 magic items, 18 subclasses
with 99 features and the Rune Knight's 6 runes, 10 optional class features, 3 maneuvers and 6 invocations, all that the SRD, the PHB and the DMG don't have, with overlays in `reference/authored/tce-*.json`). It is a 2014-rules book, so its entries are off until the player ticks the book in a
character's Books group; they show a **TCE** tag. The Artificer is left out. The pack with all books is about 1.5 MB.
To take an optional class feature, turn the book on, then open Add a feature or trait on the Features tab and pick Class: they
are marked "Optional". Neither the creator nor a level-up offers them. Load the new app version before you import this pack: an
older version doesn't know the mark and would add these features at a level-up. What the sheet doesn't do:

- Tasha adds Searing Smite to the Ranger's spell list; the app doesn't.
- Booming Blade's and Green-Flame Blade's extra weapon damage, and the damage Green-Flame Blade deals to a second target, are
  added by hand.
- Only Absorbing Tattoo, Barrier Tattoo (Uncommon), Devotee's Censer and Moon Sickle change numbers on the sheet. The other
  items have their text, and some a charge counter. For a Rare or Very Rare Barrier Tattoo, set the AC by hand.
- Tasha's Otherworldly Guise gives the sheet its AC bonus and flying speed only. Its immunities, its use of the
  spellcasting ability for weapon attacks and its second attack are text. Spirit Shroud gives its extra damage only; its
  speed reduction and its block on healing are text.
- Moon Sickle's spell bonus counts only while the sickle is in hand, and for every spell, not only Druid and Ranger ones.
- Eldritch Adept doesn't mark the invocations with a prerequisite, which only a Warlock can take. Swaps that a feat allows
  are made by hand.
- A subclass keeps the book's 2014 text and levels. Picked at class level 3, it brings its level 1 and 2 features at once.
- The Fathomless's and the Genie's spells are always prepared, which is stronger than printed: the book only adds them to the
  Warlock's list. Wish is added by hand.
- Order and Twilight Domain's Divine Strike and Peace Domain's Potent Spellcasting are text only, because the 2024 Cleric's
  Blessed Strikes covers them.
- Way of the Astral Self spends Focus Points (the book says ki points), 1 for each tap. Awakened Astral Self costs 5 in all,
  counting the 1 each that switching on Arms and Visage takes; the rest is lowered by hand. The arms' damage type reads
  Bludgeoning; it is Force. Strength checks and saves keep using STR while the arms are out; the book uses WIS. Body of the
  Astral Self has its own switch: turn it on while the arms and visage are out, for its extra damage.
- Grasping Tentacles' Temporary HP (your Warlock level, on each cast of Evard's Black Tentacles) are added by hand.
- A known rune counts as carried. Fire Rune's doubled tool proficiency is text.
- The three maneuvers are text, as the PHB's are. The Maneuver row spends the die.
- Superior Technique has its own d6 and its own row, next to a Battle Master's dice. The book gives it to Fighters only; the
  app offers it to every class with a Fighting Style, and through the feat Fighting Initiate.
- Pact of the Talisman is an invocation from Warlock level 3, so it takes one of the invocations you know. In the 2014 book
  it is a Pact Boon, which costs none.
- Far Scribe's and Undying Servitude's spells are always prepared. Cast Far Scribe's Sending without lowering a slot; the
  names on the page are kept by hand.
- Bestial Soul's benefit and Whispers of the Dead's proficiency are changed by hand after a rest. Soul trinkets and Performance
  of Creation's use are counted by hand. A Long Rest switches off Tokens of the Departed's effect: switch it on again while you
  still carry a trinket.
- Bladesong's bonus to Concentration saves is text.
- Training in War and Song lists every weapon, ranged and two-handed ones too: pick a one-handed melee weapon.
- Form of the Beast's rows show no attack bonus, and Rage Damage is added by hand.
- Harness Divine Power has two counters. Its row spends Channel Divinity; lower its own counter and give back the spell slot by
  hand.
- Quickened Healing costs 2 Focus Points, of which the row takes 1. It rolls the 2024 Martial Arts die, which is larger than the
  book's. The points of Focused Aim and the Sorcery Point of Magical Guidance are lowered by hand. Ki-Fueled Attack costs
  nothing itself: it needs Focus Points spent earlier in the turn.
- Favored Foe replaces Favored Enemy: remove that feature by hand. Its always-prepared Hunter's Mark and free casts go with it,
  and the 2024 features that improve Hunter's Mark don't improve Favored Foe. Start its Concentration by hand.
- Primal Awareness replaces a 2014 feature that the 2024 Ranger doesn't have, so it is a pure gain. Its spells are always
  prepared.
- Dedicated Weapon is text: the sheet doesn't treat the weapon as a Monk weapon.

**Bolo: HomeBrew: private and optional, in the same pack.** `npm run pack` also reads `reference/bolo-homebrew/` (the Witch class
with 6 Covens and 56 Charms and Curses, 14 subclasses for the PHB's classes, 2 spells, 2 magic items, 4 species, a background
and a feat, with overlays in `reference/authored/bhb-*.json`). It is homebrew for the 2024 rules, off until the player ticks the
book in a character's Books group; its entries show a **bHB** tag. The Artificer subclass is left out. Seven spells that its
subclasses name come from books the project lacks: they have their fields, but no rules text.

**Astral Adventurer's Guide, Monsters of the Multiverse and Heroes of Faerûn: private and optional, in the same pack.** These have
no parser: their entries are written by hand in `reference/authored/entries/`.

| Book | Tag | Entries | Offered |
|---|---|---|---|
| Astral Adventurer's Guide (2014 rules) | **AAG** | 2 backgrounds, 6 species, 2 spells, 3 magic items | off until ticked |
| Monsters of the Multiverse (2014 rules) | **MPMM** | 30 species (Aasimar, Goliath and Orc stay the 2024 versions) | off until ticked |
| Heroes of Faerûn (2024 rules) | **HoF** | 1 background (Mulhorandi Tomb Raider) | on |

The 2014 species give no ability score increase: the background does, as for any 2024 species.

`reference/` is not in the repo, so `npm run pack` works only on a machine that has it. Anyone else can use the
app with the SRD data and type the rest by hand.

### The catalog audit (`npm run audit-catalog`)

The audit compares the catalog (SRD data plus the PHB pack) with its sources, so a wrong number, a missing entry or
a description that says something the sheet doesn't do shows up before it reaches a character. It is a Vitest file,
`scripts/audit/catalog-audit.test.ts`; the checks themselves are pure functions in `scripts/audit/checks.ts` and
`wiring.ts`.

**What it does.** `npm run audit-catalog` first runs `npm run pack`, then runs the audit with `AUDIT_REQUIRED=1`, so a
missing input fails the run instead of skipping it. Inputs: `reference/build/phb-pack.json`, `resources/srd/srd.txt`,
the condensed rules in `reference/`, and the app's own code. The checks:
- SRD headings against entries (every spell and magic item has an entry and the other way round), the SRD rules glossary
  against the rule entries;
- the PHB parsed from `reference/` against the catalog, field by field, and parsers that return fewer entries than the
  catalog holds (a format change in `reference/`);
- numbers in a description against the entry's own fields (spell dice and costs, item charges), class spell lists, class
  feature headings, lookup tables (options, stat blocks, roll tables) against the catalog's text;
- text that states an effect the sheet has a grant kind for, and features that say they take a Bonus Action or Reaction,
  with no grant or no row in the Actions tab (the "gap" checks);
- classes that cast but have no spells, or lack a feature the level engine needs, and later books' features that would go to
  every character of another book's class;
- reprints the build left out, and similar names that may be a reprint under another name;
- wiring against the app's code: choice pools, fields no code reads, rule categories, spell links, background equipment;
- a hash of each entry's grants, because grant values mostly have no source to compare with, so any change needs a look.

**Where the accepted exceptions are kept.** In `reference/audit-known.json`, not in the repo: the file names and can quote
PHB content, so it stays outside this public repo with the rest of `reference/`. It has three parts:
- `accepted`: findings that are fine as they are (a false positive, or text that is text by design);
- `todo`: real defects still to fix;
- `grants`: the hash of each entry's grants.

Every finding in `accepted` and `todo` has a key (`<check>|<entry id>`), a `note` (what the finding says right now) and a
`reason` (why it is fine, or what is wrong, with the review date). A reason explains the finding, never just a status.
The audit **fails** on:
- a finding not in the file (new);
- a known finding whose note changed (it got worse or different);
- a known finding that no longer occurs (remove it, or the list rots);
- a grant hash that changed.

**Accepting changes.** After you read what failed (`reference/build/audit-report.txt` lists every finding with its note;
its first line counts the findings and those still in `todo`), run `AUDIT_UPDATE=1 npm run audit-catalog`. It rewrites the
file to the current state, copies the old one to `audit-known.json.bak`, and prints the keys added, removed and changed.
A kept key keeps its group and reason; a **new key goes to `todo`** with the reason "new, not triaged", so move it to
`accepted` and write the reason by hand once you've decided. A green audit means nothing is new, not that the catalog is
clean: read `todo`.

**CI and clones without `reference/`.** CI runs only `checks.test.ts` (the checks on synthetic input); the full audit is
skipped without the pack and the SRD text. The pre-push hook (`npm run hooks`) runs it before every push on a machine
that has `reference/`.

### How `npm run check-phb` works

A guard against publishing book text. It runs by hand and in the pre-push hook, never in CI (CI has no `reference/`).

1. `npm run pack` writes `reference/build/check-phrases.json`: 8-word phrases from the start and middle of every description
   in the pack. Phrases the SRD data or the app's own text also contain are left out, so shared wording never blocks.
   Without the file, the check fails and says to run `npm run pack`.
2. `npm run check-phb` builds the app, then looks for any phrase (ignoring case, extra whitespace, curly quotes and JSON escapes) in every file of
   `dist/` and every tracked file. Each hit is printed as `"<phrase>" in <file>`; any hit exits with an error, none
   prints `No PHB text found.`
3. The hook adds `--pre-push`: the same search over **every commit being pushed**: its added lines, its message and its
   file names. Text added and later removed still counts, because it stays public in the history. It also refuses any file
   under `reference/`, `resources/` or `scripts/local/`, and any binary file other than the app icons.
4. On a clone without `reference/` it prints that the push is **unchecked** and lets it through. Push only from the
   machine that holds `reference/`.

`npm run hooks` (once per clone) installs the hook. It runs the version check first (see Deploy), then `audit-catalog` (when
`reference/` exists), then `check-phb`. Any one failing blocks the push.

Tests that need PHB data live outside this repo, in a private one, and never run in CI.
