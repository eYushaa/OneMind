# OneMind · Echo

[Watch the film](../README.md#onemind) · [Poster](../brag-output/brag.jpg) · [Storyboard](../brag-output/brag-plan.md) · [Brief](../brag-output/composition-brief.md) · [Share copy](../brag-output/share-copy.txt)

This 49-second demo uses the [Brag](https://github.com/latent-spaces/brag) workflow and a local [Hyperframes](https://github.com/heygen-com/hyperframes) composition. Open [index.html](index.html) in a browser to run Echo. Keep style.css, pricing.js and seats.js beside it. It works offline.

## What is on screen

The model menu uses a sample catalog with two OpenAI assistants and four NVIDIA assistants. The composer counts enabled agents whose configured models are available under the selected provider. The count describes the available team, independent of how many tasks are running. Four local Qwen2.5 1.5B Instruct sessions generated the dialogue. We selected the exchanges for this replay and authored the ticket site and poster for the film. The prompt and question are staged inputs. The permission card is a crop of the collapsed application view. The capture checks its height, expands the code, tests invalid input and returns to the collapsed state.

The film uses a repeatable test provider with [recorded material](echo.json). Each worker requests its own file creation through the real OneMind engine. The test approves each file in a fresh temporary workspace and verifies the four contents and the message deliveries. In the app, the agents use the models configured under the active provider. Calls may be billed. A batch allows up to six rounds of exchanges, subject to the run's limits.

At 00:29 Ivy asks how to price the selection. Leo writes pricing.js and sends the function name. Ivy writes seats.js after the test verifies the incoming message and filename. The animation shows the array with B5 and B6 selected. The site capture tests blocked seats, a $48 subtotal, a $96 ticket preview, deselection and an empty basket. The preview is local and does not issue tickets.

The four-way typing scene animates excerpts from the final files. It does not measure generation speed. The Crew tab and site are captures of the running UI. Camera moves, timing and pointer motion are added in the composition. The model picker illustrates available providers. No hosted model was queried.

## Render from the included captures

Use Node.js 22 or newer on Windows with Chrome installed. The film tools have their own lockfile and do not ship with the application.

```powershell
cd film
npm ci
npm run render
```

The original score uses electric piano, bass and brushed percussion. For the full mix set ONEMIND_SFX to a local folder containing the kalimba, space bar and sweep recordings, and BRAG_ASSETS to the Brag assets folder with the [keyboard recordings](https://opengameart.org/content/keyboard-soundpack-1-typing-and-single-keystrokes) and Kenney click. Without those optional files the renderer synthesizes typing and clicks and skips missing effects. Only the film includes the mixed recordings.

The render script synthesizes the original score, checks the composition, renders the MP4 and extracts the poster. Frame zero draws the same settled lockup as the poster.

## Refresh the captures

Run from the repository root after installing the app and film dependencies. This rewrites the sample website and images. The event log stays local.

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
