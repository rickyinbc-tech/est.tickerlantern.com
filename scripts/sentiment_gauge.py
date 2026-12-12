#!/usr/bin/env python3
"""Short-term sentiment gauge (/sentiment): one 0-100 reading a trading day.

No AI and no API key: the gauge is arithmetic on public data.
  * CBOE daily options statistics: equity, total and index put/call ratios.
  * Yahoo Finance daily prices: the S&P 500, its volatility indices, and stock,
    bond, credit and leveraged ETFs (used as measures only; no fund is named on the page).
  * AAII Sentiment Survey: the weekly bullish and bearish shares, read from
    AAII's public RSS feed (insights.aaii.com/feed).

How it is built: each of 67 inputs is compared with its own moving mean and
standard deviation (63, 126 and 252 trading days; also 504 for the survey) and
turned into 0 (pessimism), 50 (neutral) or 100 (optimism) readings. A fixed set of
non-negative weights adds them up; the result is smoothed over two days. The
weights were fitted once, to a published professional daily sentiment composite
for 2012-2025; this gauge is independent and is not that composite.

Files (data/sentiment/): params.json (weights), pc.csv (put/call history),
aaii.csv (weekly bull-bear spread by publication day), history.csv (the gauge
before 2025, kept fixed). Writes data/sentiment-gauge.json for the page.

Run by .github/workflows/sentiment-gauge.yml every weekday morning. Needs pandas
and numpy. The feed parsing below uses the standard library only (tested in
tests/test_sentiment_gauge.py).
"""
from __future__ import annotations

import json
import re
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from html import unescape
from pathlib import Path
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parent.parent
DIR = ROOT / 'data/sentiment'
OUT = ROOT / 'data/sentiment-gauge.json'
FEED = 'https://insights.aaii.com/feed'
UA = 'TickerLantern sentiment gauge (+https://tickerlantern.com/sentiment)'
START = date(2014, 1, 1)                  # long price history, so the readings with memory are settled
RECOMPUTE_FROM = '2025-01-01'             # history.csv holds the gauge before this day
CUTS = (42, 63)                           # bottom and top quarter of the gauge's readings since mid-2014
STALE_WARN, STALE_FALLBACK = 9, 21        # days without a new survey: warn / use the weights fitted without it
TICKERS = ['^GSPC', '^VIX', '^VIX3M', '^VIX9D', '^VVIX', '^VXN', '^SKEW', 'HYG', 'IEF', 'LQD', 'XLY', 'XLP', 'IWM', 'SPY', 'QQQ',
           'TLT', 'GLD', 'XLU', 'RSP', 'TQQQ', 'UPRO', 'SSO', 'SQQQ', 'SPXU', 'SDS', 'SH']
FAMILIES = ['price', 'putcall', 'volatility', 'survey', 'stockbond', 'credit', 'leveraged']


def warn(message: str) -> None:
    print(f'::warning title=Sentiment gauge::{message}')


# ---- AAII weekly survey (standard library only) ---------------------------------------------
# Case-sensitive on purpose: posts also carry special questions such as "They are too bullish: 24.5%".
SURVEY = re.compile(r'\bBullish:\s*([\d.]+)\s*%.{0,400}?\bNeutral:\s*([\d.]+)\s*%.{0,400}?\bBearish:\s*([\d.]+)\s*%', re.S)
# AAII also states the spread from its unrounded shares ("... to –20.7%"), which can differ by 0.1 from bullish minus bearish.
SPREAD = re.compile(r'bull-bear spread \(bullish minus bearish sentiment\)[^%]{0,120}?\bto\s*([–−-]?\s*[\d.]+)\s*%', re.I)


def week_ending(published: date) -> date:
    """AAII's survey week ends on a Wednesday and results come out on Thursday:
    a post is about the last Wednesday before the day it was published."""
    back = (published.weekday() - 2) % 7
    return published - timedelta(days=back or 7)


