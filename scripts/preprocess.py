"""MarketLens data pipeline.

Rebuilds every file the browser loads (data/*.json) and the CSV archive
(data/processed/*.csv) from two raw sources:

  data/raw/SnP_daily_update.csv   Kaggle, S&P 500 All Assets Daily Updated
  data/raw/wikipedia_sp500.html   Wikipedia, List of S&P 500 companies

Optional: data/raw/fundamentals.csv (ticker, marketCap, sharesOutstanding,
employees, revenueGrowth) written by fetchFundamentals.py. When it exists the
company size becomes market cap, otherwise size is the median daily traded
value (close times volume) over the last year.

Run:  python scripts/preprocess.py
"""
import json
import os
import re
import sys

import numpy as np
import pandas as pd
from scipy.cluster.hierarchy import leaves_list, linkage
from scipy.spatial.distance import squareform

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "raw")
OUT = os.path.join(ROOT, "data")
CSV = os.path.join(ROOT, "data", "processed")
os.makedirs(CSV, exist_ok=True)
os.makedirs(os.path.join(OUT, "daily"), exist_ok=True)

STATE_CENTROIDS = {}  # filled from city averages as a fallback


def dump(name, obj):
    path = os.path.join(OUT, name)
    with open(path, "w") as f:
        json.dump(obj, f, separators=(",", ":"), allow_nan=False)
    print(f"  {name:28s} {os.path.getsize(path) / 1024:8.0f} KB")


def r(x, n=4):
    """Round to n decimals and turn NaN into None so JSON stays valid."""
    if x is None or (isinstance(x, float) and not np.isfinite(x)):
        return None
    return round(float(x), n)


def rlist(a, n=2):
    return [r(v, n) for v in a]


# ---------------------------------------------------------------- 1. load
print("1. Loading raw price file")
wide = pd.read_csv(os.path.join(RAW, "SnP_daily_update.csv"), header=[0, 1], index_col=0)
wide = wide[wide.index != "Date"]
wide.index = pd.to_datetime(wide.index)
wide = wide.sort_index().astype(float)
close, high, low, opn, vol = (wide[k] for k in ["Close", "High", "Low", "Open", "Volume"])
print(f"   wide table: {wide.shape[0]} rows, {wide.shape[1]} columns, "
      f"{close.index[0].date()} to {close.index[-1].date()}")

print("2. Loading Wikipedia constituents")
wiki = pd.read_html(os.path.join(RAW, "wikipedia_sp500.html"), attrs={"id": "constituents"})[0]
wiki.columns = ["ticker", "name", "sector", "subIndustry", "hq", "dateAdded", "cik", "founded"]
wiki["ticker"] = wiki["ticker"].str.replace(".", "-", regex=False)  # BRK.B to BRK-B
wiki["hq"] = wiki["hq"].str.replace(r"\[.*?\]", "", regex=True).str.split(";").str[0].str.strip()
wiki["hqCity"] = wiki["hq"].str.split(",").str[0].str.strip()
wiki["hqRegion"] = wiki["hq"].str.split(",").str[-1].str.strip()
wiki["founded"] = wiki["founded"].astype(str).str.extract(r"(\d{4})")[0].astype(float)
wiki = wiki.set_index("ticker")
tickers = [t for t in close.columns if t in wiki.index]
missing = sorted(set(wiki.index) - set(close.columns))
print(f"   {len(wiki)} constituents, {len(tickers)} matched to prices, unmatched: {missing}")
close, high, low, opn, vol = (d[tickers] for d in [close, high, low, opn, vol])

# ---------------------------------------------------------------- 2. validate
print("3. Validation")
long_rows = int(close.shape[0] * close.shape[1])
ticker_days = int(close.notna().sum().sum())
bad_close = int((close <= 0).sum().sum())
bad_hl = int((high < low - 1e-9).sum().sum())
ret = close.pct_change(fill_method=None)
extreme = int((ret.abs() > 0.5).sum().sum())
print(f"   long rows {long_rows:,}, ticker days {ticker_days:,}, nonpositive closes {bad_close}, "
      f"high below low {bad_hl}, one day moves above 50 percent {extreme}")

