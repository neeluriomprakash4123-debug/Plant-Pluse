# PlantPulse: AgroVision — Full-Stack Crop Disease Detection & Farmer Advisory

Developed as part of the **Societal Internship Project (SIP), Woxsen University, Hyderabad (Academic Year 2025–2029)**.

## Key Features
- **AI Leaf Disease Diagnosis**: Upload or capture a leaf photo (or test built-in field samples) with real-time HTML5 Canvas RGB/chlorosis/necrosis/rust/mildew telemetry.
- **Multilingual Output & Voice Readout**: Full interface, disease causes, preventive steps, and pesticide dosage in **English**, **తెలుగు (Telugu)**, and **हिन्दी (Hindi)**, with one-click browser speech output.
- **Hybrid + Fallback Reliability**:
  - **Full-Stack Server Mode**: Node.js REST API (`/api/analyze`, `/api/scans`, `/api/diseases`, `/api/health`) + persistent scan history (`data/scans.json`) + optional Google Gemini Vision (`GEMINI_API_KEY`).
  - **Independent Fallback Mode**: Automatically runs the built-in **AgroVision-QAT Fallback Engine** when cloud APIs fail or when deployed standalone on **GitHub Pages** without a backend!

## 1. Run Locally (`localhost:3000`)
Requires **Node.js 20+** (zero `npm install` needed):
```bash
npm start
```
Open: https://plantpulse-agrovision.onrender.com

Run automated API tests:
```bash
npm test
```

## 2. Run Independently on GitHub Pages (Static + Offline Fallback)
This repository includes `.github/workflows/deploy-pages.yml`!
1. Create a new GitHub repository and push this folder to `main`.
2. Go to **Repository → Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
3. Wait ~30 seconds for the workflow to finish. Your site goes live at:
   `https://<your-github-username>.github.io/<repo-name>/`
4. It runs **100% independently** in the browser using `public/js/agrovision-core.js` and `localStorage`.

## 3. Convert Localhost to an Independent Public Link
- **Option A — Instant Tunnel (Temporary Public URL from Localhost)**:
  ```bash
  npx cloudflared tunnel --url http://localhost:3000
  ```
- **Option B — Permanent Full-Stack Cloud URL (Free via GitHub + Render)**:
  Connect your GitHub repository on Render (`render.yaml` is already included).
  You can also connect the GitHub Pages frontend to your Render backend by opening:
  `https://<username>.github.io/<repo>/?api=https://<your-app>.onrender.com`
