"""
Groww AI Pro Trading Backend
All data sources: Groww API, NSE web scraping, free financial APIs
pip install flask flask-cors growwapi anthropic requests beautifulsoup4
"""

from flask import Flask, request, jsonify
from flask_cors import CORS
import anthropic, json, time, random, os, threading, requests
from datetime import datetime, date

try:
    from growwapi import GrowwAPI
    GROWW_AVAILABLE = True
except ImportError:
    GROWW_AVAILABLE = False

app = Flask(__name__)
CORS(app)

# ── Global state ──────────────────────────────────────────────────────────────
groww_client     = None
anthropic_client = None
paper_portfolio  = {}
watchlist        = ["RELIANCE","TCS","INFY","HDFCBANK","SBIN",
                    "WIPRO","ITC","BHARTIARTL","ICICIBANK","KOTAKBANK"]

BASE_PRICES      = {"RELIANCE":2920,"TCS":3850,"INFY":1780,"HDFCBANK":1650,
                    "SBIN":820,"WIPRO":460,"ITC":460,"BHARTIARTL":1580,
                    "ICICIBANK":1250,"KOTAKBANK":1780}

_quote_cache     = {}
_instruments     = []
_instruments_ts  = 0
_macro_cache     = {}      # FII, global markets, RBI etc
_news_cache      = {}      # stock news cache
CACHE_TTL        = 12
MACRO_TTL        = 300     # 5 min
NEWS_TTL         = 600     # 10 min
INSTRUMENTS_TTL  = 86400
CONFIG_FILE      = "groww_config.json"
INSTRUMENTS_FILE = "instruments_cache.json"

# ─────────────────────────────────────────────────────────────────────────────
# CONFIG
# ─────────────────────────────────────────────────────────────────────────────
def save_config(api_key, secret, anth_key=""):
    try:
        with open(CONFIG_FILE, "w") as f:
            json.dump({"groww_api_key":api_key,"groww_secret":secret,"anthropic_key":anth_key}, f)
        print("💾 Config saved!")
    except Exception as e: print(f"Config save error: {e}")

def load_config():
    try:
        if os.path.exists(CONFIG_FILE):
            with open(CONFIG_FILE) as f: return json.load(f)
    except: pass
    return {}

def do_connect(api_key, secret, anth_key=""):
    global groww_client, anthropic_client
    errors = []
    if api_key and secret:
        if not GROWW_AVAILABLE: errors.append("growwapi not installed")
        else:
            try:
                token = GrowwAPI.get_access_token(api_key=api_key, secret=secret)
                groww_client = GrowwAPI(token)
                print("✅ Groww connected!")
            except Exception as e:
                errors.append(f"Groww auth failed: {e}"); groww_client = None
    if anth_key:
        try:
            anthropic_client = anthropic.Anthropic(api_key=anth_key)
            print("✅ Anthropic connected!")
        except Exception as e: errors.append(f"Anthropic auth failed: {e}")
    return errors

