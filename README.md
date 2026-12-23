# Math Live Graph for macOS

**Made by [M0hammadnatsheh](https://github.com/M0hammadNatsheh)**

An animated Mac desktop that responds to your system audio. Start a track in Apple Music or Spotify to see the artwork, colors and timed lyrics when available. The app lives in the menu bar and keeps your desktop icons clickable.

## Original project and credits

[Hilua_Ghoest](https://steamcommunity.com/sharedfiles/filedetails/?id=3853088521) created **Math Live Graph – Audio Visualizer with Lyrics** for Wallpaper Engine. Thank you for the original idea of bringing music, mathematics and lyrics together on the desktop.

We started by adapting the Workshop wallpaper for a Mac. For this independent, unofficial community edition, we wrote a standalone renderer and playback adapter and kept the macOS features we built along the way. The public code runs without Steam or Wallpaper Engine. The Workshop source, bundled fonts and preview assets are excluded. See the [original Workshop listing](https://steamcommunity.com/sharedfiles/filedetails/?id=3853088521) for the original project.

## Build and run

Use macOS 13 or newer with Apple’s Command Line Tools or Xcode and the macOS 14.2 SDK or newer. The build produces an app for the architecture of the Mac running it.

1. Download the source ZIP from **Code → Download ZIP** and extract it, or clone this repository.
2. Open Terminal in the extracted directory. If Apple's developer tools are missing, run `xcode-select --install` first.
3. Build and open the app.

```sh
sh build.command
open "build/Math Live Graph.app"
```

The build script signs the app locally. It doesn't require an Apple developer account. To keep the app, quit the running copy and drag **Math Live Graph.app** from the build folder into Applications.

## Try it

- Choose **Cinematic** and click **Next cinematic scene** to cycle through glass shatter, a bass-reactive creature, live code that folds into a knot, star flight, wireframe terrain and an eclipse.
- The creature's two jagged jaw lines and eye trails follow the audio spectrum. Choose **Hardcore** for extra strands and fast, outward-moving waves on each kick.
- Floating equations drift behind the music. You can toggle them in **Advanced**.
- Bright beat flashes are off by default. To opt in, open **Advanced → Music and motion**, select **Standard** motion sensitivity and enable **Bright flashes on beats**. Flashes are spaced at least 400 ms apart and suppressed by Reduce Motion. Leave them off if you are sensitive to flashing light.
- Choose **Classic** for a single wave, **Ambient** for slower movement or **3D Orbit** for rotating rings. **System Monitor** adds live graphs. **Karaoke** highlights each line.
- All six modes support pop-up lyrics. Cinematic and Karaoke can show a second line beneath them. Use **Lyrics Timing** in the menu bar to move a song by 0.2 seconds at a time.
- Use **Advanced → Motion sensitivity → Skip full scenes** to avoid the large animated transitions. Rapid motion may be uncomfortable for some viewers.

## What the app reads

macOS may request system audio capture permission and permission to control Music or Spotify. The visualizer analyzes audio locally. It does not save audio or upload recordings. On older systems it uses ScreenCaptureKit for audio capture. The desktop image isn't used for the visualization.

When track information is enabled, the app reads the title, artist, position, duration and available artwork. Spotify artwork loads from the HTTPS URL supplied by the player. With lyrics enabled, the app checks the current Apple Music track’s lyrics field. It uses local timestamps where available. Otherwise it sends song metadata to [LRCLIB](https://lrclib.net/) for a timed match. Local lyric text stays on the Mac. Plain text from Music can appear as roughly timed phrases if no synced match exists. Availability varies by recording. When only line timestamps exist, the app estimates the word timing. Music, album art and lyrics remain the property of their respective owners.

If the waveform is quiet, open **∿ → Audio Diagnostics** to check the audio source. Try **Start / Reconnect** after a permission change. If the player is missing, choose **Connect Song / Lyrics**.

## Development

The Swift host embeds a WebKit view for the renderer and a separate settings window. The app has no package dependencies. Optional tests run with Node.js 20 or newer using simulated playback and a mock canvas.

```sh
node test-player.cjs
node test-renderer.cjs
```

The source for this Mac edition is available under the [MIT License](LICENSE). The license applies to the code and artwork in this repository. It does not cover the original Steam Workshop project or third-party media.
