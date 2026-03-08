import { useState, useEffect, useRef, useCallback } from "react";

const API = "http://localhost:5000/api";
const rs  = (n,d=0)=>`₹${Number(n).toLocaleString("en-IN",{minimumFractionDigits:d,maximumFractionDigits:d})}`;
const pct = n=>`${n>=0?"+":""}${Number(n).toFixed(2)}%`;
const clr = n=>n>=0?"#00ff88":"#ff4466";

// ── Signal colors ─────────────────────────────────────────────────────────────
const SIG_COLOR = {
  "STRONG BUY":"#00ff88","BUY":"#00cc66",
  "HOLD":"#f5c518",
  "SELL":"#ff6644","STRONG SELL":"#ff2244"
};
const SIG_BG = {
  "STRONG BUY":"rgba(0,255,136,0.12)","BUY":"rgba(0,204,102,0.1)",
  "HOLD":"rgba(245,197,24,0.1)",
  "SELL":"rgba(255,102,68,0.1)","STRONG SELL":"rgba(255,34,68,0.12)"
};

// ── Sparkline ─────────────────────────────────────────────────────────────────
function Spark({ history, color }) {
  if (!history||history.length<2) return null;
  const W=90,H=28,mn=Math.min(...history),mx=Math.max(...history),rng=mx-mn||1;
  const pts=history.map((v,i)=>`${(i/(history.length-1))*W},${H-((v-mn)/rng)*H}`).join(" ");
  return (
    <svg width={W} height={H} style={{overflow:"visible"}}>
      <defs>
        <linearGradient id={`sg${color.replace("#","")}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.3"/>
          <stop offset="100%" stopColor={color} stopOpacity="0"/>
        </linearGradient>
      </defs>
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round"/>
    </svg>
  );
}

// ── MacroBar ──────────────────────────────────────────────────────────────────
function MacroBar({ macro }) {
  if (!macro) return null;
  const { global_markets:gm={}, fii_dii:fii={}, nifty={}, sentiment_score=50, sentiment_label="NEUTRAL" } = macro;
  const sentColor = sentiment_label==="BULLISH"?"#00ff88":sentiment_label==="BEARISH"?"#ff4466":"#f5c518";

  return (
    <div style={{
      background:"rgba(0,0,0,0.6)", borderBottom:"1px solid #ffffff08",
      padding:"10px 20px", display:"flex", gap:24, alignItems:"center",
      overflowX:"auto", flexWrap:"nowrap", fontSize:11,
      fontFamily:"'Share Tech Mono',monospace"
    }}>
      {/* Sentiment gauge */}
      <div style={{display:"flex",alignItems:"center",gap:8,flexShrink:0}}>
        <div style={{width:36,height:36,borderRadius:"50%",position:"relative",
          background:`conic-gradient(${sentColor} ${sentiment_score*3.6}deg, #1a1a2e ${sentiment_score*3.6}deg)`,
          display:"flex",alignItems:"center",justifyContent:"center"}}>
          <div style={{width:26,height:26,borderRadius:"50%",background:"#0a0a15",
            display:"flex",alignItems:"center",justifyContent:"center",
            fontSize:8,color:sentColor,fontWeight:700}}>{sentiment_score}</div>
        </div>
        <div>
          <div style={{color:sentColor,fontWeight:700,fontSize:10}}>{sentiment_label}</div>
          <div style={{color:"#444",fontSize:9}}>MARKET MOOD</div>
        </div>
      </div>
      <div style={{width:1,height:30,background:"#ffffff0a",flexShrink:0}}/>
      {/* FII/DII */}
      <div style={{flexShrink:0}}>
        <div style={{color:"#888",fontSize:9,marginBottom:2}}>FII/DII</div>
        <div style={{display:"flex",gap:10}}>
          <span style={{color:clr(fii.fii_net||0)}}>FII {fii.fii_net>=0?"▲":"▼"} ₹{Math.abs(fii.fii_net||0).toLocaleString("en-IN")}Cr</span>
          <span style={{color:clr(fii.dii_net||0)}}>DII {fii.dii_net>=0?"▲":"▼"} ₹{Math.abs(fii.dii_net||0).toLocaleString("en-IN")}Cr</span>
        </div>
      </div>
      <div style={{width:1,height:30,background:"#ffffff0a",flexShrink:0}}/>
      {/* Indian Indices */}
      {Object.entries(nifty).map(([name,d])=>(
        <div key={name} style={{flexShrink:0}}>
          <div style={{color:"#555",fontSize:9}}>{name}</div>
          <div style={{color:clr(d.change||0)}}>{(d.price||0).toLocaleString("en-IN")} <span style={{fontSize:9}}>{pct(d.change||0)}</span></div>
        </div>
      ))}
      <div style={{width:1,height:30,background:"#ffffff0a",flexShrink:0}}/>
      {/* Global */}
      {Object.entries(gm).slice(0,4).map(([name,d])=>(
        <div key={name} style={{flexShrink:0}}>
          <div style={{color:"#555",fontSize:9}}>{name}</div>
          <div style={{color:clr(d.change||0)}}>{d.price} <span style={{fontSize:9}}>{pct(d.change||0)}</span></div>
        </div>
      ))}
      <div style={{marginLeft:"auto",color:"#333",fontSize:9,flexShrink:0}}>
        Updated {macro.updated}
      </div>
    </div>
  );
}

// ── FactorBar ─────────────────────────────────────────────────────────────────
function FactorBadge({ label, value, signal, color }) {
  const c = color==="green"?"#00ff88":color==="red"?"#ff4466":color==="orange"?"#f5c518":"#444";
  return (
    <div style={{background:`${c}0d`,border:`1px solid ${c}28`,borderRadius:6,
      padding:"5px 9px",fontSize:10,fontFamily:"'Share Tech Mono',monospace"}}>
      <div style={{color:"#555",fontSize:8,letterSpacing:1}}>{label}</div>
      <div style={{color:c,fontWeight:700,fontSize:11}}>{value}</div>
      <div style={{color:"#444",fontSize:8,marginTop:1}}>{signal}</div>
    </div>
  );
}