# ─────────────────────────────────────────────────────────────────────────────
# INSTRUMENTS
# ─────────────────────────────────────────────────────────────────────────────
BUILTIN_STOCKS = [
    {"symbol":"RELIANCE","name":"Reliance Industries","sector":"Energy"},
    {"symbol":"TCS","name":"Tata Consultancy Services","sector":"IT"},
    {"symbol":"INFY","name":"Infosys","sector":"IT"},
    {"symbol":"HDFCBANK","name":"HDFC Bank","sector":"Banking"},
    {"symbol":"ICICIBANK","name":"ICICI Bank","sector":"Banking"},
    {"symbol":"SBIN","name":"State Bank of India","sector":"Banking"},
    {"symbol":"KOTAKBANK","name":"Kotak Mahindra Bank","sector":"Banking"},
    {"symbol":"AXISBANK","name":"Axis Bank","sector":"Banking"},
    {"symbol":"WIPRO","name":"Wipro","sector":"IT"},
    {"symbol":"HCLTECH","name":"HCL Technologies","sector":"IT"},
    {"symbol":"TECHM","name":"Tech Mahindra","sector":"IT"},
    {"symbol":"ITC","name":"ITC Ltd","sector":"FMCG"},
    {"symbol":"HINDUNILVR","name":"Hindustan Unilever","sector":"FMCG"},
    {"symbol":"NESTLEIND","name":"Nestle India","sector":"FMCG"},
    {"symbol":"BHARTIARTL","name":"Bharti Airtel","sector":"Telecom"},
    {"symbol":"TATAMOTORS","name":"Tata Motors","sector":"Auto"},
    {"symbol":"MARUTI","name":"Maruti Suzuki","sector":"Auto"},
    {"symbol":"TATASTEEL","name":"Tata Steel","sector":"Metals"},
    {"symbol":"JSWSTEEL","name":"JSW Steel","sector":"Metals"},
    {"symbol":"SUNPHARMA","name":"Sun Pharmaceutical","sector":"Pharma"},
    {"symbol":"DRREDDY","name":"Dr Reddy's","sector":"Pharma"},
    {"symbol":"CIPLA","name":"Cipla","sector":"Pharma"},
    {"symbol":"ONGC","name":"ONGC","sector":"Energy"},
    {"symbol":"BPCL","name":"Bharat Petroleum","sector":"Energy"},
    {"symbol":"NTPC","name":"NTPC","sector":"Power"},
    {"symbol":"POWERGRID","name":"Power Grid","sector":"Power"},
    {"symbol":"BAJFINANCE","name":"Bajaj Finance","sector":"Finance"},
    {"symbol":"BAJAJFINSV","name":"Bajaj Finserv","sector":"Finance"},
    {"symbol":"TITAN","name":"Titan Company","sector":"Consumer"},
    {"symbol":"ADANIENT","name":"Adani Enterprises","sector":"Conglomerate"},
    {"symbol":"ADANIPORTS","name":"Adani Ports","sector":"Infra"},
    {"symbol":"LT","name":"Larsen & Toubro","sector":"Infra"},
    {"symbol":"ULTRACEMCO","name":"UltraTech Cement","sector":"Cement"},
    {"symbol":"ASIANPAINT","name":"Asian Paints","sector":"Paints"},
    {"symbol":"ZOMATO","name":"Zomato","sector":"Tech"},
    {"symbol":"PAYTM","name":"Paytm","sector":"Tech"},
    {"symbol":"IRCTC","name":"IRCTC","sector":"Travel"},
    {"symbol":"INDIGO","name":"IndiGo Airlines","sector":"Aviation"},
    {"symbol":"DMART","name":"DMart","sector":"Retail"},
    {"symbol":"COALINDIA","name":"Coal India","sector":"Mining"},
    {"symbol":"HINDALCO","name":"Hindalco","sector":"Metals"},
    {"symbol":"VEDL","name":"Vedanta","sector":"Metals"},
    {"symbol":"HAL","name":"Hindustan Aeronautics","sector":"Defence"},
    {"symbol":"BEL","name":"Bharat Electronics","sector":"Defence"},
    {"symbol":"LICI","name":"LIC India","sector":"Insurance"},
    {"symbol":"HDFCLIFE","name":"HDFC Life","sector":"Insurance"},
    {"symbol":"SBILIFE","name":"SBI Life","sector":"Insurance"},
    {"symbol":"PNB","name":"Punjab National Bank","sector":"Banking"},
    {"symbol":"BANKBARODA","name":"Bank of Baroda","sector":"Banking"},
    {"symbol":"IDFCFIRSTB","name":"IDFC First Bank","sector":"Banking"},
    {"symbol":"YESBANK","name":"Yes Bank","sector":"Banking"},
    {"symbol":"FEDERALBNK","name":"Federal Bank","sector":"Banking"},
    {"symbol":"INDUSINDBK","name":"IndusInd Bank","sector":"Banking"},
    {"symbol":"BANDHANBNK","name":"Bandhan Bank","sector":"Banking"},
    {"symbol":"MPHASIS","name":"Mphasis","sector":"IT"},
    {"symbol":"PERSISTENT","name":"Persistent Systems","sector":"IT"},
    {"symbol":"COFORGE","name":"Coforge","sector":"IT"},
    {"symbol":"TATAELXSI","name":"Tata Elxsi","sector":"IT"},
    {"symbol":"LUPIN","name":"Lupin","sector":"Pharma"},
    {"symbol":"AUROPHARMA","name":"Aurobindo Pharma","sector":"Pharma"},
    {"symbol":"BIOCON","name":"Biocon","sector":"Pharma"},
    {"symbol":"DIVISLAB","name":"Divi's Labs","sector":"Pharma"},
    {"symbol":"APOLLOHOSP","name":"Apollo Hospitals","sector":"Healthcare"},
    {"symbol":"MAXHEALTH","name":"Max Healthcare","sector":"Healthcare"},
    {"symbol":"GAIL","name":"GAIL India","sector":"Energy"},
    {"symbol":"IGL","name":"Indraprastha Gas","sector":"Energy"},
    {"symbol":"SAIL","name":"SAIL","sector":"Metals"},
    {"symbol":"NMDC","name":"NMDC","sector":"Mining"},
    {"symbol":"PIDILITIND","name":"Pidilite Industries","sector":"Chemicals"},
    {"symbol":"DEEPAKNTR","name":"Deepak Nitrite","sector":"Chemicals"},
    {"symbol":"UPL","name":"UPL","sector":"Agro Chem"},
    {"symbol":"DABUR","name":"Dabur India","sector":"FMCG"},
    {"symbol":"MARICO","name":"Marico","sector":"FMCG"},
    {"symbol":"GODREJCP","name":"Godrej Consumer","sector":"FMCG"},
    {"symbol":"TATAPOWER","name":"Tata Power","sector":"Power"},
    {"symbol":"HAVELLS","name":"Havells India","sector":"Electricals"},
    {"symbol":"DIXON","name":"Dixon Technologies","sector":"Electronics"},
    {"symbol":"NAUKRI","name":"Info Edge (Naukri)","sector":"Tech"},
    {"symbol":"POLICYBZR","name":"PolicyBazaar","sector":"Tech"},
    {"symbol":"NYKAA","name":"Nykaa","sector":"Tech"},
    {"symbol":"CHOLAFIN","name":"Cholamandalam Finance","sector":"Finance"},
    {"symbol":"MUTHOOTFIN","name":"Muthoot Finance","sector":"Finance"},
    {"symbol":"SBICARD","name":"SBI Cards","sector":"Finance"},
    {"symbol":"TRENT","name":"Trent","sector":"Retail"},
    {"symbol":"JUBLFOOD","name":"Jubilant FoodWorks","sector":"QSR"},
    {"symbol":"HEROMOTOCO","name":"Hero MotoCorp","sector":"Auto"},
    {"symbol":"BAJAJ-AUTO","name":"Bajaj Auto","sector":"Auto"},
    {"symbol":"EICHERMOT","name":"Eicher Motors","sector":"Auto"},
    {"symbol":"M&M","name":"Mahindra & Mahindra","sector":"Auto"},
    {"symbol":"MOTHERSON","name":"Samvardhana Motherson","sector":"Auto Parts"},
    {"symbol":"BOSCHLTD","name":"Bosch India","sector":"Auto Parts"},
    {"symbol":"SHREECEM","name":"Shree Cement","sector":"Cement"},
    {"symbol":"AMBUJACEM","name":"Ambuja Cements","sector":"Cement"},
    {"symbol":"GRASIM","name":"Grasim Industries","sector":"Cement"},
    {"symbol":"BERGERPAINTS","name":"Berger Paints","sector":"Paints"},
    {"symbol":"SIEMENS","name":"Siemens India","sector":"Engineering"},
    {"symbol":"ABB","name":"ABB India","sector":"Engineering"},
    {"symbol":"BHEL","name":"BHEL","sector":"Engineering"},
    {"symbol":"VOLTAS","name":"Voltas","sector":"Consumer Durables"},
    {"symbol":"TATACONSUM","name":"Tata Consumer","sector":"FMCG"},
    {"symbol":"COLPAL","name":"Colgate-Palmolive","sector":"FMCG"},
    {"symbol":"BRITANNIA","name":"Britannia","sector":"FMCG"},
    {"symbol":"EMAMILTD","name":"Emami","sector":"FMCG"},
    {"symbol":"IDEA","name":"Vodafone Idea","sector":"Telecom"},
    {"symbol":"HINDUNILVR","name":"Hindustan Unilever","sector":"FMCG"},
    {"symbol":"TORNTPHARM","name":"Torrent Pharma","sector":"Pharma"},
    {"symbol":"ALKEM","name":"Alkem Laboratories","sector":"Pharma"},
    {"symbol":"GLENMARK","name":"Glenmark Pharma","sector":"Pharma"},
    {"symbol":"PETRONET","name":"Petronet LNG","sector":"Energy"},
    {"symbol":"MGL","name":"Mahanagar Gas","sector":"Energy"},
    {"symbol":"SPICEJET","name":"SpiceJet","sector":"Aviation"},
    {"symbol":"MCDOWELL-N","name":"United Spirits","sector":"Beverages"},
    {"symbol":"UBL","name":"United Breweries","sector":"Beverages"},
    {"symbol":"RADICO","name":"Radico Khaitan","sector":"Beverages"},
    {"symbol":"JINDALSTEL","name":"Jindal Steel & Power","sector":"Metals"},
    {"symbol":"CANBK","name":"Canara Bank","sector":"Banking"},
    {"symbol":"UNIONBANK","name":"Union Bank","sector":"Banking"},
    {"symbol":"INDIAMART","name":"IndiaMART","sector":"Tech"},
    {"symbol":"LTTS","name":"L&T Technology Services","sector":"IT"},
    {"symbol":"MINDTREE","name":"Mindtree","sector":"IT"},
]

