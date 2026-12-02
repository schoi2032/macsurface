# MacSurface

MacSurface is a free macOS menu-bar app for live desktop wallpaper. It can display a website, a JavaScript scene, or its built-in procedural Ink Bloom scene.

## Build and run

Run `./scripts/build.sh` on macOS with the Xcode Command Line Tools installed. This builds a universal app for macOS 13 and later. Open `build/MacSurface.app` to run it. The download archive is `site/MacSurface.zip`.

The default build uses ad hoc signing. Set `MACSURFACE_SIGNING_IDENTITY` to a Developer ID Application identity when preparing a release, then notarize the app and package the notarized app for distribution.

## Use MacSurface

Click the MacSurface icon in the menu bar to select a wallpaper, pause, or reload. Enable **Interactive wallpaper** to send clicks, scrolls, and pointer movement to the wallpaper. Website wallpapers start interactive. Turn it off to reach desktop icons again. The menu bar includes website history controls and a shortcut to open the current page in your browser. Closing Settings leaves the wallpaper running. **Quit MacSurface** exits the app, and MacSurface remembers your last scene for the next launch.

The built-in library has 27 backgrounds, grouped and labeled by behavior:

- **Interactive**: 18 animated scenes that react to your pointer.
- **Animated**: Moonlit Lake, Quiet Snowfall, Nebula Drift, Firefly Meadow, Jellyfish Ballet, and Color Flow. These move on their own without reacting to mouse input.
- **Static**: Desert Dunes, Alpine Dusk, and Paper Waves. These stay still and do not run an animation loop.

Animated and Static backgrounds keep desktop icons clickable and disable the Interactive wallpaper control. Switching back to an Interactive scene restores your saved interaction preference.

Built-in backgrounds switch immediately in the existing wallpaper window, without reloading the browser or fading between scenes.

Built-in wallpapers follow your Mac’s **Reduce Motion** accessibility setting by default. If a wallpaper looks still or does not respond to the pointer, enable **Animate with Reduce Motion** in MacSurface’s menu or Settings. This enables the built-in effects without changing your Mac’s accessibility settings. Interactive built-in wallpapers follow pointer movement even when **Interactive wallpaper** is off; interactive mode adds clicks and keeps the wallpaper above desktop icons.

## Bring a JavaScript scene

Choose **Add a JavaScript scene** and pick a `.js` or `.mjs` entry file. Try [PointerKnot.mjs](Examples/PointerKnot.mjs) first, then enable **Interactive wallpaper** and click the knot to toggle wireframe.

You can import `three` and `three/addons/…`, or use the provided `window.THREE`. Three.js loads from jsDelivr and requires internet access. Your entry file can run its own setup or export a default function that receives Three.js. Keep relative imports and assets alongside the entry file or in subfolders. The app gives these files a private loopback address so browser module imports and fetch requests can work. For a project that uses a bundler or a dev server, paste its local URL under **Use a website**.

## GitHub Pages

On GitHub, go to **Settings → Pages** and choose **GitHub Actions** as the source. The included workflow builds the universal Mac download and deploys the static download page when you push to `main`. The app runs on macOS.