// ── StockCard ─────────────────────────────────────────────────────────────────
function StockCard({ quote, signal, onAnalyze, onOrder, analyzing, onRemove, history }) {
  const sig = signal?.signal || "HOLD";
  const sc  = SIG_COLOR[sig] || "#f5c518";
  const bg  = SIG_BG[sig]    || "rgba(245,197,24,0.05)";
  const [hov, setHov] = useState(false);

  return (
    <div
      onMouseEnter={()=>setHov(true)} onMouseLeave={()=>setHov(false)}
      style={{
        background: hov ? `rgba(12,16,28,0.98)` : "rgba(8,11,20,0.95)",
        border:`1px solid ${hov?sc+"44":sc+"18"}`,
        borderRadius:16, padding:18, position:"relative",
        boxShadow: hov?`0 8px 48px ${sc}18`:`0 2px 20px rgba(0,0,0,0.4)`,
        transition:"all .25s ease",
        transform: hov?"translateY(-3px)":"none",
      }}
    >
      {/* Remove button */}
      <button onClick={()=>onRemove(quote.symbol)} style={{
        position:"absolute",top:10,right:10,background:"none",border:"none",
        color:"#333",cursor:"pointer",fontSize:14,lineHeight:1,padding:2
      }} title="Remove from watchlist">✕</button>

      {/* Header */}
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:10}}>
        <div>
          <div style={{fontFamily:"'Rajdhani',sans-serif",fontWeight:700,fontSize:18,
            color:"#fff",letterSpacing:2,display:"flex",alignItems:"center",gap:6}}>
            {quote.symbol}
            {!quote.live && <span style={{fontSize:8,color:"#333",border:"1px solid #222",
              borderRadius:3,padding:"1px 4px",letterSpacing:1}}>SIM</span>}
            {signal?.has_results_soon && <span style={{fontSize:8,color:"#f5c518",border:"1px solid #f5c51844",
              borderRadius:3,padding:"1px 4px",letterSpacing:1}}>RESULTS SOON</span>}
          </div>
          <div style={{fontFamily:"'Share Tech Mono',monospace",fontSize:22,
            color:sc,marginTop:2,letterSpacing:-0.5}}>{rs(quote.price,2)}</div>
          <div style={{fontSize:11,color:clr(quote.change_pct),marginTop:1}}>
            {pct(quote.change_pct)} {quote.change_pct>=0?"▲":"▼"} {rs(Math.abs(quote.change),2)}
          </div>
        </div>
        <div style={{display:"flex",flexDirection:"column",alignItems:"flex-end",gap:6}}>
          <div style={{background:bg,border:`1px solid ${sc}`,borderRadius:8,
            padding:"4px 12px",fontFamily:"'Rajdhani',sans-serif",
            fontSize:11,fontWeight:700,color:sc,letterSpacing:2,textAlign:"center"}}>
            {sig}
          </div>
          {signal && (
            <div style={{fontSize:9,color:"#444",fontFamily:"'Share Tech Mono',monospace"}}>
              CONF {signal.confidence}%
            </div>
          )}
          <Spark history={history} color={sc}/>
        </div>
      </div>

      {/* OHLV */}
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr 1fr",
        gap:4,marginBottom:10,padding:"8px",background:"rgba(255,255,255,0.02)",borderRadius:8}}>
        {[["O",quote.open],["H",quote.high],["L",quote.low],
          ["V",quote.volume?(quote.volume/1e5).toFixed(1)+"L":"—"]].map(([k,v])=>(
          <div key={k} style={{textAlign:"center"}}>
            <div style={{fontSize:8,color:"#333",letterSpacing:1}}>{k}</div>
            <div style={{fontSize:10,color:"#666",fontFamily:"'Share Tech Mono',monospace"}}>{typeof v==="number"?rs(v,0):v}</div>
          </div>
        ))}
      </div>

      {/* Signal levels */}
      {signal && (
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:4,marginBottom:10}}>
          <div style={{textAlign:"center",padding:"5px 0",background:"rgba(0,255,136,0.05)",borderRadius:6}}>
            <div style={{fontSize:8,color:"#444",letterSpacing:1}}>ENTRY</div>
            <div style={{fontSize:11,color:"#00ff88",fontFamily:"'Share Tech Mono',monospace"}}>{rs(signal.buy_at,0)}</div>
          </div>
          <div style={{textAlign:"center",padding:"5px 0",background:"rgba(0,150,255,0.05)",borderRadius:6}}>
            <div style={{fontSize:8,color:"#444",letterSpacing:1}}>TARGET</div>
            <div style={{fontSize:11,color:"#4488ff",fontFamily:"'Share Tech Mono',monospace"}}>{rs(signal.sell_at,0)}</div>
          </div>
          <div style={{textAlign:"center",padding:"5px 0",background:"rgba(255,68,102,0.05)",borderRadius:6}}>
            <div style={{fontSize:8,color:"#444",letterSpacing:1}}>STOP</div>
            <div style={{fontSize:11,color:"#ff4466",fontFamily:"'Share Tech Mono',monospace"}}>{rs(signal.stop_loss,0)}</div>
          </div>
        </div>
      )}

      {/* Mini factor pills */}
      {signal?.factors && (
        <div style={{display:"flex",gap:4,flexWrap:"wrap",marginBottom:10}}>
          {Object.entries(signal.factors).slice(0,3).map(([k,f])=>{
            const c=f.color==="green"?"#00ff88":f.color==="red"?"#ff4466":f.color==="orange"?"#f5c518":"#333";
            return <span key={k} style={{fontSize:8,color:c,background:`${c}10`,
              border:`1px solid ${c}22`,borderRadius:4,padding:"2px 6px",
              fontFamily:"'Share Tech Mono',monospace"}}>{k}: {f.value}</span>;
          })}
        </div>
      )}

      {/* RSI mini bar */}
      {signal && (
        <div style={{marginBottom:10}}>
          <div style={{display:"flex",justifyContent:"space-between",fontSize:8,color:"#333",marginBottom:3}}>
            <span>RSI {signal.rsi}</span>
            <span style={{color:signal.rsi<40?"#00ff88":signal.rsi>60?"#ff4466":"#555"}}>
              {signal.rsi<40?"OVERSOLD":signal.rsi>60?"OVERBOUGHT":"NEUTRAL"}
            </span>
          </div>
          <div style={{height:3,background:"#0a0a15",borderRadius:2,overflow:"hidden"}}>
            <div style={{height:"100%",width:`${signal.rsi}%`,
              background:`linear-gradient(90deg,#00ff88,${signal.rsi>60?"#ff4466":"#00aaff"})`,
              borderRadius:2,transition:"width .5s ease"}}/>
          </div>
        </div>
      )}

      {/* Actions */}
      <div style={{display:"flex",gap:6}}>
        <button onClick={()=>onAnalyze(quote)} disabled={analyzing}
          style={{flex:2,background:analyzing?"#0a0a15":"rgba(0,255,136,0.06)",
            border:"1px solid rgba(0,255,136,0.2)",borderRadius:8,padding:"8px 0",
            color:analyzing?"#333":"#00ff88",fontFamily:"'Rajdhani',sans-serif",
            fontSize:11,cursor:analyzing?"wait":"pointer",fontWeight:700,letterSpacing:1,
            transition:"all .2s"}}>
          {analyzing?"ANALYSING...":"🤖 AI ANALYSE"}
        </button>
        <button onClick={()=>onOrder(quote,"BUY")}
          style={{flex:1,background:"rgba(0,255,136,0.08)",border:"1px solid rgba(0,255,136,0.3)",
            borderRadius:8,padding:"8px 0",color:"#00ff88",
            fontFamily:"'Rajdhani',sans-serif",fontSize:11,cursor:"pointer",fontWeight:700}}>BUY</button>
        <button onClick={()=>onOrder(quote,"SELL")}
          style={{flex:1,background:"rgba(255,68,102,0.08)",border:"1px solid rgba(255,68,102,0.3)",
            borderRadius:8,padding:"8px 0",color:"#ff4466",
            fontFamily:"'Rajdhani',sans-serif",fontSize:11,cursor:"pointer",fontWeight:700}}>SELL</button>
      </div>
    </div>
  );
}

