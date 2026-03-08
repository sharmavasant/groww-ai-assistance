import { useState, useEffect, useRef, useCallback } from "react";

const API = "http://localhost:5000/api";

// ─── tiny helpers ────────────────────────────────────────────────────────────
const rs = (n, d = 2) => `₹${Number(n).toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
const pct = (n) => `${n >= 0 ? "+" : ""}${Number(n).toFixed(2)}%`;
const clr = (n) => n >= 0 ? "#00e5aa" : "#ff4d6d";

// ─── Sparkline ────────────────────────────────────────────────────────────────
function Spark({ history, color }) {
  if (!history || history.length < 2) return null;
  const W = 80, H = 32;
  const min = Math.min(...history), max = Math.max(...history), rng = max - min || 1;
  const pts = history.map((v, i) => `${(i / (history.length - 1)) * W},${H - ((v - min) / rng) * H}`).join(" ");
  return (
    <svg width={W} height={H}>
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

// ─── StockCard ────────────────────────────────────────────────────────────────
function StockCard({ quote, signal, onAnalyze, onOrder, analyzing }) {
  const sc = signal?.signal === "BUY" ? "#00e5aa" : signal?.signal === "SELL" ? "#ff4d6d" : "#f5c518";
  return (
    <div style={{
      background: "rgba(10,14,24,0.92)", border: `1px solid ${sc}28`,
      borderRadius: 14, padding: 18, cursor: "pointer",
      boxShadow: `0 4px 32px ${sc}10`, transition: "transform .2s,box-shadow .2s"
    }}
      onMouseEnter={e => { e.currentTarget.style.transform = "translateY(-4px)"; e.currentTarget.style.boxShadow = `0 12px 40px ${sc}20`; }}
      onMouseLeave={e => { e.currentTarget.style.transform = "none"; e.currentTarget.style.boxShadow = `0 4px 32px ${sc}10`; }}
    >
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <div style={{ fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, fontSize: 20, color: "#fff", letterSpacing: 2 }}>
            {quote.symbol}
            {!quote.live && <span style={{ fontSize: 9, color: "#555", marginLeft: 6, letterSpacing: 1 }}>SIM</span>}
          </div>
          <div style={{ fontFamily: "'Share Tech Mono',monospace", fontSize: 22, color: sc, marginTop: 2 }}>
            {rs(quote.price)}
          </div>
          <div style={{ fontSize: 11, color: clr(quote.change_pct), marginTop: 1 }}>
            {pct(quote.change_pct)} {quote.change_pct >= 0 ? "▲" : "▼"} {rs(Math.abs(quote.change))}
          </div>
        </div>
        {signal && (
          <div style={{
            background: `${sc}18`, border: `1px solid ${sc}`, borderRadius: 8,
            padding: "5px 12px", fontFamily: "'Rajdhani',sans-serif",
            fontSize: 13, fontWeight: 700, color: sc, letterSpacing: 2
          }}>{signal.signal}</div>
        )}
      </div>

      {/* OHLV mini */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 6, margin: "12px 0", fontSize: 10, color: "#555" }}>
        {[["O", quote.open], ["H", quote.high], ["L", quote.low], ["V", (quote.volume / 1e5).toFixed(1) + "L"]].map(([k, v]) => (
          <div key={k} style={{ background: "#ffffff08", borderRadius: 6, padding: "5px 0", textAlign: "center" }}>
            <div style={{ letterSpacing: 1 }}>{k}</div>
            <div style={{ color: "#aaa", marginTop: 2, fontFamily: "'Share Tech Mono',monospace", fontSize: 11 }}>{k === "V" ? v : rs(v, 0)}</div>
          </div>
        ))}
      </div>

      {/* Targets */}
      {signal && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6, fontSize: 10 }}>
          {[["BUY AT", signal.buy_at, "#00e5aa"], ["TARGET", signal.sell_at, "#00b4ff"], ["STOP", signal.stop_loss, "#f5c518"]].map(([l, v, c]) => (
            <div key={l} style={{ background: "#ffffff05", borderRadius: 6, padding: "6px 0", textAlign: "center" }}>
              <div style={{ color: "#444", letterSpacing: 1 }}>{l}</div>
              <div style={{ color: c, fontFamily: "'Share Tech Mono',monospace", marginTop: 2 }}>{rs(v, 0)}</div>
            </div>
          ))}
        </div>
      )}

      {/* RSI / Conf */}
      {signal && (
        <div style={{ display: "flex", gap: 8, marginTop: 10, fontSize: 10, color: "#555" }}>
          <span>RSI <b style={{ color: signal.rsi < 30 ? "#00e5aa" : signal.rsi > 70 ? "#ff4d6d" : "#aaa" }}>{signal.rsi}</b></span>
          <span>CONF <b style={{ color: signal.confidence > 70 ? "#00e5aa" : "#f5c518" }}>{signal.confidence}%</b></span>
        </div>
      )}

      {/* Buttons */}
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <button onClick={() => onAnalyze(quote)} disabled={analyzing} style={{
          flex: 1, background: "#ffffff08", border: "1px solid #ffffff15",
          borderRadius: 8, padding: "7px 0", color: "#aaa",
          fontFamily: "'Rajdhani',sans-serif", fontSize: 12, cursor: "pointer", fontWeight: 600, letterSpacing: 1
        }}>🤖 AI ANALYSE</button>
        <button onClick={() => onOrder(quote, "BUY")} style={{
          flex: 1, background: "#00e5aa18", border: "1px solid #00e5aa40",
          borderRadius: 8, padding: "7px 0", color: "#00e5aa",
          fontFamily: "'Rajdhani',sans-serif", fontSize: 12, cursor: "pointer", fontWeight: 700, letterSpacing: 1
        }}>BUY</button>
        <button onClick={() => onOrder(quote, "SELL")} style={{
          flex: 1, background: "#ff4d6d18", border: "1px solid #ff4d6d40",
          borderRadius: 8, padding: "7px 0", color: "#ff4d6d",
          fontFamily: "'Rajdhani',sans-serif", fontSize: 12, cursor: "pointer", fontWeight: 700, letterSpacing: 1
        }}>SELL</button>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
export default function GrowwTradingAI() {
  const [tab, setTab] = useState("dashboard");
  const [connected, setConnected] = useState(false);
  const [creds, setCreds] = useState({ groww_api_key: "", groww_secret: "", anthropic_key: "" });
  const [quotes, setQuotes] = useState([]);
  const [signals, setSignals] = useState({});
  const [aiPanel, setAiPanel] = useState(null);       // { quote, analysis }
  const [chatMsgs, setChatMsgs] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [orderModal, setOrderModal] = useState(null); // { quote, side }
  const [orderForm, setOrderForm] = useState({ qty: 1, type: "MARKET", price: "" });
  const [portfolio, setPortfolio] = useState({});
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState({});
  const [toast, setToast] = useState(null);
  const chatRef = useRef(null);
  const searchRef = useRef(null);
  const [backendOnline, setBackendOnline] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);

  // ── toast ──────────────────────────────────────────────────────────────
  const showToast = (msg, type = "info") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  // ── check backend ───────────────────────────────────────────────────────
  useEffect(() => {
    fetch(`${API}/quotes?symbols=RELIANCE`)
      .then(r => { if (r.ok) setBackendOnline(true); })
      .catch(() => setBackendOnline(false));
  }, []);

  // ── fetch quotes ────────────────────────────────────────────────────────
  const refreshQuotes = useCallback(async () => {
    try {
      const r = await fetch(`${API}/quotes`);
      const d = await r.json();
      setQuotes(d.quotes || []);
    } catch { /* backend offline – use demo */ }
  }, []);

  useEffect(() => {
    if (backendOnline) { refreshQuotes(); const id = setInterval(refreshQuotes, 10000); return () => clearInterval(id); }
    else {
      // demo data
      const demo = ["RELIANCE","TCS","INFY","HDFCBANK","SBIN","WIPRO","ITC","BHARTIARTL","ICICIBANK","KOTAKBANK"];
      const bases = [2920,3850,1780,1650,820,460,460,1580,1250,1780];
      setQuotes(demo.map((s, i) => ({
        symbol: s, price: bases[i] * (1 + (Math.random()-.5)*.04),
        open: bases[i]*.99, high: bases[i]*1.015, low: bases[i]*.985,
        volume: Math.floor(Math.random()*3e6+5e5),
        change: (Math.random()-.48)*30, change_pct: (Math.random()-.48)*2.5, live: false
      })));
    }
  }, [backendOnline]);

  // auto-compute signals from quotes
  useEffect(() => {
    const s = {};
    quotes.forEach(q => {
      const rsi  = 30 + ((q.price - q.low) / ((q.high - q.low) || 1)) * 40;
      const macd = q.change_pct * 10;
      let sig, conf, buy_at, sell_at, stop_loss;
      if (rsi < 40 && macd > 0) { sig="BUY"; conf=Math.min(92,60+(40-rsi)*.8); buy_at=q.price*.998; sell_at=q.price*1.04; stop_loss=q.price*.98; }
      else if (rsi > 62 && macd < 0) { sig="SELL"; conf=Math.min(92,60+(rsi-60)*.8); buy_at=q.price*.96; sell_at=q.price*1.002; stop_loss=q.price*1.02; }
      else { sig="HOLD"; conf=45+Math.abs(q.change_pct)*3; buy_at=q.price*.97; sell_at=q.price*1.04; stop_loss=q.price*.95; }
      s[q.symbol] = { signal:sig, confidence:Math.round(conf), buy_at, sell_at, stop_loss, rsi:Math.round(rsi*10)/10, macd:Math.round(macd*10)/10 };
    });
    setSignals(s);
  }, [quotes]);

  // ── search ──────────────────────────────────────────────────────────────
  async function handleSearch(q) {
    setSearchQuery(q);
    if (!q || q.length < 1) { setSearchResults([]); setSearchOpen(false); return; }
    setSearchOpen(true);
    setSearchLoading(true);
    try {
      const r = await fetch(`${API}/search?q=${encodeURIComponent(q)}`);
      const d = await r.json();
      setSearchResults(d.results || []);
    } catch {
      // Fallback local search
      const LOCAL = ["RELIANCE","TCS","INFY","HDFCBANK","SBIN","WIPRO","ITC","BHARTIARTL","ICICIBANK","KOTAKBANK",
        "AXISBANK","TATAMOTORS","MARUTI","SUNPHARMA","BAJFINANCE","TITAN","ZOMATO","IRCTC","INDIGO","NTPC",
        "ONGC","BPCL","TATASTEEL","JSWSTEEL","ADANIPORTS","LT","HINDUNILVR","NESTLEIND","ASIANPAINT","DMART"];
      setSearchResults(LOCAL.filter(s=>s.includes(q.toUpperCase())).slice(0,8).map(s=>({symbol:s,name:s,sector:"NSE"})));
    }
    setSearchLoading(false);
  }

  async function addToWatchlist(symbol) {
    setSearchOpen(false);
    setSearchQuery("");
    setSearchResults([]);
    try {
      if (backendOnline) {
        const r = await fetch(`${API}/search/add`, { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({symbol}) });
        const d = await r.json();
        if (d.success) {
          setQuotes(prev => prev.find(q=>q.symbol===symbol) ? prev : [...prev, d.quote]);
          showToast(`✅ ${symbol} added to watchlist`, "ok");
        }
      } else {
        showToast(`📝 ${symbol} added (demo mode)`, "ok");
      }
    } catch(e) { showToast(`Error: ${e.message}`, "err"); }
  }

  // ── connect ─────────────────────────────────────────────────────────────
  async function handleConnect() {
    if (!backendOnline) { showToast("Backend offline. Running in demo mode.", "warn"); setConnected(true); return; }
    setLoading(l => ({ ...l, connect: true }));
    try {
      const r = await fetch(`${API}/connect`, { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(creds) });
      const d = await r.json();
      if (d.success) { setConnected(true); showToast("Connected to Groww + Claude ✅", "ok"); }
      else showToast(d.errors?.join(", ") || "Connection failed", "err");
    } catch { showToast("Backend unreachable. Running demo mode.", "warn"); setConnected(true); }
    setLoading(l => ({ ...l, connect: false }));
  }

  // ── AI analyse ──────────────────────────────────────────────────────────
  async function handleAnalyze(quote) {
    setAiPanel({ quote, analysis: null, loading: true });
    setChatMsgs([]);
    if (backendOnline) {
      try {
        const r = await fetch(`${API}/analyze`, { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ symbol: quote.symbol }) });
        const d = await r.json();
        setAiPanel({ quote, analysis: d.ai_analysis || "No analysis returned.", loading: false, data: d });
        return;
      } catch {}
    }
    // Fallback: call Claude directly from browser
    const sig = signals[quote.symbol] || {};
    const prompt = `You are an expert Indian stock analyst. Analyse ${quote.symbol} (NSE):
