# OneMind · Still

[Watch the film](../brag-output/brag.mp4) · [Poster](../brag-output/brag.jpg) · [Storyboard](../brag-output/brag-plan.md) · [Brief](../brag-output/composition-brief.md) · [Share copy](../brag-output/share-copy.txt)

This 36-second demo uses the [Brag](https://github.com/latent-spaces/brag) workflow and a local [Hyperframes](https://github.com/heygen-com/hyperframes) composition. Open [index.html](index.html) in a browser to run Still. Keep style.css, timer.js and controls.js beside it. It works offline.

## What is on screen

The model menu uses a sample catalog. Four separate Qwen2.5 1.5B Instruct sessions generated the chat and draft code locally with node-llama-cpp. Code was corrected and integrated before the replay. The selected messages, including the jokes, are model outputs. The application has no canned chat lines.

The film uses a repeatable test provider with [recorded material](timer.json). Each worker requests its own file creation through the real OneMind engine. The test approves each file in a fresh temporary workspace and verifies the four contents and the message deliveries. In the app, the agents use the models configured under the active provider. Calls may be billed. A batch allows up to six rounds of exchanges, subject to the run's limits.

The four-way typing scene animates excerpts from the final files. It does not measure generation speed. The Crew tab and timer are captures of the running UI. Camera moves, timing and pointer motion are added in the composition. The model picker illustrates available providers. No hosted model was queried.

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