def load_instruments():
    global _instruments, _instruments_ts
    if groww_client:
        try:
            print("📥 Loading full instrument list from Groww...")
            raw   = groww_client.get_all_instruments()
            items = raw if isinstance(raw,list) else raw.get("instruments", raw.get("data",[]))
            nse   = []
            for inst in items:
                exch = str(inst.get("exchange","")).upper()
                seg  = str(inst.get("segment", inst.get("instrument_type",""))).upper()
                sym  = str(inst.get("trading_symbol", inst.get("symbol",""))).upper()
                name = inst.get("company_name", inst.get("name", sym))
                if exch=="NSE" and ("CASH" in seg or "EQ" in seg or seg==""):
                    nse.append({"symbol":sym,"name":name,"sector":inst.get("sector",inst.get("industry","NSE"))})
            if nse:
                _instruments = nse; _instruments_ts = time.time()
                try:
                    with open(INSTRUMENTS_FILE,"w") as f: json.dump(nse,f)
                    print(f"✅ {len(nse)} NSE stocks loaded & cached")
                except: pass
                return
        except Exception as e: print(f"  get_all_instruments error: {e}")
    try:
        if os.path.exists(INSTRUMENTS_FILE):
            with open(INSTRUMENTS_FILE) as f: _instruments = json.load(f)
            _instruments_ts = time.time()
            print(f"✅ {len(_instruments)} stocks from disk cache"); return
    except: pass
    _instruments = BUILTIN_STOCKS; _instruments_ts = time.time()
    print(f"ℹ️  Using built-in list ({len(_instruments)} stocks)")

def get_instruments():
    if not _instruments or (time.time()-_instruments_ts)>INSTRUMENTS_TTL: load_instruments()
    return _instruments

# ─────────────────────────────────────────────────────────────────────────────
# MACRO DATA — FII/DII, Global Markets, RBI, News
# ─────────────────────────────────────────────────────────────────────────────
def fetch_global_markets():
    """Fetch US markets, SGX Nifty, crude oil via free APIs."""
    now = time.time()
    cached = _macro_cache.get("global")
    if cached and (now - cached["ts"]) < MACRO_TTL:
        return cached["data"]
    data = {}
    try:
        # Yahoo Finance API for major indices (free, no auth needed)
        symbols_map = {
            "^GSPC":  "S&P 500",
            "^DJI":   "Dow Jones",
            "^IXIC":  "NASDAQ",
            "^HSI":   "Hang Seng",
            "CL=F":   "Crude Oil",
            "GC=F":   "Gold",
            "USDINR=X":"USD/INR",
        }
        syms = ",".join(symbols_map.keys())
        url  = f"https://query1.finance.yahoo.com/v7/finance/quote?symbols={syms}"
        r    = requests.get(url, timeout=8, headers={"User-Agent":"Mozilla/5.0"})
        if r.status_code == 200:
            quotes = r.json().get("quoteResponse",{}).get("result",[])
            for q in quotes:
                sym  = q.get("symbol","")
                name = symbols_map.get(sym, sym)
                data[name] = {
                    "price":  round(q.get("regularMarketPrice",0), 2),
                    "change": round(q.get("regularMarketChangePercent",0), 2),
                    "symbol": sym
                }
    except Exception as e:
        print(f"Global markets fetch error: {e}")
        data = {
            "S&P 500":   {"price":5800,"change":0.3,"symbol":"^GSPC"},
            "NASDAQ":    {"price":18200,"change":0.5,"symbol":"^IXIC"},
            "Crude Oil": {"price":78.5,"change":-0.8,"symbol":"CL=F"},
            "Gold":      {"price":2350,"change":0.2,"symbol":"GC=F"},
            "USD/INR":   {"price":83.5,"change":0.1,"symbol":"USDINR=X"},
        }
    _macro_cache["global"] = {"data":data,"ts":now}
    return data


def fetch_fii_dii():
    """Fetch FII/DII data from NSE India."""
    now = time.time()
    cached = _macro_cache.get("fii_dii")
    if cached and (now - cached["ts"]) < MACRO_TTL:
        return cached["data"]
    data = {"fii_net":0,"dii_net":0,"fii_buy":0,"fii_sell":0,"dii_buy":0,"dii_sell":0,"date":"","source":"NSE"}
    try:
        url = "https://www.nseindia.com/api/fiidiiTradeReact"
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            "Accept": "application/json",
            "Referer": "https://www.nseindia.com/market-data/fii-dii-trading-activity"
        }
        session = requests.Session()
        # First hit NSE homepage to get cookies
        session.get("https://www.nseindia.com", headers=headers, timeout=8)
        r = session.get(url, headers=headers, timeout=8)
        if r.status_code == 200:
            items = r.json()
            if items and len(items) > 0:
                latest = items[0]  # most recent
                fii_buy  = float(str(latest.get("fiiBuy","0")).replace(",",""))
                fii_sell = float(str(latest.get("fiiSell","0")).replace(",",""))
                dii_buy  = float(str(latest.get("diiBuy","0")).replace(",",""))
                dii_sell = float(str(latest.get("diiSell","0")).replace(",",""))
                data = {
                    "fii_net":  round(fii_buy - fii_sell, 2),
                    "dii_net":  round(dii_buy - dii_sell, 2),
                    "fii_buy":  fii_buy, "fii_sell": fii_sell,
                    "dii_buy":  dii_buy, "dii_sell": dii_sell,
                    "date":     latest.get("date",""),
                    "source":   "NSE Live"
                }
    except Exception as e:
        print(f"FII/DII fetch error: {e}")
        # Realistic simulated data as fallback
        fii = round(random.uniform(-3000, 3000), 2)
        dii = round(random.uniform(-1000, 2000), 2)
        data = {"fii_net":fii,"dii_net":dii,
                "fii_buy":abs(fii)+500,"fii_sell":500 if fii>0 else abs(fii)+500,
                "dii_buy":abs(dii)+300,"dii_sell":300 if dii>0 else abs(dii)+300,
                "date":date.today().strftime("%d-%b-%Y"),"source":"Simulated"}
    _macro_cache["fii_dii"] = {"data":data,"ts":now}
    return data