dates = close.index
dstr = [d.strftime("%Y-%m-%d") for d in dates]
sectors = sorted(wiki["sector"].unique())

# ---------------------------------------------------------------- 3. indices
print("4. Market and sector indices (equal weighted)")


def eq_index(cols):
    rr = ret[cols].mean(axis=1).fillna(0)
    return 100 * (1 + rr).cumprod(), rr


mkt, mkt_ret = eq_index(tickers)
sec_idx, sec_ret = {}, {}
for s in sectors:
    sec_idx[s], sec_ret[s] = eq_index([t for t in tickers if wiki.at[t, "sector"] == s])
sec_idx = pd.DataFrame(sec_idx)
sec_ret = pd.DataFrame(sec_ret)


def drawdown(series):
    return series / series.cummax() - 1


# ---------------------------------------------------------------- 4. geocode
print("5. Headquarters coordinates (offline GeoNames city table)")
import geonamescache

gc = geonamescache.GeonamesCache()
us_states = {v["name"]: k for k, v in gc.get_us_states().items()}
countries = {v["name"]: k for k, v in gc.get_countries().items()}
countries.update({"UK": "GB", "United Kingdom": "GB", "Ireland": "IE", "Netherlands": "NL", "Bermuda": "BM",
                  "Switzerland": "CH"})
cities = list(gc.get_cities().values())
by_name = {}
for c in cities:
    for nm in {c["name"]} | set(c.get("alternatenames") or []):
        by_name.setdefault(nm.lower(), []).append(c)
state_pts = {}
for c in cities:
    if c["countrycode"] == "US":
        state_pts.setdefault(c["admin1code"], []).append((c["latitude"], c["longitude"], c["population"]))
for k, pts in state_pts.items():
    w = np.array([p[2] for p in pts], float)
    STATE_CENTROIDS[k] = (float(np.average([p[0] for p in pts], weights=w)),
                          float(np.average([p[1] for p in pts], weights=w)))


def geocode(city, region):
    st = us_states.get(region) or ("DC" if region in ("D.C.", "District of Columbia") else None)
    cc = "US" if st else countries.get(region)
    name = re.sub(r"^St\. ", "Saint ", city).lower()
    cands = by_name.get(name, []) + by_name.get(city.lower(), [])
    if st:
        cands = [c for c in cands if c["countrycode"] == "US" and c["admin1code"] == st]
    elif cc:
        cands = [c for c in cands if c["countrycode"] == cc]
    if cands:
        best = max(cands, key=lambda c: c["population"])
        return best["latitude"], best["longitude"], st, cc, "city"
    if st and st in STATE_CENTROIDS:
        return STATE_CENTROIDS[st][0], STATE_CENTROIDS[st][1], st, cc, "state"
    return None, None, st, cc, "none"


geo = {t: geocode(wiki.at[t, "hqCity"], wiki.at[t, "hqRegion"]) for t in tickers}
kinds = pd.Series([g[4] for g in geo.values()]).value_counts().to_dict()
print(f"   exact city {kinds.get('city', 0)}, state level fallback {kinds.get('state', 0)}, "
      f"no coordinates {kinds.get('none', 0)}")

# ---------------------------------------------------------------- 5. companies
print("6. Company summary statistics")
fund = None
fpath = os.path.join(RAW, "fundamentals.csv")
if os.path.exists(fpath):
    fund = pd.read_csv(fpath).set_index("ticker")
    print(f"   fundamentals.csv found with {len(fund)} rows, size becomes market cap")
size_kind = "marketCap" if fund is not None else "tradedValue"

