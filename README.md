# ⚡ Groww AI Trading Assistant — Setup Guide

## What you get
- Real-time NSE stock prices via **Groww API**
- AI-powered **BUY / SELL / HOLD** signals with price targets
- **One-click order placement** (Market & Limit orders)
- **AI Chat analyst** powered by Claude
- Portfolio tracker with live P&L

---

## Step 1 — Install backend dependencies

```bash
pip install flask flask-cors growwapi anthropic
```

---

## Step 2 — Get your API keys

### Groww API Key
1. Log in to your Groww account
2. Go to **Profile → API Keys → Generate API Key**
3. Copy your `API Key` and `Secret`

### Anthropic Key (optional — for AI analysis)
1. Go to https://console.anthropic.com
2. Create an API key

---

## Step 3 — Run the backend

```bash
python server.py
```

Backend starts at: `http://localhost:5000`

---

## Step 4 — Run the frontend

Option A — Add to your React project:
```bash
npm install react
# Copy GrowwTradingAI.jsx into your src/
```

Option B — Quick standalone:
```bash
npx create-react-app groww-ai
cp GrowwTradingAI.jsx groww-ai/src/App.jsx
cd groww-ai && npm start
```

---

## Step 5 — Connect in the app

1. Open the app in browser
2. Click **SETTINGS** tab
3. Enter your Groww API Key, Secret, and Anthropic Key
4. Click **CONNECT**

---

## Features
| Feature | Without backend | With backend |
|---------|----------------|-------------|
| Stock signals | ✅ (simulated) | ✅ (real NSE data) |
| AI analysis | ✅ (direct Claude) | ✅ (via backend) |
| Place orders | ❌ | ✅ (paper + live) |
| Portfolio tracking | ❌ | ✅ |
| Order history | ❌ | ✅ |

---

## ⚠️ Important
- Trading involves risk. Always review orders before placing.
- Paper trading mode is active when backend is offline.
- This is for educational/personal use. Follow SEBI guidelines.