def parse_feed(xml_text: str) -> list[dict]:
    """Weekly results found in the feed's posts: [{week_ending, bullish, neutral, bearish}], one per week."""
    root = ElementTree.fromstring(xml_text)
    found: dict[date, dict] = {}
    for item in root.iter('item'):
        body = ' '.join(filter(None, [item.findtext('{http://purl.org/rss/1.0/modules/content/}encoded'), item.findtext('description')]))
        text = re.sub(r'\s+', ' ', unescape(re.sub(r'<[^>]+>', ' ', body)))
        m = SURVEY.search(text)
        when = item.findtext('pubDate')
        if not m or not when:
            continue
        bull, neutral, bear = (float(v) for v in m.groups())
        if abs(bull + neutral + bear - 100) > 0.6:          # shares of one poll add to 100
            continue
        week = week_ending(parsedate_to_datetime(when).astimezone(timezone(timedelta(hours=-5))).date())
        spread = round(bull - bear, 1)
        stated = SPREAD.search(text)
        if stated:
            v = float(re.sub(r'[–−\s]', '-', stated.group(1)).replace('--', '-').replace(' ', ''))
            if abs(v - spread) <= 0.15:
                spread = v
        found.setdefault(week, {'week_ending': week, 'bullish': bull, 'neutral': neutral, 'bearish': bear, 'spread': spread})
    return sorted(found.values(), key=lambda r: r['week_ending'])


def read_feed() -> list[dict]:
    try:
        with urllib.request.urlopen(urllib.request.Request(FEED, headers={'User-Agent': UA}), timeout=40) as r:
            return parse_feed(r.read().decode('utf-8', 'replace'))
    except Exception as e:  # noqa: BLE001  (the gauge still runs on the stored weeks)
        warn(f'AAII feed not read ({type(e).__name__}); using the stored weeks')
        return []


# ---- Economic readings (FRED, public CSV, standard library) -------------------------------------
FRED = 'https://fred.stlouisfed.org/graph/fredgraph.csv?id='
SINCE = '1993-01-01'


def fred(series_id: str) -> list[tuple[str, float]]:
    with urllib.request.urlopen(urllib.request.Request(FRED + series_id, headers={'User-Agent': UA}), timeout=40) as r:
        rows = r.read().decode('utf-8').strip().splitlines()[1:]
    out = []
    for line in rows:
        d, _, v = line.partition(',')
        if v not in ('', '.'):
            out.append((d, float(v)))
    return out


def economy_from(series: dict[str, list[tuple[str, float]]]) -> dict:
    """Latest readings, each with the comparison the page prints beside it."""
    avg = lambda pts: sum(v for _, v in pts) / len(pts)  # noqa: E731
    um = series['UMCSENT']; rs = series['RSAFS']; gdp = series['A191RL1Q225SBEA']; un = series['UNRATE']
    yoy = [(rs[i][0], (rs[i][1] / rs[i - 12][1] - 1) * 100) for i in range(12, len(rs))]
    since = lambda pts: [p for p in pts if p[0] >= SINCE]  # noqa: E731
    year_ago = next(v for d, v in reversed(un) if d <= f'{int(un[-1][0][:4]) - 1}{un[-1][0][4:]}')
    r1 = lambda v: round(v, 1)  # noqa: E731
    return {
        'consumerSentiment': {'date': um[-1][0], 'value': r1(um[-1][1]), 'previous': r1(um[-2][1]), 'average': r1(avg(since(um))), 'series': 'UMCSENT'},
        'retailSales': {'date': yoy[-1][0], 'value': r1(yoy[-1][1]), 'previous': r1(yoy[-2][1]), 'average': r1(avg(since(yoy))), 'series': 'RSAFS'},
        'gdp': {'date': gdp[-1][0], 'value': r1(gdp[-1][1]), 'previous': r1(gdp[-2][1]), 'average': r1(avg(since(gdp))), 'series': 'A191RL1Q225SBEA'},
        'unemployment': {'date': un[-1][0], 'value': r1(un[-1][1]), 'previous': r1(year_ago), 'average': r1(avg(since(un))), 'series': 'UNRATE'},
        'since': SINCE[:4],
    }


def economy(previous: dict | None) -> dict | None:
    try:
        return economy_from({k: fred(k) for k in ('UMCSENT', 'RSAFS', 'A191RL1Q225SBEA', 'UNRATE')})
    except Exception as e:  # noqa: BLE001  (keep the last readings, each with its own date)
        warn(f'FRED not read ({type(e).__name__}); keeping the last economic readings')
        return previous


# ---- Market data ---------------------------------------------------------------------------------
def get_json(url: str, tries: int = 3):
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (compatible; ' + UA + ')'}), timeout=60) as r:
                return json.load(r)
        except Exception:  # noqa: BLE001
            if k == tries - 1:
                raise
            time.sleep(5 * (k + 1))