traded = (close * vol)
last = close.ffill().iloc[-1]
n = len(dates)
full_start = close.index[close.index >= "2010-01-04"][0]
r3 = ret.iloc[-756:]
mkt3 = mkt_ret.iloc[-756:]
companies = []
for t in tickers:
    c = close[t].dropna()
    rr = ret[t].dropna()
    first = c.index[0]
    years = (c.index[-1] - first).days / 365.25
    full = bool(first <= full_start)
    ret1y = c.iloc[-1] / c.iloc[-253] - 1 if len(c) > 253 else np.nan
    ret5y = c.iloc[-1] / c.iloc[-1261] - 1 if len(c) > 1261 else np.nan
    cagr = (c.iloc[-1] / c.iloc[0]) ** (1 / years) - 1 if years > 1 else np.nan
    ann_vol = rr.iloc[-756:].std() * np.sqrt(252)
    mdd = drawdown(c).min()
    x = r3[t]
    ok = x.notna()
    beta = np.cov(x[ok], mkt3[ok])[0, 1] / np.var(mkt3[ok], ddof=1) if ok.sum() > 250 else np.nan
    tv = traded[t].iloc[-252:].median()
    size = float(fund.at[t, "marketCap"]) if fund is not None and t in fund.index and pd.notna(
        fund.at[t, "marketCap"]) else tv
    lat, lon, st, cc, kind = geo[t]
    row = dict(ticker=t, name=wiki.at[t, "name"], sector=wiki.at[t, "sector"], subIndustry=wiki.at[t, "subIndustry"],
               hqCity=wiki.at[t, "hqCity"], hqRegion=wiki.at[t, "hqRegion"], hqState=st, hqCountry=cc,
               hqLat=r(lat, 3), hqLon=r(lon, 3), hqPrecision=kind,
               dateAdded=str(wiki.at[t, "dateAdded"])[:10], founded=r(wiki.at[t, "founded"], 0),
               firstDate=first.strftime("%Y-%m-%d"), fullHistory=full, lastClose=r(c.iloc[-1], 2),
               size=r(size, 0), tradedValue=r(tv, 0), ret1y=r(ret1y), ret5y=r(ret5y), cagr=r(cagr),
               annVol=r(ann_vol), maxDrawdown=r(mdd), beta3y=r(beta, 3))
    if fund is not None and t in fund.index:
        for k in ["marketCap", "employees", "revenueGrowth"]:
            if k in fund.columns:
                row[k] = r(fund.at[t, k], 4)
    companies.append(row)
comp = pd.DataFrame(companies)
comp.to_csv(os.path.join(CSV, "companies.csv"), index=False)
print(f"   {len(comp)} companies, {int(comp.fullHistory.sum())} with full history since 2010")

# ---------------------------------------------------------------- 6. weekly
print("7. Weekly table")
wk_close = close.resample("W-FRI").last().dropna(how="all")
wk_dates = [d.strftime("%Y-%m-%d") for d in wk_close.index]
wk_mkt = mkt.resample("W-FRI").last().reindex(wk_close.index)
wk_sec = sec_idx.resample("W-FRI").last().reindex(wk_close.index)
weekly_rows = int(wk_close.notna().sum().sum())
wl = wk_close.stack().rename("close").reset_index()
wl.columns = ["date", "ticker", "close"]
wl.to_csv(os.path.join(CSV, "pricesWeekly.csv"), index=False, float_format="%.4f")
print(f"   {weekly_rows:,} weekly rows")

# ---------------------------------------------------------------- 7. yearly
print("8. Yearly treemap table and sector composition")
years = sorted(set(dates.year))
yr_close = close.groupby(dates.year).last()
yr_first = close.groupby(dates.year).first()
yr_ret = yr_close / yr_close.shift(1) - 1
yr_ret.iloc[0] = yr_close.iloc[0] / yr_first.iloc[0] - 1
yr_size = traded.groupby(dates.year).median()
if fund is not None and "sharesOutstanding" in fund.columns:
    sh = fund["sharesOutstanding"].reindex(tickers)
    yr_size = yr_close.mul(sh, axis=1).where(sh.notna(), yr_size)
