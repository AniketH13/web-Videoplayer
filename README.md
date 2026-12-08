# Video Trivia — Interactive Multi-Quality Video Quiz Platform

An interactive, mobile-first video trivia web application built for **Tuborg Nepal** campaigns. Viewers watch a sticky 16:9 video on top while timestamped multiple-choice trivia questions trigger automatically **strictly below the video player**—never covering native playback controls.

---

## Features

- **Multi-Quality Video Selector (`Auto / 1080p / 720p / 480p / 360p`):**
  - Adaptive bitrate HLS streaming (`Auto`) plus manual resolution switching (`1080p`, `720p`, `480p`, `360p`) capped dynamically to the uploaded video's source resolution.
  - Hybrid HLS + progressive H.264 MP4 fallback ensures manual quality switching works reliably across **Android, Desktop, and iOS Safari** while preserving exact playback position (`currentTime`) and play/pause state.
- **Admin Cloud Video Upload:**
  - Direct browser-to-cloud 1080p video upload via **Cloudinary** with real-time `0–100%` progress tracking, upload cancellation, and automatic multi-resolution stream generation.
  - Supports pasting existing `.m3u8` HLS stream URLs and includes a built-in 1080p multi-quality sample stream for instant testing.
- **Unified Multi-Source Player:**
  - **Cloud / HLS Stream:** Adaptive `.m3u8` & multi-resolution MP4 playback.
  - **Local Phone / Device File:** Instant zero-upload (`0 bytes` sent) playback from device gallery or files.
  - **YouTube:** Inline playback via the YouTube IFrame API with automatic timestamp pausing.
  - **Google Drive:** Direct API stream mode (with auto-pause) or keyless iframe Preview fallback.
  - **Built-in Demo:** CC0 sample clip with preloaded timestamped questions.
- **Under-Player Interactive Trivia Engine:**
  - Auto-pauses playback when reaching question timestamps and resumes seamlessly after answering.
  - Real-time score counter, answer progress, streak multiplier badge, answer explanations, and Android haptic feedback.
- **Visual Trivia Timeline Editor:**
  - Capture the current video timestamp in one tap (`Add at Current Time` / `Use Now`), author 4-choice questions with explanations, jump to any question marker, and import/export trivia sets as JSON.
- **Audience Sharing & Admin Studio (`/admin`):**
  - Password-protected **`/admin`** studio for uploading 1080p videos, authoring timestamped trivia, previewing the Audience view, and generating shareable Audience links & downloadable PNG QR codes.
  - Locked-down **Audience Mode (`/` and `/?q=...`)** hides all upload/editor tools and optionally locks upcoming trivia chips until the video naturally reaches each timestamp.
- **Mobile-First & Campaign Ready:**
  - Session-based **18+ Age Verification Gate**, sticky 16:9 portrait video layout, Screen Wake Lock API integration during playback, and iOS inline video (`playsInline`) support.

---

## Technology Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend Framework** | [React 19](https://react.dev/) (`react`, `react-dom`) |
| **Language** | [TypeScript 7](https://www.typescriptlang.org/) (strict bundler mode) |
| **Build Tool & Dev Server** | [Vite 8](https://vite.dev/) (`@vitejs/plugin-react` / Oxc) |
| **Adaptive Video Streaming** | [`hls.js`](https://github.com/video-dev/hls.js) (lazy-loaded via dynamic `import()`) + HTML5 `<video>` |
| **Cloud Video & Transcoding** | [Cloudinary Video API](https://cloudinary.com/) (unsigned direct upload, `sp_auto` HLS & H.264 MP4 renditions) |
| **External Video Integrations** | YouTube IFrame Player API, Google Drive v3 Media & Preview |
| **Serverless Link & QR Sharing** | [`lz-string`](https://github.com/pieroxy/lz-string) (URL payload compression), [`qrcode`](https://github.com/soldair/node-qrcode) |
| **Styling** | Custom responsive CSS3 (CSS Variables, Safe-Area Insets, Dark-Green Campaign Theme) |
| **Linter** | [Oxlint](https://oxc.rs/docs/guide/usage/linter.html) (`react`, `typescript`, `oxc` plugins) |
| **Hosting / Deployment** | Static SPA — [Vercel](https://vercel.com/) ready (`vercel.json` rewrite rules included) |

---

## Getting Started

### 1. Install Dependencies
```bash
npm install
```

### 2. Start Development Server (Local + Wi-Fi LAN)
`vite.config.ts` is configured with `server.host = true`, exposing both `localhost` and your local Wi-Fi IP for testing directly on phones:
```bash
npm run dev
```

### 3. Lint & Production Build
```bash
npm run lint
npm run build
npm run preview
```

---

## Admin Panel vs. Audience Access

| View | Path | Details |
| :--- | :--- | :--- |
| **Audience Player** | `/` or `/?q=<payload>` | Clean player + `360p–1080p` quality selector + under-video trivia (no editor menus). |
| **Admin Studio** | `/admin` (or `/?admin=1`) | Sign-in protected studio with Video Upload, Questions Editor, and Publish & QR Code generator. |

**Default Admin Credentials** *(override via `.env` in production)*:
- **Username:** `admin`
- **Password:** `tuborg123`

---

## Optional Environment Variables (`.env`)

You can preconfigure Cloudinary credentials and custom Admin credentials in `.env`:

```env
VITE_CLOUDINARY_CLOUD_NAME=your_cloud_name
VITE_CLOUDINARY_UPLOAD_PRESET=your_unsigned_upload_preset
VITE_ADMIN_USERNAME=admin
VITE_ADMIN_PASSWORD=your_secure_password
```

---

## Project Structure

```text
src/
├── components/
│   ├── AdminLoginGate.tsx        # /admin username & password sign-in gate
│   ├── AgeGateScreen.tsx         # Scrollable Birth Year Ladder age verification gate
│   ├── Icons.tsx                 # Lightweight inline SVG icon components
│   ├── PublishAudienceCard.tsx   # Audience link generator, preview & PNG QR code exporter
│   ├── ScoreHeader.tsx           # Top campaign bar with quiz title, score & streak
│   ├── SourceSelector.tsx        # Cloud Upload, Phone File, YouTube, Drive & Demo picker
│   ├── TriviaPanel.tsx           # Under-player active question & locked audience timeline
│   ├── TriviaTimelineEditor.tsx  # Timestamp question creator & JSON import/export
│   └── UnifiedVideoPlayer.tsx    # HTML5 / HLS / YouTube / Drive player + 360p–1080p quality bar
├── data/
│   └── sampleTrivia.ts           # Built-in demo video & starter trivia questions
├── types/
│   └── trivia.ts                 # Core TypeScript interfaces for sources, qualities & trivia
├── utils/
│   ├── cloudinary.ts             # Direct XHR video uploader & 360p–1080p URL builders
│   ├── shareQuiz.ts              # Compressed ?q=... Audience link encoder & decoder
│   └── urlParsers.ts             # YouTube/Drive ID parsers & timestamp formatters
├── App.tsx                       # Age gate, playback-trivia sync & workspace layout
├── index.css                     # Mobile-first responsive styles
└── main.tsx                      # Application entry point
```