def yahoo(sym: str):
    import pandas as pd
    p1 = int(datetime.combine(START, datetime.min.time(), timezone.utc).timestamp()); p2 = int(time.time()) + 86400
    r = get_json(f'https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?period1={p1}&period2={p2}&interval=1d')['chart']['result'][0]
    idx = pd.to_datetime([datetime.fromtimestamp(t, timezone.utc).date() for t in r['timestamp']]); q = r['indicators']['quote'][0]
    adj = r['indicators'].get('adjclose', [{}])[0].get('adjclose') or q['close']
    df = pd.DataFrame({'close': q['close'], 'adj': adj, 'vol': q['volume']}, index=idx).astype(float)
    return df[~df.index.duplicated()]


def cboe_day(d: date):
    try:
        url = f'https://cdn.cboe.com/data/us/options/market_statistics/daily/{d.isoformat()}_daily_options'
        with urllib.request.urlopen(url, timeout=30) as r:
            ratios = {x['name']: x['value'] for x in json.load(r)['ratios']}
        return d.isoformat(), float(ratios['EQUITY PUT/CALL RATIO']), float(ratios['TOTAL PUT/CALL RATIO']), float(ratios['INDEX PUT/CALL RATIO'])
    except Exception:  # noqa: BLE001  (weekend, holiday, or not published yet)
        return None


def put_call():
    import pandas as pd
    path = DIR / 'pc.csv'; pc = pd.read_csv(path, index_col=0, parse_dates=True)
    first, today = pc.index[-1].date() + timedelta(days=1), date.today()
    days = [first + timedelta(i) for i in range((today - first).days + 1) if (first + timedelta(i)).weekday() < 5]
    with ThreadPoolExecutor(6) as ex:
        new = [r for r in ex.map(cboe_day, days) if r]
    if new:
        add = pd.DataFrame(new, columns=['date', 'equity', 'total', 'index']).set_index('date'); add.index = pd.to_datetime(add.index)
        pc = pd.concat([pc, add]).sort_index(); pc = pc[~pc.index.duplicated()]
        pc.round(2).to_csv(path, index_label='date')
    return pc


def survey():
    """Stored weekly spreads plus any new weeks from the feed (a stored week is never rewritten)."""
    import pandas as pd
    path = DIR / 'aaii.csv'; s = pd.read_csv(path, index_col=0, parse_dates=True)
    added = 0
    for row in read_feed():
        pub = pd.Timestamp(row['week_ending'] + timedelta(days=1))          # public from Thursday
        if pub in s.index:
            continue
        before = s[s.index < pub]
        if len(before) and before.iloc[-1][['bullish', 'bearish']].tolist() == [row['bullish'], row['bearish']]:
            continue                                                         # a later post repeating last week's results
        s.loc[pub] = [row['spread'], row['bullish'], row['bearish']]; added += 1
    if added:
        s = s.sort_index(); s.to_csv(path, index_label='pub_date')
    return s