tm_rows, comp_rows = [], []
yearly = {}
for y in years:
    yearly[str(y)] = {}
    for t in tickers:
        if pd.notna(yr_close.at[y, t]) and pd.notna(yr_size.at[y, t]):
            yearly[str(y)][t] = [r(yr_size.at[y, t], 0), r(yr_ret.at[y, t])]
            tm_rows.append(dict(year=y, ticker=t, sector=wiki.at[t, "sector"], close=r(yr_close.at[y, t], 2),
                                size=r(yr_size.at[y, t], 0), ret=r(yr_ret.at[y, t])))
    tot = sum(v[0] for v in yearly[str(y)].values())
    for s in sectors:
        mem = [t for t in yearly[str(y)] if wiki.at[t, "sector"] == s]
        sz = sum(yearly[str(y)][t][0] for t in mem)
        rets = [yearly[str(y)][t][1] for t in mem if yearly[str(y)][t][1] is not None]
        comp_rows.append(dict(year=y, sector=s, companies=len(mem), share=r(sz / tot),
                              ret=r(float(np.mean(rets))) if rets else None))
pd.DataFrame(tm_rows).to_csv(os.path.join(CSV, "treemapYearly.csv"), index=False)
pd.DataFrame(comp_rows).to_csv(os.path.join(CSV, "sectorCompositionYearly.csv"), index=False)
print(f"   {len(tm_rows):,} company years, {len(comp_rows)} sector years")

# ---------------------------------------------------------------- 8. correlation
print("9. Three year correlation matrix with hierarchical clustering")
r3c = r3.dropna(axis=1, how="any")
corr = r3c.corr().values
dist = np.clip(1 - corr, 0, 2)
np.fill_diagonal(dist, 0)
Z = linkage(squareform(dist, checks=False), method="average")
order = leaves_list(Z)
ctick = [r3c.columns[i] for i in order]
cm = corr[np.ix_(order, order)]
pd.DataFrame(cm, index=ctick, columns=ctick).round(3).to_csv(os.path.join(CSV, "correlation3y.csv"))
print(f"   {len(ctick)} tickers in the matrix")

# ---------------------------------------------------------------- 9. events
print("10. Event table")
EVENTS = [
    dict(id="covid2020", name="2020 COVID crash", start="2019-12-02", end="2021-06-30",
         peakFrom="2020-01-02", peakTo="2020-03-01", troughTo="2020-05-29"),
    dict(id="bear2022", name="2022 bear market", start="2021-09-01", end="2024-06-28",
         peakFrom="2021-10-01", peakTo="2022-04-29", troughTo="2022-12-30"),
]
ev_rows = []
for e in EVENTS:
    for label, series in [("Market", mkt)] + [(s, sec_idx[s]) for s in sectors]:
        peak_date = series[e["peakFrom"]:e["peakTo"]].idxmax()
        trough_date = series[peak_date:e["troughTo"]].idxmin()
        peak, trough = series[peak_date], series[trough_date]
        after = series[trough_date:]
        rec = after[after >= peak]
        rec_date = rec.index[0] if len(rec) else None
        ev_rows.append(dict(event=e["id"], eventName=e["name"], sector=label,
                            peakDate=peak_date.strftime("%Y-%m-%d"), troughDate=trough_date.strftime("%Y-%m-%d"),
                            drop=r(trough / peak - 1),
                            daysToTrough=int((trough_date - peak_date).days),
                            recoveryDate=rec_date.strftime("%Y-%m-%d") if rec_date is not None else None,
                            daysToRecover=int((rec_date - trough_date).days) if rec_date is not None else None))
pd.DataFrame(ev_rows).to_csv(os.path.join(CSV, "events.csv"), index=False)
print(f"   {len(ev_rows)} event rows")

# ---------------------------------------------------------------- 10. anomalies
print("11. Anomalies over the last three years")
vmean = vol.rolling(60).mean().shift(1)
vstd = vol.rolling(60).std().shift(1)
vz = ((vol - vmean) / vstd).iloc[-756:]
sec_of = wiki["sector"].reindex(tickers)
excess = ret - sec_ret[sec_of.values].set_axis(tickers, axis=1)
ez = (excess / excess.rolling(252).std().shift(1)).iloc[-756:]
an_rows = []
for t in tickers:
    hit = (vz[t] > 5) | (ez[t].abs() > 5)
    for d in vz.index[hit.fillna(False)]:
        an_rows.append(dict(date=d.strftime("%Y-%m-%d"), ticker=t, sector=sec_of[t], ret=r(ret.at[d, t]),
                            vsSector=r(excess.at[d, t]), moveZ=r(ez.at[d, t], 2), volumeZ=r(vz.at[d, t], 2)))
