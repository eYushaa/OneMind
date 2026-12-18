/**
 * Renderer entry point.
 *
 * Fonts are bundled through `@fontsource-variable/*` rather than fetched from a
 * CDN: the app must render identically offline, and a bundled variable font is
 * ~1 file per family. `tokens.css` still lists system fallbacks for the first
 * paint and for environments where the bundle is unavailable.
 */

import { render } from "solid-js/web";

import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";

// Order matters: tokens define the scales, themes override colour values,
// typography and animations build on both, then the component stylesheets.
import "~/styles/tokens.css";
import "~/styles/themes.css";
import "~/styles/typography.css";
import "~/styles/animations.css";
import "~/styles/app.css";
import "~/styles/panels.css";

import { App } from "~/App";

const root = document.getElementById("root");
if (!root) {
    throw new Error("The #root element is missing from index.html");
}

render(() => <App />, root);