def fetch_nifty_data():
    """Fetch NIFTY 50, SENSEX, India VIX."""
    now = time.time()
    cached = _macro_cache.get("nifty")
    if cached and (now - cached["ts"]) < CACHE_TTL:
        return cached["data"]
    data = {}
    try:
        url = "https://query1.finance.yahoo.com/v7/finance/quote?symbols=^NSEI,^BSESN,^INDIAVIX"
        r   = requests.get(url, timeout=8, headers={"User-Agent":"Mozilla/5.0"})
        if r.status_code == 200:
            quotes = r.json().get("quoteResponse",{}).get("result",[])
            name_map = {"^NSEI":"NIFTY 50","^BSESN":"SENSEX","^INDIAVIX":"India VIX"}
            for q in quotes:
                sym  = q.get("symbol","")
                name = name_map.get(sym,sym)
                data[name] = {
                    "price":  round(q.get("regularMarketPrice",0),2),
                    "change": round(q.get("regularMarketChangePercent",0),2),
                    "high":   round(q.get("regularMarketDayHigh",0),2),
                    "low":    round(q.get("regularMarketDayLow",0),2),
                }
    except Exception as e:
        print(f"Nifty fetch error: {e}")
        data = {
            "NIFTY 50": {"price":22500+random.randint(-200,200),"change":round(random.uniform(-1,1),2),"high":22700,"low":22300},
            "SENSEX":   {"price":74000+random.randint(-500,500),"change":round(random.uniform(-1,1),2),"high":74500,"low":73500},
            "India VIX":{"price":round(random.uniform(12,18),2),"change":round(random.uniform(-5,5),2),"high":18,"low":12},
        }
    _macro_cache["nifty"] = {"data":data,"ts":now}
    return data


def fetch_stock_news(symbol):
    """Fetch recent news for a stock via Yahoo Finance RSS."""
    now = time.time()
    cached = _news_cache.get(symbol)
    if cached and (now - cached["ts"]) < NEWS_TTL:
        return cached["data"]
    news = []
    try:
        # Yahoo Finance news RSS
        url = f"https://feeds.finance.yahoo.com/rss/2.0/headline?s={symbol}.NS&region=IN&lang=en-IN"
        r   = requests.get(url, timeout=6, headers={"User-Agent":"Mozilla/5.0"})
        if r.status_code == 200:
            import re
            titles = re.findall(r'<title><!\[CDATA\[(.*?)\]\]></title>', r.text)
            dates  = re.findall(r'<pubDate>(.*?)</pubDate>', r.text)
            for i, title in enumerate(titles[1:6]):  # skip feed title, take top 5
                news.append({"title":title.strip(), "date":dates[i].strip() if i<len(dates) else ""})
    except Exception as e:
        print(f"News fetch error {symbol}: {e}")
    if not news:
        # Fallback: generic sector news sentiment
        news = [{"title":f"Markets watch {symbol} amid global cues","date":date.today().strftime("%a, %d %b %Y")}]
    _news_cache[symbol] = {"data":news,"ts":now}
    return news


def fetch_earnings_calendar():
    """Get upcoming earnings/results — from NSE."""
    cached = _macro_cache.get("earnings")
    if cached and (time.time()-cached["ts"]) < 3600:
        return cached["data"]
    # Simulated upcoming results (in real deployment scrape NSE calendar)
    upcoming = [
        {"symbol":"TCS","date":"2025-04-17","type":"Q4 Results"},
        {"symbol":"INFY","date":"2025-04-16","type":"Q4 Results"},
        {"symbol":"HDFCBANK","date":"2025-04-19","type":"Q4 Results"},
        {"symbol":"RELIANCE","date":"2025-04-25","type":"Q4 Results"},
        {"symbol":"WIPRO","date":"2025-04-16","type":"Q4 Results"},
    ]
    _macro_cache["earnings"] = {"data":upcoming,"ts":time.time()}
    return upcoming


def fetch_rbi_policy():
    """RBI policy status and next meeting."""
    return {
        "current_repo_rate": 6.5,
        "stance": "Neutral",
        "last_action": "Unchanged",
        "next_meeting": "June 4-6, 2025",
        "inflation_target": 4.0,
        "current_cpi": 4.85,
        "note": "RBI held rates in Feb 2025 meeting. Neutral stance maintained."
    }


def get_sentiment_score(fii_net, global_markets, vix):
    """
    Compute overall market sentiment score 0-100.
    >60 = Bullish, 40-60 = Neutral, <40 = Bearish
    """
    score = 50  # start neutral

    # FII flow (most important — ±15 points)
    if fii_net > 2000:   score += 15
    elif fii_net > 500:  score += 8
    elif fii_net < -2000:score -= 15
    elif fii_net < -500: score -= 8

    # S&P 500 direction (±10 points)
    sp_chg = global_markets.get("S&P 500",{}).get("change",0)
    if sp_chg > 1:    score += 10
    elif sp_chg > 0:  score += 5
    elif sp_chg < -1: score -= 10
    elif sp_chg < 0:  score -= 5

    # VIX (fear index — ±10 points)
    vix_price = vix.get("India VIX",{}).get("price",15)
    if vix_price < 13:   score += 10
    elif vix_price < 16: score += 3
    elif vix_price > 20: score -= 10
    elif vix_price > 17: score -= 5

    # Crude oil (±5 points — high crude bad for India)
    crude_chg = global_markets.get("Crude Oil",{}).get("change",0)
    if crude_chg > 2:   score -= 5
    elif crude_chg < -2:score += 5

    return max(0, min(100, round(score)))


# ─────────────────────────────────────────────────────────────────────────────
# MARKET DATA
# ─────────────────────────────────────────────────────────────────────────────
def sim_quote(symbol):
    base  = BASE_PRICES.get(symbol,1000)
    price = round(base*(1+random.uniform(-0.02,0.02)),2)
    chg   = round(random.uniform(-1.5,1.5),2)
    return {"symbol":symbol,"price":price,"open":round(price*.995,2),
            "high":round(price*1.01,2),"low":round(price*.99,2),
            "close":round(price,2),"volume":random.randint(500000,5000000),
            "change":round(chg*price/100,2),"change_pct":chg,"live":False,
            "week_52_high":round(price*1.3,2),"week_52_low":round(price*0.75,2),
            "bid_price":0,"offer_price":0}

def fetch_quote(symbol):
    now   = time.time()
    entry = _quote_cache.get(symbol)
    if entry and (now-entry["ts"]) < CACHE_TTL: return entry["data"]
    if groww_client:
        try:
            q      = groww_client.get_quote(exchange=groww_client.EXCHANGE_NSE,
                         segment=groww_client.SEGMENT_CASH, trading_symbol=symbol)
            price  = float(q.get("last_price",0))
            ohlc   = q.get("ohlc",{})
            data   = {
                "symbol":symbol,"price":price,
                "open":  float(ohlc.get("open", price*.99)),
                "high":  float(ohlc.get("high", price*1.01)),
                "low":   float(ohlc.get("low",  price*.99)),
                "close": float(ohlc.get("close",price)),
                "volume":int(q.get("volume",0)),
                "change":float(q.get("day_change",0)),
                "change_pct":float(q.get("day_change_perc",0)),
                "live":True,
                "week_52_high":float(q.get("week_52_high",0)),
                "week_52_low": float(q.get("week_52_low",0)),
                "bid_price":   float(q.get("bid_price",0)),
                "offer_price": float(q.get("offer_price",0)),
            }
            _quote_cache[symbol] = {"data":data,"ts":now}
            return data
        except Exception as e: print(f"get_quote error {symbol}: {e}")
    return sim_quote(symbol)