# ---- The gauge ---------------------------------------------------------------------------------------
def indicators(pc, Y, spread):
    import numpy as np
    import pandas as pd
    spx = Y['^GSPC']['close'].dropna(); idx = spx.index
    f = lambda s: s.reindex(idx).ffill()  # noqa: E731
    vix, v3, v9, vv, vxn, skew = (f(Y[s]['close']) for s in ['^VIX', '^VIX3M', '^VIX9D', '^VVIX', '^VXN', '^SKEW'])
    eq, tot, ix = f(pc['equity']), f(pc['total']), f(pc['index'])
    R = {}
    for n in (1, 3, 5, 10, 21):
        R[f'eq_pc_{n}d'] = -eq.rolling(n).mean(); R[f'tot_pc_{n}d'] = -tot.rolling(n).mean()
    R['idx_pc_5d'] = -ix.rolling(5).mean(); R['idx_pc_21d'] = -ix.rolling(21).mean()
    R['vix'] = -vix; R['vix_5d'] = -vix.rolling(5).mean(); R['vix_vs_50d'] = -(vix / vix.rolling(50).mean() - 1); R['vix_vs_10d'] = -(vix / vix.rolling(10).mean() - 1)
    R['vix_vix3m'] = -(vix / v3); R['vix9d_vix'] = -(v9 / vix); R['vvix'] = -vv; R['vxn_vix'] = -(vxn / vix); R['skew'] = skew
    ret = spx.pct_change(); rv10 = ret.rolling(10).std() * np.sqrt(252) * 100; rv21 = ret.rolling(21).std() * np.sqrt(252) * 100
    R['rvol_10d'] = -rv10; R['rvol_21d'] = -rv21; R['vix_minus_rvol21'] = -(vix - rv21); R['vix_chg_5d'] = -(vix / vix.shift(5) - 1)
    for n in (5, 10, 20, 50, 100, 200):
        R[f'spx_vs_{n}d'] = spx / spx.rolling(n).mean() - 1
    for n in (1, 3, 5, 10, 21, 63):
        R[f'spx_ret_{n}d'] = spx.pct_change(n)
    d = spx.diff()
    for n in (5, 14):
        up = d.clip(lower=0).ewm(alpha=1 / n, adjust=False).mean(); dn = (-d.clip(upper=0)).ewm(alpha=1 / n, adjust=False).mean(); R[f'rsi{n}'] = 100 - 100 / (1 + up / dn)
    R['dd_52w'] = spx / spx.rolling(252, min_periods=120).max() - 1; R['dd_63d'] = spx / spx.rolling(63).max() - 1
    for n in (10, 21, 63, 126, 252):
        R[f'pos_in_{n}d_range'] = (spx - spx.rolling(n).min()) / (spx.rolling(n).max() - spx.rolling(n).min())
    R['up_days_10d'] = (ret > 0).rolling(10).mean()
    adj = lambda s: f(Y[s]['adj'])  # noqa: E731
    dv = lambda s: f(Y[s]['close']) * f(Y[s]['vol'])  # noqa: E731
    hy = adj('HYG') / adj('IEF'); R['credit_5d'] = hy.pct_change(5); R['credit_20d'] = hy.pct_change(20); R['hyg_lqd_20d'] = (adj('HYG') / adj('LQD')).pct_change(20)
    for a, b, nm in [('XLY', 'XLP', 'xly_xlp'), ('IWM', 'SPY', 'iwm_spy'), ('QQQ', 'SPY', 'qqq_spy'), ('SPY', 'TLT', 'spy_tlt'), ('SPY', 'GLD', 'spy_gld'), ('SPY', 'XLU', 'spy_xlu'), ('RSP', 'SPY', 'rsp_spy')]:
        R[f'{nm}_20d'] = (adj(a) / adj(b)).pct_change(20)
    R['spy_tlt_5d'] = (adj('SPY') / adj('TLT')).pct_change(5)
    bear = dv('SQQQ') + dv('SPXU') + dv('SDS') + dv('SH'); bull = dv('TQQQ') + dv('UPRO') + dv('SSO'); lr = -np.log(bear / bull)
    R['lev_etf_1d'] = lr; R['lev_etf_bull_bear_5d'] = lr.rolling(5).mean(); R['lev_etf_21d'] = lr.rolling(21).mean()
    R['spy_tlt_lvl'] = np.log(adj('SPY') / adj('TLT')); R['spy_ief_lvl'] = np.log(adj('SPY') / adj('IEF')); R['yld_up'] = -np.log(adj('IEF')); R['yld_dn'] = np.log(adj('IEF'))
    held = lambda s: s.reindex(idx.union(s.index)).ffill().reindex(idx)  # noqa: E731
    R['aaii'] = held(spread); R['aaii_4w'] = held(spread.rolling(4).mean().dropna())
    return pd.DataFrame(R, index=idx), spx


def reading(z, kind: str, k: float):
    """0 / 50 / 100 from a z-score series. zb: now versus mean +/- k sd; wk: Friday's zb held for the week;
    hy: keeps its last extreme until the opposite bracket is crossed; h2: back to 50 once the mean is crossed."""
    import numpy as np
    import pandas as pd
    a = z.values; out = np.full(len(a), np.nan)
    if kind in ('zb', 'wk'):
        out = np.where(np.isnan(a), np.nan, 50 + 50 * ((a > k).astype(float) - (a < -k).astype(float)))
        if kind == 'wk':
            s = pd.Series(out, index=z.index); out = s[s.index.dayofweek == 4].reindex(s.index, method='ffill').values
        return out
    s = 50.0
    for i, v in enumerate(a):
        if v != v:
            continue
        if v > k:
            s = 100.0
        elif v < -k:
            s = 0.0
        elif kind == 'h2' and ((s == 100.0 and v < 0) or (s == 0.0 and v > 0)):
            s = 50.0
        out[i] = s
    return out


