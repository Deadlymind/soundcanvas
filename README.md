![SoundCanvas playing its sample song: a sun with coral and ice blue rays over a town at night, beside the words "Give your song a light show"](.github/screenshot.jpg)

# SoundCanvas

SoundCanvas gives a song a light show and saves it as a video with sound. It runs in the browser, without an account and without an upload.

**[Open SoundCanvas](https://soundcanvas.deadlymind.com)**, or see the [other free tools of the Loadout](https://deadlymind.com/en/loadout).

## What it can do

- **Eight shows.** Orbit, Fireworks, Terrain, Letters, Columns, Record, Mirage and Scope each listen to the song in their own way. Their thumbnails move with the music, so you choose with your eyes.
- **Words in time.** Paste the lyrics and tap along, once for a line or once for a word. Or open an `.lrc`, `.srt` or `.vtt` file. The words sing along, fill the picture one line at a time, or roll like credits, in the video too.
- **What the file knows.** Title, artist, cover and words are read from the tags of MP3, M4A, FLAC, Ogg and WAV files.
- **The beat.** It is found by listening, also in songs that change their speed, and can drive a flash, a zoom or both, as strongly as you set it. That flash never comes more than twice a second.
- **Your own look.** Six palettes or four colours of your own, sensitivity, detail, title and artist, and a picture behind the show with dimming and blur. A look can be kept, and shared as a file.
- **Any part of the song.** Listen anywhere and cut there, drag the ends of the clip, type exact times, or take the best 15, 30 or 60 seconds. Both ends can fade.
- **Four shapes and four sizes.** 16:9, 1:1, 9:16 and 4:5, from 720p to 4K, at 30 or 60 pictures a second, as MP4 or WebM.
- **More to take home.** The current picture as PNG, the clip as WAV, the words as `.lrc` or `.srt`.
- **Undo and a draft.** Every step can be taken back, and a closed tab loses nothing, not even half-typed words. Should the song be gone, everything made for it waits until it is opened again.

A song may be ten minutes long. Without a song at hand you can start with "After midnight" by The Upstairs Neighbours, who do not exist: the app plays and sings it by itself.

The site speaks 20 languages, works offline after the first visit, and can be used with the keyboard alone.

## Two designs

Two designs of this app live at the same address: the classic one, which visitors see first, and this new one. The button in the header changes between them, and a cookie remembers the choice. The branch `new-design` holds the finished state of the new design, [`main`](https://github.com/Deadlymind/soundcanvas/tree/main) the classic one. `.github/workflows/publish.yml` on `main` builds both and publishes them together, and `src/design/` explains how the change works.

## Privacy

Songs, pictures and words never leave the device. There is no server behind the site and there are no analytics. The current work is kept in the storage of the browser, and the [privacy page](https://soundcanvas.deadlymind.com/privacy/) has a button that clears it. The one cookie there is remembers the design if you change it.

## Flicker

Fast flicker can harm people with epilepsy that reacts to light. The flash of the beat never comes more than twice a second, in the editor and in the video, also where a clip repeats. The shows follow the song: with loud, fast drums Columns, Scope, Orbit and Record can flicker more often than that, while Terrain, Mirage and Fireworks stay calmer. The app does not test a finished video for it.

## How it is built

Next.js with a static export, React and strict TypeScript. There is no audio, video or animation library. The interesting parts:

- **Every picture is a function of the song and a moment** (`src/show`). Nothing is remembered from the frame before, so the preview, a thumbnail, a jump in the song and the finished video show the same picture for the same moment.
- **The video is not a screen recording** (`src/video`). WebCodecs packs picture after picture as fast as the device can draw them, and two small writers put them into MP4 and WebM files. A browser without WebCodecs records in real time instead.
- **The town is a spectrogram** (`src/show/city.ts`). Every house is a stretch of time, as tall as the song is loud there. Every window is a tone, lit when it stands out: bass on the ground floor, treble under the roof.
- **The beat** (`src/sound/beat.ts`) comes from onsets, the distance at which they repeat, second by second where a song changes its speed, and dynamic programming that finds the steadiest chain through them. A clap that comes a little late does not pull its beat along: every beat is checked against the eight around it.
- **The sample song is a score, not a file** (`src/sound/score.ts`, `song.ts`). Drums, bass, pads, plucks and a small formant voice are computed in a worker during the first seconds of a visit. Until then the pictures are drawn from its notes, which take four kilobytes.

| Folder | What is in it |
| --- | --- |
| `src/sound` | Listening, beat, sample song, player, sound files |
| `src/show` | The eight shows, words, colours, the town |
| `src/video` | Export, MP4 and WebM |
| `src/studio` | The editor |
| `src/home` | The first page |
| `src/app` | Pages, header and footer, languages |
| `src/kit` | Parts that all Loadout apps share |

## Development

Node.js 26.15.1 and npm 12.

```sh
npm ci
npm run dev        # http://localhost:3000
npm run check      # lint, types, unit tests, static build into out/
npm run e2e        # the built site in a real browser, needs a build first
```

A push to `main` builds both designs, tries them in a browser and publishes them. No secrets are needed.
