import { useState, useEffect, useRef, FormEvent } from "react";
import { MyraaAudioSession, LiveState } from "./lib/audio";
import { MyraaCoreVisualizer, MyraaEmotion } from "./components/MyraaCoreVisualizer";
import { BrowserAgent } from "./components/BrowserAgent";
import { 
  Power, 
  Volume2, 
  Info, 
  Sparkles, 
  Globe, 
  Maximize2, 
  MessageSquareOff, 
  Compass, 
  CircleAlert,
  MicOff,
  Mic,
  X,
  Brain,
  Monitor,
  Play,
  Pause,
  Square,
  RefreshCw,
  Palette,
  Camera,
  Key,
  Lock,
  User,
  LogOut
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { Memory, MemoryCategory } from "./lib/memoryTypes";
import { MemoryDashboard } from "./components/MemoryDashboard";

export default function App() {
  const [state, setState] = useState<LiveState>("disconnected");

  // License & User configuration
  const REQUIRED_LICENSE_KEY = "ZIA BALOCH 82";
  const [licenseInput, setLicenseInput] = useState<string>("");
  const [userEmailInput, setUserEmailInput] = useState<string>(() => {
    return localStorage.getItem("eman_active_user") || "";
  });
  const [activeUser, setActiveUser] = useState<string>(() => {
    return localStorage.getItem("eman_active_user") || "default";
  });
  const [isLicensed, setIsLicensed] = useState<boolean>(() => {
    const saved = localStorage.getItem("eman_license_key") || "";
    const active = localStorage.getItem("eman_active_user") || "";
    return saved.trim().toUpperCase() === REQUIRED_LICENSE_KEY && active.trim() !== "";
  });
  const [licenseError, setLicenseError] = useState<string | null>(null);

  // Real-time Screen Sharing states
  const [isScreenSharing, setIsScreenSharing] = useState<boolean>(false);
  const [isCameraActive, setIsCameraActive] = useState<boolean>(false);
  const [isScreenSharingPaused, setIsScreenSharingPaused] = useState<boolean>(false);
  const [screenVisionMode, setScreenVisionMode] = useState<boolean>(true);

  // References to preserve state across intervals
  const screenStreamRef = useRef<MediaStream | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const screenIntervalRef = useRef<any>(null);

  const isPausedRef = useRef<boolean>(false);
  const screenVisionRef = useRef<boolean>(true);
  const stateRef = useRef<LiveState>("disconnected");

  // Sync state changes with refs to totally prevent stale closures in callbacks
  useEffect(() => {
    isPausedRef.current = isScreenSharingPaused;
  }, [isScreenSharingPaused]);

  useEffect(() => {
    screenVisionRef.current = screenVisionMode;
  }, [screenVisionMode]);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  // Clean up streaming intervals on unmount
  useEffect(() => {
    return () => {
      if (screenIntervalRef.current) {
        clearInterval(screenIntervalRef.current);
      }
    };
  }, []);

  const captureFrameAndSend = () => {
    const video = screenVideoRef.current;
    if (!video || isPausedRef.current || !screenVisionRef.current) {
      return;
    }

    if (stateRef.current === "disconnected") {
      return;
    }

    try {
      if (video.videoWidth === 0 || video.videoHeight === 0) return;

      if (!screenCanvasRef.current) {
        screenCanvasRef.current = document.createElement("canvas");
      }
      const canvas = screenCanvasRef.current;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // Restrict maximum resolution size to keep payload light for Gemini Live
      const maxDim = 960;
      let width = video.videoWidth;
      let height = video.videoHeight;

      if (width > maxDim || height > maxDim) {
        if (width > height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }

      canvas.width = width;
      canvas.height = height;

      ctx.drawImage(video, 0, 0, width, height);

      // Highly compressed JPEG standard is optimized and preserves details perfectly
      const dataUrl = canvas.toDataURL("image/jpeg", 0.55);
      const base64 = dataUrl.split(",")[1];

      if (sessionRef.current && stateRef.current !== "disconnected") {
        sessionRef.current.sendVideoFrame(base64);
      }
    } catch (err) {
      console.warn("[Screen Capture] Failed drawing frame to canvas:", err);
    }
  };

  const startScreenSharing = async () => {
    setErrorText(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      setErrorText("Screen sharing API is not supported or is blocked in this browser/frame context. Try opening this app in a New Tab!");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 5 }
        },
        audio: false
      });

      screenStreamRef.current = stream;

      const video = document.createElement("video");
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      video.play().catch(e => console.error("Video play warning:", e));
      screenVideoRef.current = video;

      setIsScreenSharing(true);
      setIsScreenSharingPaused(false);

      // Stop handling when native stop sharing bar button ends
      stream.getVideoTracks()[0].onended = () => {
        stopScreenSharing();
      };

      // Set up frame capture interval (one frame every 2 seconds is highly robust, preventing overload)
      if (screenIntervalRef.current) {
        clearInterval(screenIntervalRef.current);
      }
      screenIntervalRef.current = setInterval(() => {
        captureFrameAndSend();
      }, 2000);

      // Promptly capture first frame immediately
      setTimeout(() => {
        captureFrameAndSend();
      }, 500);

    } catch (e: any) {
      console.warn("Screen sharing permission declined or missing API:", e);
      const errorMessage = (e.message || "").toLowerCase();
      const errorName = (e.name || "").toLowerCase();
      
      const isDeclinedOrBlocked = 
        errorName.includes("notallowed") || 
        errorName.includes("permissiondenied") || 
        errorMessage.includes("denied") || 
        errorMessage.includes("dismissed") ||
        errorMessage.includes("cancelled") ||
        errorMessage.includes("cancel") ||
        errorMessage.includes("permission denied");

      if (isDeclinedOrBlocked) {
        setErrorText("Screen sharing was declined, or is blocked by iframe constraints. Suggestion: Click the 'Open in New Tab' button on top of the preview to grant full screen sharing access!");
      } else {
        setErrorText(`Could not capture screen: ${e.message || e}`);
      }
    }
  };

  const stopScreenSharing = () => {
    if (screenIntervalRef.current) {
      clearInterval(screenIntervalRef.current);
      screenIntervalRef.current = null;
    }

    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch (e) {}
      });
      screenStreamRef.current = null;
    }

    if (screenVideoRef.current) {
      screenVideoRef.current.pause();
      screenVideoRef.current = null;
    }

    setIsScreenSharing(false);
    setIsCameraActive(false);
    setIsScreenSharingPaused(false);
  };

  const pauseScreenSharing = () => {
    setIsScreenSharingPaused(true);
  };

  const resumeScreenSharing = () => {
    setIsScreenSharingPaused(false);
    // Refresh first frame immediately
    setTimeout(() => {
      captureFrameAndSend();
    }, 100);
  };

  const startCamera = async () => {
    setErrorText(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorText("Camera API is not supported or is blocked in this browser/frame context. Try opening this app in a New Tab!");
      return;
    }
    stopScreenSharing();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 5 }
        },
        audio: false
      });

      screenStreamRef.current = stream;

      const video = document.createElement("video");
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      video.play().catch(e => console.error("Camera play warning:", e));
      screenVideoRef.current = video;

      setIsCameraActive(true);
      setIsScreenSharing(false);
      setIsScreenSharingPaused(false);

      // Stop handling when native stop active track ends
      stream.getVideoTracks()[0].onended = () => {
        stopScreenSharing();
      };

      // Set up frame capture interval (one frame every 2 seconds is highly robust, preventing overload)
      if (screenIntervalRef.current) {
        clearInterval(screenIntervalRef.current);
      }
      screenIntervalRef.current = setInterval(() => {
        captureFrameAndSend();
      }, 2000);

      // Promptly capture first frame immediately
      setTimeout(() => {
        captureFrameAndSend();
      }, 500);

    } catch (e: any) {
      console.warn("Camera access permission declined or missing API:", e);
      const errorMessage = (e.message || "").toLowerCase();
      const errorName = (e.name || "").toLowerCase();
      
      const isDeclinedOrBlocked = 
        errorName.includes("notallowed") || 
        errorName.includes("permissiondenied") || 
        errorMessage.includes("denied") || 
        errorMessage.includes("dismissed") ||
        errorMessage.includes("cancelled") ||
        errorMessage.includes("cancel") ||
        errorMessage.includes("permission denied");

      if (isDeclinedOrBlocked) {
        setErrorText("Camera access was declined, or is blocked by iframe constraints. Suggestion: Click the 'Open in New Tab' button on top of the preview to grant full camera sharing access!");
      } else {
        setErrorText(`Could not capture camera: ${e.message || e}`);
      }
    }
  };

  const switchScreenShare = async () => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch (e) {}
      });
    }
    await startScreenSharing();
  };

  const [activeEmotion, setActiveEmotion] = useState<MyraaEmotion>("idle");
  const [themeColor, setThemeColor] = useState<string>("charcoal");
  const [userCaption, setUserCaption] = useState<string>("");
  const [characterState, setCharacterState] = useState<"idle" | "thinking" | "talking">("idle");

  const detectEmotionFromText = (text: string): MyraaEmotion => {
    const lower = text.toLowerCase();
    if (lower.includes("haha") || lower.includes("lol") || lower.includes("funny") || lower.includes("joke") || lower.includes("hehe") || lower.includes("wink")) return "playful";
    if (lower.includes("happy") || lower.includes("harmony") || lower.includes("glad") || lower.includes("joy") || lower.includes("wonderful") || lower.includes("love") || lower.includes("smile")) return "happy";
    if (lower.includes("wow") || lower.includes("awesome") || lower.includes("excited") || lower.includes("amazing") || lower.includes("yay") || lower.includes("incredible") || lower.includes("hype")) return "excited";
    if (lower.includes("really?") || lower.includes("curious") || lower.includes("interest") || lower.includes("tell me more") || lower.includes("why") || lower.includes("how") || lower.includes("wonder")) return "curious";
    if (lower.includes("think") || lower.includes("calculat") || lower.includes("analyz") || lower.includes("hmmm") || lower.includes("process") || lower.includes("let me see") || lower.includes("conclude")) return "thinking";
    if (lower.includes("proud") || lower.includes("achieved") || lower.includes("expert") || lower.includes("skill") || lower.includes("confidence") || lower.includes("succeed")) return "proud";
    if (lower.includes("sad") || lower.includes("sorry") || lower.includes("unfortunate") || lower.includes("grief") || lower.includes("bad") || lower.includes("regret") || lower.includes("alas") || lower.includes("cry")) return "sad";
    if (lower.includes("shock") || lower.includes("surprise") || lower.includes("gasp") || lower.includes("unexpected") || lower.includes("seriously") || lower.includes("oh my")) return "surprised";
    if (lower.includes("blush") || lower.includes("shy") || lower.includes("embarrass") || lower.includes("nervous") || lower.includes("oops") || lower.includes("sorry about")) return "embarrassed";
    if (lower.includes("what?") || lower.includes("confus") || lower.includes("puzzled") || lower.includes("dont know") || lower.includes("not sure") || lower.includes("wait")) return "confused";
    return "idle";
  };
  const [modelCaption, setModelCaption] = useState<string>("");
  const [activeProjectorUrl, setActiveProjectorUrl] = useState<string | null>(null);
  const [showGuide, setShowGuide] = useState<boolean>(false);
  const [showThemeSelector, setShowThemeSelector] = useState<boolean>(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  // Myraa Autopilot system controller state
  const [browserTrigger, setBrowserTrigger] = useState<{
    type: string;
    args: any;
    id: string;
    callback: (res: any) => void;
  } | null>(null);

  // Myraa recollections database core state
  const [memories, setMemories] = useState<Memory[]>([]);
  const [showMemoryDashboard, setShowMemoryDashboard] = useState<boolean>(false);

  const sessionRef = useRef<MyraaAudioSession | null>(null);

  // Fetch initial recollections from backend database
  useEffect(() => {
    if (!isLicensed || !activeUser) return;
    fetch(`/api/memories?user=${encodeURIComponent(activeUser)}`)
      .then(res => res.json())
      .then(data => {
        if (Array.isArray(data)) {
          setMemories(data);
        }
      })
      .catch(err => console.error("Initial persistent recollections load failure:", err));
  }, [activeUser, isLicensed]);

  const handleAddManualMemory = async (category: MemoryCategory, text: string) => {
    try {
      const resp = await fetch("/api/memories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category, text, user: activeUser })
      });
      const saved = await resp.json();
      if (saved && saved.id) {
        setMemories((prev) => [...prev, saved]);
      }
    } catch (err) {
      console.error("Manual database recollect upload error:", err);
    }
  };

  const handleDeleteMemory = async (id: string) => {
    try {
      const resp = await fetch(`/api/memories/${id}?user=${encodeURIComponent(activeUser)}`, {
        method: "DELETE"
      });
      const resObj = await resp.json();
      if (resObj && resObj.success) {
        setMemories((prev) => prev.filter(m => m.id !== id));
      }
    } catch (err) {
      console.error("Manual memory delete execution failed:", err);
    }
  };

  // Initialize the audio session handlers once on mount
  useEffect(() => {
    sessionRef.current = new MyraaAudioSession({
      onStateChange: (newState) => {
        setState(newState);
        if (newState === "disconnected") {
          // Reset captions on disconnect
          setUserCaption("");
          setModelCaption("");
          setActiveEmotion("idle");
          setCharacterState("idle");
        } else if (newState === "listening") {
          // Return to receptive resting state
          setActiveEmotion("idle");
          setCharacterState("idle");
        } else if (newState === "speaking") {
          setCharacterState("talking");
        }
      },
      onTranscription: (role, text) => {
        if (role === "user") {
          setUserCaption(text);
          // Auto-clear the other caption when user starts talking
          setModelCaption("");
          setCharacterState("thinking");
        } else if (role === "model") {
          setModelCaption((prev) => {
            const next = prev + text;
            const newEmotion = detectEmotionFromText(next);
            setActiveEmotion(newEmotion);
            return next;
          });
          // Clear user caption when model replies
          setUserCaption("");
        }
      },
      onToolCall: (name, args, callback) => {
        console.log(`[App] Tool call triggered: ${name}`, args);
        
        const browserTools = [
          "browserOpen",
          "browserSearch",
          "browserClick",
          "browserMediaControl",
          "browserScroll",
          "browserType",
          "browserGoBack",
          "browserTabAction",
          "openWebsite"
        ];

        if (browserTools.includes(name)) {
          // Bring up the Holographic Browser Controller if it is not active
          if (!activeProjectorUrl) {
            let startingUrl = "https://youtube.com";
            if ((name === "browserOpen" || name === "openWebsite") && args.url) {
              startingUrl = args.url;
            }
            setActiveProjectorUrl(startingUrl);
          }

          // Map instructions directly onto Browser Agent
          setBrowserTrigger({
            type: name === "openWebsite" ? "browserOpen" : name,
            args,
            id: Math.random().toString(),
            callback: (res) => {
              callback(res);
              setBrowserTrigger(null);
            }
          });
        } else if (name === "changeBackground") {
          const colorName = args.color?.toLowerCase();
          const validColors = ["violet", "crimson", "emerald", "celestial", "gold", "rose", "charcoal"];
          
          if (colorName && validColors.includes(colorName)) {
            setThemeColor(colorName);
            callback({ result: `Successfully shifted aesthetic atmosphere to ${colorName}.` });
          } else {
            callback({ error: `Unsupported color '${colorName}'. Supported themes are: ${validColors.join(", ")}` });
          }
        } else {
          callback({ error: `Tool ${name} is not implemented.` });
        }
      },
      onError: (err) => {
        setErrorText(err);
      },
      onMemorySync: (updatedMemories) => {
        console.log("[App] WebSocket memories sync triggered:", updatedMemories);
        if (Array.isArray(updatedMemories)) {
          setMemories(updatedMemories);
        }
      }
    });

    return () => {
      if (sessionRef.current) {
        sessionRef.current.disconnect();
      }
    };
  }, []);

  const handleToggleConnection = async () => {
    setErrorText(null);
    if (!isLicensed) {
      setErrorText("A valid license key is required to start the Hologram Core.");
      return;
    }
    if (!sessionRef.current) return;

    if (state === "disconnected") {
      await sessionRef.current.connect(activeUser);
    } else {
      sessionRef.current.disconnect();
    }
  };

  const handleVerifyLicense = (e: FormEvent) => {
    e.preventDefault();
    setLicenseError(null);
    if (!userEmailInput || userEmailInput.trim() === "") {
      setLicenseError("Please enter your User Email or ID.");
      return;
    }
    if (!licenseInput || licenseInput.trim() === "") {
      setLicenseError("Please enter a license key.");
      return;
    }
    
    if (licenseInput.trim().toUpperCase() === REQUIRED_LICENSE_KEY) {
      const cleanUser = userEmailInput.trim();
      localStorage.setItem("eman_license_key", licenseInput.trim().toUpperCase());
      localStorage.setItem("eman_active_user", cleanUser);
      setActiveUser(cleanUser);
      setIsLicensed(true);
      setErrorText(null);
    } else {
      setLicenseError("Invalid License Key. Verification failed.");
    }
  };

  // Maps theme colors to CSS ambient light spots
  const getAmbientStyles = () => {
    switch (themeColor) {
      case "violet":
        return "from-[#080214] via-[#04010b]/90 to-[#020005]";
      case "crimson":
        return "from-[#14020a]/90 via-[#0b0105]/85 to-[#050002]";
      case "emerald":
        return "from-[#02140b]/90 via-[#010b06]/85 to-[#000502]";
      case "celestial":
        return "from-[#020b14]/90 via-[#01060b]/85 to-[#000205]";
      case "gold":
        return "from-[#140d02]/90 via-[#0b0701]/85 to-[#050300]";
      case "rose":
        return "from-[#14020c]/90 via-[#0b0106]/85 to-[#050003]";
      case "charcoal":
      default:
        return "from-[#0c0d12]/92 via-[#050608]/90 to-[#010102]";
    }
  };

  const getThemePulseTextClass = () => {
    switch (themeColor) {
      case "violet": return "text-purple-200";
      case "crimson": return "text-rose-200";
      case "emerald": return "text-emerald-200";
      case "celestial": return "text-sky-200";
      case "gold": return "text-amber-200";
      case "rose": return "text-pink-200";
      case "charcoal":
      default:
        return "text-slate-200";
    }
  };

  const getThemeTextGlow = () => {
    switch (themeColor) {
      case "violet": return "text-purple-400 drop-shadow-[0_0_12px_rgba(168,85,247,0.55)]";
      case "crimson": return "text-rose-400 drop-shadow-[0_0_12px_rgba(244,63,94,0.55)]";
      case "emerald": return "text-emerald-400 drop-shadow-[0_0_12px_rgba(16,185,129,0.55)]";
      case "celestial": return "text-sky-400 drop-shadow-[0_0_12px_rgba(14,165,233,0.55)]";
      case "gold": return "text-amber-400 drop-shadow-[0_0_12px_rgba(245,158,11,0.55)]";
      case "rose": return "text-pink-400 drop-shadow-[0_0_12px_rgba(244,63,94,0.55)]";
      case "charcoal":
      default:
        return "text-indigo-400 drop-shadow-[0_0_12px_rgba(99,102,241,0.5)]";
    }
  };

  const getOrbRingColor = () => {
    switch (state) {
      case "listening": return "border-indigo-500/50 shadow-[0_0_30px_rgba(99,102,241,0.3)] bg-indigo-500/10";
      case "speaking": return "border-purple-500/70 shadow-[0_0_40px_rgba(168,85,247,0.4)] bg-purple-500/10";
      case "connecting": return "border-amber-500/50 animate-pulse bg-amber-500/10";
      case "disconnected":
      default:
        return "border-white/10 hover:border-indigo-500/30 bg-white/5";
    }
  };

  const getBackgroundBlobs = () => {
    switch (themeColor) {
      case "violet":
        return (
          <>
            <div className="absolute top-[-10%] left-[-10%] w-[550px] h-[550px] bg-purple-600/15 rounded-full blur-[130px] pointer-events-none transition-all duration-1000" />
            <div className="absolute bottom-[-10%] right-[-10%] w-[650px] h-[650px] bg-fuchsia-900/15 rounded-full blur-[160px] pointer-events-none transition-all duration-1000" />
            <div className="absolute top-[20%] right-[10%] w-[350px] h-[350px] bg-pink-800/10 rounded-full blur-[110px] pointer-events-none transition-all duration-1000" />
          </>
        );
      case "crimson":
        return (
          <>
            <div className="absolute top-[-10%] left-[-10%] w-[550px] h-[550px] bg-rose-600/15 rounded-full blur-[130px] pointer-events-none transition-all duration-1000" />
            <div className="absolute bottom-[-10%] right-[-10%] w-[650px] h-[650px] bg-orange-900/15 rounded-full blur-[160px] pointer-events-none transition-all duration-1000" />
            <div className="absolute top-[20%] right-[10%] w-[350px] h-[350px] bg-red-800/10 rounded-full blur-[110px] pointer-events-none transition-all duration-1000" />
          </>
        );
      case "emerald":
        return (
          <>
            <div className="absolute top-[-10%] left-[-10%] w-[550px] h-[550px] bg-emerald-600/15 rounded-full blur-[130px] pointer-events-none transition-all duration-1000" />
            <div className="absolute bottom-[-10%] right-[-10%] w-[650px] h-[650px] bg-teal-900/15 rounded-full blur-[160px] pointer-events-none transition-all duration-1000" />
            <div className="absolute top-[20%] right-[10%] w-[350px] h-[350px] bg-cyan-800/10 rounded-full blur-[110px] pointer-events-none transition-all duration-1000" />
          </>
        );
      case "celestial":
        return (
          <>
            <div className="absolute top-[-10%] left-[-10%] w-[550px] h-[550px] bg-sky-600/15 rounded-full blur-[130px] pointer-events-none transition-all duration-1000" />
            <div className="absolute bottom-[-10%] right-[-10%] w-[650px] h-[650px] bg-blue-900/15 rounded-full blur-[160px] pointer-events-none transition-all duration-1000" />
            <div className="absolute top-[20%] right-[10%] w-[350px] h-[350px] bg-indigo-800/10 rounded-full blur-[110px] pointer-events-none transition-all duration-1000" />
          </>
        );
      case "gold":
        return (
          <>
            <div className="absolute top-[-10%] left-[-10%] w-[550px] h-[550px] bg-yellow-600/15 rounded-full blur-[130px] pointer-events-none transition-all duration-1000" />
            <div className="absolute bottom-[-10%] right-[-10%] w-[650px] h-[650px] bg-amber-900/15 rounded-full blur-[160px] pointer-events-none transition-all duration-1000" />
            <div className="absolute top-[20%] right-[10%] w-[350px] h-[350px] bg-orange-800/10 rounded-full blur-[110px] pointer-events-none transition-all duration-1000" />
          </>
        );
      case "rose":
        return (
          <>
            <div className="absolute top-[-10%] left-[-10%] w-[550px] h-[550px] bg-pink-500/15 rounded-full blur-[130px] pointer-events-none transition-all duration-1000" />
            <div className="absolute bottom-[-10%] right-[-10%] w-[650px] h-[650px] bg-rose-900/15 rounded-full blur-[160px] pointer-events-none transition-all duration-1000" />
            <div className="absolute top-[20%] right-[10%] w-[350px] h-[350px] bg-purple-800/10 rounded-full blur-[110px] pointer-events-none transition-all duration-1000" />
          </>
        );
      case "charcoal":
      default:
        return (
          <>
            <div className="absolute top-[-10%] left-[-10%] w-[550px] h-[550px] bg-slate-600/10 rounded-full blur-[130px] pointer-events-none transition-all duration-1000" />
            <div className="absolute bottom-[-10%] right-[-10%] w-[650px] h-[650px] bg-indigo-950/12 rounded-full blur-[160px] pointer-events-none transition-all duration-1000" />
            <div className="absolute top-[20%] right-[10%] w-[350px] h-[350px] bg-zinc-800/10 rounded-full blur-[110px] pointer-events-none transition-all duration-1000" />
          </>
        );
    }
  };

  const getLogoGradient = () => {
    switch (themeColor) {
      case "violet":
        return "from-purple-400 via-fuchsia-300 to-indigo-400 drop-shadow-[0_0_15px_rgba(168,85,247,0.45)]";
      case "crimson":
        return "from-rose-400 via-red-400 to-orange-400 drop-shadow-[0_0_15px_rgba(244,63,94,0.45)]";
      case "emerald":
        return "from-emerald-400 via-teal-300 to-cyan-400 drop-shadow-[0_0_15px_rgba(16,185,129,0.45)]";
      case "celestial":
        return "from-sky-400 via-blue-300 to-indigo-400 drop-shadow-[0_0_15px_rgba(14,165,233,0.45)]";
      case "gold":
        return "from-yellow-400 via-amber-300 to-orange-400 drop-shadow-[0_0_15px_rgba(245,158,11,0.45)]";
      case "rose":
        return "from-pink-400 via-rose-300 to-purple-300 drop-shadow-[0_0_15px_rgba(236,72,153,0.45)]";
      case "charcoal":
      default:
        return "from-slate-300 via-slate-100 to-zinc-400 drop-shadow-[0_0_15px_rgba(148,163,184,0.3)]";
    }
  };

  const getBadgeClass = () => {
    switch (themeColor) {
      case "violet":
        return "text-purple-300 border-purple-500/30 bg-purple-500/10";
      case "crimson":
        return "text-rose-300 border-rose-500/30 bg-rose-500/10";
      case "emerald":
        return "text-emerald-300 border-emerald-500/30 bg-emerald-500/10";
      case "celestial":
        return "text-sky-300 border-sky-500/30 bg-sky-500/10";
      case "gold":
        return "text-amber-300 border-amber-500/30 bg-amber-500/10";
      case "rose":
        return "text-pink-300 border-pink-500/30 bg-pink-500/10";
      case "charcoal":
      default:
        return "text-slate-300 border-slate-700/50 bg-slate-800/20";
    }
  };

  const getThemeTextHighlight = () => {
    switch (themeColor) {
      case "violet": return { text: "text-purple-300", bg: "bg-purple-400" };
      case "crimson": return { text: "text-rose-300", bg: "bg-rose-400" };
      case "emerald": return { text: "text-emerald-300", bg: "bg-emerald-400" };
      case "celestial": return { text: "text-sky-300", bg: "bg-sky-450" };
      case "gold": return { text: "text-amber-300", bg: "bg-amber-400" };
      case "rose": return { text: "text-pink-300", bg: "bg-pink-400" };
      case "charcoal":
      default:
        return { text: "text-indigo-300", bg: "bg-indigo-400" };
    }
  };

  const getThemeWaveColor = () => {
    if (state === "speaking") {
      switch (themeColor) {
        case "violet": return "bg-fuchsia-400 shadow-[0_0_10px_rgba(217,70,239,0.5)]";
        case "crimson": return "bg-red-400 shadow-[0_0_10px_rgba(248,113,113,0.5)]";
        case "emerald": return "bg-teal-400 shadow-[0_0_10px_rgba(45,212,191,0.5)]";
        case "celestial": return "bg-blue-400 shadow-[0_0_10px_rgba(96,165,250,0.5)]";
        case "gold": return "bg-yellow-400 shadow-[0_0_10px_rgba(250,204,21,0.5)]";
        case "rose": return "bg-pink-400 shadow-[0_0_10px_rgba(244,114,182,0.5)]";
        case "charcoal":
        default:
          return "bg-indigo-400 shadow-[0_0_10px_rgba(129,140,248,0.5)]";
      }
    } else if (state === "listening") {
      switch (themeColor) {
        case "violet": return "bg-purple-400 shadow-[0_0_10px_rgba(168,85,247,0.4)]";
        case "crimson": return "bg-rose-400 shadow-[0_0_10px_rgba(244,63,94,0.4)]";
        case "emerald": return "bg-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.4)]";
        case "celestial": return "bg-sky-400 shadow-[0_0_10px_rgba(14,165,233,0.4)]";
        case "gold": return "bg-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.4)]";
        case "rose": return "bg-rose-450 shadow-[0_0_10px_rgba(244,63,94,0.4)]";
        case "charcoal":
        default:
          return "bg-indigo-300 shadow-[0_0_10px_rgba(99,102,241,0.3)]";
      }
    }
    return "bg-white/10";
  };

  const getCoreButtonClass = () => {
    if (state === "disconnected") {
      switch (themeColor) {
        case "violet": return "bg-purple-950/20 hover:bg-purple-900/30 border border-purple-500/20 text-purple-200 shadow-[0_0_20px_rgba(168,85,247,0.15)] hover:border-purple-400/40 hover:scale-105 active:scale-95";
        case "crimson": return "bg-red-950/20 hover:bg-red-900/30 border border-red-500/20 text-red-200 shadow-[0_0_20px_rgba(239,68,68,0.15)] hover:border-red-400/40 hover:scale-105 active:scale-95";
        case "emerald": return "bg-emerald-950/20 hover:bg-emerald-900/30 border border-emerald-500/20 text-emerald-200 shadow-[0_0_20px_rgba(16,185,129,0.15)] hover:border-emerald-400/40 hover:scale-105 active:scale-95";
        case "celestial": return "bg-sky-950/20 hover:bg-sky-900/30 border border-sky-500/20 text-sky-200 shadow-[0_0_20px_rgba(14,165,233,0.15)] hover:border-sky-400/40 hover:scale-105 active:scale-95";
        case "gold": return "bg-amber-950/20 hover:bg-amber-900/30 border border-amber-500/20 text-amber-200 shadow-[0_0_20px_rgba(245,158,11,0.15)] hover:border-amber-400/40 hover:scale-105 active:scale-95";
        case "rose": return "bg-pink-950/20 hover:bg-pink-900/30 border border-pink-500/20 text-pink-200 shadow-[0_0_20px_rgba(236,72,153,0.15)] hover:border-pink-400/40 hover:scale-105 active:scale-95";
        case "charcoal":
        default:
          return "bg-slate-900/40 hover:bg-slate-800/40 border border-slate-700/50 text-slate-300 shadow-[0_0_12px_rgba(255,255,255,0.02)] hover:scale-105 active:scale-95";
      }
    }

    if (state === "connecting") {
      switch (themeColor) {
        case "violet": return "bg-purple-600 border border-purple-300 text-white animate-spin";
        case "crimson": return "bg-rose-600 border border-rose-300 text-white animate-spin";
        case "emerald": return "bg-emerald-600 border border-emerald-300 text-white animate-spin";
        case "celestial": return "bg-sky-600 border border-sky-300 text-white animate-spin";
        case "gold": return "bg-amber-600 border border-amber-300 text-white animate-spin";
        case "rose": return "bg-pink-600 border border-pink-300 text-white animate-spin";
        case "charcoal":
        default:
          return "bg-indigo-600 border border-indigo-300 text-white animate-spin";
      }
    }

    if (state === "listening") {
      switch (themeColor) {
        case "violet": return "bg-purple-550/20 hover:bg-purple-550/30 border border-purple-400 text-purple-200 shadow-[0_0_40px_rgba(168,85,247,0.45)] hover:border-purple-300 animate-pulse scale-105";
        case "crimson": return "bg-rose-550/20 hover:bg-rose-550/30 border border-rose-400 text-rose-200 shadow-[0_0_40px_rgba(244,63,94,0.45)] hover:border-rose-305 animate-pulse scale-105";
        case "emerald": return "bg-emerald-550/20 hover:bg-emerald-550/30 border border-emerald-400 text-emerald-200 shadow-[0_0_40px_rgba(16,185,129,0.45)] hover:border-emerald-305 animate-pulse scale-105";
        case "celestial": return "bg-sky-550/20 hover:bg-sky-550/30 border border-sky-400 text-sky-200 shadow-[0_0_40px_rgba(14,165,233,0.45)] hover:border-sky-305 animate-pulse scale-105";
        case "gold": return "bg-amber-550/20 hover:bg-amber-550/30 border border-amber-400 text-amber-200 shadow-[0_0_40px_rgba(245,158,11,0.45)] hover:border-amber-305 animate-pulse scale-105";
        case "rose": return "bg-pink-550/20 hover:bg-pink-550/30 border border-pink-400 text-pink-200 shadow-[0_0_40px_rgba(236,72,153,0.45)] hover:border-pink-305 animate-pulse scale-105";
        case "charcoal":
        default:
          return "bg-slate-500/15 hover:bg-slate-500/25 border border-slate-400/80 text-slate-200 shadow-[0_0_35px_rgba(148,163,184,0.3)] animate-pulse scale-105";
      }
    }

    if (state === "speaking") {
      switch (themeColor) {
        case "violet": return "bg-purple-600 hover:bg-purple-500 border border-purple-300 text-white shadow-[0_0_45px_rgba(168,85,247,0.55)] scale-105";
        case "crimson": return "bg-rose-600 hover:bg-rose-500 border border-rose-300 text-white shadow-[0_0_45px_rgba(244,63,94,0.55)] scale-105";
        case "emerald": return "bg-emerald-600 hover:bg-emerald-500 border border-emerald-300 text-white shadow-[0_0_45px_rgba(16,185,129,0.55)] scale-105";
        case "celestial": return "bg-sky-600 hover:bg-sky-500 border border-sky-300 text-white shadow-[0_0_45px_rgba(14,165,233,0.55)] scale-105";
        case "gold": return "bg-amber-600 hover:bg-amber-500 border border-amber-300 text-white shadow-[0_0_45px_rgba(245,158,11,0.55)] scale-105";
        case "rose": return "bg-pink-600 hover:bg-pink-500 border border-pink-300 text-white shadow-[0_0_45px_rgba(236,72,153,0.55)] scale-105";
        case "charcoal":
        default:
          return "bg-indigo-600 hover:bg-indigo-500 border border-indigo-400 text-white shadow-[0_0_35px_rgba(99,102,241,0.4)] scale-105";
      }
    }

    return "bg-white/10 text-white";
  };

  const getThemeColors = () => {
    switch (themeColor) {
      case "violet":
        return {
          primary: "text-purple-400",
          accent: "text-fuchsia-400",
          border: "border-purple-500/20 hover:border-purple-500/55",
          bgHover: "hover:bg-purple-500/10",
          text: "text-purple-200",
          itemBorder: "border-purple-500/20",
          bubbleBg: "bg-purple-500/5 hover:bg-purple-500/10 text-purple-200",
          subtleText: "text-purple-400/90"
        };
      case "crimson":
        return {
          primary: "text-rose-400",
          accent: "text-red-400",
          border: "border-rose-500/20 hover:border-rose-500/55",
          bgHover: "hover:bg-rose-500/10",
          text: "text-rose-200",
          itemBorder: "border-rose-500/20",
          bubbleBg: "bg-rose-500/5 hover:bg-rose-500/10 text-rose-200",
          subtleText: "text-rose-400/90"
        };
      case "emerald":
        return {
          primary: "text-emerald-400",
          accent: "text-teal-400",
          border: "border-emerald-500/20 hover:border-emerald-500/55",
          bgHover: "hover:bg-emerald-500/10",
          text: "text-emerald-200",
          itemBorder: "border-emerald-500/20",
          bubbleBg: "bg-emerald-500/5 hover:bg-emerald-500/10 text-emerald-200",
          subtleText: "text-emerald-400/90"
        };
      case "celestial":
        return {
          primary: "text-sky-400",
          accent: "text-indigo-400",
          border: "border-sky-500/20 hover:border-sky-500/55",
          bgHover: "hover:bg-sky-500/10",
          text: "text-sky-200",
          itemBorder: "border-sky-500/20",
          bubbleBg: "bg-sky-500/5 hover:bg-sky-500/10 text-sky-200",
          subtleText: "text-sky-400/90"
        };
      case "gold":
        return {
          primary: "text-amber-400",
          accent: "text-yellow-400",
          border: "border-amber-500/20 hover:border-amber-500/55",
          bgHover: "hover:bg-amber-500/10",
          text: "text-amber-200",
          itemBorder: "border-amber-500/20",
          bubbleBg: "bg-amber-500/5 hover:bg-amber-500/10 text-amber-200",
          subtleText: "text-amber-400/90"
        };
      case "rose":
        return {
          primary: "text-pink-400",
          accent: "text-rose-400",
          border: "border-pink-500/20 hover:border-pink-500/55",
          bgHover: "hover:bg-pink-500/10",
          text: "text-pink-200",
          itemBorder: "border-pink-500/20",
          bubbleBg: "bg-pink-500/5 hover:bg-pink-500/10 text-pink-200",
          subtleText: "text-pink-400/90"
        };
      case "charcoal":
      default:
        return {
          primary: "text-slate-400",
          accent: "text-indigo-400",
          border: "border-slate-700/30 hover:border-slate-600/60",
          bgHover: "hover:bg-slate-800/10",
          text: "text-slate-300",
          itemBorder: "border-white/5",
          bubbleBg: "bg-white/5 hover:bg-white/10 text-slate-200",
          subtleText: "text-indigo-400"
        };
    }
  };

  const colors = getThemeColors();

  return (
    <div
      id="eman-holographic-desktop"
      className={`relative w-full h-screen overflow-hidden bg-[#020205] text-white ${getAmbientStyles()} theme-transition flex flex-col justify-between p-6 sm:p-10 select-none`}
    >
      {/* Ambient Background Gradients matching Frosted Glass theme */}
      {getBackgroundBlobs()}

      {/* Decorative grid pattern background */}
      <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.012)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.012)_1px,transparent_1px)] bg-[size:32px_32px] pointer-events-none opacity-40" />

      {/* FULL VIEWPORT HOLOGRAPHIC STAGE: Eman materializes across the entire screen */}
      <div className="absolute inset-0 z-0 pointer-events-none select-none">
        <MyraaCoreVisualizer
          session={sessionRef.current}
          state={state}
          themeColor={themeColor}
          activeEmotion={activeEmotion}
          characterState={characterState}
        />
      </div>

      {!isLicensed ? (
        <div id="license-gate-stage" className="relative z-30 flex-1 flex flex-col items-center justify-center p-6 select-text">
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-md bg-slate-950/65 backdrop-blur-3xl border border-white/10 rounded-3xl p-8 shadow-[0_15px_50px_rgba(0,0,0,0.8)] text-center relative overflow-hidden"
          >
            {/* Glowing system lock badge */}
            <div className="flex justify-center mb-6">
              <motion.div 
                animate={{ 
                  boxShadow: ["0 0 15px rgba(244,63,94,0.1)", "0 0 30px rgba(244,63,94,0.3)", "0 0 15px rgba(244,63,94,0.1)"]
                }}
                transition={{ repeat: Infinity, duration: 3 }}
                className="w-16 h-16 rounded-2xl bg-rose-500/10 border border-rose-500/35 flex items-center justify-center text-rose-400 relative group"
              >
                <Lock className="w-7 h-7 group-hover:scale-110 transition-transform duration-300" />
              </motion.div>
            </div>

            {/* Core activation label */}
            <h1 className="text-xl font-black font-display tracking-[0.2em] uppercase text-transparent bg-clip-text bg-gradient-to-r from-red-400 via-rose-300 to-indigo-300">
              Eman Core
            </h1>
            <p className="text-[10px] font-mono tracking-widest text-rose-400/80 font-bold uppercase mt-1 mb-5">
              Holographic System Locked
            </p>

            <p className="text-xs text-slate-300 leading-relaxed mb-6 font-sans">
              Welcome to <span className="font-semibold text-white">Eman Holographic Companion</span>. Ready to materialize the low-latency visual artificial intelligence presence. Please input secure license key to activate the core node.
            </p>

            <form onSubmit={handleVerifyLicense} className="space-y-4">
              <div className="relative">
                <input
                  type="text"
                  value={userEmailInput}
                  onChange={(e) => setUserEmailInput(e.target.value)}
                  placeholder="USER EMAIL OR ID"
                  className="w-full bg-white/5 border border-white/10 rounded-2xl py-3.5 px-4 pl-10 text-left text-xs font-mono tracking-widest text-white placeholder:text-slate-600 focus:outline-none focus:border-rose-500 focus:ring-1 focus:ring-rose-500 transition-all font-semibold uppercase"
                  autoFocus
                />
                <User className="absolute left-4 top-3.5 w-4 h-4 text-slate-500 pointer-events-none" />
              </div>

              <div className="relative">
                <input
                  type="password"
                  value={licenseInput}
                  onChange={(e) => setLicenseInput(e.target.value)}
                  placeholder="ENTER LICENSE KEY"
                  className="w-full bg-white/5 border border-white/10 rounded-2xl py-3.5 px-4 pl-10 text-left text-xs font-mono tracking-[0.3em] uppercase text-white placeholder:text-slate-600 focus:outline-none focus:border-rose-500 focus:ring-1 focus:ring-rose-500 transition-all"
                />
                <Key className="absolute left-4 top-3.5 w-4 h-4 text-slate-500 pointer-events-none" />
              </div>

              <AnimatePresence>
                {licenseError && (
                  <motion.div
                    initial={{ opacity: 0, height: 0, filter: "blur(4px)" }}
                    animate={{ opacity: 1, height: "auto", filter: "blur(0px)" }}
                    exit={{ opacity: 0, height: 0, filter: "blur(4px)" }}
                    className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-[10px] font-mono text-rose-300 text-left flex gap-2 items-center"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-400 shrink-0 select-none" />
                    <span>{licenseError}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              <button
                type="submit"
                className="w-full py-3.5 px-4 bg-gradient-to-r from-rose-500/80 to-indigo-600/80 hover:from-rose-500 hover:to-indigo-500 border border-white/10 rounded-2xl text-xs font-mono font-bold tracking-[0.2em] text-white transition-all shadow-[0_4px_25px_rgba(244,63,94,0.15)] hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
              >
                VERIFY & UNLOCK
              </button>
            </form>

            <div className="mt-8 pt-6 border-t border-white/5 flex flex-col gap-1 text-[9px] font-mono text-slate-500 tracking-wider">
              <span>DEVELOPED BY <span className="text-slate-400 font-semibold">ZIA BALOCH</span></span>
              <span>HOLOGRAM CORE SYSTEM VERSION 1.4.2</span>
            </div>
          </motion.div>
        </div>
      ) : (
        <>
      {/* HEADER SECTION - Minimalist typography */}
      <header className="relative z-30 flex items-center justify-between w-full max-w-5xl mx-auto select-none">
        <div className="flex flex-col items-start p-3 rounded-2xl border border-white/10 bg-slate-950/40 backdrop-blur-md shadow-[0_4px_24px_rgba(0,0,0,0.6)] relative overflow-hidden group select-none hover:border-rose-500/20 transition-all duration-300">
          {/* Neon side indicator accent */}
          <div className="absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b from-rose-500 via-purple-500 to-indigo-500 rounded-l-2xl" />
          
          <div className="flex items-center gap-2.5">
            <span className={`text-3xl font-black tracking-[0.3em] text-transparent bg-clip-text bg-gradient-to-r ${getLogoGradient()} uppercase font-sans drop-shadow-[0_0_15px_rgba(244,63,94,0.3)] select-none hover:scale-[1.03] transition-transform duration-300`}>
              Eman
            </span>
            <div className={`w-3 h-3 rounded-full shadow-[0_0_12px_rgba(34,211,238,0.7)] ${
              state === "listening" || state === "speaking" 
                ? "bg-cyan-400 animate-pulse ring-4 ring-cyan-500/25" 
                : "bg-white/10"
            }`} />
          </div>
          
          {/* Framed developer attribution line */}
          <div className="mt-1.5 px-2.5 py-1.5 rounded-lg border border-slate-800 bg-slate-950/70 hover:bg-slate-950/90 transition-colors duration-200">
            <span className="text-[10px] font-black tracking-[0.2em] text-cyan-400 uppercase font-mono">
              Developer by <span className="text-white font-extrabold hover:text-rose-400 transition-colors duration-250">Zia Baloch</span>
            </span>
          </div>

          {/* Golden/Rose Corner Tech Accents */}
          <div className="absolute top-1 right-1 w-2 h-2 border-t border-r border-rose-500/40 pointer-events-none" />
          <div className="absolute bottom-1 right-1 w-2 h-2 border-b border-r border-cyan-500/40 pointer-events-none" />
        </div>

        <div className="flex items-center gap-3">
          {/* Sign Out Option (Only sign out is visible, Gmail/Username is hidden) */}
          <button
            onClick={() => {
              if (sessionRef.current) {
                sessionRef.current.disconnect();
              }
              localStorage.removeItem("eman_license_key");
              localStorage.removeItem("eman_active_user");
              setIsLicensed(false);
              setActiveUser("default");
              setUserEmailInput("");
              setLicenseInput("");
            }}
            className="flex items-center gap-1.5 px-4 py-2 border border-white/5 hover:border-rose-500/30 bg-white/5 hover:bg-rose-500/10 text-slate-300 hover:text-rose-400 rounded-full text-xs font-mono font-bold tracking-widest uppercase transition-all duration-300 cursor-pointer shadow-sm"
            title="Switch Node User (Sign Out)"
          >
            <LogOut size={12} />
            <span>SIGN OUT</span>
          </button>
        </div>
      </header>

      {/* SIDEBAR NAVIGATION TRIGGER SEQUENCE - Floats on the side for Mobile/Desktop screens */}
      <div className="fixed right-3 md:right-5 top-1/2 -translate-y-1/2 z-40 flex flex-col gap-3 py-4.5 px-2.5 bg-slate-950/75 border border-white/10 rounded-3xl backdrop-blur-xl shadow-[0_0_20px_rgba(0,0,0,0.6)] select-none">
        
        {/* Themes Trigger */}
        <div className="relative group">
          <button
            id="theme-selector-trigger"
            onClick={() => {
              setShowThemeSelector(!showThemeSelector);
              setShowGuide(false);
              setShowMemoryDashboard(false);
            }}
            className={`flex items-center justify-center w-10 h-10 rounded-full transition-all cursor-pointer ${
              showThemeSelector
                ? "bg-rose-500/20 border border-rose-400/50 text-rose-300"
                : `bg-white/5 border border-white/10 ${colors.text} hover:text-white hover:bg-white/10`
            }`}
            title="Themes"
          >
            <Palette size={16} className={showThemeSelector ? "text-rose-400" : colors.primary} />
          </button>
          
          {/* Tooltip */}
          <span className="absolute right-12 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-md bg-slate-900 border border-white/10 text-[9px] font-mono tracking-widest text-slate-300 uppercase pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-200 shadow-lg whitespace-nowrap">
            THEMES
          </span>

          {/* Theme Selector Popover next to the button */}
          <AnimatePresence>
            {showThemeSelector && (
              <motion.div
                initial={{ opacity: 0, x: 20, scale: 0.95 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: 20, scale: 0.95 }}
                transition={{ duration: 0.15 }}
                className="absolute right-12 top-0 w-56 z-50 rounded-2xl border border-white/10 bg-slate-950/95 backdrop-blur-xl p-3 shadow-[0_10px_40px_rgba(0,0,0,0.6)] flex flex-col gap-1 text-left"
              >
                <span className="text-[9px] font-mono uppercase text-slate-400 tracking-widest px-2 pb-1.5 border-b border-white/5 block mb-1">
                  Select Visual Theme
                </span>
                {[
                  { id: "charcoal", name: "Charcoal", desc: "Sleek Carbon & Slate Theme", dot: "bg-slate-500" },
                  { id: "violet", name: "Violet", desc: "Cosmic Deep Space Nebula", dot: "bg-purple-500" },
                  { id: "crimson", name: "Crimson", desc: "Shimmering Ruby Flames", dot: "bg-rose-500" },
                  { id: "emerald", name: "Emerald", desc: "Vibrant Cyber Matrix Flow", dot: "bg-emerald-500" },
                  { id: "celestial", name: "Celestial", desc: "Deep Celestial Stars Glow", dot: "bg-sky-500" },
                  { id: "gold", name: "Gold", desc: "Warm Solar Golden Corona", dot: "bg-amber-500" },
                  { id: "rose", name: "Rose", desc: "Soft Pastel Sakura Mist", dot: "bg-pink-500" }
                ].map((t) => (
                  <button
                    key={t.id}
                    onClick={() => {
                      setThemeColor(t.id);
                      setShowThemeSelector(false);
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-left transition duration-150 cursor-pointer select-none ${
                      themeColor === t.id 
                        ? "bg-white/10 text-white font-semibold" 
                        : "text-slate-400 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <div>
                      <div className="text-[11px] font-sans font-semibold">{t.name}</div>
                      <div className="text-[8px] text-slate-500 font-mono tracking-tight">{t.desc}</div>
                    </div>
                    <div className={`w-3 h-3 rounded-full ${t.dot} shrink-0 border border-white/20`} />
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Topics Trigger */}
        <div className="relative group">
          <button
            onClick={() => {
              setShowGuide(!showGuide);
              setShowThemeSelector(false);
              setShowMemoryDashboard(false);
            }}
            className={`flex items-center justify-center w-10 h-10 rounded-full transition-all cursor-pointer ${
              showGuide
                ? "bg-rose-500/20 border border-rose-400/50 text-rose-300"
                : `bg-white/5 border border-white/10 ${colors.text} hover:text-white hover:bg-white/10`
            }`}
            title="Topics"
          >
            <Compass size={16} className={showGuide ? "text-rose-400" : colors.primary} />
          </button>
          <span className="absolute right-12 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-md bg-slate-900 border border-white/10 text-[9px] font-mono tracking-widest text-slate-300 uppercase pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-200 shadow-lg whitespace-nowrap">
            TOPICS
          </span>
        </div>

        {/* Recollections Database Trigger */}
        <div className="relative group">
          <button
            onClick={() => {
              setShowMemoryDashboard(!showMemoryDashboard);
              setShowThemeSelector(false);
              setShowGuide(false);
            }}
            className={`flex items-center justify-center w-10 h-10 rounded-full transition-all cursor-pointer ${
              showMemoryDashboard
                ? "bg-rose-500/20 border border-rose-400/50 text-rose-300"
                : `bg-white/5 border border-white/10 ${colors.text} hover:text-white hover:bg-white/10`
            }`}
            title="Recollections Database"
          >
            <Brain size={16} className={showMemoryDashboard ? "text-rose-400" : colors.primary} />
          </button>
          <span className="absolute right-12 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-md bg-slate-900 border border-white/10 text-[9px] font-mono tracking-widest text-slate-300 uppercase pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-200 shadow-lg whitespace-nowrap">
            RECALLS
          </span>
        </div>

        {/* Divider */}
        <div className="w-6 h-[1px] bg-white/10 mx-auto my-1" />

        {/* Real-time Camera Feed Trigger */}
        <div className="relative group">
          <button
            onClick={isCameraActive ? stopScreenSharing : startCamera}
            className={`flex items-center justify-center w-10 h-10 rounded-full transition-all cursor-pointer ${
              isCameraActive 
                ? "bg-rose-500/20 border border-rose-400/50 text-rose-200 shadow-[0_0_15px_rgba(244,63,94,0.3)] animate-pulse" 
                : `bg-white/5 border border-white/10 ${colors.text} hover:text-white hover:bg-white/10`
            }`}
            title="Real-time Camera Feed"
          >
            <Camera size={16} className={isCameraActive && !isScreenSharingPaused ? "text-rose-400" : colors.primary} />
          </button>
          <span className="absolute right-12 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-md bg-slate-900 border border-white/10 text-[9px] font-mono tracking-widest text-slate-300 uppercase pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-200 shadow-lg whitespace-nowrap">
            {isCameraActive ? "CAMERA ON" : "CAMERA"}
          </span>
        </div>

        {/* Screen Share Trigger */}
        <div className="relative group">
          <button
            onClick={isScreenSharing ? stopScreenSharing : startScreenSharing}
            className={`flex items-center justify-center w-10 h-10 rounded-full transition-all cursor-pointer ${
              isScreenSharing 
                ? "bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 shadow-[0_0_15px_rgba(34,211,238,0.3)] animate-pulse" 
                : `bg-white/5 border border-white/10 ${colors.text} hover:text-white hover:bg-white/10`
            }`}
            title="Share Screen"
          >
            <Monitor size={16} className={isScreenSharing && !isScreenSharingPaused ? "text-cyan-400" : colors.primary} />
          </button>
          <span className="absolute right-12 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-md bg-slate-900 border border-white/10 text-[9px] font-mono tracking-widest text-slate-300 uppercase pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-200 shadow-lg whitespace-nowrap">
            {isScreenSharing ? "SHARING" : "SHARE SCREEN"}
          </span>
        </div>

      </div>

      {/* CORE AVATAR AND VISUALS */}
      <main className="relative z-10 flex-1 w-full max-w-4xl mx-auto flex flex-col items-center justify-between py-6">
        
        {/* Holographic Projection Screen Widget (if website opened) */}
        <AnimatePresence>
          {activeProjectorUrl && (
            <div className="absolute inset-x-0 top-0 z-30 flex justify-center p-2">
              <motion.div
                initial={{ opacity: 0, y: -20, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -20, scale: 0.95 }}
                className="flex items-center justify-between gap-4 p-3.5 rounded-2xl border border-indigo-500/20 bg-indigo-950/45 backdrop-blur-xl shadow-lg w-full max-w-md"
              >
                <div className="flex items-center gap-3 overflow-hidden text-left">
                  <div className="p-2 ml-1 rounded-xl bg-indigo-500/20 text-indigo-300">
                    <Globe size={18} />
                  </div>
                  <div className="overflow-hidden">
                    <h4 className="text-xs font-bold font-mono tracking-wide text-indigo-200 uppercase">Holographic Projection Broadcast</h4>
                    <p className="text-xs text-indigo-400 truncate max-w-[200px]">{activeProjectorUrl}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setActiveProjectorUrl(activeProjectorUrl)}
                    className="p-2 rounded-xl bg-indigo-500 text-white hover:bg-indigo-400 transition"
                    title="View Frame"
                  >
                    <Maximize2 size={14} />
                  </button>
                  <button
                    onClick={() => setActiveProjectorUrl(null)}
                    className="p-2 rounded-xl hover:bg-white/5 text-slate-400 hover:text-white transition"
                  >
                    <X size={14} />
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Space Spacer to avoid head area */}
        <div className="h-10 sm:h-20" />

        {/* Cinematic dialogue layer overlay - Smooth, delicate text transitions with soft focus blur */}
        <div id="cinematic-subtitles" className="w-full max-w-3xl flex flex-col items-center justify-center text-center px-6 relative z-25 mt-auto mb-6 pointer-events-none min-h-[6rem]">
          <AnimatePresence mode="wait">
            {(() => {
              const textType = modelCaption 
                ? "model" 
                : userCaption 
                  ? "user" 
                  : "status";

              const activeText = modelCaption 
                ? modelCaption 
                : userCaption 
                  ? userCaption 
                  : state === "listening" 
                    ? "I am listening. Speak freely..." 
                    : state === "connecting" 
                      ? "Materializing presence links..." 
                      : "";

              return (
                <motion.div
                  key={textType}
                  initial={{ opacity: 0, y: 15, filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: -15, filter: "blur(6px)" }}
                  transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
                  className="flex flex-col items-center justify-center w-full"
                >
                  {textType === "model" && (
                    <h2 className="text-xl sm:text-2xl font-light text-white leading-relaxed tracking-wide font-display max-w-2xl drop-shadow-[0_2px_20px_rgba(0,0,0,0.9)]">
                      {activeText}
                    </h2>
                  )}

                  {textType === "user" && (
                    <p className={`${getThemeTextHighlight().text} font-mono text-sm sm:text-base tracking-wider flex items-center justify-center gap-2 drop-shadow-[0_1px_10px_rgba(0,0,0,0.85)] font-medium`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${getThemeTextHighlight().bg} animate-pulse`} />
                      <span>&ldquo;{activeText}&rdquo;</span>
                    </p>
                  )}

                  {textType === "status" && (
                    <span className="text-xs sm:text-sm uppercase tracking-[0.3em] font-medium text-white/30 font-sans tracking-widest drop-shadow-[0_1px_4px_rgba(0, 0, 0, 0.5)]">
                      {activeText}
                    </span>
                  )}
                </motion.div>
              );
            })()}
          </AnimatePresence>
        </div>

        {/* Interactive suggestions prompt guide */}
        <AnimatePresence>
          {showGuide && (
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className={`mt-6 p-5 rounded-2xl border ${colors.itemBorder} bg-slate-950/90 backdrop-blur-3xl max-w-md text-left w-full absolute z-40 shadow-2xl`}
            >
              <div className="flex items-center justify-between mb-3 text-white">
                <div className="flex items-center gap-1.5 font-display text-sm font-bold tracking-wide">
                  <Compass size={16} className={colors.accent} />
                  <span>PLAYFUL CORE SUGGESTIONS</span>
                </div>
                <button 
                  onClick={() => setShowGuide(false)}
                  className="text-slate-400 hover:text-white transition"
                >
                  <X size={14} />
                </button>
              </div>
              <p className="text-xs text-slate-400 mb-4 font-mono leading-relaxed">
                Eman is equipped with dynamic visual modules and standard text browser projectors. Here are clever triggers to try speaking aloud:
              </p>
              <div className={`space-y-2 text-xs font-serif italic ${colors.text}`}>
                <div className={`p-2.5 rounded-xl border transition cursor-pointer font-sans normal-case ${colors.bubbleBg} ${colors.itemBorder}`}>
                  ⚡ &quot;Eman, change atmosphere of your core to crimson&quot; <span className={`text-[10px] font-mono block mt-0.5 font-medium ${colors.subtleText}`}>Shifts theme color background</span>
                </div>
                <div className={`p-2.5 rounded-xl border transition cursor-pointer font-sans normal-case ${colors.bubbleBg} ${colors.itemBorder}`}>
                  ⚡ &quot;Open youtube.com on my screen please&quot; <span className={`text-[10px] font-mono block mt-0.5 font-medium ${colors.subtleText}`}>Invokes browser projector panel</span>
                </div>
                <div className={`p-2.5 rounded-xl border transition cursor-pointer font-sans normal-case ${colors.bubbleBg} ${colors.itemBorder}`}>
                  ⚡ &quot;Tell me a witty joke and change background to gold&quot; <span className={`text-[10px] font-mono block mt-0.5 font-medium ${colors.subtleText}`}>Combines tools & voice</span>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Global Error Banner */}
        <AnimatePresence>
          {errorText && (
            <motion.div
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 15 }}
              className="mt-6 flex items-start gap-3 p-4 rounded-2xl border border-rose-500/20 bg-rose-950/45 backdrop-blur-xl max-w-md w-full text-left shadow-[0_4px_30px_rgba(244,63,94,0.15)]"
            >
              <CircleAlert className="text-rose-400 shrink-0 mt-0.5 animate-bounce" size={18} />
              <div className="flex-1">
                <h4 className="text-xs font-extrabold uppercase tracking-widest text-rose-300 font-mono">Core Error Protocol</h4>
                <p className="text-xs text-rose-200 mt-1 leading-relaxed font-sans">{errorText}</p>
                
                {/* Visual helper for Camera/Microphone Permission issues */}
                {(errorText.toLowerCase().includes("permission") || 
                  errorText.toLowerCase().includes("notallowederror") || 
                  errorText.toLowerCase().includes("mic") || 
                  errorText.toLowerCase().includes("audio")) && (
                  <div className="mt-3 p-3 bg-slate-950/80 border border-rose-500/20 rounded-xl text-[10px] space-y-1.5 text-rose-200 font-sans">
                    <p className="font-bold uppercase tracking-widest text-rose-400 font-mono flex items-center gap-1">
                      <span>🔧 HOW TO RESOLVE PERMISSION ISSUES:</span>
                    </p>
                    <ul className="list-disc list-inside space-y-1 text-slate-300">
                      <li>
                        <strong className="text-rose-300 font-semibold font-mono">Open in New Tab:</strong> Click the <strong className="text-white">"Open in New Tab"</strong> button in AI Studio (top right) to bypass iframe sandbox restrictions and prompt audio capture correctly.
                      </li>
                      <li>
                        <strong className="text-rose-300 font-semibold font-mono">Browser Settings:</strong> Look for a microphone icon inside the browser's address/search bar next to the URL, click it, and set to <strong className="text-white">"Always Allow"</strong>.
                      </li>
                      <li>
                        <strong className="text-rose-300 font-semibold font-mono">Secure Access (HTTPS):</strong> Ensure the application is loaded over secure <span className="font-mono text-cyan-300 font-bold underline">https://</span> as modern browsers prohibit camera/mic access on non-secure connections.
                      </li>
                    </ul>
                  </div>
                )}

                <button
                  onClick={() => setErrorText(null)}
                  className="mt-2 text-[10px] font-bold text-rose-400 hover:text-rose-300 underline font-mono uppercase cursor-pointer block"
                >
                  Dismiss Code
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

      </main>

      {/* FOOTER INTERFACE WITH WAVEFORM AND CONTROLS */}
      <footer className="relative z-10 w-full max-w-2xl mx-auto flex flex-col items-center gap-5 mt-auto">
        
        {/* Dynamic Minimalist Waveform Visualizer */}
        <div className="flex items-center justify-center gap-1 h-8 w-44">
          {[12, 28, 16, 32, 20, 8].map((baseHeight, idx) => {
            let heightFactor = 0.35;
            if (state === "speaking") {
              heightFactor = 0.35 + Math.sin(Date.now() * 0.02 + idx * 0.9) * 0.65;
            } else if (state === "listening") {
              heightFactor = 0.2 + Math.sin(Date.now() * 0.01 + idx * 0.5) * 0.4;
            } else {
              heightFactor = idx % 2 === 0 ? 0.25 : 0.12;
            }
            const calculatedHeight = Math.max(3, baseHeight * heightFactor);

            return (
              <div
                key={idx}
                className={`w-0.5 rounded-full transition-all duration-300 ${getThemeWaveColor()}`}
                style={{ height: `${calculatedHeight}px` }}
              />
            );
          })}
        </div>

        {/* Glossy Beautiful Primary Connector Core Node */}
        <div className="flex items-center justify-center relative mb-4">
          <button 
            onClick={handleToggleConnection}
            className={`w-20 h-20 rounded-full flex items-center justify-center transition-all duration-500 cursor-pointer ${getCoreButtonClass()}`}
            title={state === "disconnected" ? "Awake Eman" : "Sleep core"}
          >
            {state === "disconnected" ? (
              <Power className="opacity-80" size={24} />
            ) : state === "connecting" ? (
              <div className="w-6 h-6 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : state === "listening" ? (
              <Mic size={24} className={getThemePulseTextClass()} />
            ) : (
              <Volume2 size={24} className="text-white" />
            )}
          </button>

          {/* Quiet Reset Projection Anchor */}
          {(activeProjectorUrl || errorText) && (
            <button 
              onClick={() => {
                if (activeProjectorUrl) setActiveProjectorUrl(null);
                setErrorText(null);
              }}
              className="absolute right-[-60px] p-2 rounded-full hover:bg-white/5 text-slate-400 hover:text-white transition duration-150 cursor-pointer"
              title="Reset Screen Broadcasts"
            >
              <X size={16} />
            </button>
          )}
        </div>

      </footer>

      {/* Holographic Website frame projections */}
      <AnimatePresence>
        {activeProjectorUrl && (
          <BrowserAgent
            url={activeProjectorUrl}
            onClose={() => {
              setActiveProjectorUrl(null);
              setBrowserTrigger(null);
            }}
            actionTrigger={browserTrigger}
          />
        )}
      </AnimatePresence>

      {/* Dynamic Floating Glassmorphic Screen/Camera Sharing Control Hub */}
      <AnimatePresence>
        {(isScreenSharing || isCameraActive) && (
          <motion.div
            initial={{ opacity: 0, scale: 0.85, x: 50 }}
            animate={{ opacity: 1, scale: 1, x: 0 }}
            exit={{ opacity: 0, scale: 0.85, x: 50 }}
            className={`absolute bottom-6 md:bottom-10 right-6 md:right-10 z-50 w-72 p-4 rounded-2xl border ${
              isScreenSharingPaused 
                ? "border-amber-500/20 bg-slate-950/70" 
                : isCameraActive
                ? "border-rose-500/20 bg-slate-950/70"
                : "border-cyan-500/20 bg-slate-950/70"
            } backdrop-blur-2xl shadow-2xl overflow-hidden`}
          >
            {/* Header / Indicator */}
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className={`w-2 h-2 rounded-full ${
                  isScreenSharingPaused 
                    ? "bg-amber-400" 
                    : isCameraActive 
                    ? "bg-rose-400 animate-pulse" 
                    : "bg-cyan-400 animate-pulse"
                }`} />
                <span className="text-[10px] font-bold font-mono tracking-widest text-slate-200">
                  {isScreenSharingPaused 
                    ? (isCameraActive ? "CAMERA VISION PAUSED" : "SCREEN VISION PAUSED") 
                    : (isCameraActive ? "CAMERA VISION ACTIVE" : "SCREEN VISION ACTIVE")}
                </span>
              </div>
              <button 
                onClick={stopScreenSharing}
                className="text-slate-400 hover:text-white transition-colors duration-150 p-1 rounded-lg hover:bg-white/5 cursor-pointer"
                title="Stop Sharing"
              >
                <X size={14} />
              </button>
            </div>

            {/* Smart Video PIP Preview Holder */}
            <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-slate-900 border border-white/5 mb-3 flex items-center justify-center group select-none">
              <video
                ref={(el) => {
                  if (el && screenStreamRef.current && el.srcObject !== screenStreamRef.current) {
                    el.srcObject = screenStreamRef.current;
                    el.muted = true;
                    el.play().catch(err => console.log("Mini preview stream play issue:", err));
                  }
                }}
                className={`w-full h-full object-cover transition-opacity duration-300 ${
                  isScreenSharingPaused ? "opacity-30 blur-sm" : "opacity-90"
                }`}
                autoPlay
                playsInline
                muted
              />

              {isScreenSharingPaused && (
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="text-[10px] uppercase tracking-widest font-mono text-amber-400 font-bold px-2 py-1 bg-amber-950/40 border border-amber-500/20 rounded-md">
                    Transmission Paused
                  </span>
                </div>
              )}
              
              {!isScreenSharingPaused && screenVisionMode && (
                <div className={`absolute top-2 left-2 flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-950/50 border text-[9px] font-mono ${
                  isCameraActive 
                    ? "border-rose-400/20 text-rose-300" 
                    : "border-cyan-400/20 text-cyan-300"
                }`}>
                  <span className={`w-1.5 h-1.5 rounded-full animate-ping ${
                    isCameraActive ? "bg-rose-400" : "bg-cyan-400"
                  }`} />
                  <span>Streaming FPS: 0.5</span>
                </div>
              )}
            </div>

            {/* Quick Action Control Strip */}
            <div className="flex items-center justify-between gap-1.5 mb-2.5">
              {isScreenSharingPaused ? (
                <button
                  onClick={resumeScreenSharing}
                  className={`flex-1 py-1.5 px-2 border rounded-lg text-xs font-mono font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    isCameraActive 
                      ? "bg-rose-500/10 hover:bg-rose-500/25 border-rose-500/20 text-rose-300"
                      : "bg-cyan-500/10 hover:bg-cyan-500/25 border-cyan-500/20 text-cyan-300"
                  }`}
                  title="Resume Streaming Feed"
                >
                  <Play size={10} />
                  <span>Resume</span>
                </button>
              ) : (
                <button
                  onClick={pauseScreenSharing}
                  className="flex-1 py-1.5 px-2 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/20 rounded-lg text-xs font-mono font-medium text-amber-300 flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                  title="Pause Streaming Feed"
                >
                  <Pause size={10} />
                  <span>Pause</span>
                </button>
              )}

              {isScreenSharing && (
                <button
                  onClick={switchScreenShare}
                  className="py-1.5 px-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-xs font-mono text-slate-300 hover:text-white flex items-center justify-center gap-1 transition-all cursor-pointer"
                  title="Choose Another Screen or Window"
                >
                  <RefreshCw size={11} />
                  <span>Switch</span>
                </button>
              )}

              <button
                onClick={stopScreenSharing}
                className="py-1.5 px-2 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 rounded-lg text-xs font-mono text-rose-400 flex items-center justify-center gap-1 transition-all cursor-pointer hover:scale-[1.02] active:scale-[0.98]"
                title="Terminate Stream"
              >
                <Square size={9} />
                <span>Stop</span>
              </button>
            </div>

            {/* Core Mode Configuration Toggle */}
            <div className="pt-2 border-t border-white/5 flex items-center justify-between text-left">
              <div className="flex flex-col">
                <span className="text-[10px] font-bold font-mono text-slate-200">
                  {isCameraActive ? "CAMERA VISION MODE" : "SCREEN VISION MODE"}
                </span>
                <span className="text-[8px] text-slate-400 uppercase font-mono max-w-[150px]">Gemini Auto-Analysis</span>
              </div>
              <button
                onClick={() => setScreenVisionMode(!screenVisionMode)}
                className={`w-10 h-5 rounded-full p-0.5 transition-colors duration-200 focus:outline-none cursor-pointer ${
                  screenVisionMode 
                    ? isCameraActive 
                      ? "bg-rose-500" 
                      : "bg-cyan-500" 
                    : "bg-white/10"
                }`}
              >
                <div
                  className={`bg-white w-4 h-4 rounded-full shadow-md transform duration-200 ease-in-out ${
                    screenVisionMode ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Recollections sliding core panel */}
      <MemoryDashboard
        isOpen={showMemoryDashboard}
        onClose={() => setShowMemoryDashboard(false)}
        memories={memories}
        onAddMemory={handleAddManualMemory}
        onDeleteMemory={handleDeleteMemory}
        themeColor={themeColor}
      />
        </>
      )}
    </div>
  );
}