// ── AI Panel ──────────────────────────────────────────────────────────────────
function AIPanel({ panel, onClose, onOrder, onChat, chatMsgs, chatInput, setChatInput, chatRef }) {
  if (!panel) return null;
  const { quote, analysis, data } = panel;
  const sig  = data?.signal || "HOLD";
  const sc   = SIG_COLOR[sig] || "#f5c518";

  return (
    <div style={{
      position:"fixed",top:0,right:0,bottom:0,width:420,zIndex:200,
      background:"rgba(5,8,18,0.98)",backdropFilter:"blur(20px)",
      borderLeft:"1px solid rgba(255,255,255,0.06)",display:"flex",flexDirection:"column",
      boxShadow:"-20px 0 60px rgba(0,0,0,0.8)"
    }}>
      {/* Header */}
      <div style={{padding:"16px 20px",borderBottom:"1px solid #ffffff08",
        display:"flex",justifyContent:"space-between",alignItems:"center"}}>
        <div>
          <div style={{fontFamily:"'Rajdhani',sans-serif",fontWeight:700,fontSize:18,color:"#fff",letterSpacing:2}}>
            {quote?.symbol} <span style={{fontSize:12,color:sc}}>● {sig}</span>
          </div>
          <div style={{fontSize:11,color:"#333",fontFamily:"'Share Tech Mono',monospace"}}>AI Analysis + Chat</div>
        </div>
        <button onClick={onClose} style={{background:"none",border:"1px solid #222",
          color:"#555",cursor:"pointer",borderRadius:8,padding:"6px 12px",fontSize:12}}>✕ CLOSE</button>
      </div>

      {/* Scrollable content */}
      <div style={{flex:1,overflowY:"auto",padding:"16px 20px"}}>

        {/* Factor breakdown */}
        {data?.factors && (
          <div style={{marginBottom:16}}>
            <div style={{fontSize:10,color:"#444",letterSpacing:2,marginBottom:8}}>SIGNAL FACTORS</div>
            <div style={{display:"flex",flexDirection:"column",gap:6}}>
              {Object.entries(data.factors).map(([k,f])=>(
                <FactorBadge key={k} label={k} value={f.value} signal={f.signal} color={f.color}/>
              ))}
            </div>
          </div>
        )}

        {/* Levels */}
        {data && (
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:6,marginBottom:16}}>
            {[["ENTRY",data.buy_at,"#00ff88"],["TARGET",data.sell_at,"#4488ff"],["STOP",data.stop_loss,"#ff4466"]].map(([l,v,c])=>(
              <div key={l} style={{textAlign:"center",padding:10,background:`${c}08`,
                border:`1px solid ${c}22`,borderRadius:8}}>
                <div style={{fontSize:8,color:"#444",letterSpacing:1}}>{l}</div>
                <div style={{fontSize:13,color:c,fontFamily:"'Share Tech Mono',monospace",fontWeight:700}}>{rs(v,0)}</div>
              </div>
            ))}
          </div>
        )}

        {/* Macro context */}
        {data && (
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6,marginBottom:16}}>
            {[
              ["FII Flow", data.fii_net!=null?`₹${data.fii_net>=0?"+":""}${Math.round(data.fii_net).toLocaleString("en-IN")}Cr`:"—", data.fii_net>=0?"#00ff88":"#ff4466"],
              ["Market Mood", `${data.market_sentiment||50}/100`, data.market_sentiment>60?"#00ff88":data.market_sentiment<40?"#ff4466":"#f5c518"],
              ["Risk Level", data.risk||"Medium", data.risk?.includes("Low")?"#00ff88":data.risk?.includes("High")?"#ff4466":"#f5c518"],
              ["Confidence", `${data.confidence||0}%`, "#4488ff"],
            ].map(([l,v,c])=>(
              <div key={l} style={{background:"rgba(255,255,255,0.02)",border:"1px solid #ffffff06",
                borderRadius:8,padding:"8px 10px"}}>
                <div style={{fontSize:8,color:"#444",letterSpacing:1}}>{l}</div>
                <div style={{fontSize:12,color:c,fontFamily:"'Share Tech Mono',monospace",marginTop:2}}>{v}</div>
              </div>
            ))}
          </div>
        )}

        {/* News */}
        {data?.news?.length > 0 && (
          <div style={{marginBottom:16}}>
            <div style={{fontSize:10,color:"#444",letterSpacing:2,marginBottom:8}}>RECENT NEWS</div>
            {data.news.slice(0,3).map((n,i)=>(
              <div key={i} style={{padding:"8px 10px",borderLeft:"2px solid #ffffff10",
                marginBottom:6,fontSize:10,color:"#555",lineHeight:1.4}}>
                {n.title}
              </div>
            ))}
          </div>
        )}

        {/* AI text */}
        <div style={{marginBottom:16}}>
          <div style={{fontSize:10,color:"#444",letterSpacing:2,marginBottom:8}}>AI VERDICT</div>
          <div style={{background:"rgba(0,255,136,0.03)",border:"1px solid rgba(0,255,136,0.1)",
            borderRadius:10,padding:14,fontSize:11,color:"#aaa",lineHeight:1.7,
            fontFamily:"system-ui,sans-serif",whiteSpace:"pre-wrap"}}>
            {panel.loading ? (
              <span style={{color:"#333"}}>⏳ Analysing all factors...</span>
            ) : analysis}
          </div>
        </div>

        {/* Quick order */}
        {quote && (
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:16}}>
            <button onClick={()=>onOrder(quote,"BUY")} style={{padding:"10px",background:"rgba(0,255,136,0.08)",
              border:"1px solid rgba(0,255,136,0.3)",borderRadius:10,color:"#00ff88",
              fontFamily:"'Rajdhani',sans-serif",fontSize:13,cursor:"pointer",fontWeight:700}}>
              📈 BUY {quote.symbol}
            </button>
            <button onClick={()=>onOrder(quote,"SELL")} style={{padding:"10px",background:"rgba(255,68,102,0.08)",
              border:"1px solid rgba(255,68,102,0.3)",borderRadius:10,color:"#ff4466",
              fontFamily:"'Rajdhani',sans-serif",fontSize:13,cursor:"pointer",fontWeight:700}}>
              📉 SELL {quote.symbol}
            </button>
          </div>
        )}

        {/* Chat */}
        <div style={{fontSize:10,color:"#444",letterSpacing:2,marginBottom:8}}>ASK AI ANALYST</div>
        <div style={{background:"#05070f",borderRadius:10,border:"1px solid #ffffff06",padding:10,marginBottom:8,maxHeight:200,overflowY:"auto"}}>
          {chatMsgs.length===0 && <div style={{color:"#2a2a3a",fontSize:10,textAlign:"center",padding:10}}>Ask about entry timing, sector outlook, risk management...</div>}
          {chatMsgs.map((m,i)=>(
            <div key={i} style={{marginBottom:8,textAlign:m.role==="user"?"right":"left"}}>
              <div style={{display:"inline-block",maxWidth:"85%",padding:"7px 10px",
                background:m.role==="user"?"rgba(0,255,136,0.08)":"rgba(255,255,255,0.03)",
                borderRadius:8,fontSize:10,color:m.role==="user"?"#00ff88":"#888",lineHeight:1.5}}>
                {m.content}
              </div>
            </div>
          ))}
          <div ref={chatRef}/>
        </div>
        <div style={{display:"flex",gap:6}}>
          <input value={chatInput} onChange={e=>setChatInput(e.target.value)}
            onKeyDown={e=>e.key==="Enter"&&onChat()}
            placeholder="e.g. What's the downside risk?"
            style={{flex:1,background:"rgba(255,255,255,0.03)",border:"1px solid #ffffff0a",
              borderRadius:8,padding:"8px 12px",color:"#aaa",fontSize:10,outline:"none",fontFamily:"inherit"}}/>
          <button onClick={onChat} style={{background:"rgba(0,255,136,0.1)",border:"1px solid rgba(0,255,136,0.2)",
            borderRadius:8,padding:"8px 14px",color:"#00ff88",cursor:"pointer",fontSize:11,fontWeight:700}}>ASK</button>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