an = pd.DataFrame(an_rows).sort_values("date")
an.to_csv(os.path.join(CSV, "anomalies3y.csv"), index=False)
print(f"   {len(an):,} anomalies flagged")

# ---------------------------------------------------------------- 11. export
print("12. Writing JSON for the browser")
pd.DataFrame({"date": dstr, "index": mkt.round(3).values, "ret": mkt_ret.round(5).values,
              "drawdown": drawdown(mkt).round(4).values}).to_csv(os.path.join(CSV, "indexDaily.csv"), index=False)
sd = sec_idx.round(3).copy()
sd.insert(0, "date", dstr)
sd.to_csv(os.path.join(CSV, "sectorDaily.csv"), index=False)

dump("companies.json", dict(sizeKind=size_kind, asOf=dstr[-1], sectors=sectors, companies=companies))
dump("market.json", dict(dates=dstr, index=rlist(mkt.values, 2),
                         sectors={s: rlist(sec_idx[s].values, 2) for s in sectors}))
dump("weekly.json", dict(dates=wk_dates, market=rlist(wk_mkt.values, 2),
                         sectors={s: rlist(wk_sec[s].values, 2) for s in sectors},
                         close={t: rlist(wk_close[t].values, 2) for t in tickers}))
dump("yearly.json", dict(years=years, sizeKind=size_kind, byYear=yearly, composition=comp_rows))
dump("correlation.json", dict(tickers=ctick, from_=r3c.index[0].strftime("%Y-%m-%d"), to=dstr[-1],
                              matrix=[[int(round(v * 100)) for v in row] for row in cm],
                              linkage=[[int(a), int(b), r(h, 3)] for a, b, h, _ in Z],
                              leafOrder=[int(i) for i in order], unordered=list(r3c.columns)))
dump("returns3y.json", dict(dates=[d.strftime("%Y-%m-%d") for d in r3c.index],
                            ret={t: [int(round(v * 1e4)) for v in r3c[t].values] for t in r3c.columns}))
dump("events.json", dict(events=EVENTS, rows=ev_rows))
dump("anomalies.json", sorted(an_rows, key=lambda a: a["date"]))
for t in tickers:
    sl = slice(-252, None)
    d = pd.DataFrame({"o": opn[t].iloc[sl], "h": high[t].iloc[sl], "l": low[t].iloc[sl], "c": close[t].iloc[sl],
                      "v": vol[t].iloc[sl]}).dropna()
    with open(os.path.join(OUT, "daily", f"{t}.json"), "w") as f:
        json.dump(dict(dates=[x.strftime("%Y-%m-%d") for x in d.index], o=rlist(d.o), h=rlist(d.h), l=rlist(d.l),
                       c=rlist(d.c), v=[int(x) for x in d.v]), f, separators=(",", ":"))
print(f"  daily/*.json                 {len(tickers)} files")

stats = dict(rawRows=int(wide.shape[0]), rawColumns=int(wide.shape[1]), longRows=long_rows, tickerDays=ticker_days,
             weeklyRows=weekly_rows, companies=len(tickers), fullHistory=int(comp.fullHistory.sum()),
             corrTickers=len(ctick), anomalies=int(len(an)), extremeMoves=extreme, badClose=bad_close, badHighLow=bad_hl,
             firstDate=dstr[0], lastDate=dstr[-1], geoCity=int(kinds.get("city", 0)),
             geoState=int(kinds.get("state", 0)), geoNone=int(kinds.get("none", 0)), sizeKind=size_kind,
             treemapRows=len(tm_rows), compositionRows=len(comp_rows), eventRows=len(ev_rows), unmatched=missing)
dump("stats.json", stats)
print(json.dumps(stats, indent=1))
