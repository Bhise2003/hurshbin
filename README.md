# Hurshbin Training Dashboard

A full-featured React web application for interactive online teaching sessions.

## ✅ Features

| Feature | Library | Status |
|---------|---------|--------|
| Draggable & resizable panels | react-grid-layout | ✅ |
| Zoom live meetings | Zoom Web SDK + iframe | ✅ |
| Canvas whiteboard | react-konva + Konva.js | ✅ |
| Real-time whiteboard sync | Socket.io | ✅ |
| Video player | react-player | ✅ |
| PDF viewer + annotations | react-pdf | ✅ |
| Screen recording | MediaRecorder API | ✅ |
| Cloud recording upload | Firebase Storage | ✅ |
| Reinforcement meter | Custom + Socket.io sync | ✅ |
| Google authentication | Firebase Auth | ✅ |
| Teacher/Student roles | Firebase Firestore | ✅ |
| Session score save | Firebase Firestore | ✅ |
| Lesson library | Custom | ✅ |
| Per-lesson notes | localStorage | ✅ |
| Mobile responsive | CSS Grid | ✅ |

## 🚀 Quick Start

### 1. Install dependencies
```bash
npm install
```

### 2. Configure Firebase
- Go to console.firebase.google.com
- Create project "hurshbin-dashboard"
- Register a Web App → copy config values
- Enable Authentication → Google sign-in
- Enable Firestore Database → Start in test mode
- Enable Storage

Open `.env` and fill in your Firebase values.

### 3. Start the Socket.io server (for real-time whiteboard)
```bash
cd server
npm install
node index.js
# Server runs on http://localhost:3001
```

### 4. Start the React app
```bash
# In project root:
npm start
# App runs on http://localhost:3000
```

## 📁 Project Structure

```
hurshbin-dashboard/
├── .env                          ← Your private API keys
├── .env.example                  ← Template (safe to commit)
├── package.json
├── server/                       ← Socket.io backend
│   ├── index.js
│   └── package.json
└── src/
    ├── App.jsx
    ├── services/
    │   ├── firebase.js           ← Firebase Auth + Firestore + Storage
    │   └── socket.js             ← Socket.io client
    ├── context/
    │   └── AppContext.jsx        ← Global state
    └── components/
        ├── Auth/LoginPage.jsx    ← Google login + role selection
        ├── Header/Header.jsx     ← Top bar + recording + profile
        ├── Dashboard/Dashboard.jsx  ← Draggable react-grid-layout
        ├── QuadrantPanel/        ← Reusable panel wrapper
        ├── quadrants/
        │   ├── ZoomPanel.jsx     ← Zoom meeting (join/host)
        │   ├── WhiteboardPanel.jsx ← react-konva + Socket.io
        │   ├── VideoPanel.jsx    ← react-player YouTube
        │   └── LibraryPanel.jsx  ← react-pdf + notes
        └── ReinforcementMeter/   ← Rating bar + Firestore save
```

## 🔧 Tech Stack

- **Frontend**: React 18, Context API
- **Drag & Resize**: react-grid-layout
- **Whiteboard**: react-konva (Konva.js)
- **Real-time**: Socket.io
- **Video**: react-player
- **PDF**: react-pdf
- **Backend**: Firebase Auth, Firestore, Storage
- **Meetings**: Zoom Web SDK

## 🌐 Deploy

### Frontend (Vercel)
```bash
npm run build
vercel --prod
```

### Backend / Socket server (Railway)
```bash
# Push server/ folder to Railway
# Set environment port to 3001
# Update REACT_APP_SOCKET_URL in Vercel env vars
```