def family(ind: str) -> str:
    if ind.startswith('aaii'): return 'survey'
    if ind in ('spy_tlt_lvl', 'spy_ief_lvl', 'yld_up', 'yld_dn'): return 'stockbond'
    if '_pc_' in ind: return 'putcall'
    if ind.startswith(('vix', 'vvix', 'vxn', 'skew', 'rvol')): return 'volatility'
    if ind.startswith('lev_etf'): return 'leveraged'
    if ind.startswith(('spx_', 'rsi', 'dd_', 'pos_in', 'up_days')): return 'price'
    return 'credit'


def gauge(R, weights: dict, intercept: float, span: int, cache: dict):
    """The gauge series, and today's weighted reading for each input family (0-100)."""
    import pandas as pd
    raw = pd.Series(intercept, index=R.index, dtype=float); fam: dict[str, list[float]] = {}
    for name, w in weights.items():
        ind, tag = name.split('|'); kind, rest = tag[:2], tag[2:]; L, k = (rest.split('_') + ['1.0'])[:2]; L = int(L)
        if (ind, L) not in cache:
            col = R[ind]; m = col.rolling(L, min_periods=int(L * .8)).mean(); sd = col.rolling(L, min_periods=int(L * .8)).std(); cache[(ind, L)] = (col - m) / sd
        r = reading(cache[(ind, L)], kind, float(k)); raw = raw + w * r
        g = fam.setdefault(family(ind), [0.0, 0.0]); last = r[-1]; g[0] += w * (last if last == last else 50.0); g[1] += w
    return raw.ewm(span=span, adjust=False).mean().clip(0, 100), {k: v[0] / v[1] for k, v in fam.items()}


def zone(v: float) -> str:
    return 'pessimism' if v < CUTS[0] else 'optimism' if v > CUTS[1] else 'neutral'


def forward_stats(series, spx) -> dict:
    """S&P 500 price change 1 and 3 months after each day, grouped by the gauge's zone that day."""
    out = {}
    for h, label in ((21, '1m'), (63, '3m')):
        fwd = (spx.shift(-h) / spx - 1).reindex(series.index)
        rows = {}
        groups = {'deep': series < 20, 'pessimism': series < CUTS[0], 'neutral': (series >= CUTS[0]) & (series <= CUTS[1]), 'optimism': series > CUTS[1], 'all': series == series}
        for key, mask in groups.items():
            v = fwd[mask].dropna()
            rows[key] = {'days': int(len(v)), 'mean': round(float(v.mean()), 4), 'up': round(float((v > 0).mean()), 3), 'worst': round(float(v.min()), 4), 'best': round(float(v.max()), 4)}
        out[label] = rows
    return out


LONG_CUTS = (30, 60)


def long_run(series, spx) -> dict:
    """S&P 500 price change 1 year and 3 years (a year) after each day, by the 30 / 60 cut-offs."""
    out = {}
    groups = {'low': series < LONG_CUTS[0], 'mid': (series >= LONG_CUTS[0]) & (series <= LONG_CUTS[1]), 'high': series > LONG_CUTS[1], 'all': series == series}
    for h, label in ((252, '1y'), (756, '3y')):
        fwd = (spx.shift(-h) / spx).reindex(series.index) ** (252 / h) - 1
        rows = {}
        for key, mask in groups.items():
            v = fwd[mask].dropna()
            rows[key] = {'days': int(len(v)), 'mean': round(float(v.mean()), 4), 'up': round(float((v > 0).mean()), 3), 'worst': round(float(v.min()), 4)}
        out[label] = rows
    out['share'] = {k: round(float(m.mean()), 3) for k, m in groups.items() if k != 'all'}
    out['lastStart'] = {label: series.index[series.index <= spx.index[-1 - h]][-1].strftime('%Y-%m-%d') for h, label in ((252, '1y'), (756, '3y'))}
    return out


