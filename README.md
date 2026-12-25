# Math Live Graph for macOS

A live wallpaper that draws your music across the desktop. The waveform follows system audio. With Apple Music or Spotify, the wallpaper can also show cover art, track progress and lyrics.

**[Download the latest release](https://github.com/M0hammadNatsheh/Math-Live-Graph-macOS/releases/latest)** · [Build from source](#build-from-source) · [Discord setup](#discord-setup)

## Getting started

1. On Apple silicon, unzip the release archive and move **Math Live Graph.app** to Applications. The app is signed locally and has no Apple notarization. If macOS blocks the download or you use an Intel Mac, follow the build instructions below.
2. Open the app and use the waveform icon in the menu bar to open **Settings**. Allow system audio capture if you want the graph to follow the sound on your Mac.
3. Start a track. Choose **Cinematic** for animated scenes, **Classic** for the waveform or **Karaoke** to focus on lyrics. **Ambient**, **3D Orbit** and **System Monitor** offer other layouts.

Try **Next cinematic scene** to see the glass, code and space sequences. Timed lyric cues can bring in rain, snow, city lights and fireworks. The cue dictionary recognizes English, Arabic, Russian and Japanese. The racing scene uses a procedural wireframe wheel.

If the graph stays flat, open **Audio Diagnostics** and choose **Start / Reconnect**. To correct a track that is slightly out of sync, use **Lyrics Timing** in the menu bar.

## Discord setup

Open **Settings → Discord**, choose the features you want and click **Apply**. Both features are optional and turned off on first launch. They use the Discord desktop app on the same Mac.

- **Voice overlay** shows call members at the bottom left. Select the connected server and expand its voice channel in Discord. The app reads the visible voice list and English accessibility labels for speaking, mute and deafen indicators. Names stay on the Mac. In **Privacy & Security**, choose Discord-only access where supported. Use **Preview for 8s** to check placement with sample names.
- **Music sharing** sends track details, progress and available public artwork to your Discord profile through the desktop connection. For Apple Music, the app looks up artwork in the iTunes catalog using the title and artist. Discord activity privacy settings affect who can see it. Music sharing works independently of the voice permission.

Use **Disconnect** to turn off the integration. No separate reader, bot token or Discord login inside the wallpaper is required.

## Audio and lyrics

Audio analysis runs locally. The app does not save or upload audio recordings. macOS may request screen and system audio recording access for the audio capture framework, and Automation access to read Music or Spotify.

When lyrics are enabled, the app checks Apple Music for local lyrics and can send song metadata to [LRCLIB](https://lrclib.net/) to find synchronized lyrics. Spotify supplies a URL for cover art. Lyrics and artwork availability depend on the recording. Word timing is estimated when only line timestamps are available.

## Build from source

Use macOS 13 or later and Xcode or Apple Command Line Tools with the macOS 14.2 SDK or newer. Run these commands from the extracted repository directory.

```sh
sh build.command
open "build/Math Live Graph.app"
```

The script builds for the current Mac and verifies the local signature. Quit any other copy before launching a new build. The app uses Swift and WebKit with no third-party packages to install.

### Tests

The JavaScript tests use Node.js 20 or newer. The Swift test uses a local socket pair and sample voice data, so it can run without a Discord account.

```sh
node test-player.cjs
node test-renderer.cjs
node test-wheel.cjs
mkdir -p build
xcrun --sdk macosx swiftc -parse-as-library -swift-version 5 Discord.swift test-discord.swift -o build/test-discord
./build/test-discord
```

## Credits and license

Made by [M0hammadnatsheh](https://github.com/M0hammadNatsheh). [Hilua_Ghoest’s Math Live Graph – Audio Visualizer with Lyrics](https://steamcommunity.com/sharedfiles/filedetails/?id=3853088521) inspired this independent, unofficial Mac edition. It runs without Steam or Wallpaper Engine. The original Workshop source, third-party fonts and media are excluded.

The new work in version 2.0.0 is free for personal, noncommercial use. Selling it or using it commercially requires prior written permission from [M0hammadnatsheh](https://github.com/M0hammadNatsheh). The earlier work through [v1.9.2](https://github.com/M0hammadNatsheh/Math-Live-Graph-macOS/tree/v1.9.2) retains its MIT license. See [LICENSE](LICENSE) for both notices.
