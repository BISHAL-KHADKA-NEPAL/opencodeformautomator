# Form Automator - Documentation

This document describes the complete architecture, concepts, and deployment guide for developers.

## Architecture Overview

The application is a Full-Stack React Application built with Vite and an Express backend server.

- **Frontend:** React 19, Tailwind CSS (v4), Lucide React (for icons), and Motion (for animations). Purely client-side and standalone — zero database or third-party authentication required.
- **Backend:** Express server (`server.ts` / `/api/index.ts` on Vercel) that handles Google Form HTML fetching and extraction, AI persona generation, random responses generation, and auto-submissions.
- **AI Integration:** NVIDIA NIM API (`nvidia/nemotron-3.5-lightning-30b-a3b` via `https://integrate.api.nvidia.com/v1/chat/completions`) for generating realistic personas and random survey responses tailored to the Google Form's structural context.

## How It Works

1. **URL Submission & HTML Scraping:** 
   The user submits a Google Form URL. The system calls `/api/fetch-html` (or fallback) to fetch and parse the Google Form's raw HTML structure, extracting the questions, sections, types, options, and entry IDs (`FB_PUBLIC_LOAD_DATA_`).
   
2. **AI Persona Generation:**
   The user requests a specific number of personas. The frontend sends the structured questions to the Express backend (`/api/generate-personas`). The backend calls NVIDIA NIM (`nvidia/nemotron-3.5-lightning-30b-a3b`) with multi-key rotation and strict JSON formatting to generate realistic personas. These personas include demographic data, pain points, and specific string answers mapping to the Google Form's `entryId`s.

3. **Direct Random Responses:**
   Alternatively, users can generate independent, uncorrelated random survey responses directly across multiple questions.

4. **Prefilled URL Generation & Direct Submissions:**
   The application constructs Google Form prefilled URLs by appending `&entry.[id]=[answer]` query parameters to the base form URL. Users can submit responses directly in batch with anti-spam rate pacing or open them individually.

## Running the Application

1. Provide the following variables to your environment:
   - `NVIDIA_API_KEY`: Your NVIDIA NIM API key for generating personas (can also use `NVIDIA_API_KEY_2`, `NVIDIA_API_KEY_3`, etc. for key rotation and quota failover).
2. In Development: The server automatically runs via `tsx server.ts` starting both Express and Vite.
3. In Production: Run `npm run build` followed by `npm run start`.

---

## Deploying to Vercel (Complete Step-by-Step Guide)

When deploying this project to Vercel, follow these steps:

### Step 1: Push / Import to GitHub & Vercel
1. Push your project files to your GitHub repository (including `vercel.json` and `/api/index.ts`).
2. Go to [vercel.com](https://vercel.com) and click **"Add New..."** → **"Project"**.
3. Import your GitHub repository.

### Step 2: Configure Environment Variables in Vercel
Before clicking Deploy (or under **Project Settings → Environment Variables**), add your NVIDIA API keys:

| Variable Name | Value | Purpose |
|---|---|---|
| `NVIDIA_API_KEY` | `nvapi-...` | Your NVIDIA NIM API Key |
| `NVIDIA_API_KEY_2` | `nvapi-...` *(optional)* | Backup key #2 for auto-rotation & quota failover |
| `NVIDIA_API_KEY_3` | `nvapi-...` *(optional)* | Backup key #3 |
| `NVIDIA_API_KEY_4` | `nvapi-...` *(optional)* | Backup key #4 |
| `NVIDIA_API_KEY_5` | `nvapi-...` *(optional)* | Backup key #5 |
| `NVIDIA_API_KEY_6` | `nvapi-...` *(optional)* | Backup key #6 |

### Step 3: Vercel Build & Output Settings
- **Framework Preset:** Vite
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Install Command:** `npm install`

### Step 4: Deploy / Redeploy
Your deployment will generate personas and process Google Forms with zero external database dependencies!
