#!/usr/bin/env python3
"""Free data for the daily brief: official release feeds, Canadian business headlines and market data.

All of it is public and needs no key. Each feed fails on its own: a warning in the log, never a stopped brief.

- feed_documents(start, today): items published in the research window by the Bank of Canada, the Federal
  Reserve, Statistics Canada (major indicators only), the European Central Bank (policy only) and CBC
  Business, as search_result blocks that Claude cites like web results.
- market_sources(today): closing levels and changes for the main markets (Yahoo Finance chart data), plus the
  Canadian dollar, 10-year bond yields and policy rates (Bank of Canada Valet, FRED). The changes are computed
  here, so every market figure the brief quotes is exact and traceable to one of these lines.
Standard library only.
"""
from __future__ import annotations

import csv
import html
import io
import json
import re
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from zoneinfo import ZoneInfo

UA = 'Mozilla/5.0 (compatible; TickerLantern daily brief; +https://tickerlantern.com/daily-brief)'
LOCAL = ZoneInfo('America/Vancouver')
ATOM = '{http://www.w3.org/2005/Atom}'
RSS1 = '{http://purl.org/rss/1.0/}'  # RSS 1.0 (RDF), used by the Bank of Canada
DC = '{http://purl.org/dc/elements/1.1/}'
OPINION = re.compile(r'/(?:commentary|opinion|editorials?)/', re.I)  # columns are not news
STALE_DAYS = 6  # market data older than this is left out rather than shown as current

# Major releases only: The Daily publishes dozens of niche tables a week.
STATCAN_MAJOR = re.compile(
    r'Consumer Price Index|Labour Force Survey|Gross domestic product|Retail trade|international merchandise trade|'
    r'Payroll employment|Monthly Survey of Manufacturing|Wholesale trade|Building permits|New Housing Price Index|'
    r'Industrial product and raw materials price|National balance sheet|household (?:debt|credit)|Employment Insurance|'
    r'Canada.s population estimates|Canadian economic accounts', re.I)
ECB_POLICY = re.compile(r'monetary policy|interest rates?|press conference', re.I)
FEEDS = [  # (name, url, only items whose title matches, at most this many items)
    ('Bank of Canada', 'https://www.bankofcanada.ca/content_type/press-releases/feed/', None, 6),
    ('Federal Reserve', 'https://www.federalreserve.gov/feeds/press_monetary.xml', None, 6),
    ('Statistics Canada', 'https://www150.statcan.gc.ca/n1/rss/dai-quo/0-eng.atom', STATCAN_MAJOR, 8),
    ('European Central Bank', 'https://www.ecb.europa.eu/rss/press.html', ECB_POLICY, 4),
    ('The Globe and Mail', 'https://www.theglobeandmail.com/arc/outboundfeeds/rss/category/business/', None, 8),
    ('Global News Money', 'https://globalnews.ca/money/feed/', None, 6),
]
MARKETS = [  # (Yahoo symbol, name, kind)
    ('^GSPTSE', 'S&P/TSX Composite', 'index'),
    ('^GSPC', 'S&P 500', 'index'),
    ('^IXIC', 'Nasdaq Composite', 'index'),
    ('^HSI', 'Hang Seng', 'index'),
    ('CL=F', 'U.S. crude oil (WTI futures)', 'barrel'),
    ('GC=F', 'Gold futures', 'ounce'),
]
YAHOO_PAGE = 'https://finance.yahoo.com/markets/world-indices/'
BOC_PAGE = 'https://www.bankofcanada.ca/rates/'
FRED_PAGE = 'https://fred.stlouisfed.org/series/DGS10'


