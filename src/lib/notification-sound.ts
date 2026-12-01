/**
 * Lightweight notification sound using the Web Audio API — no npm deps.
 * Wrapped in try/catch so it never breaks in restricted browsers.
 */

type SoundType = "success" | "error" | "warning" | "info" | "default" | "alarm";

let ctx: AudioContext | null = null;
let unlocked = false;

function getContext(): AudioContext | null {
  try {
    if (typeof window === "undefined") return null;
    const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AC) return null;
    if (!ctx) ctx = new AC();
    return ctx;
  } catch {
    return null;
  }
}

function unlockOnFirstGesture() {
  if (unlocked || typeof window === "undefined") return;
  const resume = () => {
    unlocked = true;
    try { getContext()?.resume?.(); } catch {}
    window.removeEventListener("click", resume);
    window.removeEventListener("keydown", resume);
    window.removeEventListener("touchstart", resume);
  };
  window.addEventListener("click", resume, { once: true });
  window.addEventListener("keydown", resume, { once: true });
  window.addEventListener("touchstart", resume, { once: true });
}

function beep(freq: number, durationMs: number, type: OscillatorType = "sine", volume = 0.15) {
  try {
    const ac = getContext();
    if (!ac) return;
    if (ac.state === "suspended") ac.resume().catch(() => {});
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.value = 0;
    osc.connect(gain);
    gain.connect(ac.destination);
    const now = ac.currentTime;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationMs / 1000);
    osc.start(now);
    osc.stop(now + durationMs / 1000 + 0.02);
  } catch {}
}

export function playNotificationSound(kind: SoundType = "default") {
  try {
    switch (kind) {
      case "success":
        beep(880, 120, "sine");
        setTimeout(() => beep(1175, 140, "sine"), 110);
        break;
      case "error":
        beep(220, 200, "square", 0.12);
        setTimeout(() => beep(180, 220, "square", 0.12), 180);
        break;
      case "warning":
        beep(660, 160, "triangle");
        setTimeout(() => beep(660, 160, "triangle"), 200);
        break;
      case "alarm":
        // Sonnerie type alarme téléphone — 4 double-beeps (~1.8s)
        {
          const pattern = [0, 180, 460, 640, 920, 1100, 1380, 1560];
          for (const t of pattern) {
            setTimeout(() => beep(900, 140, "square", 0.22), t);
            setTimeout(() => beep(1200, 140, "square", 0.22), t + 70);
          }
        }
        break;
      case "info":
        beep(740, 130, "sine");
        break;
      default:
        beep(700, 110, "sine");
    }
  } catch {}
}

let patched = false;
export async function installNotificationSounds() {
  if (patched || typeof window === "undefined") return;
  patched = true;
  try {
    const mod = await import("sonner");
    const toast: any = (mod as any).toast;
    if (!toast) return;
    const map: Record<string, SoundType> = {
      success: "success",
      error: "error",
      warning: "warning",
      info: "info",
      loading: "info",
      message: "default",
    };
    for (const name of Object.keys(map)) {
      const orig = toast[name];
      if (typeof orig !== "function") continue;
      toast[name] = (...args: any[]) => {
        try { playNotificationSound(map[name]); } catch {}
        return orig.apply(toast, args);
      };
    }
    unlockOnFirstGesture();
  } catch {}
}