def main() -> int:
    import pandas as pd
    params = json.loads((DIR / 'params.json').read_text())
    try:
        pc = put_call(); spread_tbl = survey(); Y = {s: yahoo(s) for s in TICKERS}
    except Exception as e:  # noqa: BLE001
        warn(f'market data unavailable ({type(e).__name__}: {e}); the last reading stays'); return 0
    spread = spread_tbl['spread'].dropna()
    R, spx = indicators(pc, Y, spread); R = R[R.index <= pc.index[-1]]          # stop at the last day with put/call data
    cache: dict = {}
    full, fam_full = gauge(R, params['full']['weights'], params['full']['intercept'], params['span'], cache)
    lite, fam_lite = gauge(R, params['fallback']['weights'], params['fallback']['intercept'], params['span'], cache)
    last_day = lite.dropna().index[-1]
    age = (last_day - spread.index[spread.index <= last_day][-1]).days
    use_lite = age > STALE_FALLBACK
    if age > STALE_WARN:
        warn(f'last AAII survey is {age} days old' + ('; using the weights fitted without it' if use_lite else ''))
    recent = (lite if use_lite else full).loc[RECOMPUTE_FROM:].dropna()
    hist = pd.read_csv(DIR / 'history.csv', index_col=0, parse_dates=True)['gauge']
    series = pd.concat([hist[hist.index < pd.Timestamp(RECOMPUTE_FROM)], recent]).round(1)
    value = float(series.iloc[-1]); as_of = series.index[-1]
    if not (0 <= value <= 100) or (pd.Timestamp(date.today()) - as_of).days > 7 or len(recent) < 200:
        warn(f'reading failed its checks (value {value}, as of {as_of.date()}); the last reading stays'); return 0
    fam = fam_lite if use_lite else fam_full
    s_row = spread_tbl.loc[spread.index[spread.index <= last_day][-1]]
    weekly = series.resample('W-FRI').mean().dropna().round(1)
    doc = {
        'schemaVersion': 1,
        'generatedAt': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'asOf': as_of.strftime('%Y-%m-%d'),
        'value': round(value, 1),
        'zone': zone(value),
        'cuts': list(CUTS),
        'typicalError': round(float(params['typical_error']['fallback' if use_lite else 'full']), 1),
        'surveyIncluded': not use_lite,
        'change': {'week': round(value - float(series.iloc[-6]), 1), 'month': round(value - float(series.iloc[-22]), 1)},
        'families': {k: round(float(fam[k]), 0) for k in FAMILIES if k in fam},
        'survey': {'published': s_row.name.strftime('%Y-%m-%d'), 'weekEnding': (s_row.name - pd.Timedelta(days=1)).strftime('%Y-%m-%d'), 'spread': float(s_row['spread']),
                   'bullish': None if pd.isna(s_row['bullish']) else float(s_row['bullish']), 'bearish': None if pd.isna(s_row['bearish']) else float(s_row['bearish'])},
        'inputs': {'sp500': round(float(spx.reindex(R.index).iloc[-1]), 2), 'vix': round(float(-R['vix'].iloc[-1]), 2), 'equityPutCall': round(float(-R['eq_pc_1d'].iloc[-1]), 2), 'totalPutCall': round(float(-R['tot_pc_1d'].iloc[-1]), 2), 'putCallAsOf': pc.index[-1].strftime('%Y-%m-%d')},
        'recent': [[d.strftime('%Y-%m-%d'), float(v)] for d, v in series.iloc[-252:].items()],
        'weekly': [[d.strftime('%Y-%m-%d'), float(v)] for d, v in weekly.items()],
        'quartiles': [round(float(series.quantile(q)), 1) for q in (0.25, 0.75)],
        'forward': forward_stats(series, spx),
        'statsFrom': series.index[0].strftime('%Y-%m-%d'),
        'average': round(float(series.mean()), 1),
        'longRun': long_run(series, spx),
        'longCuts': list(LONG_CUTS),
        'economy': economy(json.loads(OUT.read_text()).get('economy') if OUT.exists() else None),
    }
    OUT.write_text(json.dumps(doc, ensure_ascii=False, separators=(',', ':')) + '\n')
    print(f"Gauge {doc['asOf']}: {doc['value']} ({doc['zone']}); survey {doc['survey']['weekEnding']} spread {doc['survey']['spread']:+}; families {doc['families']}")
    return 0


if __name__ == '__main__':
    sys.exit(main())