def get(url: str, timeout: int = 20, tries: int = 2) -> bytes:
    last = None
    for _ in range(tries):
        try:
            request = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': '*/*'})
            with urllib.request.urlopen(request, timeout=timeout) as response:
                return response.read()
        except Exception as error:  # noqa: BLE001 - every feed fails on its own
            last = error
    raise RuntimeError(f'{type(last).__name__}: {last}')


# ---- Release feeds -----------------------------------------------------------------------

def clean(text: str, limit: int = 600) -> str:
    text = re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', text or ''))).strip()
    return text if len(text) <= limit else text[:limit].rsplit(' ', 1)[0] + ' …'


def when(value: str | None) -> datetime | None:
    if not value:
        return None
    value = value.strip()
    try:
        moment = parsedate_to_datetime(value)  # RSS: Tue, 9 Dec 2026 15:00:00 GMT
    except (TypeError, ValueError, IndexError):
        try:
            moment = datetime.fromisoformat(value.replace('Z', '+00:00'))  # Atom: 2026-12-09T15:00:00Z
        except ValueError:
            return None
    return moment if moment.tzinfo else moment.replace(tzinfo=timezone.utc)


def absolute(link: str, base: str) -> str:
    """Feeds may give relative or plain-http links: resolve them against the feed and use https."""
    url = urllib.parse.urljoin(base, (link or '').strip())
    return 'https://' + url[len('http://'):] if url.startswith('http://') else url


def text_of(element) -> str:
    """All the text inside an element, including nested XHTML (Statistics Canada wraps titles in a div)."""
    return '' if element is None else ''.join(element.itertext())


def parse_feed(raw: bytes, base: str = '') -> list[dict]:
    """Items of an RSS 2.0 or Atom feed: title, url, published (aware datetime or None), summary."""
    root = ET.fromstring(raw)
    items = []
    for ns in ('', RSS1):  # RSS 2.0 items have no namespace; RSS 1.0 items do
        for item in root.iter(ns + 'item'):
            items.append({'title': clean(text_of(item.find(ns + 'title')), 300),
                          'url': absolute(item.findtext(ns + 'link') or item.findtext('guid') or item.get('{http://www.w3.org/1999/02/22-rdf-syntax-ns#}about'), base),
                          'published': when(item.findtext('pubDate') or item.findtext(DC + 'date')),
                          'summary': clean(text_of(item.find(ns + 'description')))})
    for entry in root.iter(ATOM + 'entry'):
        link = next((l.get('href') for l in entry.findall(ATOM + 'link') if l.get('rel', 'alternate') == 'alternate'), None)
        summary = entry.find(ATOM + 'summary')
        items.append({'title': clean(text_of(entry.find(ATOM + 'title')), 300), 'url': absolute(link or entry.findtext(ATOM + 'id'), base),
                      'published': when(entry.findtext(ATOM + 'published') or entry.findtext(ATOM + 'updated')),
                      'summary': clean(text_of(summary if summary is not None else entry.find(ATOM + 'content')))})
    return items


def feed_documents(start: str, today: str, fetch=get) -> tuple[list[dict], list[str], dict]:
    """search_result blocks for items published from start to today (Vancouver days), a log line per feed,
    and each item's published day by URL."""
    first, last = date.fromisoformat(start), date.fromisoformat(today)
    blocks, log, published, seen = [], [], {}, set()
    for name, url, only, cap in FEEDS:
        try:
            raw = fetch(url)
            items = parse_feed(raw, url)
        except Exception as error:  # noqa: BLE001
            log.append(f'{name} failed ({str(error)[:80]})')
            continue
        if not items:
            log.append(f'{name} empty ({raw[:70]!r})')
            continue
        dated = [i['published'] for i in items if i['published']]
        kept = []
        for item in sorted((i for i in items if i['published']), key=lambda i: i['published'], reverse=True):
            day = item['published'].astimezone(LOCAL).date()
            if not (first <= day <= last) or not item['url'].startswith('https://') or item['url'] in seen or OPINION.search(item['url']):
                continue
            if only and not only.search(item['title']):
                continue
            seen.add(item['url'])
            kept.append((item, day))
            if len(kept) >= cap:
                break
        for item, day in kept:
            published[item['url']] = day.isoformat()
            body = item['summary'] if item['summary'] and item['summary'] != item['title'] else item['title']
            blocks.append({'type': 'search_result', 'source': item['url'], 'title': item['title'] or name,
                           'content': [{'type': 'text', 'text': f'{name}, {day:%A %B} {day.day}, {day.year}: {body}'}],
                           'citations': {'enabled': True}})
        newest = f', newest {max(dated).astimezone(LOCAL):%Y-%m-%d}' if dated else ', no dates'
        log.append(f'{name} {len(kept)} of {len(items)}{newest}')
    return blocks, log, published


# ---- Market data -------------------------------------------------------------------------

def yahoo_closes(symbol: str, fetch=get) -> list[tuple[date, float]]:
    url = f'https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(symbol)}?range=2y&interval=1d'
    result = json.loads(fetch(url))['chart']['result'][0]
    offset = int(result.get('meta', {}).get('gmtoffset') or 0)
    closes = result['indicators']['quote'][0]['close']
    return [(datetime.fromtimestamp(t + offset, timezone.utc).date(), float(c))
            for t, c in zip(result['timestamp'], closes) if c is not None]


def valet(series: list[str], fetch=get) -> dict[str, list[tuple[date, float]]]:
    data = json.loads(fetch(f'https://www.bankofcanada.ca/valet/observations/{",".join(series)}/json?recent=15'))
    out: dict[str, list[tuple[date, float]]] = {s: [] for s in series}
    for row in data.get('observations', []):
        for s in series:
            value = (row.get(s) or {}).get('v')
            if value not in (None, ''):
                out[s].append((date.fromisoformat(row['d']), float(value)))
    return {s: sorted(v) for s, v in out.items()}


def fred(series_id: str, fetch=get) -> list[tuple[date, float]]:
    rows = csv.reader(io.StringIO(fetch(f'https://fred.stlouisfed.org/graph/fredgraph.csv?id={series_id}').decode()))
    next(rows, None)
    return [(date.fromisoformat(d), float(v)) for d, v, *_ in rows if v not in ('', '.')][-30:]


def pct(now: float, then: float) -> float:
    return (now / then - 1) * 100


def move(change: float) -> str:
    if abs(change) < 0.05:
        return 'little changed'
    return f'{"up" if change > 0 else "down"} {abs(change):.1f}%'


def bps(now: float, then: float) -> str:
    change = round((now - then) * 100)
    return 'unchanged' if change == 0 else f'{"up" if change > 0 else "down"} {abs(change)} basis points'


def rate(value: float) -> str:
    return f'{value:g}%'


def week_ago(series: list[tuple[date, float]], back: int = 5) -> float | None:
    return series[-1 - back][1] if len(series) > back else None


def fresh(day: date, today: date) -> bool:
    return (today - day).days <= STALE_DAYS


def market_sources(today: str, fetch=get) -> tuple[list[dict], list[str]]:
    """Up to three sources (Yahoo Finance, Bank of Canada, FRED) whose quotes are one line per market."""
    now = date.fromisoformat(today)
    sources, log = [], []

    lines, latest = [], None
    for symbol, name, kind in MARKETS:
        try:
            closes = yahoo_closes(symbol, fetch)
        except Exception as error:  # noqa: BLE001
            log.append(f'{name} failed ({str(error)[:60]})')
            continue
        if len(closes) < 7 or not fresh(closes[-1][0], now):
            log.append(f'{name} stale')
            continue
        day, level = closes[-1]
        before_year = [c for d, c in closes if d.year < day.year]
        ytd = f' and {move(pct(level, before_year[-1]))} so far this year' if before_year else ''
        week = f'{move(pct(level, closes[-6][1]))} over five trading days'
        if kind == 'index':
            lines.append(f'{name}: closed at {level:,.2f} on {day:%A}; {move(pct(level, closes[-2][1]))} on the day, {week}{ytd}.')
        else:
            lines.append(f'{name}: US${level:,.2f} a {kind} at the close on {day:%A}; {week}{ytd}.')
        latest = max(latest or day, day)
    if lines:
        sources.append({'title': 'Market data: closing levels and changes (Yahoo Finance)', 'url': YAHOO_PAGE,
                        'pageAge': latest.isoformat(), 'quotes': lines})
    log.append(f'markets {len(lines)} of {len(MARKETS)}')

    try:
        boc = valet(['FXUSDCAD', 'BD.CDN.10YR.DQ.YLD', 'V39079'], fetch)
        lines, latest = [], None
        fx = boc['FXUSDCAD']
        if fx and fresh(fx[-1][0], now):
            day, usdcad = fx[-1]
            change = f'; {move(pct(1 / usdcad, 1 / week_ago(fx)))} against the U.S. dollar over the past week' if week_ago(fx) else ''
            lines.append(f'Canadian dollar: {100 / usdcad:.2f} U.S. cents (US$1 = C${usdcad:.4f}) on {day:%A}, Bank of Canada daily rate{change}.')
            latest = day
        yld = boc['BD.CDN.10YR.DQ.YLD']
        if yld and fresh(yld[-1][0], now):
            day, value = yld[-1]
            change = f'; {bps(value, week_ago(yld))} over the past week' if week_ago(yld) else ''
            lines.append(f'Government of Canada 10-year bond yield: {value:.2f}% on {day:%A}{change}.')
            latest = max(latest or day, day)
        policy = boc['V39079']
        if policy:
            lines.append(f'Bank of Canada policy interest rate (target for the overnight rate): {rate(policy[-1][1])}.')
            latest = max(latest or policy[-1][0], policy[-1][0])
        if lines:
            sources.append({'title': 'Bank of Canada: exchange rate, bond yield and policy rate', 'url': BOC_PAGE,
                            'pageAge': latest.isoformat(), 'quotes': lines})
        log.append(f'Bank of Canada data {len(lines)} of 3')
    except Exception as error:  # noqa: BLE001
        log.append(f'Bank of Canada data failed ({str(error)[:60]})')

    try:
        lines, latest = [], None
        us10 = fred('DGS10', fetch)
        if us10 and fresh(us10[-1][0], now):
            day, value = us10[-1]
            change = f'; {bps(value, week_ago(us10))} over the past week' if week_ago(us10) else ''
            lines.append(f'U.S. 10-year Treasury yield: {value:.2f}% on {day:%A}{change}.')
            latest = day
        low, high = fred('DFEDTARL', fetch), fred('DFEDTARU', fetch)
        if low and high:
            lines.append(f'U.S. federal funds target range: {rate(low[-1][1])} to {rate(high[-1][1])}.')
            latest = max(latest or high[-1][0], high[-1][0])
        if lines:
            sources.append({'title': 'FRED, Federal Reserve Bank of St. Louis: U.S. Treasury yield and federal funds rate',
                            'url': FRED_PAGE, 'pageAge': latest.isoformat(), 'quotes': lines})
        log.append(f'FRED {len(lines)} of 2')
    except Exception as error:  # noqa: BLE001
        log.append(f'FRED failed ({str(error)[:60]})')
    return sources, log


def market_documents(sources: list[dict]) -> list[dict]:
    """The market lines as citable blocks for the research step."""
    return [{'type': 'search_result', 'source': s['url'], 'title': s['title'],
             'content': [{'type': 'text', 'text': q} for q in s['quotes']], 'citations': {'enabled': True}} for s in sources]