Price: ₹${quote.price.toFixed(2)}, Change: ${quote.change_pct.toFixed(2)}%
High: ₹${quote.high.toFixed(2)}, Low: ₹${quote.low.toFixed(2)}, Volume: ${quote.volume.toLocaleString()}
Signal: ${sig.signal}, RSI: ${sig.rsi}, Confidence: ${sig.confidence}%
Buy at: ₹${sig.buy_at?.toFixed(2)}, Target: ₹${sig.sell_at?.toFixed(2)}, Stop: ₹${sig.stop_loss?.toFixed(2)}

Give a concise trading recommendation (≤150 words) with entry, target, stop loss and risk level.`;
    try {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({ model:"claude-sonnet-4-20250514", max_tokens:500, messages:[{role:"user",content:prompt}] })
      });
      const d = await r.json();
      setAiPanel({ quote, analysis: d.content?.[0]?.text || "No response.", loading: false });
    } catch (e) {
      setAiPanel({ quote, analysis: `Could not reach AI: ${e.message}`, loading: false });
    }
  }

  // ── chat ────────────────────────────────────────────────────────────────
  async function sendChat() {
    if (!chatInput.trim()) return;
    const msg = chatInput.trim();
    setChatInput("");
    const msgs = [...chatMsgs, { role:"user", content:msg }];
    setChatMsgs(msgs);
    const context = aiPanel ? { symbol:aiPanel.quote.symbol, price:aiPanel.quote.price, ...signals[aiPanel.quote.symbol] } : {};
    try {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({
          model:"claude-sonnet-4-20250514", max_tokens:500,
          system:`Expert Indian stock analyst. Context: ${JSON.stringify(context)}. Give specific ₹ targets. Under 150 words.`,
          messages: msgs
        })
      });
      const d = await r.json();
      setChatMsgs([...msgs, { role:"assistant", content: d.content?.[0]?.text || "No response." }]);
    } catch (e) { setChatMsgs([...msgs, { role:"assistant", content:`Error: ${e.message}` }]); }
  }

  useEffect(() => { chatRef.current?.scrollIntoView({ behavior:"smooth" }); }, [chatMsgs]);

  // Close search on outside click
  useEffect(() => {
    function handleClickOutside(e) {
      if (searchRef.current && !searchRef.current.contains(e.target)) setSearchOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // ── place order ─────────────────────────────────────────────────────────
  async function submitOrder() {
    const { quote, side } = orderModal;
    setLoading(l => ({...l, order:true}));
    const body = { symbol:quote.symbol, quantity:orderForm.qty, transaction_type:side, order_type:orderForm.type, price:orderForm.price||undefined };
    try {
      if (backendOnline) {
        const r = await fetch(`${API}/order`, { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body) });
        const d = await r.json();
        if (d.success) showToast(d.message, "ok"); else showToast(d.error, "err");
      } else {
        showToast(`📝 Paper ${side} ${orderForm.qty} ${quote.symbol} @ ${rs(quote.price)}`, "ok");
      }
    } catch (e) { showToast(`Order error: ${e.message}`, "err"); }
    setOrderModal(null);
    setLoading(l => ({...l, order:false}));
  }

  // ── portfolio ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!backendOnline || tab !== "portfolio") return;
    fetch(`${API}/portfolio`).then(r=>r.json()).then(d=>setPortfolio(d.portfolio||{})).catch(()=>{});
    fetch(`${API}/orders`).then(r=>r.json()).then(d=>setOrders(d.orders||[])).catch(()=>{});
  }, [tab, backendOnline]);

  const totalPnl = Object.values(portfolio).reduce((a, p) => a + (p.pnl||0), 0);

  // ── styles ───────────────────────────────────────────────────────────────
  const S = {
    page: { minHeight:"100vh", background:"#050810", fontFamily:"'Rajdhani',sans-serif", color:"#ddd", position:"relative" },
    tabBtn: (active) => ({
      background: active ? "rgba(0,229,170,0.12)" : "transparent",
      border: `1px solid ${active ? "rgba(0,229,170,0.4)" : "#ffffff10"}`,
      borderRadius: 8, padding:"7px 18px", color: active ? "#00e5aa" : "#555",
      fontFamily:"'Rajdhani',sans-serif", fontWeight:700, fontSize:13,
      cursor:"pointer", letterSpacing:1, transition:"all .2s"
    }),
    input: { background:"#ffffff08", border:"1px solid #ffffff12", borderRadius:8, padding:"10px 14px",
             color:"#ccc", fontFamily:"'Share Tech Mono',monospace", fontSize:12, width:"100%", outline:"none" },
    btn: (c="#00e5aa") => ({
      background:`${c}18`, border:`1px solid ${c}50`, borderRadius:8, padding:"10px 24px",
      color:c, fontFamily:"'Rajdhani',sans-serif", fontWeight:700, fontSize:14,
      cursor:"pointer", letterSpacing:1, transition:"all .2s"
    }),
  };

  return (
    <div style={S.page}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Rajdhani:wght@400;600;700&family=Share+Tech+Mono&display=swap');
        * { box-sizing:border-box; }
        ::-webkit-scrollbar{width:4px} ::-webkit-scrollbar-thumb{background:#1a2a20;border-radius:2px}
        @keyframes pulse{0%,100%{opacity:1}50%{opacity:.4}}
        @keyframes fadeUp{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}
        @keyframes ticker{0%{transform:translateX(0)}100%{transform:translateX(-50%)}}
        .fadeUp{animation:fadeUp .35s ease both}
      `}</style>

      {/* Toast */}
      {toast && (
        <div style={{ position:"fixed", bottom:24, right:24, zIndex:999,
          background: toast.type==="ok"?"#00e5aa22":toast.type==="err"?"#ff4d6d22":"#f5c51822",
          border:`1px solid ${toast.type==="ok"?"#00e5aa":toast.type==="err"?"#ff4d6d":"#f5c518"}`,
          borderRadius:10, padding:"12px 20px", fontFamily:"'Share Tech Mono',monospace",
          fontSize:12, color:"#eee", maxWidth:320, backdropFilter:"blur(10px)" }}>
          {toast.msg}
        </div>
      )}

      {/* Ticker strip */}
      <div style={{ background:"rgba(0,229,170,0.04)", borderBottom:"1px solid rgba(0,229,170,0.08)", padding:"5px 0", overflow:"hidden" }}>
        <div style={{ display:"flex", animation:"ticker 25s linear infinite", width:"max-content" }}>
          {[...quotes,...quotes].map((q,i) => (
            <span key={i} style={{ marginRight:40, fontSize:11, color:clr(q.change_pct), whiteSpace:"nowrap", fontFamily:"'Share Tech Mono',monospace" }}>
              {q.symbol}: {rs(q.price,0)} {pct(q.change_pct)}
            </span>
          ))}
        </div>
      </div>

      {/* Nav */}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"16px 24px", borderBottom:"1px solid #ffffff08" }}>
        <div>
          <div style={{ fontFamily:"'Rajdhani',sans-serif", fontWeight:700, fontSize:26, color:"#00e5aa", letterSpacing:4 }}>⚡ GROWW·AI</div>
          <div style={{ fontSize:10, color:"#333", letterSpacing:3 }}>NSE INTELLIGENT TRADING TERMINAL</div>
        </div>
        {/* Search Bar */}
        <div style={{ position:"relative", flex:1, maxWidth:320, margin:"0 16px" }} ref={searchRef}>
          <input
            value={searchQuery}
            onChange={e=>handleSearch(e.target.value)}
            onFocus={()=>searchQuery&&setSearchOpen(true)}
            placeholder="🔍 Search stocks... (INFY, TCS, ZOMATO)"
            style={{ width:"100%", background:"rgba(255,255,255,0.05)", border:"1px solid rgba(0,229,170,0.2)",
              borderRadius:10, padding:"9px 16px", color:"#ccc",
              fontFamily:"'Share Tech Mono',monospace", fontSize:12, outline:"none" }}
          />
          {searchOpen && (
            <div style={{ position:"absolute", top:"calc(100% + 6px)", left:0, right:0, zIndex:500,
              background:"#0a0f1e", border:"1px solid rgba(0,229,170,0.2)", borderRadius:12,
              overflow:"hidden", boxShadow:"0 16px 40px rgba(0,0,0,0.6)" }}>
              {searchLoading && <div style={{padding:"12px 16px",fontSize:11,color:"#555",fontFamily:"'Share Tech Mono',monospace"}}>Searching...</div>}
              {!searchLoading && searchResults.length === 0 && (
                <div style={{padding:"12px 16px",fontSize:11,color:"#555",fontFamily:"'Share Tech Mono',monospace"}}>No results for "{searchQuery}"</div>
              )}
              {searchResults.map((r,i)=>(
                <div key={i} onClick={()=>addToWatchlist(r.symbol)}
                  style={{ display:"flex", justifyContent:"space-between", alignItems:"center",
                    padding:"10px 16px", cursor:"pointer", borderBottom:"1px solid #ffffff06",
                    transition:"background .15s" }}
                  onMouseEnter={e=>e.currentTarget.style.background="rgba(0,229,170,0.07)"}
                  onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
                  <div>
                    <div style={{fontFamily:"'Rajdhani',sans-serif",fontWeight:700,fontSize:14,color:"#fff",letterSpacing:1}}>{r.symbol}</div>
                    <div style={{fontSize:10,color:"#555",marginTop:1}}>{r.name} · {r.sector}</div>
                  </div>
                  <div style={{textAlign:"right"}}>
                    {r.price ? <div style={{fontSize:12,color:"#00e5aa",fontFamily:"'Share Tech Mono',monospace"}}>₹{Number(r.price).toFixed(0)}</div> : null}
                    {r.change_pct != null ? <div style={{fontSize:10,color:r.change_pct>=0?"#00e5aa":"#ff4d6d"}}>{r.change_pct>=0?"+":""}{r.change_pct?.toFixed(2)}%</div> : null}
                    <div style={{fontSize:9,color:"#333",marginTop:2}}>+ ADD</div>
                  </div>
                </div>
              ))}
              <div onClick={()=>setSearchOpen(false)}
                style={{padding:"8px 16px",fontSize:10,color:"#333",cursor:"pointer",textAlign:"center",fontFamily:"'Share Tech Mono',monospace"}}>
                ESC to close
              </div>
            </div>
          )}
        </div>
        <div style={{ display:"flex", gap:8, alignItems:"center", flexWrap:"wrap" }}>
          {["dashboard","portfolio","settings"].map(t => (
            <button key={t} onClick={()=>setTab(t)} style={S.tabBtn(tab===t)}>{t.toUpperCase()}</button>
          ))}
          <div style={{ fontSize:11, color: backendOnline?"#00e5aa":"#ff4d6d", marginLeft:8 }}>
            {backendOnline ? "🟢 LIVE" : "🟡 DEMO"}
          </div>
        </div>
      </div>

      {/* ── SETTINGS ───────────────────────────────────────────────────── */}
      {tab === "settings" && (
        <div style={{ maxWidth:480, margin:"40px auto", padding:"0 24px" }} className="fadeUp">
          <div style={{ background:"rgba(10,14,24,0.95)", border:"1px solid rgba(0,229,170,0.15)", borderRadius:16, padding:28 }}>
            <div style={{ fontSize:18, fontWeight:700, color:"#00e5aa", letterSpacing:2, marginBottom:20 }}>API CONFIGURATION</div>
            {[["groww_api_key","Groww API Key"],["groww_secret","Groww Secret"],["anthropic_key","Anthropic API Key (optional)"]].map(([k,l]) => (
              <div key={k} style={{ marginBottom:14 }}>
                <div style={{ fontSize:11, color:"#555", letterSpacing:1, marginBottom:5 }}>{l}</div>
                <input type="password" value={creds[k]} onChange={e=>setCreds(c=>({...c,[k]:e.target.value}))}
                  placeholder={`Enter ${l}...`} style={S.input} />
              </div>
            ))}
            <div style={{ fontSize:10, color:"#ff4d6d", background:"rgba(255,77,109,0.05)", border:"1px solid rgba(255,77,109,0.1)", borderRadius:6, padding:"8px 12px", marginBottom:16 }}>
              ⚠️ Keys are sent only to your local backend (localhost:5000). Never shared externally.
            </div>
            <button onClick={handleConnect} disabled={loading.connect} style={{...S.btn(), width:"100%"}}>
              {loading.connect ? "CONNECTING..." : connected ? "✅ RECONNECT" : "CONNECT"}
            </button>
            <div style={{ marginTop:16, fontSize:11, color:"#444", lineHeight:1.7 }}>
              <b style={{color:"#666"}}>Backend setup:</b><br/>
              <code style={{color:"#555"}}>pip install flask flask-cors growwapi anthropic</code><br/>
              <code style={{color:"#555"}}>python server.py</code>
            </div>
          </div>
        </div>
      )}

      {/* ── PORTFOLIO ──────────────────────────────────────────────────── */}
      {tab === "portfolio" && (
        <div style={{ padding:"24px", maxWidth:900, margin:"0 auto" }} className="fadeUp">
          <div style={{ fontSize:13, color:clr(totalPnl), fontFamily:"'Share Tech Mono',monospace", marginBottom:16 }}>
            Total P&L: {totalPnl >= 0 ? "+" : ""}{rs(totalPnl)}
          </div>
          {Object.keys(portfolio).length === 0 ? (
            <div style={{ textAlign:"center", color:"#333", padding:60, fontSize:13 }}>
              No holdings yet. Place orders from the Dashboard.
            </div>
          ) : (
            <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(260px,1fr))", gap:14 }}>
              {Object.entries(portfolio).map(([sym, pos]) => (
                <div key={sym} style={{ background:"rgba(10,14,24,0.92)", border:"1px solid #ffffff10", borderRadius:12, padding:16 }}>
                  <div style={{ fontWeight:700, fontSize:18, color:"#fff", letterSpacing:2 }}>{sym}</div>
                  <div style={{ fontFamily:"'Share Tech Mono',monospace", fontSize:12, color:"#888", marginTop:4 }}>
                    {pos.qty} shares @ {rs(pos.avg_price)} avg
                  </div>
                  <div style={{ fontFamily:"'Share Tech Mono',monospace", fontSize:12, color:"#aaa", marginTop:2 }}>
                    CMP: {rs(pos.current_price)}
                  </div>
                  <div style={{ fontSize:14, color:clr(pos.pnl), marginTop:6, fontWeight:700 }}>
                    {pos.pnl >= 0 ? "▲ +" : "▼ "}{rs(Math.abs(pos.pnl))} ({pct(pos.pnl_pct)})
                  </div>
                </div>
              ))}
            </div>
          )}
          {orders.length > 0 && (
            <div style={{ marginTop:28 }}>
              <div style={{ fontSize:13, color:"#555", letterSpacing:2, marginBottom:12 }}>RECENT ORDERS</div>
              <div style={{ background:"rgba(10,14,24,0.92)", border:"1px solid #ffffff08", borderRadius:12, overflow:"hidden" }}>
                {orders.slice(0,10).map((o,i) => (
                  <div key={i} style={{ display:"flex", justifyContent:"space-between", padding:"10px 16px", borderBottom:"1px solid #ffffff06", fontSize:12 }}>
                    <span style={{ color: o.type==="BUY"?"#00e5aa":"#ff4d6d", fontWeight:700 }}>{o.type}</span>
                    <span style={{ color:"#888", fontFamily:"'Share Tech Mono',monospace" }}>{o.symbol}</span>
                    <span style={{ color:"#666" }}>x{o.qty}</span>
                    <span style={{ color:"#aaa", fontFamily:"'Share Tech Mono',monospace" }}>{rs(o.price)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── DASHBOARD ──────────────────────────────────────────────────── */}
      {tab === "dashboard" && (
        <div style={{ padding:"20px 24px" }}>
          <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(260px,1fr))", gap:14 }}>
            {quotes.map(q => (
              <StockCard key={q.symbol} quote={q} signal={signals[q.symbol]}
                onAnalyze={handleAnalyze}
                onOrder={(quote, side) => { setOrderModal({ quote, side }); setOrderForm({ qty:1, type:"MARKET", price:"" }); }}
                analyzing={false}
              />
            ))}
          </div>
        </div>
      )}

      {/* ── AI Panel ───────────────────────────────────────────────────── */}
      {aiPanel && (
        <div style={{ position:"fixed", inset:0, zIndex:200, background:"rgba(0,0,0,0.8)", backdropFilter:"blur(8px)",
          display:"flex", alignItems:"center", justifyContent:"center" }}
          onClick={e => e.target===e.currentTarget && setAiPanel(null)}>
          <div style={{ background:"#080d18", border:"1px solid rgba(0,229,170,0.2)", borderRadius:18,
            width:"90%", maxWidth:540, height:"82vh", display:"flex", flexDirection:"column",
            boxShadow:"0 0 60px rgba(0,229,170,0.08)" }} className="fadeUp">
            {/* Header */}
            <div style={{ padding:"16px 20px", borderBottom:"1px solid rgba(0,229,170,0.08)", display:"flex", justifyContent:"space-between" }}>
              <div>
                <div style={{ fontWeight:700, fontSize:17, color:"#00e5aa", letterSpacing:2 }}>🤖 AI ANALYST — {aiPanel.quote.symbol}</div>
                <div style={{ fontSize:11, color:"#444", marginTop:2, fontFamily:"'Share Tech Mono',monospace" }}>
                  {rs(aiPanel.quote.price)} · {pct(aiPanel.quote.change_pct)} · {signals[aiPanel.quote.symbol]?.signal}
                </div>
              </div>
              <button onClick={()=>setAiPanel(null)} style={{ background:"none", border:"none", color:"#444", fontSize:20, cursor:"pointer" }}>✕</button>
            </div>
            {/* Analysis */}
            <div style={{ padding:"16px 20px", borderBottom:"1px solid #ffffff06" }}>
              {aiPanel.loading ? (
                <div style={{ color:"#00e5aa", fontSize:12, animation:"pulse 1s infinite", fontFamily:"'Share Tech Mono',monospace" }}>⚡ Analysing...</div>
              ) : (
                <div style={{ fontSize:12, color:"#bbb", lineHeight:1.8, fontFamily:"'Share Tech Mono',monospace", whiteSpace:"pre-wrap" }}>
                  {aiPanel.analysis}
                </div>
              )}
            </div>
            {/* Chat */}
            <div style={{ flex:1, overflowY:"auto", padding:"14px 20px", display:"flex", flexDirection:"column", gap:10 }}>
              {chatMsgs.map((m,i) => (
                <div key={i} style={{ alignSelf:m.role==="user"?"flex-end":"flex-start", maxWidth:"85%",
                  background:m.role==="user"?"rgba(0,229,170,0.08)":"rgba(255,255,255,0.04)",
                  border:`1px solid ${m.role==="user"?"rgba(0,229,170,0.15)":"rgba(255,255,255,0.06)"}`,
                  borderRadius:10, padding:"10px 14px", fontSize:11, color:"#ccc",
                  fontFamily:"'Share Tech Mono',monospace", lineHeight:1.7, whiteSpace:"pre-wrap" }}>
                  {m.content}
                </div>
              ))}
              <div ref={chatRef} />
            </div>
            {/* Input */}
            <div style={{ padding:"12px 16px", borderTop:"1px solid rgba(0,229,170,0.08)", display:"flex", gap:8 }}>
              <input value={chatInput} onChange={e=>setChatInput(e.target.value)}
                onKeyDown={e=>e.key==="Enter"&&sendChat()}
                placeholder="Ask about this stock…"
                style={{...S.input, flex:1}} />
              <button onClick={sendChat} style={{ ...S.btn(), padding:"8px 16px" }}>→</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Order Modal ─────────────────────────────────────────────────── */}
      {orderModal && (
        <div style={{ position:"fixed", inset:0, zIndex:300, background:"rgba(0,0,0,0.85)", backdropFilter:"blur(6px)",
          display:"flex", alignItems:"center", justifyContent:"center" }}
          onClick={e=>e.target===e.currentTarget&&setOrderModal(null)}>
          <div style={{ background:"#080d18", border:`1px solid ${orderModal.side==="BUY"?"rgba(0,229,170,0.25)":"rgba(255,77,109,0.25)"}`,
            borderRadius:16, padding:28, width:360 }} className="fadeUp">
            <div style={{ fontWeight:700, fontSize:18, color:orderModal.side==="BUY"?"#00e5aa":"#ff4d6d", letterSpacing:2, marginBottom:4 }}>
              {orderModal.side} {orderModal.quote.symbol}
            </div>
            <div style={{ fontSize:12, color:"#444", fontFamily:"'Share Tech Mono',monospace", marginBottom:18 }}>
              CMP: {rs(orderModal.quote.price)} {!backendOnline && "· Paper Trade"}
            </div>
            <div style={{ marginBottom:14 }}>
              <div style={{ fontSize:11, color:"#555", letterSpacing:1, marginBottom:5 }}>ORDER TYPE</div>
              <div style={{ display:"flex", gap:8 }}>
                {["MARKET","LIMIT"].map(t => (
                  <button key={t} onClick={()=>setOrderForm(f=>({...f,type:t}))} style={{
                    flex:1, ...S.btn(orderForm.type===t?"#00e5aa":"#555"),
                    padding:"7px 0", fontSize:12
                  }}>{t}</button>
                ))}
              </div>
            </div>
            <div style={{ marginBottom:14 }}>
              <div style={{ fontSize:11, color:"#555", letterSpacing:1, marginBottom:5 }}>QUANTITY</div>
              <input type="number" min={1} value={orderForm.qty} onChange={e=>setOrderForm(f=>({...f,qty:parseInt(e.target.value)||1}))} style={S.input} />
            </div>
            {orderForm.type==="LIMIT" && (
              <div style={{ marginBottom:14 }}>
                <div style={{ fontSize:11, color:"#555", letterSpacing:1, marginBottom:5 }}>LIMIT PRICE (₹)</div>
                <input type="number" value={orderForm.price} onChange={e=>setOrderForm(f=>({...f,price:e.target.value}))} placeholder="Enter price…" style={S.input} />
              </div>
            )}
            <div style={{ fontSize:11, color:"#444", marginBottom:16 }}>
              Est. value: {rs((orderForm.qty||1) * orderModal.quote.price)}
            </div>
            <div style={{ display:"flex", gap:10 }}>
              <button onClick={()=>setOrderModal(null)} style={{...S.btn("#555"), flex:1}}>CANCEL</button>
              <button onClick={submitOrder} disabled={loading.order}
                style={{...S.btn(orderModal.side==="BUY"?"#00e5aa":"#ff4d6d"), flex:2, fontWeight:700}}>
                {loading.order ? "PLACING..." : `PLACE ${orderModal.side}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}