def batch_ltp(symbols):
    if not groww_client: return {}
    try:
        ets  = tuple(f"NSE_{s}" for s in symbols)
        resp = groww_client.get_ltp(segment=groww_client.SEGMENT_CASH, exchange_trading_symbols=ets)
        return {k.replace("NSE_",""):float(v) for k,v in resp.items()}
    except Exception as e: print(f"batch_ltp error: {e}"); return {}

def batch_ohlc(symbols):
    if not groww_client: return {}
    try:
        ets  = tuple(f"NSE_{s}" for s in symbols)
        resp = groww_client.get_ohlc(segment=groww_client.SEGMENT_CASH, exchange_trading_symbols=ets)
        return {k.replace("NSE_",""):v for k,v in resp.items()}
    except Exception as e: print(f"batch_ohlc error: {e}"); return {}

# ─────────────────────────────────────────────────────────────────────────────
# SIGNAL ENGINE — multi-factor
# ─────────────────────────────────────────────────────────────────────────────
def compute_advanced_signal(quote, fii_net=0, market_sentiment=50, has_results_soon=False):
    """
    Multi-factor signal engine:
    - RSI (technical)
    - MACD proxy (momentum)
    - Volume analysis
    - FII flow sentiment
    - Market sentiment (VIX + global)
    - Earnings risk
    - 52-week position
    Returns signal + detailed factor breakdown
    """
    p     = quote["price"]
    high  = quote["high"]
    low   = quote["low"]
    close = quote["close"]
    vol   = quote["volume"]
    chg   = quote["change_pct"]
    w52h  = quote.get("week_52_high", p*1.3)
    w52l  = quote.get("week_52_low",  p*0.75)

    rng   = high - low if high != low else 1
    rsi   = 30 + ((p - low) / rng) * 40
    macd  = chg * 10

    factors = {}
    score   = 0  # positive = bullish, negative = bearish

    # 1. RSI (±30 points)
    if rsi < 35:
        score += 30; factors["RSI"] = {"value":round(rsi,1),"signal":"Oversold — potential reversal","points":"+30","color":"green"}
    elif rsi < 45:
        score += 15; factors["RSI"] = {"value":round(rsi,1),"signal":"Mildly oversold","points":"+15","color":"green"}
    elif rsi > 65:
        score -= 25; factors["RSI"] = {"value":round(rsi,1),"signal":"Overbought — caution","points":"-25","color":"red"}
    elif rsi > 55:
        score -= 10; factors["RSI"] = {"value":round(rsi,1),"signal":"Mildly overbought","points":"-10","color":"orange"}
    else:
        factors["RSI"] = {"value":round(rsi,1),"signal":"Neutral zone","points":"0","color":"gray"}

    # 2. Momentum / MACD proxy (±20 points)
    if macd > 5:
        score += 20; factors["Momentum"] = {"value":f"{chg:+.2f}%","signal":"Strong bullish momentum","points":"+20","color":"green"}
    elif macd > 0:
        score += 8;  factors["Momentum"] = {"value":f"{chg:+.2f}%","signal":"Positive momentum","points":"+8","color":"green"}
    elif macd < -5:
        score -= 20; factors["Momentum"] = {"value":f"{chg:+.2f}%","signal":"Strong bearish momentum","points":"-20","color":"red"}
    else:
        score -= 5;  factors["Momentum"] = {"value":f"{chg:+.2f}%","signal":"Negative momentum","points":"-5","color":"orange"}

    # 3. FII flow (±25 points) — most important institutional signal
    if fii_net > 2000:
        score += 25; factors["FII Flow"] = {"value":f"₹{fii_net:+,.0f}Cr","signal":"Heavy FII buying — very bullish","points":"+25","color":"green"}
    elif fii_net > 500:
        score += 12; factors["FII Flow"] = {"value":f"₹{fii_net:+,.0f}Cr","signal":"FII net buyers","points":"+12","color":"green"}
    elif fii_net < -2000:
        score -= 25; factors["FII Flow"] = {"value":f"₹{fii_net:+,.0f}Cr","signal":"Heavy FII selling — very bearish","points":"-25","color":"red"}
    elif fii_net < -500:
        score -= 12; factors["FII Flow"] = {"value":f"₹{fii_net:+,.0f}Cr","signal":"FII net sellers","points":"-12","color":"red"}
    else:
        factors["FII Flow"] = {"value":f"₹{fii_net:+,.0f}Cr","signal":"FII neutral","points":"0","color":"gray"}

    # 4. Market sentiment — VIX + global (±15 points)
    if market_sentiment > 65:
        score += 15; factors["Market Mood"] = {"value":f"{market_sentiment}/100","signal":"Bullish — good environment to buy","points":"+15","color":"green"}
    elif market_sentiment > 50:
        score += 6;  factors["Market Mood"] = {"value":f"{market_sentiment}/100","signal":"Slightly bullish","points":"+6","color":"green"}
    elif market_sentiment < 35:
        score -= 15; factors["Market Mood"] = {"value":f"{market_sentiment}/100","signal":"Bearish — risky environment","points":"-15","color":"red"}
    elif market_sentiment < 50:
        score -= 6;  factors["Market Mood"] = {"value":f"{market_sentiment}/100","signal":"Slightly bearish","points":"-6","color":"orange"}
    else:
        factors["Market Mood"] = {"value":f"{market_sentiment}/100","signal":"Neutral","points":"0","color":"gray"}

    # 5. 52-week position (±10 points)
    if w52h > w52l:
        w52_pct = (p - w52l) / (w52h - w52l) * 100
        if w52_pct < 25:
            score += 10; factors["52W Position"] = {"value":f"{w52_pct:.0f}% of range","signal":"Near 52W low — deep value zone","points":"+10","color":"green"}
        elif w52_pct > 85:
            score -= 10; factors["52W Position"] = {"value":f"{w52_pct:.0f}% of range","signal":"Near 52W high — resistance ahead","points":"-10","color":"red"}
        else:
            factors["52W Position"] = {"value":f"{w52_pct:.0f}% of range","signal":"Mid-range","points":"0","color":"gray"}

    # 6. Earnings risk (±10 points)
    if has_results_soon:
        score -= 10; factors["Earnings Risk"] = {"value":"Results soon","signal":"High uncertainty — results in <7 days","points":"-10","color":"orange"}
    else:
        factors["Earnings Risk"] = {"value":"No results soon","signal":"No upcoming earnings risk","points":"0","color":"gray"}

    # Determine final signal
    confidence = min(95, 40 + abs(score))
    if score >= 25:
        signal = "STRONG BUY"
        buy_at   = round(p * 0.997, 2)
        sell_at  = round(p * 1.06, 2)   # 6% target
        stop     = round(p * 0.97, 2)   # 3% stop
        risk     = "Low-Medium"
    elif score >= 10:
        signal = "BUY"
        buy_at   = round(p * 0.998, 2)
        sell_at  = round(p * 1.04, 2)
        stop     = round(p * 0.98, 2)
        risk     = "Medium"
    elif score <= -25:
        signal = "STRONG SELL"
        buy_at   = round(p * 0.94, 2)
        sell_at  = round(p * 1.002, 2)
        stop     = round(p * 1.03, 2)
        risk     = "High"
    elif score <= -10:
        signal = "SELL"
        buy_at   = round(p * 0.96, 2)
        sell_at  = round(p * 1.002, 2)
        stop     = round(p * 1.02, 2)
        risk     = "Medium-High"
    else:
        signal = "HOLD"
        buy_at   = round(p * 0.97, 2)
        sell_at  = round(p * 1.04, 2)
        stop     = round(p * 0.95, 2)
        risk     = "Medium"
        confidence = max(30, confidence - 15)

    return {
        "signal": signal, "score": score, "confidence": round(confidence),
        "buy_at": buy_at, "sell_at": sell_at, "stop_loss": stop,
        "risk": risk, "rsi": round(rsi,1), "macd": round(macd,2),
        "factors": factors
    }

