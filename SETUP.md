# Hurshbin Setup Instructions

## ⚠️ IMPORTANT: Delete old files first

The previous version put Zoom SDK files in `public/zoom-sdk/`.
**You must delete that folder** — it causes the `createContext` crash.

```bash
# Run this in your hurshbin project folder:
rm -rf public/zoom-sdk
```

## Install & Run

```bash
# 1. Install dependencies (includes @craco/craco for Zoom webpack fix)
npm install

# 2. Start the React app
npm start

# 3. In a separate terminal, start the backend server
npm run server
```

## What changed in this version

- Zoom SDK is now imported via webpack (`import ZoomMtgEmbedded from '@zoom/meetingsdk/embedded'`)
- No more UMD bundle loaded as a `<script>` tag
- No more `window.React` hacks needed
- `public/zoom-sdk/` folder is no longer used or needed
- Panel maximize/restore now syncs to all students in real time
- Page refresh no longer breaks socket room connection
