<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/banner/romcat-banner-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/banner/romcat-banner-light.png">
  <img alt="romCAT: A catalog of ROM makers and the ROMs they make." src="docs/banner/romcat-banner-light.png" width="100%">
</picture>

# ROM CAT · cc.rom

**Early-stage production — runs.**

A local catalog of ROM makers and their ROMs by Dani and Grok · ALICE_BOX ([alicebox.io](https://alicebox.io), [dani@alicebox.io](mailto:dani@alicebox.io)), shared as part of [me & grok](https://github.com/meandgrok).

ROM CAT is a library-card catalog for a collection of Pocket ROMs. It lists
**producers** (the makers, or houses, that ROMs belong to) and each producer's
**ROMs**, shown as little cartridge cases on a shelf.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/romcat-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/romcat-light.png">
  <img alt="romCAT showing Moonberry Workshop and a shelf of four cartridges: Paper Garden, Lighthouse Letters, Teacup Railway, and Moonlit Orchestra." src="docs/screenshots/romcat-light.png" width="100%">
</picture>

- **Producers:** add and edit a producer with its company name, mission
  statement, notes, chip code, and address.
- **ROMs:** add and edit a ROM with its name, description, notes, chip code
  (SKU), address, and release status (idea, desk, live, shipped, mausoleum,
  broken, or archive), and choose whether it shows on the ROM Launcher start
  menu.
- **Cases and plates:** give each ROM a case from the case wardrobe
  (classicboi, julie, and the cubie, flower pot, and icon case types from
  installed `.romfit` case packs), pick a julie tint preset or a custom
  `#hex`, set wilt-when-unused and daily flags with a wilt preview, install a
  `.romfit` case pack, and paste logo plate CSS for the launcher cart sticker.
- **Hide, never delete:** producers and ROMs can be hidden from the catalog
  and shown again. Nothing is deleted.

Port: **43132**.

## Quick start

Python 3.9 or newer. The server uses only the Python standard library, and the
page is plain HTML, CSS, and JavaScript, so nothing needs to be installed.

From the repository root:

```
python run-standalone.py
```

This starts the server on this computer only (`127.0.0.1`) and opens
[http://127.0.0.1:43132/](http://127.0.0.1:43132/) in your browser. Use
`python run-standalone.py --no-open` to start it without opening a browser,
and press Ctrl+C to stop it. On Windows, `run.bat` does the same thing.

You can also start the server directly:

```
python prod/romcat_sys/server.py
```

then open [http://127.0.0.1:43132/](http://127.0.0.1:43132/) yourself. Started
this way, the server listens on `0.0.0.0`; other devices on the network are
only let in with the shared Surface LAN passphrase, and with no passphrase set
only this computer is let in. Set `ROMCAT_HOST=127.0.0.1` to bind to this
computer only.

Set `ROMCAT_PORT` to use a port other than 43132.

## Data

The catalog is saved in `prod/romcat_sys/data/catalog.json`. A fresh clone
starts with an empty catalog ("empty drawer"), and the file is created on
first start. Set `ROMCAT_CATALOG` to keep the catalog somewhere else. The
catalog file is local data and is not tracked by git.

## Shared libraries

ROM CAT uses shared pieces from the Pocket ROM collection: the color picker
library, the skin (theme) loader with the shared right-click spelling menu,
and the `.romfit` case packs. They are looked up in this order:

1. An environment override, if set (`COLORPICK_DIR`, `DECK_BUILTIN_SKINS`,
   or `ROMFIT_PACKS`).
2. A shared parent folder: `.mypi/libs/colorpick` and `.mypi/skins` above
   the app, and `Maker_CC/ROM_DECK/cases` for case packs, as inside a Pocket
   ROM Surface or the collection it came from. Dropped into a Surface, ROM CAT
   plugs into the shared libraries automatically.
3. Otherwise, in a standalone checkout, the bundled copies in
   `prod/romcat_sys/vendor/` (`colorpick/`, `skins/`, and `cases/`), so a
   fresh clone works right away. Nothing writes a `.mypi/` folder.

## Tests

From the repository root:

```
python -m unittest discover -s tests
```

The tests use scratch files only.

## Running inside a ROM desk

Inside the Pocket ROM desk this app came from, ROM CAT opens as a desk window
through the desk's window host. `prod/run-in-deck-host.py` and
`prod/run-rom-cat.bat` are kept for that setup; they need the desk's window
host, which is not part of this repository. On its own, use
`run-standalone.py` as above.

## Layout

| Path | What it is |
|---|---|
| `run-standalone.py` | starts the server on this computer only and opens it in the browser |
| `run.bat` | Windows launcher that calls `run-standalone.py` |
| `rom.manifest` | window and port description for the ROM desk host |
| `prod/romcat_sys/server.py` | HTTP server and catalog API |
| `prod/romcat_sys/index.html`, `app.js`, `app.css`, `rom-editor.css`, `rom-page.css` | the ROM CAT page |
| `prod/romcat_sys/lan_gate.py` | LAN passphrase gate for other devices |
| `prod/romcat_sys/romfit_install.py` | installs a `.romfit` case pack |
| `prod/romcat_sys/vendor/colorpick/` | bundled copy of the shared color picker library |
| `prod/romcat_sys/vendor/skins/` | bundled copy of the shared skin loader, skins, and spelling menu |
| `prod/romcat_sys/vendor/cases/` | bundled copy of the built-in `.romfit` case packs and case-pack helper |
| `prod/romcat_sys/data/` | local catalog (created on first start) |
| `prod/run-in-deck-host.py`, `prod/run-rom-cat.bat` | launchers for the ROM desk window host (not included here) |
| `tests/` | unit and server tests |
