"""Optional step: fetch market cap, shares outstanding, employees and revenue growth
for every constituent from Yahoo Finance through the yfinance library.

Writes data/raw/fundamentals.csv. When that file exists, preprocess.py sizes
companies by market cap instead of daily traded value.

Run:  pip install yfinance pandas lxml
      python scripts/fetchFundamentals.py
      python scripts/preprocess.py
"""
import os
import time

import pandas as pd
import yfinance as yf

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
wiki = pd.read_html(os.path.join(ROOT, "data", "raw", "wikipedia_sp500.html"), attrs={"id": "constituents"})[0]
tickers = wiki["Symbol"].str.replace(".", "-", regex=False).tolist()
rows = []
for i, t in enumerate(tickers):
    for attempt in range(3):
        try:
            info = yf.Ticker(t).info
            rows.append(dict(ticker=t, marketCap=info.get("marketCap"), sharesOutstanding=info.get("sharesOutstanding"),
                             employees=info.get("fullTimeEmployees"), revenueGrowth=info.get("revenueGrowth")))
            break
        except Exception as err:  # rate limits
            print(t, "retry", attempt + 1, err)
            time.sleep(5 * (attempt + 1))
    if i % 25 == 0:
        print(f"{i}/{len(tickers)}")
    time.sleep(0.3)
pd.DataFrame(rows).to_csv(os.path.join(ROOT, "data", "raw", "fundamentals.csv"), index=False)
print("wrote", len(rows), "rows")
