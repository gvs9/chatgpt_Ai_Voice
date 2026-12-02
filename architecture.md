# System & Prototype Architecture: ChatGPT Smart Voice Notes

> **Grounded In:** [context.md](file:///c:/Users/HP/chatgpt%20AI%20Voice/context.md) and [problemStatement.txt](file:///c:/Users/HP/chatgpt%20AI%20Voice/problemStatement.txt)
> **Scope:** Indian working professionals and job seekers (aged 22–35) on mobile using Indian English (`en-IN`) and code-switched Hinglish (`hi-en`).

---

## 1. Architectural Goals & Design Principles

Every architectural layer maps directly to the root causes identified in [problemStatement.txt](file:///c:/Users/HP/chatgpt%20AI%20Voice/problemStatement.txt):

| Barrier | Architectural Response | Target SLA / Guardrail |
| :--- | :--- | :--- |
| **Noise & Indian-Accent Distrust** | Client-side noise suppression (`RNNoise` / `WebRTC NS` + `VAD`) + `en-IN`/`hi-en` streaming ASR + token-level `<0.85` confidence highlighting & top-3 N-best phonetic chips | `<10%` WER on Hinglish test set; `<=12%` prompts edited; `<=600 ms` P95 finalization (`<300 ms` interim) |
| **Zero Re-Engagement** | Client-side Contextual Nudge Trigger Engine gated by 14-day voice inactivity, `1/week` cap, and auto-mute after `2` dismisses | `>=45%` Nudge CTR within 14 days; `<15%` permanent mute rate |
| **Social & Office Awkwardness** | OS audio output route inspection at submission: strict silent text on Phone Speaker, automatic TTS strictly on Bluetooth/wired headsets | Zero accidental speaker playback; `>=80%` voice prompt completion rate |
| **Core Typing Safety** | Inline composer integration preserving typed drafts without adding binary bloat (`<150 MB` offline ASR explicitly excluded) or gamification | `<1%` variance on text send latency and message volume |

---

## 2. End-to-End System Architecture

The architecture separates **Client-Side Real-Time UX & Guardrails** (where latency, privacy routing, and anti-spam gating live) from **Cloud Streaming ASR, LLM Inference, TTS, and Experimentation Telemetry**.

```mermaid
flowchart TD
    subgraph Client["Mobile Client / Browser Prototype Layer"]
        C1["Chat Composer + 48x48dp Voice Pill"]
        C2["Contextual Nudge State Machine (30s char / 15s backspace / BT commute)"]
        C3["Draft Preserver + Gesture Controller (Hold / Lock / Slide-Cancel)"]
        C4["Client Audio Pipeline (Noise Shield >55 dB or SNR <12 dB + VAD)"]
        C5["Pre-Send Trust Review Card (Confidence <0.85 + 1-Tap N-Best Chips)"]
        C6["Smart Audio Output Router (OS Route Query)"]
        C7["Local Profile & Telemetry Buffer (user_voice_profile)"]
    end

    subgraph Cloud["Cloud Speech, LLM & Telemetry Services"]
        S1["India-Routed Streaming ASR (en-IN / hi-en Whisper Turbo + Top-3 N-Best)"]
        S2["ChatGPT Response Stream (GPT-4o)"]
        S3["Indian-English TTS Stream (en-IN)"]
        S4["Analytics & A/B Experimentation Store (voice_turn_telemetry)"]
    end

    C1 --> C2
    C2 -->|Eligible + Trigger Fired| C1
    C1 --> C3
    C3 -->|Tap-Initiated Audio Only| C4
    C4 -->|Filtered PCM / Opus + noise_filter_active| S1
    S1 -->|"<300 ms Interim + <=600 ms Final + LogProbs"| C5
    C5 -->|Verified Prompt| S2
    S2 -->|Assistant Reply| C6
    C6 -->|"bluetooth_a2dp / bluetooth_hfp / wired_headset"| S3
    S3 -->|"auto_tts_stream (Pause/Mute)"| C1
    C6 -->|"speaker (Office Safe)"| C1
    C2 & C4 & C5 & C6 --> C7
    C7 --> S4
```

---

## 3. Core Subsystems

### 3.1 Contextual Nudge Trigger Engine (Client-Side State Machine)

Implemented purely on-device so zero server round-trips or passive background polling are required.

```mermaid
stateDiagram-v2
    [*] --> EvaluateEligibility
    EvaluateEligibility --> Suppressed : "user_voice_count_14d > 0 OR dismiss >= 2 OR cooldown < 7d"
    EvaluateEligibility --> Armed : "voice_14d == 0 AND dismiss < 2 AND days_since_nudge >= 7"
    Armed --> NudgeVisible : "chars >= 100 in 30s OR backspaces >= 6 in 15s OR BT during IST commute"
    NudgeVisible --> RecordingLocked : "User taps nudge (voice_nudge_tapped)"
    NudgeVisible --> Cooldown7Days : "User dismisses once (dismiss_count = 1)"
    Cooldown7Days --> PermanentMute : "Second dismiss (dismiss_count >= 2)"
    Cooldown7Days --> Armed : "7 days elapsed"
```

- **Eligibility Gate (`evaluateNudgeEligibility`):**
  - `user_voice_count_14d === 0`
  - `nudge_dismiss_count < 2 && !nudge_permanent_mute`
  - `days_since_last_nudge >= 7`
- **Sliding-Window Friction Detectors:**
  - `long_typing`: `>= 100` composer characters typed within a `30s` window.
  - `backspace_burst`: `>= 6` backspace presses within a `15s` window.
  - `bluetooth_commute`: Bluetooth headset connected during Indian commute windows (`07:30–10:30` or `17:30–21:00` IST).
- **Anti-Spam Guarantees:** Hard cap of `1 nudge / 7 days`; automatic permanent mute (`nudge_permanent_mute = true`) after `2` dismissals.

---

### 3.2 Composer Gestures & Preserved Draft Flow

- **Prominent Voice Pill (`48x48 dp`):** Modeled on WhatsApp voice-note muscle memory (`38%` existing habit in target cohort).
- **Gesture State Transitions:**
  - `pointerdown`: Initiates `Hold-to-Speak` (`gesture: "hold"`), activates noise shield if ambient noise exceeds threshold, and preserves any pre-typed composer text (`draftPrefix`).
  - `pointermove` (`dx < -65 px`): Enters visual cancel preview; releasing discards cleanly (`voice_prompt_cancelled`, `cancel_stage: "recording"`).
  - `pointermove` (`dy < -55 px`): Transitions into hands-free `Slide-Up-to-Lock` (`gesture: "lock_tap"`), exposing explicit `Cancel` and `Done` controls.
  - **Draft Merging:** Spoken words append seamlessly onto any preserved typed text without duplicating matching prefixes.

---

### 3.3 Client-Side Audio Pipeline & Streaming ASR Routing

1. **Privacy Constraint:** Microphone capture is strictly tap-initiated—zero passive ambient listening occurs outside active recording sessions.
2. **Noise Shield:**
   - **Production Target:** On-device neural noise suppression (`RNNoise` / `WebRTC NS + VAD`) filters traffic, metro, and office chatter before streaming PCM/Opus frames; flags `noise_filter_active = true` when **ambient > 55 dB** or **SNR < 12 dB**.
   - **Prototype Implementation:** Uses `navigator.mediaDevices.getUserMedia` with `{ noiseSuppression: true, echoCancellation: true, autoGainControl: true }` and an `AudioContext` `AnalyserNode` to drive live waveform FFT bars and real-time dB floor checks, alongside simulated ambient presets (`42 dB`, `68 dB`, `74 dB`).
3. **Indian-English & Hinglish ASR (`en-IN`, `hi-en`):**
   - **Production Target:** Routes India-locale streams to Whisper Turbo fine-tuned on Indian-English + code-switched Hinglish corpora, streaming interim captions in `<300 ms` and returning token log-probabilities plus top-3 N-best phonetic alternatives for any token `<0.85` confidence.
   - **Prototype Implementation:** Dual-engine support—**Live Browser Microphone** (`SpeechRecognition` / `webkitSpeechRecognition` with `lang = "en-IN"`, `interimResults = true`) and **Interactive Hinglish Demo** streaming (`210 ms/word` chunks), both routed through `analyzeTranscriptTokens()` for `<0.85` token detection and N-best phonetic chip generation.

---

### 3.4 Pre-Send Trust Review & 1-Tap Word Fix

```mermaid
flowchart LR
    ASR["ASR Finalized Transcript + Token Confidences"] --> Gate{"Any token < 0.85 OR prompts_completed < 5 OR auto_send == false?"}
    Gate -->|Yes| Review["Show Pre-Send Trust Review Card"]
    Gate -->|No| AutoSend["Instant Send to ChatGPT"]
    Review --> Amber["Tap Amber Token -> Top-3 Phonetic Chips"]
    Review --> Edit["Direct Inline Keyboard Edit"]
    Review --> Append["+ Speak more (Locks Mic & Appends)"]
    Review --> Discard["Trash -> Cancel (cancel_stage: preview)"]
    Review --> Send["1-Tap Send"]
    Amber & Edit --> Diff["Emit voice_transcript_edited (char_diff_pct)"]
```

- **Graduation Logic:** Power users with `voice_prompts_completed >= 5`, `auto_send_high_confidence = true`, and zero tokens `<0.85` bypass the review step for low-friction speed.
- **Edit Tracking:** Every chip replacement or inline keyboard edit calculates character Levenshtein diff (`computeCharDiffPct`) to monitor the `<=12%` edit-rate accuracy target.

---

### 3.5 Smart Privacy-Aware Audio Output Routing & Feedback Loop

```mermaid
sequenceDiagram
    participant U as User
    participant R as Smart Audio Router
    participant TTS as en-IN TTS Engine
    participant FB as Feedback Widget

    U->>R: Submit verified voice prompt
    R->>R: Query active OS audio route
    alt route in {bluetooth_a2dp, bluetooth_hfp, wired_headset}
        R->>U: Render streaming text + Earphones pill (1.25x + Pause/Mute)
        R->>TTS: Trigger auto_tts_stream (auto_tts_headphone)
    else route == speaker (Office / Public Safe)
        R->>U: Render text_only + "Speaker: Silent reply · Tap Listen" (auto_silent_speaker)
        opt User manually taps Listen
            U->>TTS: Trigger manual_read_aloud
        end
    end
    opt First 3 completed voice turns
        R->>FB: Show "Caught your voice clearly? [Yes] [No]"
        FB-->>U: On No -> Select tag (accent | noise | slow)
    end
```

---

## 4. Data Models & Event Instrumentation

### 4.1 User Profile Schema (`user_voice_profile`)

```json
{
  "auto_send_high_confidence": false,
  "preferred_voice_lang": "hi-en",
  "tts_auto_on_headphone": true,
  "nudge_cooldown_until": "2026-12-09",
  "nudge_permanent_mute": false
}
```

### 4.2 Turn Telemetry Schema (`voice_turn_telemetry`)

```json
{
  "session_id": "sess_481920",
  "trigger_source": "nudge_long_typing",
  "duration_ms": 4200,
  "asr_latency_ms": 392,
  "ambient_noise_db": 68,
  "edit_distance_ratio": 0.045,
  "audio_output_route": "speaker",
  "completion_status": "sent"
}
```

### 4.3 Event Instrumentation Contract

| Category | Event Name | Key Properties |
| :--- | :--- | :--- |
| **Discovery** | `voice_nudge_shown` | `trigger_type`: `long_typing` \| `backspace_burst` \| `bluetooth_commute` \| `lapsed_tryer` |
| **Discovery** | `voice_nudge_tapped` | `trigger_type` |
| **Discovery** | `voice_nudge_dismissed` | `trigger_type`, `nudge_dismiss_count`, `permanent_mute` |
| **Recording & Trust** | `voice_record_started` | `gesture`: `hold` \| `lock_tap` |
| **Recording & Trust** | `voice_noise_filter_active` | `ambient_db_bucket`, `ambient_db` |
| **Recording & Trust** | `voice_transcript_rendered` | `latency_ms`, `detected_lang` (`en-IN` \| `hi-en` \| `hi`), `low_confidence_tokens` |
| **Recording & Trust** | `voice_transcript_edited` | `char_diff_pct`, `method` (`1_tap_chip` \| `keyboard`) |
| **Recording & Trust** | `voice_prompt_sent` | `detected_lang`, `edit_ratio` |
| **Recording & Trust** | `voice_prompt_cancelled` | `cancel_stage`: `recording` \| `preview` |
| **Output & Feedback** | `voice_reply_mode_selected` | `mode`: `auto_silent_speaker` \| `auto_tts_headphone` \| `manual_read_aloud` |
| **Output & Feedback** | `voice_quality_feedback` | `rating`: `thumbs_up` \| `thumbs_down`, `reason_tag`: `accent` \| `noise` \| `slow` |

---

## 5. Prototype Module & Runtime Topology

Because the prototype targets zero runtime installation dependencies (`node` and `python` are not required), it runs as a modular vanilla web application served over `localhost` via `.NET HttpListener`:

| Component | File | Responsibility |
| :--- | :--- | :--- |
| **UI Shell & Workbench** | [index.html](file:///c:/Users/HP/chatgpt%20AI%20Voice/index.html) | Mobile ChatGPT 4o viewport (`398px` frame), nudge pill, recording overlay, pre-send review card, and 3-tab PM/Engineering Workbench (`Simulator & Context`, `State & Events`, `KPIs & Spec`). |
| **Visual System** | [styles.css](file:///c:/Users/HP/chatgpt%20AI%20Voice/styles.css) | Wireframe-aligned mobile light theme, amber low-confidence underlines, emerald noise-shield indicators, and responsive dark engineering workbench. |
| **Domain & State Engine** | [engine.js](file:///c:/Users/HP/chatgpt%20AI%20Voice/engine.js) | Exposes `window.SmartVoiceEngine`: `PERSONA_TEMPLATES`, `DEMO_UTTERANCES`, `PRESET_SCENARIOS`, `evaluateNudgeEligibility`, `analyzeTranscriptTokens`, `resolveAudioOutputRoute`, `computeCharDiffPct`, `generateAssistantReply`, and `localStorage` persistence (`cgpt_smart_voice_notes_state_v1`). |
| **Controller & Media I/O** | [app.js](file:///c:/Users/HP/chatgpt%20AI%20Voice/app.js) | Pointer gesture handling (`Hold` / `Slide-Up` / `Slide-Left`), 30s/15s sliding-window friction trackers, `Web Audio API` waveform & noise floor monitoring, `Web Speech API` (`en-IN`) live capture, `SpeechSynthesis` TTS playback, and real-time KPI computation. |
| **Local HTTP Server** | [start-prototype.ps1](file:///c:/Users/HP/chatgpt%20AI%20Voice/start-prototype.ps1) & [start-prototype.bat](file:///c:/Users/HP/chatgpt%20AI%20Voice/start-prototype.bat) | Static file server on `http://localhost:8080/` with path-traversal protection so `getUserMedia` and `SpeechRecognition` run in a secure `localhost` context. |

---

## 6. Production Experimentation & Rollout Architecture

- **Experiment Design:** 2-arm randomized controlled A/B test (`50%` Control / `50%` Treatment) across active India iOS + Android mobile users, stratified by prior voice status (`Never Tried`, `Lapsed Tryer`, `Regular Voice User`).
- **Duration & Ramp:** 21-day experiment (`7` days activation + `14` days W2/W3 retention) following phased rollout (`10% -> 25% -> 50%`).
- **Ship Criteria (`p < 0.05`):**
  - `>=20%` relative lift in `% of Sessions Using Voice Input` (toward 60-day `+35%` North Star target)
  - `>=15%` lift in W2 Voice Retention among Lapsed Tryers
  - Zero regression (`<1%` variance) on text send volume
  - `<=600 ms` P95 ASR latency and `<15%` permanent nudge mute rate
- **Explicit V1 Non-Goals:** Regional vernacular ASR/TTS beyond `en-IN`/Hinglish, full-duplex conversational call overhaul, desktop/web-first voice focus, gamified streaks/leaderboards, and `>150 MB` offline on-device speech models.
