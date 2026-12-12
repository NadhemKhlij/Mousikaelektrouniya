# Mousikaelektrouniya

Browser instruments for Tunisian percussion and raï music, built with the Web Audio API. There is nothing to install and no build step: each app is a single HTML file.

### ▶ [Play it now](https://nadhemkhlij.github.io/Mousikaelektrouniya/)

![Playing the darbuka, writing oud notes in Compose while the song plays, then starting an Acid house beat on the drum machine](docs/screenshots/demo.gif)

![The Compose page: instruments on a timeline, with the oud's notes open in the editor](docs/screenshots/compose.png)

<table>
  <tr>
    <td><img src="docs/screenshots/darbuka.png" alt="The darbuka page: a drum head with Dum, Slap, Tak and Ka zones"></td>
    <td><img src="docs/screenshots/oud.png" alt="The oud page: a fretless neck with the notes of the maqam marked"></td>
  </tr>
</table>

## What's inside

- **Bendir & Raï** (`bendir-rai/`), the main app. It has three parts, each with its own address:
  - **Studio** ([open](https://nadhemkhlij.github.io/Mousikaelektrouniya/bendir-rai/)): every instrument together, with four patterns you chain into a song and three melodic parts (lead, chords, bass) whose melodies can run 1, 2 or 4 bars. Download the song as audio or share it as a link.
  - **Compose** ([open](https://nadhemkhlij.github.io/Mousikaelektrouniya/bendir-rai/#compose)): instruments on a timeline. Each row has mute, solo and volume, and its own echo, reverb and tone, and clips can be moved and stretched. Drum clips open a step grid and melody clips a note editor that follows the key and maqam. Pick a track to play its instrument, and turn on **● Record** to write what you play into the song, with an optional click track. Add a **Voice** track to record yourself singing with a microphone, in time with the song, then give it **pitch correction** that pulls every note to the maqam (from natural to the hard raï autotune sound), echo and reverb, or press **Raï voice** for all three at once. Switch **Time** between 4/4 and 6/8 to use the 12-step rhythms such as Fazzani and Khatm. **Undo** and **Redo** (Ctrl+Z, Ctrl+Shift+Z) cover every change.
  - **One page per instrument**, played on a screen shaped like the real thing, with a rhythm to play along with:
    [darbuka](https://nadhemkhlij.github.io/Mousikaelektrouniya/bendir-rai/#darbuka),
    [bendir](https://nadhemkhlij.github.io/Mousikaelektrouniya/bendir-rai/#bendir),
    [tar](https://nadhemkhlij.github.io/Mousikaelektrouniya/bendir-rai/#tar),
    [tbal](https://nadhemkhlij.github.io/Mousikaelektrouniya/bendir-rai/#tbal),
    [shqashiq](https://nadhemkhlij.github.io/Mousikaelektrouniya/bendir-rai/#shqashiq),
    [oud](https://nadhemkhlij.github.io/Mousikaelektrouniya/bendir-rai/#oud),
    [gasba](https://nadhemkhlij.github.io/Mousikaelektrouniya/bendir-rai/#gasba),
    [zorna](https://nadhemkhlij.github.io/Mousikaelektrouniya/bendir-rai/#zorna) and the
    [raï keyboard](https://nadhemkhlij.github.io/Mousikaelektrouniya/bendir-rai/#keyboard).
  - **Loop recorder** ([open](https://nadhemkhlij.github.io/Mousikaelektrouniya/bendir-rai/#looper)): record a live instrument (oud, darbuka, gasba, voice) through a microphone or an audio interface, in a loop that repeats like a loop pedal. Set the loop by tempo and bars, with a count-in, a click or a Tunisian rhythm to play along with, or play freely and press again to close the loop. Each time round you overdub becomes its own layer with mute, volume, download and delete, and Undo takes back the last pass. Pick the input and which channel of the interface to record, watch the level meter, hear yourself through headphones, and measure the timing correction so takes land on the beat. Layers are kept in the browser; download the loop as a WAV or send it to Compose. Space records and overdubs, S plays and stops, and page-turner foot pedals work too.
  - **Tuner and metronome** ([open](https://nadhemkhlij.github.io/Mousikaelektrouniya/bendir-rai/#tuner)): listens through the microphone and shows how far each note is from the nearest note of the maqam, quarter tones included (or from all 12 notes), with A tunable from 430 to 450 Hz. Tap a note or an oud string to hear it and tune by ear. The metronome has 2 to 7 beats in a bar, clicks for eighths, triplets or sixteenths, an accented first beat and tap tempo.
  - **Drum machine** ([open](https://nadhemkhlij.github.io/Mousikaelektrouniya/bendir-rai/#drum-machine)): for electronic music. It has ten analog-style drums with an accent row and per-drum tune and decay, a 303-style acid bass line with accents and slides, and chords (house organ, techno stab or pad). Add a DJ filter whose sweeps can be recorded into a pattern, the pump (the kick ducks the bass and chords), echo, reverb and swing, and start from a style: Techno, House, Acid house, Deep house, Minimal, Electro or Raï 80s. Four patterns (A to D) switch on the bar line while it plays, can be chained to play in turn, and copy into each other for variations. Load your own sounds onto any pad (or drop a file on it). Record your taps, download 8 bars as audio, share the beat as a link, or send it all to Compose.
- **Sixteen Steps** (`sixteen-steps/`): the first prototype, a simple 16-step drum machine and synth, fully synthesized.

Melodies follow Arabic maqamat (Hijaz, Kurd, Nahawand, Bayati, Rast, Ajam), including quarter tones.

## Save and share your songs

On the Compose page, and in the studio's Song panel:

- **⤓ Download audio** saves your song as a WAV file, ready to send or to open in other music software.
- **Share a link** makes a link that holds the whole song. Anyone who opens it hears exactly what you made, with no account needed. On a phone it opens the share menu (WhatsApp, Messages and so on). Opening someone's song never deletes your own: you can keep theirs or go back to yours.

## Install it on your phone

Bendir & Raï can be installed like an app and works without a connection once it has been opened.

- **Android (Chrome):** open the app, then tap the menu (⋮) and choose **Add to Home screen** or **Install app**.
- **iPhone (Safari):** open the app, tap **Share**, then **Add to Home Screen**.
- **Computer (Chrome or Edge):** click the install icon at the right of the address bar.

## Run it on your computer

The sounds are loaded with `fetch`, so serve the folder over HTTP instead of opening the file directly. From the repository folder:

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000/>. Edit a file, save it and reload the page; there is nothing to compile.

## Project layout

```
index.html              home page that links to everything
bendir-rai/index.html   the main app's page
bendir-rai/css/app.css  its styles
bendir-rai/js/*.js      its code, in eight files (see CONTRIBUTING.md)
bendir-rai/s/*.json     sound packs (recordings, base64-encoded)
bendir-rai/manifest.webmanifest, sw.js, icons/   what makes the app installable and usable offline
og.png                  the picture shown when a link to the site is shared
docs/screenshots/       the pictures and the GIF in this README
sixteen-steps/          the first prototype
tools/build_packs.py    builds the sound packs
tools/packs.json        where every sound in the packs comes from
TODO.md                 what's planned next, and the guide for recording real instruments
CONTRIBUTING.md         how the code is organised and how to work on it
```

## Working on it

Read [CONTRIBUTING.md](CONTRIBUTING.md) first. It explains how the code is organised, how to add rhythms, sounds and instruments, and how to test a change. Planned work is in [TODO.md](TODO.md).

Every push to `main` updates the live site through GitHub Pages within a minute or two, so work on a branch and open a pull request.

## How the sounds are made

- **Recorded:** a real bendir (Düm and Tek) and real krakebs (qraqeb) for the shqashiq; the darbuka, tar, tbal and clap strokes, and the notes of the gasba, zorna, accordion, brass, strings, bass and raï lead. Apart from the bendir and krakebs, they are stand-ins until we record real Tunisian instruments (see [TODO.md](TODO.md)).
- **The oud:** synthesized as a plucked double string with a deep wooden body. No openly licensed oud recordings were available. The model's settings were tuned by measuring real oud recordings (how fast each note fades, how bright it is, where the body resonates) and matching the model to them. Those recordings were only a reference and are not part of this project.
- **Synthesized in the page:** the drum machine, plus the breath added to the gasba.

## Rhythms

Fazzani, Douik, Barwal, Btayhi and Khatm follow published dum/tak transcriptions. Raï Wahrani (Oran), Allaoui, Berouali, Chaâbi 6/8, Filalia and Gnawa follow the teaching patterns on [Play Darbuka](https://playdarbuka.com/), with chaâbi and filalia checked against [Dubsahara](https://dubsahara.wordpress.com/rhythms/6-8/moroccan/). Stambeli and the other raï grooves are sketches. Correct them by ear, or record your own with **Record my taps** in the studio.

## Credits

- Percussion: [Versilian Community Sample Library](https://github.com/sgossner/VCSL) (CC0, public domain): darbuka, frame drums, tambourine, finger cymbals, bass drum and claps.
- Bendir: [bendir_basicStrokes.wav](https://freesound.org/people/barisbozkurt/sounds/140291/) played by Eren Ergen, recorded for the CompMusic project (CC0, public domain).
- Krakebs for the shqashiq: [Krakebs127bpm.wav](https://freesound.org/people/jonopodmore/sounds/553750/) by jonopodmore (CC0, public domain).
- Darbuka slap: [Darbuka App](https://github.com/codewithasfend/Darbuka-App) by asfend (MIT).
- Instrument notes: FluidR3 GM soundfont by Frank Wen (CC BY 3.0), via [midi-js-soundfonts](https://github.com/gleitz/midi-js-soundfonts).

## Licence

The code is released under the [MIT licence](LICENSE). The recordings keep their own terms, listed under Credits.