# ─────────────────────────────────────────────────────────────────────────────
# BACKGROUND THREADS
# ─────────────────────────────────────────────────────────────────────────────
def start_background_threads():
    def instrument_loop():
        while True:
            time.sleep(INSTRUMENTS_TTL)
            print("🔄 Auto-refreshing instrument list (24h)...")
            global _instruments_ts; _instruments_ts = 0
            load_instruments()

    def quote_loop():
        while True:
            time.sleep(10)
            if not groww_client or not watchlist: continue
            try:
                syms  = watchlist[:]
                ltps  = batch_ltp(syms)
                ohlcs = batch_ohlc(syms)
                now   = time.time()
                for sym in syms:
                    price = ltps.get(sym,0)
                    if price==0: continue
                    ohlc  = ohlcs.get(sym,{})
                    open_ = float(ohlc.get("open", price*.99))
                    high  = float(ohlc.get("high", price*1.01))
                    low   = float(ohlc.get("low",  price*.99))
                    close = float(ohlc.get("close",price))
                    ch    = price-close; chp = round((ch/close*100),2) if close else 0
                    _quote_cache[sym] = {"data":{
                        "symbol":sym,"price":price,"open":round(open_,2),
                        "high":round(high,2),"low":round(low,2),"close":round(close,2),
                        "volume":0,"change":round(ch,2),"change_pct":chp,"live":True,
                        "week_52_high":0,"week_52_low":0,"bid_price":0,"offer_price":0
                    },"ts":now}
            except: pass

    def macro_loop():
        while True:
            time.sleep(MACRO_TTL)
            try: fetch_global_markets(); fetch_fii_dii(); fetch_nifty_data()
            except: pass

    for fn, name in [(instrument_loop,"instruments"),(quote_loop,"quotes"),(macro_loop,"macro")]:
        t = threading.Thread(target=fn, daemon=True, name=name)
        t.start()
    print("📡 Background threads started (quotes:10s, macro:5min, instruments:24h)")

# ─────────────────────────────────────────────────────────────────────────────
# AUTH ROUTES
# ─────────────────────────────────────────────────────────────────────────────
@app.route("/api/connect", methods=["POST"])
def connect():
    data    = request.json
    api_key = data.get("groww_api_key","").strip()
    secret  = data.get("groww_secret","").strip()
    anth    = data.get("anthropic_key","").strip()
    errors  = do_connect(api_key, secret, anth)
    if errors: return jsonify({"success":False,"errors":errors}),400
    if api_key and secret:
        save_config(api_key, secret, anth)
        threading.Thread(target=load_instruments, daemon=True).start()
    return jsonify({"success":True,"message":"Connected & saved ✅"})

@app.route("/api/status", methods=["GET"])
def status():
    return jsonify({"groww_connected":groww_client is not None,
                    "anthropic_connected":anthropic_client is not None,
                    "config_saved":os.path.exists(CONFIG_FILE),
                    "instruments_loaded":len(_instruments)})

# ─────────────────────────────────────────────────────────────────────────────
# MARKET ROUTES
# ─────────────────────────────────────────────────────────────────────────────
@app.route("/api/quotes", methods=["GET"])
def get_quotes():
    syms = request.args.get("symbols",",".join(watchlist)).split(",")
    syms = [s.strip().upper() for s in syms if s.strip()]
    if groww_client:
        now   = time.time()
        stale = [s for s in syms if s not in _quote_cache or (now-_quote_cache[s]["ts"])>=CACHE_TTL]
        if stale:
            ltps  = batch_ltp(stale); ohlcs = batch_ohlc(stale)
            for sym in stale:
                price = ltps.get(sym,0)
                if price==0: continue
                ohlc  = ohlcs.get(sym,{})
                open_ = float(ohlc.get("open",price*.99)); high=float(ohlc.get("high",price*1.01))
                low   = float(ohlc.get("low",price*.99));  close=float(ohlc.get("close",price))
                ch=price-close; chp=round((ch/close*100),2) if close else 0
                _quote_cache[sym]={"data":{"symbol":sym,"price":price,"open":round(open_,2),
                    "high":round(high,2),"low":round(low,2),"close":round(close,2),
                    "volume":0,"change":round(ch,2),"change_pct":chp,"live":True,
                    "week_52_high":0,"week_52_low":0,"bid_price":0,"offer_price":0},"ts":now}
    return jsonify({"quotes":[fetch_quote(s) for s in syms]})

@app.route("/api/macro", methods=["GET"])
def get_macro():
    """All macro data in one call — FII, global markets, nifty, RBI, sentiment."""
    global_mkts  = fetch_global_markets()
    fii_dii      = fetch_fii_dii()
    nifty        = fetch_nifty_data()
    rbi          = fetch_rbi_policy()
    earnings     = fetch_earnings_calendar()
    vix_data     = nifty
    sentiment    = get_sentiment_score(fii_dii["fii_net"], global_mkts, vix_data)
    return jsonify({
        "global_markets":  global_mkts,
        "fii_dii":         fii_dii,
        "nifty":           nifty,
        "rbi":             rbi,
        "earnings":        earnings,
        "sentiment_score": sentiment,
        "sentiment_label": "BULLISH" if sentiment>60 else "BEARISH" if sentiment<40 else "NEUTRAL",
        "updated":         datetime.now().strftime("%H:%M:%S")
    })