export default function GrowwTradingAI() {
  const [tab,         setTab]         = useState("dashboard");
  const [connected,   setConnected]   = useState(false);
  const [creds,       setCreds]       = useState({groww_api_key:"",groww_secret:"",anthropic_key:""});
  const [quotes,      setQuotes]      = useState([]);
  const [signals,     setSignals]     = useState({});
  const [histories,   setHistories]   = useState({});
  const [macro,       setMacro]       = useState(null);
  const [aiPanel,     setAiPanel]     = useState(null);
  const [chatMsgs,    setChatMsgs]    = useState([]);
  const [chatInput,   setChatInput]   = useState("");
  const [orderModal,  setOrderModal]  = useState(null);
  const [orderForm,   setOrderForm]   = useState({qty:1,type:"MARKET",price:""});
  const [portfolio,   setPortfolio]   = useState({});
  const [orders,      setOrders]      = useState([]);
  const [loading,     setLoading]     = useState({});
  const [toast,       setToast]       = useState(null);
  const [backendOnline,setBackendOnline]=useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults,setSearchResults]=useState([]);
  const [searchOpen,  setSearchOpen]  = useState(false);
  const [searchLoading,setSearchLoading]=useState(false);
  const chatRef   = useRef(null);
  const searchRef = useRef(null);

  const showToast = (msg,type="info")=>{ setToast({msg,type}); setTimeout(()=>setToast(null),3500); };

  // ── Backend check ──────────────────────────────────────────────────────────
  useEffect(()=>{
    fetch(`${API}/status`).then(r=>r.json()).then(d=>{
      setBackendOnline(true);
      if(d.groww_connected) setConnected(true);
    }).catch(()=>setBackendOnline(false));
  },[]);

  // ── Fetch quotes ───────────────────────────────────────────────────────────
  const refreshQuotes = useCallback(async()=>{
    try {
      const r=await fetch(`${API}/quotes`); const d=await r.json();
      setQuotes(d.quotes||[]);
      // Update price history for sparklines
      setHistories(prev=>{
        const next={...prev};
        (d.quotes||[]).forEach(q=>{
          next[q.symbol]=[...(next[q.symbol]||[]),q.price].slice(-30);
        });
        return next;
      });
    } catch {}
  },[]);

  useEffect(()=>{
    if(backendOnline){
      refreshQuotes();
      const id=setInterval(refreshQuotes,10000);
      return ()=>clearInterval(id);
    } else {
      const demo=["RELIANCE","TCS","INFY","HDFCBANK","SBIN","WIPRO","ITC","BHARTIARTL","ICICIBANK","KOTAKBANK"];
      const bases=[2920,3850,1780,1650,820,460,460,1580,1250,1780];
      setQuotes(demo.map((s,i)=>({symbol:s,price:bases[i]*(1+(Math.random()-.5)*.04),
        open:bases[i]*.99,high:bases[i]*1.015,low:bases[i]*.985,
        volume:Math.floor(Math.random()*3e6+5e5),
        change:(Math.random()-.48)*30,change_pct:(Math.random()-.48)*2.5,live:false,
        week_52_high:bases[i]*1.3,week_52_low:bases[i]*0.75})));
    }
  },[backendOnline]);

  // ── Compute local signals ──────────────────────────────────────────────────
  useEffect(()=>{
    const fii_net = macro?.fii_dii?.fii_net||0;
    const sentiment = macro?.sentiment_score||50;
    const s={};
    quotes.forEach(q=>{
      const rng=q.high-q.low||1;
      const rsi=30+((q.price-q.low)/rng)*40;
      const macd=q.change_pct*10;
      const score=(rsi<40?20:rsi>60?-15:0)+(macd>5?20:macd>0?8:macd<-5?-20:-5)+
                  (fii_net>2000?25:fii_net>500?12:fii_net<-2000?-25:fii_net<-500?-12:0)+
                  (sentiment>65?15:sentiment>50?6:sentiment<35?-15:sentiment<50?-6:0);
      let signal,buy_at,sell_at,stop_loss;
      if(score>=25){signal="STRONG BUY";buy_at=q.price*.997;sell_at=q.price*1.06;stop_loss=q.price*.97;}
      else if(score>=10){signal="BUY";buy_at=q.price*.998;sell_at=q.price*1.04;stop_loss=q.price*.98;}
      else if(score<=-25){signal="STRONG SELL";buy_at=q.price*.94;sell_at=q.price*1.002;stop_loss=q.price*1.03;}
      else if(score<=-10){signal="SELL";buy_at=q.price*.96;sell_at=q.price*1.002;stop_loss=q.price*1.02;}
      else{signal="HOLD";buy_at=q.price*.97;sell_at=q.price*1.04;stop_loss=q.price*.95;}
      s[q.symbol]={signal,score,confidence:Math.min(95,40+Math.abs(score)),
        buy_at:Math.round(buy_at*100)/100,sell_at:Math.round(sell_at*100)/100,
        stop_loss:Math.round(stop_loss*100)/100,rsi:Math.round(rsi*10)/10,macd:Math.round(macd*100)/100};
    });
    setSignals(s);
  },[quotes,macro]);

  // ── Fetch macro ────────────────────────────────────────────────────────────
  const refreshMacro = useCallback(async()=>{
    if(!backendOnline) return;
    try { const r=await fetch(`${API}/macro`); setMacro(await r.json()); } catch {}
  },[backendOnline]);

  useEffect(()=>{
    if(backendOnline){ refreshMacro(); const id=setInterval(refreshMacro,60000); return ()=>clearInterval(id); }
  },[backendOnline,refreshMacro]);

  // ── Connect ────────────────────────────────────────────────────────────────
  async function handleConnect(){
    setLoading(l=>({...l,connect:true}));
    try {
      const r=await fetch(`${API}/connect`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(creds)});
      const d=await r.json();
      if(d.success){
        setConnected(true);
        showToast("Connected & saved ✅","ok");
        fetch(`${API}/instruments/load`,{method:"POST"})
          .then(r=>r.json()).then(d=>{if(d.count)showToast(`📋 ${d.count?.toLocaleString()} stocks ready for search`,"ok");}).catch(()=>{});
        refreshMacro(); refreshQuotes();
      } else {
        showToast(d.errors?.join(", ")||"Connection failed","err");
      }
    } catch(e){ showToast(`Backend offline: ${e.message}`,"err"); }
    setLoading(l=>({...l,connect:false}));
  }

  // ── AI Analyse ─────────────────────────────────────────────────────────────
  async function handleAnalyze(quote){
    setAiPanel({quote,analysis:"",loading:true,data:null});
    setChatMsgs([]);
    if(backendOnline){
      try {
        const r=await fetch(`${API}/analyze`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({symbol:quote.symbol})});
        const d=await r.json();
        setAiPanel({quote,analysis:d.ai_analysis||"No analysis returned.",loading:false,data:d});
        return;
      } catch {}
    }
    // Fallback: direct Anthropic
    const sig=signals[quote.symbol]||{};
    const prompt=`Expert Indian stock analyst. ${quote.symbol} NSE ₹${quote.price.toFixed(2)} ${quote.change_pct.toFixed(2)}% RSI:${sig.rsi} Signal:${sig.signal} Entry:₹${sig.buy_at} Target:₹${sig.sell_at} Stop:₹${sig.stop_loss}. Professional 150 word recommendation.`;
    try {
      const r=await fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({model:"claude-sonnet-4-20250514",max_tokens:500,messages:[{role:"user",content:prompt}]})});
      const d=await r.json();
      setAiPanel({quote,analysis:d.content?.[0]?.text||"No response.",loading:false,data:{...sig,...quote}});
    } catch(e){ setAiPanel({quote,analysis:`Could not reach AI: ${e.message}`,loading:false,data:{...sig,...quote}}); }
  }

  // ── Chat ───────────────────────────────────────────────────────────────────
  async function sendChat(){
    if(!chatInput.trim()) return;
    const msg=chatInput.trim(); setChatInput("");
    const msgs=[...chatMsgs,{role:"user",content:msg}]; setChatMsgs(msgs);
    const ctx=aiPanel?{symbol:aiPanel.quote?.symbol,...signals[aiPanel.quote?.symbol],...(macro||{})}:{};
    if(backendOnline){
      try {
        const r=await fetch(`${API}/chat`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({messages:msgs,context:ctx})});
        const d=await r.json();
        setChatMsgs([...msgs,{role:"assistant",content:d.reply}]); return;
      } catch {}
    }
    try {
      const r=await fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({model:"claude-sonnet-4-20250514",max_tokens:400,
          system:`Expert Indian stock analyst. Context: ${JSON.stringify(ctx)}. Concise professional replies under 150 words.`,messages:msgs})});
      const d=await r.json();
      setChatMsgs([...msgs,{role:"assistant",content:d.content?.[0]?.text||"No response."}]);
    } catch(e){ setChatMsgs([...msgs,{role:"assistant",content:`Error: ${e.message}`}]); }
  }

  useEffect(()=>{ chatRef.current?.scrollIntoView({behavior:"smooth"}); },[chatMsgs]);
  useEffect(()=>{
    function handler(e){ if(searchRef.current&&!searchRef.current.contains(e.target)) setSearchOpen(false); }
    document.addEventListener("mousedown",handler);
    return ()=>document.removeEventListener("mousedown",handler);
  },[]);

  // ── Order ──────────────────────────────────────────────────────────────────
  async function submitOrder(){
    const {quote,side}=orderModal;
    setLoading(l=>({...l,order:true}));
    const body={symbol:quote.symbol,quantity:orderForm.qty,transaction_type:side,order_type:orderForm.type,price:orderForm.price||undefined};
    try {
      if(backendOnline){
        const r=await fetch(`${API}/order`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
        const d=await r.json();
        if(d.success) showToast(d.message,"ok"); else showToast(d.error,"err");
      } else { showToast(`📝 Paper ${side} ${orderForm.qty} ${quote.symbol} @ ${rs(quote.price,2)}`,"ok"); }
    } catch(e){ showToast(`Order error: ${e.message}`,"err"); }
    setOrderModal(null); setLoading(l=>({...l,order:false}));
  }

  // ── Search ─────────────────────────────────────────────────────────────────
  async function handleSearch(q){
    setSearchQuery(q);
    if(!q||q.length<1){ setSearchResults([]); setSearchOpen(false); return; }
    setSearchOpen(true); setSearchLoading(true);
    try {
      const r=await fetch(`${API}/search?q=${encodeURIComponent(q)}`);
      const d=await r.json(); setSearchResults(d.results||[]);
    } catch {
      const L=["RELIANCE","TCS","INFY","HDFCBANK","SBIN","WIPRO","ITC","BHARTIARTL","ICICIBANK","KOTAKBANK"];
      setSearchResults(L.filter(s=>s.includes(q.toUpperCase())).slice(0,8).map(s=>({symbol:s,name:s,sector:"NSE"})));
    }
    setSearchLoading(false);
  }

  async function addToWatchlist(symbol){
    setSearchOpen(false); setSearchQuery(""); setSearchResults([]);
    try {
      if(backendOnline){
        const r=await fetch(`${API}/search/add`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({symbol})});
        const d=await r.json();
        if(d.success){ setQuotes(prev=>prev.find(q=>q.symbol===symbol)?prev:[...prev,d.quote]); showToast(`✅ ${symbol} added`,"ok"); }
      } else { showToast(`📝 ${symbol} added (demo)`,"ok"); }
    } catch(e){ showToast(`Error: ${e.message}`,"err"); }
  }

  async function removeFromWatchlist(symbol){
    if(backendOnline) await fetch(`${API}/watchlist`,{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({symbol})});
    setQuotes(prev=>prev.filter(q=>q.symbol!==symbol));
    showToast(`${symbol} removed`,"info");
  }

  // ── Portfolio ──────────────────────────────────────────────────────────────
  useEffect(()=>{
    if(!backendOnline||tab!=="portfolio") return;
    fetch(`${API}/portfolio`).then(r=>r.json()).then(d=>setPortfolio(d.portfolio||{})).catch(()=>{});
    fetch(`${API}/orders`).then(r=>r.json()).then(d=>setOrders(d.orders||[])).catch(()=>{});
  },[tab,backendOnline]);

  const totalPnl=Object.values(portfolio).reduce((a,p)=>a+(p.pnl||0),0);

  // ── Sort quotes by signal strength ────────────────────────────────────────
  const sortedQuotes=[...quotes].sort((a,b)=>{
    const order={"STRONG BUY":0,"BUY":1,"HOLD":2,"SELL":3,"STRONG SELL":4};
    const sa=signals[a.symbol]?.signal||"HOLD", sb=signals[b.symbol]?.signal||"HOLD";
    return (order[sa]||2)-(order[sb]||2);
  });

  // ── BUY/SELL counts ───────────────────────────────────────────────────────
  const buys  = quotes.filter(q=>signals[q.symbol]?.signal?.includes("BUY")).length;
  const sells = quotes.filter(q=>signals[q.symbol]?.signal?.includes("SELL")).length;
  const holds = quotes.filter(q=>signals[q.symbol]?.signal==="HOLD").length;

  return (
    <div style={{minHeight:"100vh",background:"#050810",fontFamily:"'Rajdhani',sans-serif",color:"#ddd",position:"relative"}}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Rajdhani:wght@400;600;700&family=Share+Tech+Mono&display=swap');
        *{box-sizing:border-box}
        ::-webkit-scrollbar{width:3px;height:3px}
        ::-webkit-scrollbar-thumb{background:#1a2030;border-radius:2px}
        @keyframes fadeUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
        @keyframes ticker{0%{transform:translateX(0)}100%{transform:translateX(-50%)}}
        @keyframes pulse{0%,100%{opacity:1}50%{opacity:.3}}
        .fadeUp{animation:fadeUp .3s ease both}
        input::placeholder{color:#333}
        input:focus{border-color:rgba(0,255,136,0.3)!important}
      `}</style>

      {/* Toast */}
      {toast&&(
        <div style={{position:"fixed",bottom:24,right:aiPanel?440:24,zIndex:999,
          background:toast.type==="ok"?"rgba(0,255,136,0.08)":toast.type==="err"?"rgba(255,68,102,0.08)":"rgba(255,255,255,0.05)",
          border:`1px solid ${toast.type==="ok"?"#00ff8844":toast.type==="err"?"#ff446644":"#ffffff22"}`,
          borderRadius:10,padding:"12px 20px",fontSize:12,color:"#ccc",
          fontFamily:"'Share Tech Mono',monospace",backdropFilter:"blur(10px)",maxWidth:300}}>
          {toast.msg}
        </div>
      )}

      {/* Macro bar */}
      <MacroBar macro={macro}/>

      {/* Nav */}
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",
        padding:"14px 24px",borderBottom:"1px solid #ffffff06",gap:16}}>
        <div style={{flexShrink:0}}>
          <div style={{fontFamily:"'Rajdhani',sans-serif",fontWeight:700,fontSize:24,
            color:"#00ff88",letterSpacing:4,lineHeight:1}}>⚡ GROWW·AI·PRO</div>
          <div style={{fontSize:9,color:"#222",letterSpacing:3}}>MULTI-FACTOR NSE TRADING TERMINAL</div>
        </div>

        {/* Search */}
        <div style={{position:"relative",flex:1,maxWidth:380}} ref={searchRef}>
          <input value={searchQuery} onChange={e=>handleSearch(e.target.value)}
            onFocus={()=>searchQuery&&setSearchOpen(true)}
            placeholder="🔍 Search any NSE stock — PIDILITE, DEEPAKNTR, HAL..."
            style={{width:"100%",background:"rgba(255,255,255,0.03)",border:"1px solid rgba(255,255,255,0.06)",
              borderRadius:10,padding:"9px 16px",color:"#bbb",
              fontFamily:"'Share Tech Mono',monospace",fontSize:11,outline:"none",transition:"border .2s"}}/>
          {searchOpen&&(
            <div style={{position:"absolute",top:"calc(100% + 6px)",left:0,right:0,zIndex:500,
              background:"#080c18",border:"1px solid rgba(255,255,255,0.08)",borderRadius:12,
              overflow:"hidden",boxShadow:"0 20px 60px rgba(0,0,0,0.8)"}}>
              {searchLoading&&<div style={{padding:"12px 16px",fontSize:11,color:"#333",fontFamily:"'Share Tech Mono',monospace"}}>Searching...</div>}
              {!searchLoading&&searchResults.length===0&&<div style={{padding:"12px 16px",fontSize:11,color:"#333",fontFamily:"'Share Tech Mono',monospace"}}>No results for "{searchQuery}"</div>}
              {searchResults.map((r,i)=>{
                const c=r.change_pct!=null?clr(r.change_pct):"#444";
                return (
                  <div key={i} onClick={()=>addToWatchlist(r.symbol)}
                    style={{display:"flex",justifyContent:"space-between",alignItems:"center",
                      padding:"10px 16px",cursor:"pointer",borderBottom:"1px solid #ffffff04",transition:"background .15s"}}
                    onMouseEnter={e=>e.currentTarget.style.background="rgba(0,255,136,0.04)"}
                    onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
                    <div>
                      <div style={{fontFamily:"'Rajdhani',sans-serif",fontWeight:700,fontSize:14,color:"#fff",letterSpacing:1}}>{r.symbol}</div>
                      <div style={{fontSize:9,color:"#444",marginTop:1}}>{r.name} · {r.sector}</div>
                    </div>
                    <div style={{textAlign:"right"}}>
                      {r.price&&<div style={{fontSize:12,color:"#00ff88",fontFamily:"'Share Tech Mono',monospace"}}>{rs(r.price,0)}</div>}
                      {r.change_pct!=null&&<div style={{fontSize:10,color:c}}>{pct(r.change_pct)}</div>}
                      <div style={{fontSize:8,color:"#222",marginTop:2}}>+ ADD</div>
                    </div>
                  </div>
                );
              })}
              <div onClick={()=>setSearchOpen(false)} style={{padding:"8px",fontSize:9,color:"#222",cursor:"pointer",textAlign:"center",fontFamily:"'Share Tech Mono',monospace"}}>ESC to close</div>
            </div>
          )}
        </div>

        {/* Tabs + status */}
        <div style={{display:"flex",gap:6,alignItems:"center",flexShrink:0}}>
          {["dashboard","portfolio","settings"].map(t=>(
            <button key={t} onClick={()=>setTab(t)} style={{
              background:tab===t?"rgba(0,255,136,0.08)":"none",
              border:tab===t?"1px solid rgba(0,255,136,0.25)":"1px solid transparent",
              borderRadius:8,padding:"7px 14px",color:tab===t?"#00ff88":"#444",
              fontFamily:"'Rajdhani',sans-serif",fontSize:11,cursor:"pointer",
              fontWeight:700,letterSpacing:2,transition:"all .2s"
            }}>{t.toUpperCase()}</button>
          ))}
          <div style={{width:6,height:6,borderRadius:"50%",
            background:backendOnline?"#00ff88":"#ff4466",
            boxShadow:backendOnline?"0 0 8px #00ff88":"0 0 8px #ff4466",
            animation:"pulse 2s infinite",marginLeft:4}}/>
        </div>
      </div>

      {/* ── SETTINGS ──────────────────────────────────────────────────────── */}
      {tab==="settings"&&(
        <div style={{maxWidth:500,margin:"40px auto",padding:"0 24px"}} className="fadeUp">
          <div style={{background:"rgba(8,11,20,0.98)",border:"1px solid rgba(0,255,136,0.1)",borderRadius:16,padding:28}}>
            <div style={{fontSize:16,fontWeight:700,color:"#00ff88",letterSpacing:2,marginBottom:4}}>API CONFIGURATION</div>
            <div style={{fontSize:10,color:"#333",marginBottom:20,fontFamily:"'Share Tech Mono',monospace"}}>Keys saved locally — never transmitted externally</div>
            {[["groww_api_key","Groww API Key"],["groww_secret","Groww Secret Key"],["anthropic_key","Anthropic Key (for AI analysis)"]].map(([k,l])=>(
              <div key={k} style={{marginBottom:14}}>
                <div style={{fontSize:10,color:"#444",letterSpacing:1,marginBottom:5}}>{l}</div>
                <input type="password" value={creds[k]} onChange={e=>setCreds(c=>({...c,[k]:e.target.value}))}
                  placeholder={`Enter ${l}...`}
                  style={{width:"100%",background:"rgba(255,255,255,0.03)",border:"1px solid rgba(255,255,255,0.06)",
                    borderRadius:8,padding:"10px 14px",color:"#bbb",fontFamily:"'Share Tech Mono',monospace",
                    fontSize:11,outline:"none"}}/>
              </div>
            ))}
            <button onClick={handleConnect} disabled={loading.connect}
              style={{width:"100%",background:"rgba(0,255,136,0.08)",border:"1px solid rgba(0,255,136,0.3)",
                borderRadius:10,padding:14,color:"#00ff88",fontFamily:"'Rajdhani',sans-serif",
                fontSize:14,cursor:loading.connect?"wait":"pointer",fontWeight:700,letterSpacing:2,marginBottom:16}}>
              {loading.connect?"CONNECTING...":connected?"✅ RECONNECT":"CONNECT & SAVE"}
            </button>
            {/* Data sources info */}
            <div style={{background:"rgba(0,255,136,0.03)",border:"1px solid rgba(0,255,136,0.08)",borderRadius:10,padding:14}}>
              <div style={{fontSize:10,color:"#00ff88",letterSpacing:1,marginBottom:10}}>📡 DATA SOURCES ACTIVE</div>
              {[
                ["✅","Live Prices","Groww API — real-time NSE quotes"],
                ["✅","FII/DII Flow","NSE India — institutional buying/selling"],
                ["✅","Global Markets","Yahoo Finance — S&P, NASDAQ, Crude, Gold"],
                ["✅","India VIX","Yahoo Finance — fear index"],
                ["✅","Stock News","Yahoo Finance RSS — per stock"],
                ["✅","RBI Policy","Hardcoded — updated on rate changes"],
                ["✅","Earnings Calendar","NSE — upcoming results"],
              ].map(([ic,t,d])=>(
                <div key={t} style={{display:"flex",gap:8,marginBottom:6,fontSize:10}}>
                  <span>{ic}</span>
                  <div><span style={{color:"#666"}}>{t}</span> <span style={{color:"#333"}}>— {d}</span></div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── PORTFOLIO ──────────────────────────────────────────────────────── */}
      {tab==="portfolio"&&(
        <div style={{padding:"24px",maxWidth:1000,margin:"0 auto"}} className="fadeUp">
          <div style={{display:"flex",gap:16,marginBottom:24}}>
            {[["Total P&L",`${totalPnl>=0?"+":""}${rs(totalPnl,2)}`,clr(totalPnl)],
              ["Positions",Object.keys(portfolio).length,"#4488ff"],
              ["Orders",orders.length,"#f5c518"]].map(([l,v,c])=>(
              <div key={l} style={{background:"rgba(8,11,20,0.95)",border:"1px solid #ffffff06",
                borderRadius:12,padding:"14px 20px",flex:1}}>
                <div style={{fontSize:10,color:"#333",letterSpacing:1}}>{l}</div>
                <div style={{fontSize:20,color:c,fontWeight:700,fontFamily:"'Share Tech Mono',monospace",marginTop:4}}>{v}</div>
              </div>
            ))}
          </div>
          {Object.keys(portfolio).length===0?(
            <div style={{textAlign:"center",padding:60,color:"#222",fontSize:13}}>No holdings yet. Place a trade from the dashboard.</div>
          ):(
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(280px,1fr))",gap:12}}>
              {Object.entries(portfolio).map(([sym,pos])=>(
                <div key={sym} style={{background:"rgba(8,11,20,0.95)",border:"1px solid #ffffff06",borderRadius:12,padding:16}}>
                  <div style={{display:"flex",justifyContent:"space-between",marginBottom:10}}>
                    <div style={{fontWeight:700,fontSize:16,letterSpacing:2}}>{sym}</div>
                    <div style={{color:clr(pos.pnl||0),fontFamily:"'Share Tech Mono',monospace",fontSize:13}}>
                      {pos.pnl>=0?"+":""}{rs(pos.pnl||0,2)} ({pos.pnl_pct?.toFixed(2)}%)
                    </div>
                  </div>
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6,fontSize:10,color:"#444"}}>
                    <div>Qty: <span style={{color:"#666"}}>{pos.qty}</span></div>
                    <div>Avg: <span style={{color:"#666"}}>{rs(pos.avg_price||0,2)}</span></div>
                    <div>CMP: <span style={{color:"#00ff88"}}>{rs(pos.current_price||0,2)}</span></div>
                    <div>Value: <span style={{color:"#666"}}>{rs((pos.current_price||0)*(pos.qty||0),0)}</span></div>
                  </div>
                </div>
              ))}
            </div>
          )}
          {orders.length>0&&(
            <div style={{marginTop:24}}>
              <div style={{fontSize:11,color:"#333",letterSpacing:2,marginBottom:12}}>RECENT ORDERS</div>
              <div style={{background:"rgba(8,11,20,0.95)",border:"1px solid #ffffff06",borderRadius:12,overflow:"hidden"}}>
                {orders.slice(0,10).map((o,i)=>(
                  <div key={i} style={{display:"flex",justifyContent:"space-between",padding:"10px 16px",
                    borderBottom:i<orders.length-1?"1px solid #ffffff04":"none",fontSize:11}}>
                    <span style={{color:"#555"}}>{o.symbol||"—"}</span>
                    <span style={{color:o.type==="BUY"?"#00ff88":"#ff4466"}}>{o.type}</span>
                    <span style={{color:"#444",fontFamily:"'Share Tech Mono',monospace"}}>×{o.qty}</span>
                    <span style={{color:"#555",fontFamily:"'Share Tech Mono',monospace"}}>{rs(o.price||0,2)}</span>
                    <span style={{color:"#333",fontSize:9}}>{o.id?.includes("PAPER")?"PAPER":"LIVE"}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── DASHBOARD ──────────────────────────────────────────────────────── */}
      {tab==="dashboard"&&(
        <div style={{padding:"20px 24px",marginRight:aiPanel?420:0,transition:"margin .3s"}}>
          {/* Summary bar */}
          <div style={{display:"flex",gap:12,marginBottom:20,flexWrap:"wrap"}}>
            {[
              [`📈 ${buys} BUY${buys!==1?"S":""}`,buys>0?"#00ff88":"#333",buys>0?"rgba(0,255,136,0.06)":"rgba(255,255,255,0.02)"],
              [`⏸ ${holds} HOLD${holds!==1?"S":""}`,holds>0?"#f5c518":"#333",holds>0?"rgba(245,197,24,0.06)":"rgba(255,255,255,0.02)"],
              [`📉 ${sells} SELL${sells!==1?"S":""}`,sells>0?"#ff4466":"#333",sells>0?"rgba(255,68,102,0.06)":"rgba(255,255,255,0.02)"],
              [`${quotes.length} STOCKS TRACKED`,"#444","rgba(255,255,255,0.02)"],
            ].map(([l,c,bg])=>(
              <div key={l} style={{background:bg,border:`1px solid ${c}22`,borderRadius:8,
                padding:"7px 14px",fontSize:10,color:c,fontFamily:"'Share Tech Mono',monospace",letterSpacing:1}}>
                {l}
              </div>
            ))}
          </div>

          {/* Stock cards */}
          {sortedQuotes.length===0?(
            <div style={{textAlign:"center",padding:80,color:"#1a1a2e"}}>
              <div style={{fontSize:40,marginBottom:16}}>📊</div>
              <div style={{fontSize:14,color:"#333"}}>No stocks in watchlist.</div>
              <div style={{fontSize:11,color:"#222",marginTop:6}}>Use the search bar above to add stocks.</div>
            </div>
          ):(
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(290px,1fr))",gap:14}}>
              {sortedQuotes.map(q=>(
                <div key={q.symbol} className="fadeUp">
                  <StockCard
                    quote={q}
                    signal={{...signals[q.symbol],has_results_soon:macro?.earnings?.some(e=>e.symbol===q.symbol)}}
                    history={histories[q.symbol]}
                    onAnalyze={handleAnalyze}
                    onOrder={(q,side)=>{ setOrderModal({quote:q,side}); setOrderForm({qty:1,type:"MARKET",price:""}); }}
                    onRemove={removeFromWatchlist}
                    analyzing={loading[`analyze_${q.symbol}`]}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── AI PANEL ──────────────────────────────────────────────────────── */}
      <AIPanel
        panel={aiPanel}
        onClose={()=>{ setAiPanel(null); setChatMsgs([]); }}
        onOrder={(q,side)=>{ setOrderModal({quote:q,side}); setOrderForm({qty:1,type:"MARKET",price:""}); }}
        onChat={sendChat}
        chatMsgs={chatMsgs}
        chatInput={chatInput}
        setChatInput={setChatInput}
        chatRef={chatRef}
      />

      {/* ── ORDER MODAL ───────────────────────────────────────────────────── */}
      {orderModal&&(
        <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.85)",zIndex:300,
          display:"flex",alignItems:"center",justifyContent:"center",backdropFilter:"blur(8px)"}}>
          <div style={{background:"#080c18",border:"1px solid rgba(0,255,136,0.15)",
            borderRadius:16,padding:28,width:340}} className="fadeUp">
            <div style={{fontSize:16,fontWeight:700,color:orderModal.side==="BUY"?"#00ff88":"#ff4466",
              letterSpacing:2,marginBottom:4}}>{orderModal.side} {orderModal.quote.symbol}</div>
            <div style={{fontSize:11,color:"#333",fontFamily:"'Share Tech Mono',monospace",marginBottom:20}}>
              CMP: {rs(orderModal.quote.price,2)}
            </div>
            {[["Quantity","number","qty",1],["Price (limit only)","number","price",""]].map(([l,t,k,ph])=>(
              <div key={k} style={{marginBottom:12}}>
                <div style={{fontSize:10,color:"#444",marginBottom:5,letterSpacing:1}}>{l}</div>
                <input type={t} value={orderForm[k]} onChange={e=>setOrderForm(f=>({...f,[k]:e.target.value}))}
                  placeholder={String(ph)}
                  style={{width:"100%",background:"rgba(255,255,255,0.03)",border:"1px solid rgba(255,255,255,0.06)",
                    borderRadius:8,padding:"9px 12px",color:"#bbb",fontFamily:"'Share Tech Mono',monospace",fontSize:12,outline:"none"}}/>
              </div>
            ))}
            <div style={{marginBottom:16}}>
              <div style={{fontSize:10,color:"#444",marginBottom:5,letterSpacing:1}}>ORDER TYPE</div>
              <div style={{display:"flex",gap:6}}>
                {["MARKET","LIMIT"].map(t=>(
                  <button key={t} onClick={()=>setOrderForm(f=>({...f,type:t}))}
                    style={{flex:1,padding:"8px",background:orderForm.type===t?"rgba(0,255,136,0.1)":"rgba(255,255,255,0.02)",
                      border:orderForm.type===t?"1px solid rgba(0,255,136,0.3)":"1px solid rgba(255,255,255,0.05)",
                      borderRadius:8,color:orderForm.type===t?"#00ff88":"#444",cursor:"pointer",
                      fontFamily:"'Rajdhani',sans-serif",fontSize:11,fontWeight:700}}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
              <button onClick={submitOrder} disabled={loading.order}
                style={{padding:"11px",background:orderModal.side==="BUY"?"rgba(0,255,136,0.1)":"rgba(255,68,102,0.1)",
                  border:orderModal.side==="BUY"?"1px solid rgba(0,255,136,0.3)":"1px solid rgba(255,68,102,0.3)",
                  borderRadius:10,color:orderModal.side==="BUY"?"#00ff88":"#ff4466",
                  fontFamily:"'Rajdhani',sans-serif",fontSize:13,cursor:"pointer",fontWeight:700}}>
                {loading.order?"PLACING...":orderModal.side}
              </button>
              <button onClick={()=>setOrderModal(null)}
                style={{padding:"11px",background:"rgba(255,255,255,0.02)",border:"1px solid rgba(255,255,255,0.06)",
                  borderRadius:10,color:"#444",fontFamily:"'Rajdhani',sans-serif",fontSize:13,cursor:"pointer",fontWeight:700}}>
                CANCEL
              </button>
            </div>
            {!backendOnline&&<div style={{marginTop:12,fontSize:9,color:"#333",textAlign:"center",fontFamily:"'Share Tech Mono',monospace"}}>Paper trade mode — backend offline</div>}
          </div>
        </div>
      )}
    </div>
  );
}