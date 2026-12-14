# MarketLens

An interactive visualization system for exploring S&P 500 market dynamics.
CSC 805 Data Visualization, Fall 2026, San Francisco State University, Group 4:
Amirshayan Hamidin and Lance Ruiz. Instructor: Dr. Shahrukh Humayoun.

Live system: https://amirshayanhamidin.github.io/marketlens/

## The seven views

| View | Question it answers |
| --- | --- |
| Market Overview | How has the sector makeup of the index changed over time? |
| Sector Explorer | Which sectors returned the most and how volatile were they? |
| Company Detail | How does one company compare with its peers, its sector and the index? |
| Correlations | Which stocks move together and do clusters match sector labels? |
| Attributes | Do company attributes relate to long term performance? |
| Map | Where are companies headquartered and do regions differ? |
| Events and Anomalies | Which sectors fell most in a crash and which stocks behaved unusually? |

One global bar links every view: a time brush over the index, sector chips, and the list of selected companies.

## Run it locally

    python -m http.server 8000

Then open http://localhost:8000 in a browser. There is no build step. D3, TopoJSON and the US Atlas are in `vendor/`.

## Rebuild the data

    pip install pandas numpy scipy lxml geonamescache
    python scripts/fetchSources.py     # Kaggle prices and the Wikipedia constituent table
    python scripts/preprocess.py       # writes data/*.json and data/processed/*.csv

Optional: `python scripts/fetchFundamentals.py` adds market cap from Yahoo Finance. Without it, company size is the median daily traded value (close times volume) over the last year.

## Layout

    index.html, css/, js/     the D3 front end (plain JavaScript modules)
    js/state.js               the shared filter state that links the views
    js/views/                 one file per view
    data/*.json               tables the browser loads
    data/processed/*.csv      the same tables as CSV
    scripts/                  the Python pipeline
    vendor/                   D3 v7, TopoJSON client, US Atlas

## Data sources

* Kaggle, S&P 500 All Assets Daily Updated (CC0): https://www.kaggle.com/datasets/yash16jr/s-and-p500-daily-update-dataset
* Wikipedia, List of S&P 500 companies: https://en.wikipedia.org/wiki/List_of_S%26P_500_companies
* GeoNames city table through the geonamescache package, for headquarters coordinates
* US Atlas (US Census boundaries) for the map

## Known limitations

* Membership is the current list of 503 companies, so companies that left the index are missing (survivorship bias).
* The market and sector indices are equal weighted indices of the constituents, not the official cap weighted S&P 500.
* Company size is daily traded value unless the optional fundamentals step is run.
* 31 headquarters in small towns are placed at their state level position, and 3 companies have no coordinates.
