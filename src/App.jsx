import { useState, useEffect, useRef, useCallback } from "react";

const INTERVALS = [5, 10, 15, 20, 30, 45];

const P = {
  bg: "#0f0e13", surface: "#17161d", surfaceAlt: "#1e1d26",
  border: "#2a2835", text: "#e8e4f0", textDim: "#8a8498",
  textMuted: "#5a5468", accent: "#c49a6c", accentSoft: "#c49a6c28",
  danger: "#cf6464", yt: "#ff4444",
};

const fmt = (s) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`
    : `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
};

const extractYTId = (url) => {
  if (!url) return null;
  const m = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/live\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/)
    || url.match(/^([a-zA-Z0-9_-]{11})$/);
  return m ? m[1] : null;
};

const DEFAULT_YT_URL = "https://www.youtube.com/watch?v=WPni755-Krg";

export default function App() {
  const [ytUrl, setYtUrl] = useState(DEFAULT_YT_URL);
  const [videoId, setVideoId] = useState(null);
  const [paused, setPaused] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [vol, setVol] = useState(70);
  const [interval_, setInterval_] = useState(15);
  const [customInt, setCustomInt] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [totalStudy, setTotalStudy] = useState(0);
  const [drops, setDrops] = useState(0);
  const [breath, setBreath] = useState(0);
  const [error, setError] = useState(null);

  const ytPlayer = useRef(null);
  const beepCtx = useRef(null);
  const timers = useRef({});
  const startT = useRef(null);
  const ytReady = useRef(false);
  const containerRef = useRef(null);

  /* ── Load YT IFrame API once ───────────────────────── */
  useEffect(() => {
    if (window.YT && window.YT.Player) { ytReady.current = true; return; }
    const tag = document.createElement("script");
    tag.src = "https://www.youtube.com/iframe_api";
    document.head.appendChild(tag);
    window.onYouTubeIframeAPIReady = () => { ytReady.current = true; };
  }, []);

  /* ── Create / swap player when videoId changes ─────── */
  useEffect(() => {
    if (!videoId) return;

    const tryCreate = () => {
      if (!window.YT || !window.YT.Player) {
        setTimeout(tryCreate, 300);
        return;
      }
      if (ytPlayer.current) {
        try { ytPlayer.current.destroy(); } catch (e) {}
        ytPlayer.current = null;
      }
      const el = containerRef.current;
      if (!el) return;
      el.innerHTML = "";
      const div = document.createElement("div");
      div.id = "ytp-" + Date.now();
      el.appendChild(div);

      new window.YT.Player(div.id, {
        videoId,
        width: "100%",
        height: "100%",
        playerVars: {
          autoplay: 1, loop: 1, playlist: videoId,
          rel: 0, modestbranding: 1,
        },
        events: {
          onReady: (e) => {
            ytPlayer.current = e.target;
            e.target.setVolume(vol);
            setPlaying(true);
            setError(null);
          },
          onStateChange: (e) => {
            if (e.data === window.YT.PlayerState.ENDED) {
              try { e.target.seekTo(0); e.target.playVideo(); } catch (ex) {}
            }
            if (e.data === window.YT.PlayerState.PLAYING && !playing) {
              setPlaying(true);
            }
          },
          onError: () => setError("YouTube couldn't load this video. Check the URL or try another."),
        },
      });
    };

    tryCreate();
  }, [videoId]);

  /* ── Beep ──────────────────────────────────────────── */
  const playBeep = useCallback(() => {
    try {
      const ctx = beepCtx.current || new (window.AudioContext || window.webkitAudioContext)();
      beepCtx.current = ctx;
      const tone = (f, t, d) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = "sine"; o.frequency.value = f;
        g.gain.setValueAtTime(0.18, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + d);
        o.connect(g).connect(ctx.destination);
        o.start(t); o.stop(t + d);
      };
      const n = ctx.currentTime;
      tone(784, n, 0.12); tone(659, n + 0.17, 0.12); tone(784, n + 0.35, 0.18);
    } catch (e) {}
  }, []);

  /* ── Volume drop ───────────────────────────────────── */
  const dropVolume = useCallback(() => {
    if (!ytPlayer.current) return;
    
    const startVol = ytPlayer.current.getVolume();
    const steps = 100; // 10 seconds = 100 steps at 100ms each
    let step = 0;
    
    setDrops((p) => p + 1);
    
    // Phase 1: Fade to 0 over 10 seconds
    const fadeOut = window.setInterval(() => {
      step++;
      const progress = step / steps;
      const newVol = Math.round(startVol * (1 - progress));
      try { ytPlayer.current.setVolume(Math.max(0, newVol)); } catch (e) {}
      
      if (step >= steps) {
        window.clearInterval(fadeOut);
        try { ytPlayer.current.setVolume(0); } catch (e) {}
        
        // Play beep at silence
        playBeep();
        
        // Phase 2: Fade back up over 10 seconds
        let stepUp = 0;
        const fadeIn = window.setInterval(() => {
          stepUp++;
          const progressUp = stepUp / steps;
          const newVolUp = Math.round(startVol * progressUp);
          try { ytPlayer.current.setVolume(newVolUp); } catch (e) {}
          
          if (stepUp >= steps) {
            window.clearInterval(fadeIn);
            try { ytPlayer.current.setVolume(startVol); } catch (e) {}
          }
        }, 100);
      }
    }, 100);
  }, [playBeep]);

  /* ── Sync volume slider ────────────────────────────── */
  useEffect(() => {
    if (ytPlayer.current) {
      try { ytPlayer.current.setVolume(vol); } catch (e) {}
    }
  }, [vol]);

  /* ── Timers ────────────────────────────────────────── */
  useEffect(() => {
    window.clearInterval(timers.current.elapsed);
    if (playing && !paused) {
      startT.current = Date.now() - (elapsed * 1000); // Resume from current elapsed
      timers.current.elapsed = window.setInterval(
        () => setElapsed(Math.floor((Date.now() - startT.current) / 1000)), 1000
      );
    }
    return () => window.clearInterval(timers.current.elapsed);
  }, [playing, paused]);

  useEffect(() => {
    window.clearInterval(timers.current.drop);
    if (playing && !paused) timers.current.drop = window.setInterval(dropVolume, interval_ * 60000);
    return () => window.clearInterval(timers.current.drop);
  }, [playing, paused, interval_, dropVolume]);

  useEffect(() => {
    window.clearInterval(timers.current.study);
    if (playing && !paused) timers.current.study = window.setInterval(() => setTotalStudy((p) => p + 1), 1000);
    return () => window.clearInterval(timers.current.study);
  }, [playing, paused]);

  useEffect(() => {
    if (!playing || paused) return;
    const iv = window.setInterval(() => setBreath((p) => (p + 1) % 360), 50);
    return () => window.clearInterval(iv);
  }, [playing, paused]);

  /* ── Actions ───────────────────────────────────────── */
  const loadVideo = () => {
    const id = extractYTId(ytUrl.trim());
    if (!id) { setError("Couldn't parse that URL. Try a youtube.com/watch?v=... link."); return; }
    setError(null);
    setVideoId(id);
    setDrops(0);
    setElapsed(0);
  };

  const setCustom = () => {
    const v = parseInt(customInt);
    if (v > 0 && v <= 180) { setInterval_(v); setCustomInt(""); }
  };

  const togglePause = () => {
    if (!ytPlayer.current) return;
    if (paused) {
      // Resume
      try { ytPlayer.current.playVideo(); } catch (e) {}
      setPaused(false);
    } else {
      // Pause
      try { ytPlayer.current.pauseVideo(); } catch (e) {}
      setPaused(true);
    }
  };

  /* ── Derived ───────────────────────────────────────── */
  const nextDrop = playing ? fmt(interval_ * 60 - (elapsed % (interval_ * 60))) : "--:--";
  const bScale = 1 + Math.sin((breath * Math.PI) / 180) * 0.05;
  const bOp = 0.18 + Math.sin((breath * Math.PI) / 180) * 0.1;

  const pill = (active) => ({
    padding: "7px 15px", borderRadius: "20px", fontSize: "0.76rem",
    border: `1px solid ${active ? P.accent : P.border}`,
    background: active ? P.accentSoft : "transparent",
    color: active ? P.accent : P.textDim,
    cursor: "pointer", fontFamily: "inherit", transition: "all 0.3s",
    fontWeight: active ? 600 : 400,
  });
  const lbl = {
    fontSize: "0.62rem", color: P.textMuted, letterSpacing: "0.16em",
    textTransform: "uppercase", marginBottom: "10px",
  };

  return (
    <div style={{
      minHeight: "100vh", background: P.bg, color: P.text,
      fontFamily: "'Palatino Linotype','Book Antiqua',Palatino,Georgia,serif",
      display: "flex", flexDirection: "column", alignItems: "center",
      padding: "28px 16px 60px", position: "relative", overflow: "hidden",
    }}>
      {/* Glow */}
      <div style={{
        position: "fixed", top: "35%", left: "50%",
        transform: `translate(-50%,-50%) scale(${bScale})`,
        width: "600px", height: "600px", borderRadius: "50%",
        background: `radial-gradient(circle, ${P.accentSoft} 0%, transparent 65%)`,
        opacity: playing ? bOp : 0.05, transition: "opacity 2s",
        pointerEvents: "none", zIndex: 0,
      }} />

      {/* Header */}
      <div style={{ textAlign: "center", marginBottom: "22px", zIndex: 1 }}>
        <h1 style={{
          fontSize: "1.85rem", fontWeight: 400, letterSpacing: "0.1em",
          color: P.accent, margin: 0, textShadow: `0 0 40px ${P.accentSoft}`,
        }}>
          Deep Focus
        </h1>
        <p style={{
          fontSize: "0.66rem", color: P.textMuted, marginTop: "5px",
          letterSpacing: "0.2em", textTransform: "uppercase",
        }}>
          Study Timer · Volume Drop Reminders
        </p>
      </div>

      {/* ── YouTube URL Input ────────────────────────── */}
      <div style={{
        width: "100%", maxWidth: "480px", marginBottom: "16px", zIndex: 1,
        display: "flex", gap: "8px",
      }}>
        <input
          type="text"
          placeholder="Paste a YouTube link..."
          value={ytUrl}
          onChange={(e) => setYtUrl(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && loadVideo()}
          style={{
            flex: 1, padding: "11px 14px", borderRadius: "10px",
            border: `1px solid ${P.border}`, background: P.surface,
            color: P.text, fontSize: "0.82rem", outline: "none",
            fontFamily: "inherit", transition: "border-color 0.3s",
          }}
          onFocus={(e) => (e.target.style.borderColor = P.accent)}
          onBlur={(e) => (e.target.style.borderColor = P.border)}
        />
        <button onClick={loadVideo} style={{
          padding: "11px 20px", borderRadius: "10px",
          background: P.yt + "18", border: `1px solid ${P.yt}50`,
          color: P.yt, fontSize: "0.8rem", cursor: "pointer",
          fontFamily: "inherit", fontWeight: 600, transition: "all 0.3s",
          whiteSpace: "nowrap",
        }}>
          Play
        </button>
      </div>

      {error && (
        <div style={{
          color: P.danger, fontSize: "0.76rem", marginBottom: "12px",
          textAlign: "center", zIndex: 1, maxWidth: "440px",
        }}>
          {error}
        </div>
      )}

      {/* ── YouTube Embed ────────────────────────────── */}
      <div style={{
        width: "100%", maxWidth: "480px", aspectRatio: "16/9",
        borderRadius: "14px", overflow: "hidden",
        border: `1px solid ${videoId ? P.border : P.border + "60"}`,
        background: P.surface, marginBottom: "20px", zIndex: 1,
        display: "flex", alignItems: "center", justifyContent: "center",
        position: "relative",
      }}>
        {!videoId && (
          <div style={{ textAlign: "center", padding: "20px" }}>
            <div style={{ fontSize: "2.4rem", marginBottom: "8px", opacity: 0.2 }}>▶</div>
            <p style={{ fontSize: "0.76rem", color: P.textMuted, lineHeight: 1.6, margin: 0 }}>
              Paste a YouTube link above to start.
              <br />
              <span style={{ fontSize: "0.68rem" }}>
                Lo-fi streams, ambient mixes, study playlists — anything goes.
              </span>
            </p>
          </div>
        )}
        <div
          ref={containerRef}
          style={{
            width: "100%", height: "100%",
            display: videoId ? "block" : "none",
          }}
        />
      </div>

      {/* ── Stats ────────────────────────────────────── */}
      {playing && (
        <div style={{
          display: "flex", gap: "26px", marginBottom: "20px",
          zIndex: 1, flexWrap: "wrap", justifyContent: "center",
        }}>
          {[
            { l: "Session", v: fmt(elapsed) },
            { l: "Next Drop", v: paused ? "Paused" : nextDrop },
            { l: "Drops", v: drops },
            { l: "Total Study", v: fmt(totalStudy) },
          ].map((i) => (
            <div key={i.l} style={{ textAlign: "center" }}>
              <div style={{
                fontSize: "1.25rem", fontWeight: 300,
                color: i.w ? P.danger : (paused && i.l === "Next Drop" ? P.textMuted : P.text),
                fontVariantNumeric: "tabular-nums", transition: "color 0.5s",
              }}>
                {i.v}
              </div>
              <div style={{
                fontSize: "0.58rem", color: P.textMuted,
                letterSpacing: "0.14em", textTransform: "uppercase", marginTop: "2px",
              }}>
                {i.l}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Pause/Resume Button ──────────────────────── */}
      {playing && (
        <button
          onClick={togglePause}
          style={{
            padding: "12px 32px", borderRadius: "25px", marginBottom: "18px",
            background: paused ? P.accentSoft : P.surface,
            border: `1px solid ${paused ? P.accent : P.border}`,
            color: paused ? P.accent : P.textDim,
            fontSize: "0.82rem", cursor: "pointer", fontFamily: "inherit",
            fontWeight: 500, transition: "all 0.3s", zIndex: 1,
            letterSpacing: "0.08em",
          }}
        >
          {paused ? "▶  Resume" : "⏸  Pause"}
        </button>
      )}

      {/* ── Volume Slider ────────────────────────────── */}
      <div style={{ width: "100%", maxWidth: "480px", marginBottom: "18px", zIndex: 1 }}>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
          <span style={{ ...lbl, marginBottom: 0 }}>Volume</span>
          <span style={{ fontSize: "0.76rem", color: P.textDim }}>
            {vol}%
          </span>
        </div>
        <input
          type="range" min="0" max="100" step="1" value={vol}
          onChange={(e) => setVol(parseInt(e.target.value))}
          style={{
            width: "100%", height: "5px", borderRadius: "3px", appearance: "none",
            background: `linear-gradient(to right, ${P.accent} ${vol}%, ${P.border} ${vol}%)`,
            outline: "none", cursor: "pointer",
          }}
        />
      </div>

      {/* ── Interval Config ──────────────────────────── */}
      <div style={{
        background: P.surface, border: `1px solid ${P.border}`, borderRadius: "14px",
        padding: "20px", width: "100%", maxWidth: "480px", marginBottom: "14px", zIndex: 1,
      }}>
        <div style={lbl}>Volume Drop Interval</div>
        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginBottom: "10px" }}>
          {INTERVALS.map((v) => (
            <button key={v} onClick={() => setInterval_(v)} style={pill(interval_ === v)}>
              {v} min
            </button>
          ))}
        </div>
        <div style={{ display: "flex", gap: "8px" }}>
          <input
            type="number" placeholder="Custom (min)" value={customInt}
            onChange={(e) => setCustomInt(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && setCustom()}
            min="1" max="180"
            style={{
              flex: 1, padding: "7px 12px", borderRadius: "8px",
              border: `1px solid ${P.border}`, background: P.bg,
              color: P.text, fontSize: "0.76rem", outline: "none", fontFamily: "inherit",
            }}
          />
          <button onClick={setCustom} style={{ ...pill(false), borderRadius: "8px" }}>
            Set
          </button>
        </div>
        <p style={{
          fontSize: "0.68rem", color: P.textMuted, marginTop: "10px", lineHeight: 1.7,
        }}>
          Every <span style={{ color: P.accent }}>{interval_} min</span>, the
          music fades to silence over 10 seconds, a ping plays, then fades back up —
          a gentle check-in to see if you're still focused.
        </p>
      </div>

      {/* ── Footer ───────────────────────────────────── */}
      <p style={{
        fontSize: "0.62rem", color: P.textMuted, lineHeight: 1.8,
        textAlign: "center", maxWidth: "400px", zIndex: 1, marginTop: "10px",
      }}>
        The gradual fade-outs are mindfulness checkpoints. If you notice
        the silence, you're present. The music returns automatically.
      </p>

      <style>{`
        input[type="range"]::-webkit-slider-thumb{-webkit-appearance:none;width:15px;height:15px;border-radius:50%;background:${P.accent};cursor:pointer;box-shadow:0 0 8px ${P.accentSoft}}
        input[type="range"]::-moz-range-thumb{width:15px;height:15px;border-radius:50%;background:${P.accent};cursor:pointer;border:none}
        input[type="number"]::-webkit-inner-spin-button,input[type="number"]::-webkit-outer-spin-button{opacity:.4}
        button:hover{filter:brightness(1.1)} ::selection{background:${P.accentSoft}}
        ::-webkit-scrollbar{width:4px}::-webkit-scrollbar-track{background:transparent}::-webkit-scrollbar-thumb{background:${P.border};border-radius:2px}
        iframe{border:none;border-radius:14px}
      `}</style>
    </div>
  );
}
