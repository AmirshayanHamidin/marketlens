"""Download the two raw sources into data/raw.

  1. Kaggle, S&P 500 All Assets Daily Updated (CC0), about 73 MB zipped
     https://www.kaggle.com/datasets/yash16jr/s-and-p500-daily-update-dataset
  2. Wikipedia, List of S&P 500 companies

Run:  python scripts/fetchSources.py
"""
import io
import os
import urllib.request
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "raw")
os.makedirs(RAW, exist_ok=True)
HEAD = {"User-Agent": "MarketLens-course-project/1.0"}


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=HEAD), timeout=300).read()


print("Kaggle price file")
z = zipfile.ZipFile(io.BytesIO(get("https://www.kaggle.com/api/v1/datasets/download/yash16jr/s-and-p500-daily-update-dataset")))
z.extract("SnP_daily_update.csv", RAW)
print("Wikipedia constituents")
open(os.path.join(RAW, "wikipedia_sp500.html"), "wb").write(get("https://en.wikipedia.org/wiki/List_of_S%26P_500_companies"))
print("done")
