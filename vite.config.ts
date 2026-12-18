import { defineConfig } from "vite";
import solid from "vite-plugin-solid";
import { fileURLToPath } from "node:url";

// Tauri sets TAURI_DEV_HOST when developing against a physical device.
const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
    // Keep Solid's JSX handling for dependencies such as lucide-solid, too.
    plugins: [solid()],
    resolve: {
        alias: {
            "~": fileURLToPath(new URL("./src", import.meta.url)),
        },
    },
    // Tauri owns the terminal output; do not clear it.
    clearScreen: false,
    server: {
        port: 1420,
        strictPort: true,
        host: host || false,
        hmr: host ? { protocol: "ws", host, port: 1421 } : undefined,
        watch: {
            // Tauri sources are watched by cargo, not vite.
            ignored: ["**/src-tauri/**"],
        },
    },
    envPrefix: ["VITE_", "TAURI_ENV_"],
    build: {
        // Windows WebView2 is evergreen (chromium); other targets get a safe baseline.
        target: process.env.TAURI_ENV_PLATFORM === "windows" ? "chrome110" : "safari15",
        minify: process.env.TAURI_ENV_DEBUG ? false : "esbuild",
        sourcemap: !!process.env.TAURI_ENV_DEBUG,
    },
});