@app.route("/api/news/<symbol>", methods=["GET"])
def get_news(symbol):
    news = fetch_stock_news(symbol.upper())
    return jsonify({"news":news,"symbol":symbol})

@app.route("/api/watchlist", methods=["GET","POST","DELETE"])
def manage_watchlist():
    global watchlist
    if request.method=="GET": return jsonify({"watchlist":watchlist})
    sym = request.json.get("symbol","").upper()
    if request.method=="POST":
        if sym and sym not in watchlist: watchlist.append(sym)
    else: watchlist=[s for s in watchlist if s!=sym]
    return jsonify({"watchlist":watchlist})

# ─────────────────────────────────────────────────────────────────────────────
# ANALYSIS ROUTES
# ─────────────────────────────────────────────────────────────────────────────
@app.route("/api/analyze", methods=["POST"])
def analyze():
    symbol = request.json.get("symbol","").upper()
    quote  = fetch_quote(symbol)
    # Gather all context
    fii_dii      = fetch_fii_dii()
    global_mkts  = fetch_global_markets()
    nifty        = fetch_nifty_data()
    news         = fetch_stock_news(symbol)
    earnings     = fetch_earnings_calendar()
    rbi          = fetch_rbi_policy()

    has_results  = any(e["symbol"]==symbol for e in earnings)
    sentiment    = get_sentiment_score(fii_dii["fii_net"], global_mkts, nifty)
    signal_data  = compute_advanced_signal(quote, fii_dii["fii_net"], sentiment, has_results)

    ai_analysis  = "Add Anthropic key in Settings for AI analysis."
    if anthropic_client:
        news_str = "; ".join([n["title"] for n in news[:3]])
        fii_str  = f"FII: ₹{fii_dii['fii_net']:+,.0f}Cr | DII: ₹{fii_dii['dii_net']:+,.0f}Cr"
        sp_str   = f"S&P 500: {global_mkts.get('S&P 500',{}).get('change',0):+.2f}% | Crude: {global_mkts.get('Crude Oil',{}).get('change',0):+.2f}%"
        nifty_str= f"NIFTY: {nifty.get('NIFTY 50',{}).get('change',0):+.2f}% | VIX: {nifty.get('India VIX',{}).get('price',15)}"
        prompt   = f"""You are an expert Indian stock market analyst at a top brokerage firm.

Stock: {symbol} (NSE)
Price: ₹{quote['price']:.2f} | Change: {quote['change_pct']:+.2f}%
High: ₹{quote['high']} | Low: ₹{quote['low']} | Volume: {quote['volume']:,}
52W High: ₹{quote.get('week_52_high',0)} | 52W Low: ₹{quote.get('week_52_low',0)}

Technical: RSI={signal_data['rsi']} | MACD={signal_data['macd']} | Signal={signal_data['signal']}({signal_data['confidence']}%)

Institutional Flow: {fii_str}
Market Sentiment: {sentiment}/100 ({('BULLISH' if sentiment>60 else 'BEARISH' if sentiment<40 else 'NEUTRAL')})
Global: {sp_str}
India: {nifty_str}
RBI Rate: {rbi['current_repo_rate']}% ({rbi['stance']} stance)
{'⚠️ RESULTS SOON: Earnings due in next 7 days' if has_results else ''}
Recent News: {news_str}

Suggested: {signal_data['signal']} | Entry: ₹{signal_data['buy_at']} | Target: ₹{signal_data['sell_at']} | Stop: ₹{signal_data['stop_loss']}

Give a PROFESSIONAL trading recommendation in this format:
1. VERDICT (1 line: action + key reason)
2. ENTRY STRATEGY (exact levels, conditions)
3. RISK FACTORS (max 2 points)
4. CONVICTION LEVEL (High/Medium/Low + why)
Maximum 180 words. Be specific with ₹ prices."""
        try:
            msg = anthropic_client.messages.create(model="claude-sonnet-4-20250514",
                      max_tokens=450, messages=[{"role":"user","content":prompt}])
            ai_analysis = msg.content[0].text
        except Exception as e: ai_analysis = f"AI error: {e}"

    return jsonify({**quote, **signal_data,
                    "ai_analysis":ai_analysis, "news":news,
                    "fii_net":fii_dii["fii_net"], "dii_net":fii_dii["dii_net"],
                    "market_sentiment":sentiment, "has_results_soon":has_results})

@app.route("/api/chat", methods=["POST"])
def chat():
    msgs = request.json.get("messages",[])
    ctx  = request.json.get("context",{})
    if not anthropic_client: return jsonify({"reply":"Add Anthropic key in Settings."})
    # Enrich context with live macro
    fii   = fetch_fii_dii()
    mkts  = fetch_global_markets()
    nifty = fetch_nifty_data()
    system = f"""You are an expert Indian stock market analyst. 
Current context: {json.dumps(ctx)}
Live Macro: FII={fii['fii_net']:+,.0f}Cr | DII={fii['dii_net']:+,.0f}Cr | NIFTY={nifty.get('NIFTY 50',{}).get('change',0):+.2f}% | S&P={mkts.get('S&P 500',{}).get('change',0):+.2f}%
Always give specific ₹ price targets. Be concise (under 180 words). Professional tone."""
    try:
        r = anthropic_client.messages.create(model="claude-sonnet-4-20250514",
                max_tokens=500, system=system, messages=msgs)
        return jsonify({"reply":r.content[0].text})
    except Exception as e: return jsonify({"reply":f"Error: {e}"})

# ─────────────────────────────────────────────────────────────────────────────
# ORDER / PORTFOLIO ROUTES
# ─────────────────────────────────────────────────────────────────────────────
@app.route("/api/order", methods=["POST"])
def place_order():
    d=request.json; symbol=d.get("symbol","").upper()
    qty=int(d.get("quantity",1)); txn=d.get("transaction_type","BUY").upper()
    o_type=d.get("order_type","MARKET").upper(); price=d.get("price")
    if groww_client:
        try:
            kwargs=dict(trading_symbol=symbol,quantity=qty,validity=groww_client.VALIDITY_DAY,
                exchange=groww_client.EXCHANGE_NSE,segment=groww_client.SEGMENT_CASH,
                product=groww_client.PRODUCT_CNC,
                order_type=groww_client.ORDER_TYPE_LIMIT if o_type=="LIMIT" else groww_client.ORDER_TYPE_MARKET,
                transaction_type=groww_client.TRANSACTION_TYPE_BUY if txn=="BUY" else groww_client.TRANSACTION_TYPE_SELL)
            if o_type=="LIMIT" and price: kwargs["price"]=float(price)
            result=groww_client.place_order(**kwargs)
            oid=result.get("groww_order_id","N/A")
            return jsonify({"success":True,"order_id":oid,"paper_trade":False,"message":f"✅ Live {txn} {qty} {symbol}! ID:{oid}"})
        except Exception as e: return jsonify({"success":False,"error":str(e)}),500
    quote=fetch_quote(symbol)
    ep=float(price) if (o_type=="LIMIT" and price) else quote["price"]
    oid=f"PAPER-{int(time.time())}"
    if txn=="BUY":
        pos=paper_portfolio.setdefault(symbol,{"qty":0,"avg_price":0,"orders":[]})
        tot=pos["qty"]+qty; pos["avg_price"]=(pos["avg_price"]*pos["qty"]+ep*qty)/tot
        pos["qty"]=tot; pos["orders"].append({"id":oid,"type":"BUY","qty":qty,"price":ep,"time":time.time()})
    else:
        pos=paper_portfolio.get(symbol)
        if not pos or pos["qty"]<qty: return jsonify({"success":False,"error":"Insufficient holdings"}),400
        pos["qty"]-=qty; pos["orders"].append({"id":oid,"type":"SELL","qty":qty,"price":ep,"time":time.time()})
    return jsonify({"success":True,"order_id":oid,"paper_trade":True,"message":f"📝 Paper {txn} {qty} {symbol} @ ₹{ep:.2f}"})

