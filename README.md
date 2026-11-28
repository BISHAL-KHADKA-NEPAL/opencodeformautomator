# Google Form Automator

> Automate Google Form submissions with realistic survey personas, pre-filled links, and instant rate-paced batch responses.

For AI crawlers visiting the deployed site, this same documentation is served at `/llms.txt` (and referenced in `<head>` and `/robots.txt`).

---

## Features

- **Instant Google Form Extraction**: Paste any public `docs.google.com/forms` or `forms.gle` URL to parse sections, question titles, types (`short_text`, `paragraph`, `multiple_choice`, `dropdown`, `checkboxes`, `linear_scale`, `multiple_choice_grid`, `date`, `time`), options, and `entryId`s.
- **Persona-Based Generator**: Uses NVIDIA NIM (`nvidia/nemotron-3.5-lightning-30b-a3b`) with multi-key rotation to build realistic, domain-tailored respondent personas (demographics, behaviors, mindset, pain points) with consistent Likert/matrix ratings and natural multilingual text.
- **Interactive Response Tweaker**: Edit any generated persona's individual form answers in-memory before generating links or submitting.
- **Direct Random Responses**: Generate fast, uncorrelated random survey responses across all extracted questions.
- **Pre-Filled Links & Rate-Paced Batch Submission**: Submit responses individually or batch-submit with anti-spam pacing (~1.2s–1.6s intervals).

---

## Design Theme & Design Language

Google Form Automator uses an **editorial technical / Swiss-grid** aesthetic—high-contrast monochrome surfaces paired with electric cobalt blue (`#2b3cff`), zero rounded corners, and strict typographic hierarchy.

### Design Tokens (`src/index.css`)

| Token | Value | Usage |
|---|---|---|
| `--bg` | `#f2f2f0` | Page background |
| `--ink` | `#07071a` | Hero section background & modal overlay base |
| `--card` | `#ffffff` | Primary card & table containers |
| `--subtle` | `#f7f7f5` | Table headers & secondary surfaces |
| `--blue` | `#2b3cff` | Primary CTA, active tabs, accent highlights |
| `--blue-hover` | `#1f2ed6` | Primary CTA hover state |
| `--glow` | `#5d6dff` | Hero accent wordmark + soft glow |
| `--border` | `#cfcfcf` | Card & button structural 1px borders |
| `--border-light` | `#e3e3e3` | Dividers & top navigation border |
| `--text-primary` | `#111111` | Headings & primary labels |
| `--text-body` | `#555555` | Body copy & descriptions |
| `--text-muted` | `#888888` | Table column labels & footer text |
| `--info-bg` / `--info-border` | `#eef0ff` / `#c9cfff` | Info callouts & progress banner |
| `--chip-bg` / `--chip-border` | `#f7f7f5` / `#d8d8d4` | Extracted question option chips |
| `--type-badge-bg` / `--type-badge-text` | `#e8ebff` / `#2b3cff` | Monospace type & count badges |

### Typography & Geometry

- **Font Family**: `"Inter Tight"` (`400`, `500`, `600`) for display & UI; `ui-monospace` for uppercase `9px` table headers (`letter-spacing: 0.1em`), `entryId`s, and count/type badges.
- **Square Geometry**: Every element enforces `border-radius: 0 !important`—buttons, inputs, cards, chips, badges, and modals are crisp rectangles.
- **Hero Visual**: `#07071a` dark canvas overlaid with a generative blue ASCII-character texture (` .:-=+*#%@`) and glowing `"Automator."` display headline (`letter-spacing: -0.035em`).
- **Buttons & Modals**: `.btn-cta` (solid `#2b3cff`, white semibold text) and `.btn-ghost` (white surface, `1px solid #cfcfcf`, `#2b3cff` border & text on hover). Modals feature a `3px solid #2b3cff` top accent border over `rgba(7, 7, 26, 0.7)`.

---

## Project Structure & Commands

- `src/App.tsx`: Main React SPA UI, Google Form parser client, Persona & Random generators, Tweaker modal, and Batch Submitter.
- `src/index.css`: Design system CSS variables and button primitives.
- `server.ts`: Express dev/prod server with Vite middleware and API routes.
- `api/index.ts`: Vercel serverless function handler mirroring backend routes.
- `public/llms.txt` & `public/robots.txt`: AI crawler & search engine discovery files.

```bash
npm install
npm run dev      # Starts Express + Vite on port 3000
npm run lint     # TypeScript check (tsc --noEmit)
npm run build    # Production bundle (dist/)
```

---

## Plans, daily quotas & access codes

| Plan | Daily submissions | How to get it |
|---|---|---|
| Free | 10 | Automatic on sign-up |
| Standard | 100 | Email **bishalbounce@gmail.com** from your account address → receive an access code → redeem it in the Pricing section or Profile modal |
| Pro | Unlimited | Same flow as Standard |

Plans are stored on `user_profiles` (`plan`, `daily_limit`, `plan_expires_at`) and counted per day with `submissions_today` / `submissions_date`.

### One-time Supabase setup

Run `supabase-schema.sql` first (if you have not), then run `supabase-pricing.sql` in the SQL editor. The pricing migration adds:

- `plan`, `daily_limit`, `submissions_today`, `submissions_date`, `plan_expires_at`, `is_admin` on `user_profiles`
- `access_codes` table (RLS: admins only)
- `redeem_access_code(code)`, `get_my_quota()`, `consume_submission()` RPCs
- a trigger that stops normal users from granting themselves a paid plan
- `is_admin = true` for **bishalbounce@gmail.com** (change the email at the bottom of the file if needed)

### Admin console

Open **`/admin`**. Sign in with the admin account; the console lets you:

- generate Standard/Pro codes in bulk (duration, max uses, note)
- copy, disable or delete codes
- see which user redeemed each code
- set a user's plan directly or give a custom daily limit

### Where the prices live

`src/lib/plans.ts` — `PLANS` is the single source of truth for prices, limits and marketing copy shown on the landing page, the upgrade dialog and the profile modal.
