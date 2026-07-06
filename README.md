# Silent Passage Demo

2D side-view extraction action prototype focused on movement, dual-arm weapons, connected levels, and aftermath Face-off interactions.

## Quick Links

- Game: `index.html`
- Level Editor: `editor.html`
- Worldline Script Editor: `worldline-editor.html`
- Worldline Script List: `worldlines.html`
- 07A Rooftop Worldline: `worldline-07a-rooftop.html`
- Story Prototype Runner: `story-prototype.html?doc=worldlines/07a-rooftop-sequence.worldline.json`
- Lore Graph Editor: `lore-editor.html`
- Lore Graph List: `lore.html`
- Silent Passage Core Lore: `lore-editor.html?doc=lore/silent-passage-core.lore.json`
- Silent Passage Interest Ladder Lore: `lore-editor.html?doc=lore/silent-passage-interest-ladder.lore.json`
- Claude LoreDoc Prompt: `lore/claude-loredoc-prompt.md`
- Level Design Handoff Page: `level-design.html`
- Level design workflow: [levels/README.md](levels/README.md)
- Level validation script: [scripts/validate-levels.mjs](scripts/validate-levels.mjs)
- GitHub Pages deploy workflow: [.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml)

If GitHub Pages is enabled for the repository, the deployed build is expected at:

```text
https://jinwoo0402j.github.io/silent-passage-demo/
```

The Pages workflow deploys from `main`. Branch work appears on GitHub immediately after push, but the public Pages build updates after the branch is merged to `main` or the workflow is manually dispatched from `main`.

## Current Prototype Scope

- 2D platform action movement
- Shotgun recoil movement
- Air-only bullet time while aiming
- Slide, hover, wall brace, dash, sprint, and wall-run movement tuning
- Connected run levels with `entrance` and `routeExit`
- Hollow-Knight-style run map overlay
- Local run start level setting
- Dual-arm weapon loadout: left shotgun arm, right pistol arm
- Face-off aftermath flow for knocked-down humanoid enemies
- Level editor support for local level creation and JSON export

## Local Run

On Windows, designers can use the double-click launchers in the repository root:

- `start-guide.bat`: opens the level design handoff page
- `start-editor.bat`: opens the level editor
- `start-game.bat`: opens the game

Each launcher starts the local server on port `4173` if it is not already running, then opens the target page.
When the launcher starts the server, it opens a separate server window. Keep that window open while using the editor.
Python is optional on Windows. If Python is not installed, the launcher falls back to the bundled PowerShell server.

Manual server command:

```powershell
python -m http.server 4173 --bind 127.0.0.1
```

Open:

```text
http://localhost:4173/index.html
```

Open the editor:

```text
http://localhost:4173/editor.html
```

## Level Designer Workflow

Designers should not rely on browser localStorage as the team handoff format. The editor's local save is only for that browser profile.

Team handoff uses exported JSON files under `levels/`.

1. Create a branch.

   ```powershell
   git checkout -b level/faceoff-checkpoint-pass-01
   ```

2. Build the level in `editor.html`.

3. Export with `JSON 저장`.

   In Chrome or Edge, choose the repository's `levels/` folder when the browser asks for a folder. The editor writes the file into `levels/drafts/` and updates `levels/manifest.json`. If you choose `levels/drafts/` by mistake, the editor will reject it; choose the parent `levels/` folder.

   If the browser downloads the JSON instead, move it from `Downloads` into `levels/drafts/`, then run:

   ```powershell
   node scripts/update-level-manifest.mjs
   ```

4. Confirm the file is under `levels/drafts/`.

   ```text
   levels/drafts/faceoff-checkpoint-01.v001.json
   ```

5. Validate.

   ```powershell
   node scripts/validate-levels.mjs
   ```

6. Commit and push.

   ```powershell
git add levels/drafts/faceoff-checkpoint-01.v001.json levels/manifest.json
   git commit -m "Add draft faceoff checkpoint level"
   git push origin level/faceoff-checkpoint-pass-01
   ```

7. Open a PR using the level design PR template.

More detail: [levels/README.md](levels/README.md)

## Editor Tool Shortcuts

- `1`: select
- `2`: platform
- `3`: brace wall
- `4`: sign
- `5`: spawn
- `6`: entrance
- `7`: route exit
- `8`: extraction exit

Use `route exit` for level-to-level movement. Use `extraction exit` only for ending the run.

## Validation

Validate all level JSON exports:

```powershell
node scripts/validate-levels.mjs
```

Validate a specific file or folder:

```powershell
node scripts/validate-levels.mjs levels/drafts/faceoff-checkpoint-01.v001.json
```

The validator checks:

- JSON parse errors
- missing or malformed `levelId`
- duplicate entrance IDs
- duplicate route exit IDs
- missing target levels
- missing target entrances
- invalid position and size fields

## Key Files

- [index.html](index.html): launch title screen and gameplay shell
- [editor.html](editor.html): level editor shell
- [level-data.js](level-data.js): built-in level and gameplay data
- [level-store.js](level-store.js): level save/load, overrides, run start, and editor data normalization
- [state.js](state.js): scene and run state
- [systems.js](systems.js): input, movement, combat, level transitions, and interactions
- [render.js](render.js): canvas rendering
- [save-game.js](save-game.js): local run save and restore
- [levels/](levels/): level designer JSON handoff
- [scripts/](scripts/): repo utility scripts

## Team Rules

- Do not commit browser localStorage dumps.
- Do not edit `level-data.js` directly for draft level work.
- Commit exported level JSON under `levels/drafts/`.
- Move reviewed levels into `levels/accepted/` or integrate them into `level-data.js` after review.
- Keep one PR focused on one level pass or one connected route pass.