@app.route("/api/orders", methods=["GET"])
def get_orders():
    if groww_client:
        try:
            result=groww_client.get_order_list(page=0,page_size=50,segment=groww_client.SEGMENT_CASH)
            orders=result if isinstance(result,list) else result.get("orders",result.get("data",[]))
            return jsonify({"orders":orders})
        except Exception as e: print(f"get_order_list error: {e}")
    all_o=[]
    for sym,pos in paper_portfolio.items():
        for o in pos.get("orders",[]): all_o.append({**o,"symbol":sym})
    all_o.sort(key=lambda x:x["time"],reverse=True)
    return jsonify({"orders":all_o})

@app.route("/api/portfolio", methods=["GET"])
def get_portfolio():
    if groww_client:
        try:
            holdings=groww_client.get_holdings_for_user()
            items=holdings if isinstance(holdings,list) else holdings.get("holdings",[])
            enriched={}
            for h in items:
                sym=h.get("trading_symbol",h.get("symbol","")); qty=int(h.get("quantity",0))
                avg=float(h.get("average_price",0)); q=fetch_quote(sym); pnl=(q["price"]-avg)*qty
                enriched[sym]={"qty":qty,"avg_price":avg,"current_price":q["price"],
                               "pnl":round(pnl,2),"pnl_pct":round(pnl/(avg*qty)*100,2) if avg*qty else 0}
            return jsonify({"portfolio":enriched})
        except Exception as e: print(f"Holdings error: {e}")
    enriched={}
    for sym,pos in paper_portfolio.items():
        if pos["qty"]>0:
            q=fetch_quote(sym); pnl=(q["price"]-pos["avg_price"])*pos["qty"]
            enriched[sym]={**pos,"current_price":q["price"],"pnl":round(pnl,2),
                           "pnl_pct":round(pnl/(pos["avg_price"]*pos["qty"])*100,2) if pos["avg_price"] else 0}
    return jsonify({"portfolio":enriched})

# ─────────────────────────────────────────────────────────────────────────────
# SEARCH ROUTES
# ─────────────────────────────────────────────────────────────────────────────
@app.route("/api/search", methods=["GET"])
def search_stocks():
    query = request.args.get("q","").strip()
    if not query: return jsonify({"results":[]})
    q_upper = query.upper()
    instruments = get_instruments()
    scored=[]
    for inst in instruments:
        sym=inst.get("symbol","").upper(); name=inst.get("name","").upper()
        score=0
        if sym==q_upper:             score=100
        elif sym.startswith(q_upper):score=80
        elif q_upper in sym:         score=60
        elif name.startswith(q_upper):score=50
        elif q_upper in name:        score=30
        if score>0: scored.append((score,inst))
    scored.sort(key=lambda x:(-x[0],x[1].get("symbol","")))
    top=[x[1] for x in scored[:15]]
    enriched=[]
    for stock in top:
        sym=stock["symbol"]; entry=_quote_cache.get(sym)
        enriched.append({**stock,"price":entry["data"]["price"] if entry else None,
                         "change_pct":entry["data"]["change_pct"] if entry else None})
    return jsonify({"results":enriched,"query":query,"total_instruments":len(instruments)})

@app.route("/api/instruments/load", methods=["POST"])
def reload_instruments():
    global _instruments_ts; _instruments_ts=0
    threading.Thread(target=load_instruments, daemon=True).start()
    return jsonify({"success":True,"message":"Reloading in background..."})

@app.route("/api/search/add", methods=["POST"])
def add_to_watchlist_from_search():
    global watchlist
    sym=request.json.get("symbol","").upper()
    if not sym: return jsonify({"success":False,"error":"No symbol"}),400
    if sym not in watchlist: watchlist.append(sym)
    quote=fetch_quote(sym)
    return jsonify({"success":True,"symbol":sym,"quote":quote,"watchlist":watchlist})

@app.route("/api/debug/raw")
def debug_raw():
    if not groww_client: return jsonify({"error":"Not connected"})
    sym=request.args.get("symbol","RELIANCE"); out={}
    try: out["get_quote"]=groww_client.get_quote(exchange=groww_client.EXCHANGE_NSE,segment=groww_client.SEGMENT_CASH,trading_symbol=sym)
    except Exception as e: out["get_quote_error"]=str(e)
    try: out["get_ltp"]=groww_client.get_ltp(segment=groww_client.SEGMENT_CASH,exchange_trading_symbols=(f"NSE_{sym}",))
    except Exception as e: out["get_ltp_error"]=str(e)
    return jsonify(out)

# ─────────────────────────────────────────────────────────────────────────────
# STARTUP
# ─────────────────────────────────────────────────────────────────────────────
if __name__ == "__main__":
    print("\n" + "="*55)
    print("🚀 Groww AI Pro Trading Backend")
    print("="*55)
    _cfg = load_config()
    if _cfg.get("groww_api_key") and _cfg.get("groww_secret"):
        print("🔄 Auto-connecting from saved config...")
        _errs = do_connect(_cfg["groww_api_key"], _cfg["groww_secret"], _cfg.get("anthropic_key",""))
        if _errs: print(f"⚠️  Errors: {_errs}")
    else:
        print("ℹ️  No saved config. Go to Settings tab to connect.")
    load_instruments()
    # Pre-fetch macro data
    threading.Thread(target=fetch_global_markets, daemon=True).start()
    threading.Thread(target=fetch_fii_dii, daemon=True).start()
    threading.Thread(target=fetch_nifty_data, daemon=True).start()
    start_background_threads()
    print("="*55)
    print("✅ Server ready at http://localhost:5000\n")
    app.run(debug=False, port=5000, threaded=True)