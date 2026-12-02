/**
 * Core Voice & Chat Engine for ChatGPT Smart Voice Notes
 */
(function (global) {
  "use strict";

  const STORAGE_KEY = "cgpt_smart_voice_app_v3";

  const PHONETIC_LEXICON = {
    paytm: { conf: 0.72, alts: ["Paytm", "Payment", "Postman"] },
    zomato: { conf: 0.78, alts: ["Zomato", "Tomato", "Swiggy"] },
    swiggy: { conf: 0.79, alts: ["Swiggy", "Zomato", "Saggy"] },
    razorpay: { conf: 0.76, alts: ["Razorpay", "Paytm", "Razerpay"] },
    kubernetes: { conf: 0.74, alts: ["Kubernetes", "Kube-DNS", "Containers"] },
    upi: { conf: 0.81, alts: ["UPI", "API", "UI"] },
    api: { conf: 0.88, alts: ["API", "UPI", "KPI"] },
    sprint: { conf: 0.91, alts: ["sprint", "print", "split"] },
    hoga: { conf: 0.82, alts: ["hoga", "hone wala hai", "will happen"] },
    batao: { conf: 0.83, alts: ["batao", "explain", "batana"] },
    kyun: { conf: 0.83, alts: ["kyun", "why", "kaise"] },
    ondc: { conf: 0.75, alts: ["ONDC", "OMDC", "NSDC"] },
    bengaluru: { conf: 0.82, alts: ["Bengaluru", "Bangalore", "Mangaluru"] },
    pune: { conf: 0.86, alts: ["Pune", "Poona", "Tune"] },
    eta: { conf: 0.81, alts: ["ETA", "PTA", "EDA"] },
    webhook: { conf: 0.8, alts: ["webhook", "web hook", "book"] },
    eviction: { conf: 0.81, alts: ["eviction", "election", "deletion"] },
  };

  const DEMO_UTTERANCES = {
    sprint: {
      text: "Write an email to my manager ki sprint delivery 2 days shift hoga due to PayTM API dependency",
      appendText: "Also mention ki Thursday EOD tak QA sign-off ho jayega",
      polishedText: "Write an email to my manager explaining that sprint delivery will shift by 2 days due to a Paytm API dependency.",
      forcedTokens: {
        PayTM: { conf: 0.71, alts: ["Paytm", "Payment", "Postman"] },
        hoga: { conf: 0.82, alts: ["hoga", "will shift", "hone wala hai"] },
        QA: { conf: 0.81, alts: ["QA", "UAT", "Dev"] },
      },
    },
    interview: {
      text: "Product manager interview ke liye Zomato delivery ETA drop ka root cause framework batao",
      appendText: "Include metrics like rider idle time aur restaurant prep delay",
      polishedText: "Provide a root cause analysis framework for a Zomato delivery ETA drop for a product manager interview.",
      forcedTokens: {
        Zomato: { conf: 0.77, alts: ["Zomato", "Swiggy", "Tomato"] },
        ETA: { conf: 0.81, alts: ["ETA", "EDA", "SLA"] },
      },
    },
    upi: {
      text: "Debug karo kyun Razorpay UPI webhook timeout de raha hai on Node cluster",
      appendText: "Add idempotency key example bhi for retry queue",
      polishedText: "Help me debug why the Razorpay UPI webhook is timing out on our Node.js cluster.",
      forcedTokens: {
        Razorpay: { conf: 0.74, alts: ["Razorpay", "Paytm", "Razerpay"] },
        UPI: { conf: 0.81, alts: ["UPI", "API", "UI"] },
      },
    },
    learning: {
      text: "Explain Kubernetes pod eviction simple Indian examples ke saath",
      appendText: "Compare Requests vs Limits in short bullet points",
      polishedText: "Explain Kubernetes pod eviction using simple, relatable Indian examples.",
      forcedTokens: {
        Kubernetes: { conf: 0.73, alts: ["Kubernetes", "Containers", "Kubelet"] },
        eviction: { conf: 0.81, alts: ["eviction", "deletion", "restart"] },
      },
    },
  };

  const PRESET_SCENARIOS = {
    "aarav-sprint": {
      sample: "sprint",
      route: "speaker",
      ambientDb: 68,
      seedMessages: [
        {
          role: "user",
          source: "text",
          text: "Quick check: what's the standard SLA timeout retry pattern for payment gateways?",
        },
        {
          role: "assistant",
          text: "Use exponential backoff with jitter (e.g., 500ms -> 1s -> 2s), an idempotency key on every POST request, and mark pending webhooks as async reconciliation jobs.",
          audioRoute: "speaker",
          isVoiceTurn: false,
        },
      ],
      draftSeed: "Write an email to my manager ",
    },
    "priya-interview": {
      sample: "interview",
      route: "bluetooth_a2dp",
      ambientDb: 74,
      seedMessages: [],
      draftSeed: "",
    },
    "aarav-debug": {
      sample: "upi",
      route: "speaker",
      ambientDb: 42,
      seedMessages: [],
      draftSeed: "",
    },
    "priya-research": {
      sample: "learning",
      route: "wired_headset",
      ambientDb: 68,
      seedMessages: [],
      draftSeed: "",
    },
  };

  function generateAssistantReply(promptText) {
    const lower = promptText.toLowerCase();

    if (lower.includes("email") && (lower.includes("sprint") || lower.includes("manager") || lower.includes("paytm") || lower.includes("shift"))) {
      return (
        "Subject: Quick update on Sprint 14 timeline\n\n" +
        "Hi [Manager],\n\n" +
        "Wanted to flag a 2-day shift in our Sprint 14 delivery due to an external Paytm API dependency. " +
        "Our internal endpoints and unit tests are complete; we are actively mocking the sandbox callback while awaiting their staging keys.\n\n" +
        "Revised ETA: Thursday EOD. Happy to walk through mitigation steps on standup."
      );
    }

    if (lower.includes("zomato") || lower.includes("eta") || lower.includes("interview") || lower.includes("root cause")) {
      return (
        "Here is a crisp 4-step PM Root Cause Analysis framework for a Zomato delivery ETA spike:\n\n" +
        "1. Clarify & Scope: Isolate whether the drop is city-specific (e.g., Bengaluru monsoon), restaurant prep time vs. rider assignment vs. last-mile transit.\n" +
        "2. Funnel Split: Break ETA into Order Confirm -> Rider Assign -> Pickup Wait -> Transit.\n" +
        "3. Internal vs. External: Check recent batching algorithm releases vs. traffic/weather or festival demand surges.\n" +
        "4. Quick Mitigation: Temporarily cap multi-order batching in high-density zones and surface transparent buffer ETAs."
      );
    }

    if (lower.includes("webhook") || lower.includes("razorpay") || lower.includes("upi") || lower.includes("timeout")) {
      return (
        "Three common causes for Razorpay UPI webhook timeouts on a Node cluster:\n\n" +
        "1. Synchronous processing before 200 OK: Return HTTP 200 immediately after verifying the HMAC signature, then push the payload to BullMQ/SQS.\n" +
        "2. DB connection pool exhaustion: Check if pooled connections spike during peak UPI bursts.\n" +
        "3. Reverse-proxy/LB timeout: Ensure Nginx/ALB idle timeout exceeds handler latency and log request IDs for idempotent retries."
      );
    }

    if (lower.includes("kubernetes") || lower.includes("eviction") || lower.includes("pod")) {
      return (
        "Think of Kubernetes Pod Eviction like an overloaded Mumbai local train or metro coach:\n\n" +
        "• When a Node runs low on memory or disk (NodePressure), the kubelet acts like station staff clearing space so the whole train doesn't stall.\n" +
        "• Pods without strict resource limits (BestEffort) are evicted first; critical pods with matching Requests & Limits (Guaranteed) stay onboard.\n" +
        "• Fix: Set accurate memory requests/limits and configure PodDisruptionBudgets (PDB) for zero-downtime restarts."
      );
    }

    return (
      "Got it — here is a structured breakdown for your prompt:\n\n" +
      "• Core Intent: \"" + promptText.trim() + "\"\n" +
      "• Suggested Next Step: Break this into key constraints, expected output format, and edge cases.\n" +
      "• Tip: Tap \"+ Speak more\" on your next voice note anytime you want to add follow-up context mid-thought."
    );
  }

  function polishHinglishToEnglish(text, demoSampleKey) {
    const sample = DEMO_UTTERANCES[demoSampleKey];
    if (sample && text.trim().toLowerCase().startsWith(sample.text.slice(0, 28).toLowerCase()) && sample.polishedText) {
      return sample.polishedText;
    }

    const replacements = [
      [/\bki\b/gi, "that"],
      [/\bke liye\b/gi, "for"],
      [/\bke saath\b/gi, "with"],
      [/\bka\b/gi, "of"],
      [/\bkyun\b/gi, "why"],
      [/\bkaro\b/gi, "please"],
      [/\bbatao\b/gi, "please explain"],
      [/\bshift hoga\b/gi, "will shift"],
      [/\bde raha hai\b/gi, "is throwing"],
      [/\bho jayega\b/gi, "will be completed"],
      [/\baur\b/gi, "and"],
      [/\bbhi\b/gi, "as well"],
      [/\bPayTM\b/g, "Paytm"],
    ];

    let out = text;
    replacements.forEach(([regex, sub]) => {
      out = out.replace(regex, sub);
    });
    return out.replace(/\s+/g, " ").trim();
  }

  function evaluateNoiseShield(ambientDb, speechPeakDb) {
    const signalDb = typeof speechPeakDb === "number" ? speechPeakDb : 76;
    const snrDb = Math.round(signalDb - ambientDb);
    return ambientDb > 55 || snrDb < 12;
  }

  function analyzeTranscriptTokens(text, ambientDb, forcedTokens) {
    const words = text.trim().split(/\s+/).filter(Boolean);
    const noisePenalty = ambientDb > 55 ? 0.04 : 0;

    return words.map((rawWord, idx) => {
      const clean = rawWord.replace(/^[^\w]+|[^\w]+$/g, "");
      const key = clean.toLowerCase();
      const forced = forcedTokens && (forcedTokens[rawWord] || forcedTokens[clean]);
      const dict = forced || PHONETIC_LEXICON[key];

      if (dict) {
        const conf = Math.max(0.55, Number((dict.conf - noisePenalty).toFixed(2)));
        return {
          id: "tok_" + idx,
          word: rawWord,
          confidence: conf,
          alternatives: dict.alts,
          lowConfidence: conf < 0.85,
        };
      }

      const isUpperJargon = /^[A-Z]{2,5}$/.test(clean);
      if (isUpperJargon && clean !== "API") {
        const conf = Math.max(0.7, Number((0.83 - noisePenalty).toFixed(2)));
        return {
          id: "tok_" + idx,
          word: rawWord,
          confidence: conf,
          alternatives: [clean, clean.toLowerCase(), clean + "s"],
          lowConfidence: conf < 0.85,
        };
      }

      return {
        id: "tok_" + idx,
        word: rawWord,
        confidence: Number((0.94 - noisePenalty).toFixed(2)),
        alternatives: [],
        lowConfidence: false,
      };
    });
  }

  function isNudgeEligible(state) {
    return (
      state.voiceCount14d === 0 &&
      state.nudgeDismissCount < 2 &&
      !state.nudgePermanentMute &&
      state.daysSinceLastNudge >= 7
    );
  }

  function resolveAudioOutputRoute(route) {
    const earphoneRoutes = ["bluetooth_a2dp", "bluetooth_hfp", "wired_headset"];
    if (earphoneRoutes.includes(route)) {
      return {
        isEarphone: true,
        label: route === "wired_headset" ? "Wired Headset" : "Earphones",
      };
    }
    return {
      isEarphone: false,
      label: "Speaker",
    };
  }

  function createInitialState() {
    return {
      voiceCount14d: 0,
      nudgeDismissCount: 0,
      daysSinceLastNudge: 14,
      nudgePermanentMute: false,
      voicePromptsCompleted: 0,
      consecutiveUnedited: 0,
      graduationDismissed: false,
      autoSendHighConfidence: false,
      autoSendCountdown: false,
      asrMode: "live",
      demoSample: "sprint",
      audioRoute: "speaker",
      ambientDb: 68,
      ttsRate: 1.25,
    };
  }

  function loadState() {
    try {
      const base = createInitialState();
      const raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return base;
      return { ...base, ...JSON.parse(raw) };
    } catch (_err) {
      return createInitialState();
    }
  }

  function saveState(state) {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_err) {
      // Ignore storage errors in private browsing
    }
  }

  function resetStateStorage() {
    try {
      global.localStorage.removeItem(STORAGE_KEY);
    } catch (_err) {
      // No-op
    }
    return createInitialState();
  }

  global.SmartVoiceEngine = {
    DEMO_UTTERANCES,
    PRESET_SCENARIOS,
    generateAssistantReply,
    polishHinglishToEnglish,
    evaluateNoiseShield,
    analyzeTranscriptTokens,
    isNudgeEligible,
    resolveAudioOutputRoute,
    createInitialState,
    loadState,
    saveState,
    resetStateStorage,
  };
})(window);
