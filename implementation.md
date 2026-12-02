# Phase-Wise Implementation Plan: ChatGPT Smart Voice Notes

> **Derived From:** [context.md](file:///c:/Users/HP/chatgpt%20AI%20Voice/context.md) and [architecture.md](file:///c:/Users/HP/chatgpt%20AI%20Voice/architecture.md)
> **Target Cohort:** Urban and Tier-1 / Tier-2 Indian working professionals (77%) and job seekers (23%), aged 22–35, on mobile (`en-IN` and code-switched `hi-en`).

---

## 1. Implementation Roadmap Overview

```mermaid
flowchart LR
    P0["Phase 0: Local Interactive Prototype (Done)"] --> P1["Phase 1: Design, ASR Benchmark & Schema Sign-Off (Weeks 1-2)"]
    P1 --> P2["Phase 2: Mobile Client, Audio Pipeline & Nudge Engine (Weeks 3-5)"]
    P2 --> P3["Phase 3: Device Lab, QA & India Dogfooding (Week 6)"]
    P3 --> P4["Phase 4: Phased Rollout & 21-Day A/B Experiment (Weeks 7-8)"]
    P4 --> P5["Phase 5: Post-GA & Deferred Phase 2 Backlog"]
```

---

## 2. Phase 0 — Local Working Prototype (Completed in Workspace)

Before native iOS/Android engineering begins, a zero-dependency interactive prototype validates the end-to-end UX, state machine, telemetry contract, and privacy routing rules.

### Delivered Artifacts
- **Product & Spec Baseline:** [problemStatement.txt](file:///c:/Users/HP/chatgpt%20AI%20Voice/problemStatement.txt), [context.md](file:///c:/Users/HP/chatgpt%20AI%20Voice/context.md), [architecture.md](file:///c:/Users/HP/chatgpt%20AI%20Voice/architecture.md).
- **Mobile UI & Workbench:** [index.html](file:///c:/Users/HP/chatgpt%20AI%20Voice/index.html) and [styles.css](file:///c:/Users/HP/chatgpt%20AI%20Voice/styles.css) implementing Wireframes 1–4 alongside a 3-tab simulator (`Simulator & Context`, `State & Events`, `KPIs & Spec`).
- **Client State Machine & Logic:** [engine.js](file:///c:/Users/HP/chatgpt%20AI%20Voice/engine.js) and [app.js](file:///c:/Users/HP/chatgpt%20AI%20Voice/app.js) implementing persona presets (`Aarav`, `Priya`, `Vikram`), sliding-window typing/backspace friction detection, `48x48 dp` Hold/Lock/Slide-Cancel gestures, preserved text drafts, Web Audio noise-floor estimation + Demo/Live `en-IN` ASR streaming, `<0.85` amber token highlighting with 1-tap phonetic alternates, `+ Speak more`, OS audio route switching (`auto_silent_speaker` vs. `auto_tts_headphone`), and post-turn feedback (`Yes`/`No` + `accent`/`noise`/`slow`).
- **Local Secure-Context Runner:** [start-prototype.ps1](file:///c:/Users/HP/chatgpt%20AI%20Voice/start-prototype.ps1) and [start-prototype.bat](file:///c:/Users/HP/chatgpt%20AI%20Voice/start-prototype.bat) serving `http://localhost:8080/`.

---

## 3. Phase 1 — Design Sign-Off, ASR Baseline & Telemetry Contract (Weeks 1–2)

**Goal:** Lock UX flows, verify Indian-English/Hinglish ASR accuracy & latency feasibility, and approve the analytics event schema before mobile sprint build.

### Workstreams & Tasks
1. **Product Design & Usability Validation:**
   - Finalize high-fidelity mobile specs for Wireframes 1–4 (Contextual Nudge Pill, Active Recording Bar with Noise Shield, Pre-Send Trust Review + 1-Tap Word Fix, Privacy-Aware Reply & Feedback Loop).
   - Run lightweight usability testing with 8 working professionals / job seekers validating Hold-vs-Lock ergonomics and office privacy perception.
2. **ML / Audio Engineering Benchmark:**
   - Benchmark fine-tuned Whisper Turbo (`en-IN` + code-switched Hinglish) across 500 noisy Indian working-professional audio clips (`60–75 dB`: traffic, metro, moving cabs, open office).
   - Verify token-level log-probability calibration and top-3 N-best phonetic candidate extraction for tokens `<0.85` confidence.
3. **Data Science & Schema Governance:**
   - Approve `user_voice_profile` and `voice_turn_telemetry` schema additions and register all 11 instrumentation events in staging.
   - Pre-register 21-day A/B experiment power calculations and Sample Ratio Mismatch (SRM) alerts.

### Phase 1 Exit Criteria
- Hinglish ASR benchmark achieves **<10% WER** on the 500-clip noisy test set.
- Streaming endpoint demonstrates **<300 ms** interim chunk latency and **<=600 ms P95** finalization.
- Event schema and privacy sign-off (strict tap-initiated mic permission; zero passive ambient listening) approved.

---

## 4. Phase 2 — Core Mobile Client & Cloud Pipeline Build (Weeks 3–5)

**Goal:** Implement the complete "ChatGPT Smart Voice Notes" feature across iOS and Android without regressing standard text composer performance.

### Module-by-Module Build Plan

| Module | Engineering Tasks | Technical Spec & Thresholds |
| :--- | :--- | :--- |
| **2A. Composer & Voice Pill** | Upgrade primary chat composer mic into a `48x48 dp` circular pill; implement `Hold-to-Speak`, `Slide-Up-to-Lock`, `Slide-Left-to-Cancel`, haptic start/stop/cancel feedback, and draft preservation (`draftPrefix`). | Zero frame-rate or latency regression (`<1%` variance) on standard text send flows. |
| **2B. Client Audio & Noise Shield** | Integrate lightweight on-device `RNNoise` / `WebRTC NS + VAD` pre-processing prior to PCM/Opus streaming; render `"Background noise filtered"` badge dynamically. | Flag `noise_filter_active = true` when **ambient > 55 dB** or **SNR < 12 dB**; tap-initiated mic only. |
| **2C. Streaming ASR & Pre-Send Review** | Connect India-locale (`en-IN`, `hi-IN`) streaming ASR endpoint; render live `<300 ms` captions; display Pre-Send Trust Review card with amber-underlined tokens (`<0.85`), top-3 1-tap phonetic chips, `+ Speak more` append, Trash discard, and `"Auto-send when accuracy is high"` toggle. | Show review whenever any token confidence `<0.85` OR during user's first `5` voice prompts. |
| **2D. Contextual Nudge Engine** | Build client-side state machine evaluating eligibility and sliding-window triggers (`30s` char counter, `15s` backspace counter, IST Bluetooth commute detector) with persistence in `user_voice_profile`. | Eligible iff `user_voice_count_14d == 0 && nudge_dismiss_count < 2 && days_since_last_nudge >= 7`; auto-mute after `2` dismisses; `1/week` cap. |
| **2E. Privacy Audio Router & Feedback** | Query native OS audio output port upon prompt submission; route speaker to silent text + manual `"Listen"` CTA and headphones to `en-IN` `auto_tts_stream` with Pause/Mute; render post-turn `"Caught your voice clearly? Yes / No"` card for first 3 voice turns. | Earphone routes: `{bluetooth_a2dp, bluetooth_hfp, wired_headset}`; tags on `No`: `accent`, `noise`, `slow`. |

### Phase 2 Exit Criteria
- All 5 modules integrated behind feature flags on iOS & Android builds.
- Staging dashboard verifies all 11 events (`voice_nudge_shown` through `voice_quality_feedback`) and `voice_turn_telemetry` payloads fire accurately with zero PII/audio leaks when mic is idle.

---

## 5. Phase 3 — Device Lab QA & Internal India Dogfooding (Week 6)

**Goal:** Stress-test real-world Indian network, noise, and Android OEM hardware quirks and close open product decisions prior to external rollout.

### Workstreams & Tasks
1. **Android OEM & Hardware Validation (Week 4–6 Device Lab):**
   - Validate OS Bluetooth routing accuracy across top Indian Android OEMs (Samsung, Xiaomi, OnePlus, Vivo).
   - Confirm earbuds/wired headsets are reliably distinguished from car infotainment or smartwatches before firing `auto_tts_stream`.
2. **Real-World Environment Dogfooding (150+ India Employees & Beta Testers):**
   - Test across Bengaluru, Mumbai, and Pune cabs, metro stations, street traffic (`60–75 dB`), open offices, and throttled 4G mobile networks.
   - Profile battery overhead of client-side `RNNoise`/`VAD` and verify P95 transcription latency `<=600 ms` on 4G.
3. **Resolve Open Product Questions via Dogfooding Data:**
   - **Auto-Send Graduation:** Decide between automatic graduation to `"Instant Send on Release"` after `5` consecutive unedited voice prompts vs. explicit opt-in toggle only.
   - **Hinglish Script Preference:** Evaluate Romanized Hinglish verbatim display vs. optional `"Polish to English"` chip based on user edit rate (`<=12%` target).
4. **Support & Trust Readiness:**
   - Publish Help Center FAQ (*"How Smart Voice Notes & Hinglish Review work"*) and brief India support queues on mic permission recovery UX.

### Phase 3 Exit Criteria
- P95 streaming transcription latency `<=600 ms` on Indian 4G and Hinglish WER `<10%` in `60–75 dB` field clips.
- Zero critical OEM Bluetooth auto-play leaks on phone speakers.
- Auto-send graduation rule and Hinglish display preference locked for A/B launch.

---

## 6. Phase 4 — Phased Rollout & 21-Day Experimentation (Weeks 7–8+)

**Goal:** Safely ramp traffic and measure causal impact against North Star, activation, retention, accuracy, and guardrail metrics.

### Rollout Ramp Schedule
1. **Ramp Step 1 (`10%` India mobile traffic):** Monitor crash rates, mic permission drop-off, text composer latency regression (`<1%`), and telemetry volume sanity.
2. **Ramp Step 2 (`25%` -> `50%` Treatment vs. `50%` Control):** Run 2-arm randomized controlled A/B experiment stratified by prior voice status (`Never Tried`, `Lapsed Tryer`, `Regular Voice User`).
3. **Measurement Window (21 Days):** `7` days activation + `14` days W2/W3 retention measurement, followed by 14-day primary readout and W2 retention validation before full GA.

### Go / No-Go Ship Criteria (`p < 0.05`)

| Metric Category | Ship Gate / 60-Day Target | Rollback Trigger |
| :--- | :--- | :--- |
| **North Star (`% Sessions Using Voice Input`)** | `>=20%` relative lift in 21-day readout (scaling to `+35%` / `>=10.8%` at 60 days) | Flat or negative lift across stratified cohorts |
| **W2 Voice Retention (Lapsed Tryers)** | `>=15%` lift in W2 retention (60-day target `>=42%` overall; `55%+` among tryers) | Repeat churn back to `0%` voice default |
| **Discoverability & Activation** | `>=45%` Nudge CTR within 14 days; `>=80%` Voice Prompt Completion Rate | Completion `<70%` due to review/recording friction |
| **Accuracy & Latency** | `<=12%` prompts edited; `<=600 ms` P95 ASR latency on Indian 4G | P95 latency `>750 ms` or edit rate `>18%` |
| **Guardrails (Friction & Core UX)** | `<15%` permanent nudge mute rate; `<1%` variance on text send volume/latency | Permanent mute `>=15%`, uninstall spike `>=1%`, or text send regression |

---

## 7. Phase 5 — Post-GA Backlog & Explicit V1 Scope Guardrails

### Deferred to Phase 2 (After V1 Ship Criteria Pass)
- **Dedicated Commute & Hands-Free Full-Duplex Mode:** Full-screen Bluetooth-triggered conversational mode with low-latency Indian-accent barge-in.
- **Regional Vernacular Expansion:** Dedicated foundational ASR/TTS models for Tamil, Telugu, Bengali, Marathi, and other regional languages beyond `en-IN` and `hi-en`.

### Explicitly Out of Scope (Do Not Build in V1)
- Desktop / Web-first voice redesign (`69%` of target users are mobile-first).
- Gamification streaks, badges, or social leaderboards (undermines workplace credibility for 22–35 professionals).
- Heavy `>150 MB` offline on-device speech recognition binary bloat.
