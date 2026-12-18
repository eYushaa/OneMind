# OneMind · Still

[Watch the film](../brag-output/brag.mp4) · [Poster](../brag-output/brag.jpg) · [Storyboard](../brag-output/brag-plan.md) · [Brief](../brag-output/composition-brief.md) · [Share copy](../brag-output/share-copy.txt)

This 25-second demo uses the [Brag](https://github.com/latent-spaces/brag) workflow and a local [Hyperframes](https://github.com/heygen-com/hyperframes) composition. Open [index.html](index.html) in a browser to run Still. It works offline.

## What is on screen

The model menu uses a sample catalog. The video replays a recorded OneMind test run through the production frontend. A local, scripted provider receives four assistant requests. It returns the HTML, CSS, countdown logic and controls in [timer.json](timer.json). The lead assembles the four reports in order and requests a file write. The test approves that write in a fresh temporary workspace.

The film compresses the timeline and skips the permission pause. The menu illustrates model selection. No hosted model was queried. The camera and cursor are animated over captures of the actual interface and generated timer.

## Render from the included captures

Use Node.js 22 or newer on Windows with Chrome installed. The film tools have their own lockfile and do not ship with the application.

```powershell
cd film
npm ci
npm run render
```

The render script synthesizes the original score, checks the composition, renders the MP4 and extracts the poster. Frame zero draws the same settled lockup as the poster.

## Refresh the captures

Run from the repository root after installing the app and film dependencies. This rewrites the sample timer and images. The event log stays local.

```powershell
npm run build
cd src-tauri
$env:ONEMIND_CAPTURE = "1"
cargo test --lib film_four_agents -- --ignored
Remove-Item Env:ONEMIND_CAPTURE
cd ../film
node capture.mjs
npm run render
```

Provider marks come from [Lobe Icons](https://github.com/lobehub/lobe-icons) under the [MIT license](../src/assets/providers/LICENSE). Trademarks belong to their respective owners. The film uses [Inter](../brag-output/composition/assets/Inter-LICENSE.txt).
