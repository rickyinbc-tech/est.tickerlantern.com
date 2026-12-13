#!/usr/bin/env python3
"""Daily brief for long-term investors (/daily-brief), in English and Traditional Chinese.

Two Claude calls:
  1. Research, with web search: the 2 to 4 most important market and economic
     developments of the past day or two for Canadian long-term investors, with
     quoted sources, skipping what the previous brief already covered.
  2. Writing, without tools: a bilingual brief built only from that research: what
     happened, what it could mean ahead, how a long-term investor might see it, the
     sectors it tends to help or pressure, and what to watch next.

Checks before anything is written (otherwise the previous brief is kept):
  * every event cites at least one source the search actually returned;
  * every figure in the text appears in a quoted source passage, and the English
    and Chinese quote the same figures;
  * no fund, bank or fund company is named, no buy/sell or price-prediction
    language, Traditional characters only;
  * risks get as much room as reasons for staying invested.
A reply that fails is retried once with the problems listed; otherwise the
previous brief is kept.

Signs in with scripts/claude_auth.py: workload identity in GitHub Actions (no stored
key, charged to the TickerLantern workspace), ANTHROPIC_API_KEY only for a local run.
If no new brief can be written, the previous one stays; once it is 2 days old the run
fails, so a stuck brief shows up red in Actions instead of staying quiet.
Standard library only. Run every morning by .github/workflows/daily-brief.yml.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.request
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parent))
from market_commentary import NAMES, SIMPLIFIED  # noqa: E402  (same rules as the Markets note)
from claude_auth import AuthError, credentials  # noqa: E402
import brief_feeds as feeds  # noqa: E402  (official release feeds, headlines, market data)

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'data/daily-brief.json'
MODEL = 'claude-opus-5-5'           # writes the brief
RESEARCH_MODEL = 'claude-sonnet-5-5'  # searches and takes notes: about half the cost on 100,000+ tokens of search results
RESEARCH_MODELS = (RESEARCH_MODEL, MODEL)  # if the cheaper model returns nothing citable, research again with Opus
PRICES = {'claude-opus-5-5': {'input': 4.0, 'output': 20.0},     # USD per million tokens, Claude API pricing page, read 5 Dec 2026
          'claude-sonnet-5-5': {'input': 2.0, 'output': 10.0}}
PRICE_PER_MTOK = PRICES[MODEL]
PRICE_PER_SEARCH = 0.01                         # USD 10 per 1,000 searches
API_URL = 'https://api.anthropic.com/v1/messages'
MAX_SEARCHES = 5
RESEARCH_MAX_TOKENS = 16000  # Sonnet thinks before writing notes; 4,000 left it no room to write any (12 Dec 2026)
LOCAL = ZoneInfo('America/Vancouver')  # the brief is dated by the Vancouver day
# Research searches only established outlets and official sites. On 12 Dec 2026, without this list,
# 6 of the brief's 11 sources were aggregators, a stock-tips site and a foreign tabloid. Sites that block
# the search tool's crawler are refused by the API (Reuters, AP, FT, WSJ, NYT, BBC, MarketWatch, Financial
# Post, The Economist, Politico, The Guardian and the Toronto Star on 12 Dec 2026), so they are not listed;
# research() also drops any that start to.
ALLOWED_DOMAINS = [
    # official and market sources
    'bankofcanada.ca', 'statcan.gc.ca', 'canada.ca', 'federalreserve.gov', 'bls.gov', 'bea.gov', 'ecb.europa.eu',
    'bankofengland.co.uk', 'boj.or.jp', 'imf.org', 'oecd.org', 'eia.gov', 'tmx.com', 'spglobal.com',
    # established newsrooms
    'thecanadianpress.com', 'cbc.ca', 'ctvnews.ca', 'globalnews.ca', 'cp24.com', 'theglobeandmail.com',
    'bnnbloomberg.ca', 'bloomberg.com', 'cnbc.com', 'cnn.com', 'axios.com', 'npr.org', 'cbsnews.com',
    'asia.nikkei.com', 'scmp.com',
    # finance portal: carries Reuters, AP and Canadian Press wire stories and market recaps (dry run, 12 Dec 2026);
    # the research prompt limits it to wire stories and market data, and TIPS drops stock-tip articles
    'finance.yahoo.com', 'ca.finance.yahoo.com',
]
# Stock-tip and promotional articles that portals republish: never used as sources.
TIPS = re.compile(r"stocks? to (?:buy|own|hold)|buy now|top \d+ (?:stocks?|dividend)|should you buy|millionaire|no-brainer|"
                  r"undervalued|motley fool|zacks|simply wall st|investorplace|gurufocus|benzinga|24/7 wall st", re.I)
DOMAIN = re.compile(r'^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:/[A-Za-z0-9._/-]*)?$')
UNREACHABLE = re.compile(r"domains are not accessible to our user agent: \[([^\]]*)")
STALE_AFTER_DAYS = 2  # a brief this old with no new one fails the run
WRITE_MAX_TOKENS = 16000  # the bilingual reply is often about 8,000 tokens (Chinese is token-heavy)
SHORTER = ('\n\nYour previous reply was cut off because it was too long. This time use 3 events at most '
           'and keep every passage to one sentence.')

ADVICE_EN = re.compile(r"\b(?:buy|sell(?!-off)|recommend\w*|you should|you must|guarantee\w*|overweight|underweight|undervalued|overvalued|bargain|outperform\w*|underperform\w*|top picks?|will (?:rise|fall|drop|climb|rebound|recover|surge|soar|plunge))\b", re.I)
# Chinese names of the same banks and fund companies.
NAMES_ZH = re.compile(r"皇家銀行|道明|滿地可銀行|豐業銀行|帝國商業銀行|加拿大國家銀行|匯豐|宏利|永明|貝萊德|先鋒領航|富達|景順|萬信")
ADVICE_ZH = re.compile(r"買入|賣出|沽出|沽售|你應該|建議你|必定|保證|增持|減持|抄底|一定會|必然會|低估|高估|跑贏|跑輸|首選|必升|必跌|將會上升|將會下跌")
NUMBER = re.compile(r"\d+(?:\.\d+)?")
# Notes to itself that must never reach readers ("the research did not give a weekday").
BACKSTAGE = re.compile(r"\b(?:the|our|my) research\b|\bthese instructions\b|\bcould not (?:be )?confirm(?:ed)?\b|研究資料|未能確認|未有提供", re.I)
# Numbers that are part of names and terms (S&P 500, Nasdaq-100, S&P/TSX 60, Russell 2000, Nikkei 225,
# STOXX 600, DAX 40, G7, G20, 10-year yield, third quarter written Q3): allowed without a quote, and
# left out of the English/Chinese comparison, which covers the figures that matter (rates, percentages, decimals).
LABELS = {'1', '2', '3', '4', '5', '7', '10', '20', '30', '40', '50', '60', '100', '225', '300', '500', '600', '2000'}
FIGURE = re.compile(r"\d+\.\d+|\d+(?=\s*(?:%|percent|per cent|percentage point|個百分點|基點|basis point|bps))", re.I)
SECTIONS = {'longTerm': (2, 3), 'positives': (3, 4), 'risks': (2, 4), 'habits': (2, 3), 'watch': (2, 3)}
# Sectors use fixed keys (the 11 GICS sectors plus bonds) so both languages and the page name them the same way;
# src/meet/daily.js holds the display names. Tailwinds and headwinds get equal room.
SECTORS = ['energy', 'materials', 'industrials', 'consumer_discretionary', 'consumer_staples', 'health_care',
           'financials', 'information_technology', 'communication_services', 'utilities', 'real_estate', 'bonds']
SECTOR_LISTS = ('tailwinds', 'headwinds')


def local_today() -> str:
    return datetime.now(LOCAL).date().isoformat()


def today_year() -> str:
    return local_today()[:4]


RATE_MOVES = [  # each becomes one token such as "25bp", so "25 basis points" and 四分之一個百分點 count as the same figure
    (re.compile(r"(\d+)\s*(?:basis points?|bps?\b|個基點|基點|點子)", re.I), lambda m: f'{int(m.group(1))}bp'),
    (re.compile(r"(0\.25|0\.50?|0\.75)\s*(?:percentage points?|個百分點|厘)", re.I), lambda m: f'{round(float(m.group(1)) * 100)}bp'),
    (re.compile(r"\ba quarter(?:-| of a | )(?:percentage[- ])?point\b|四分之一個?百分點|四分之一厘", re.I), lambda m: '25bp'),
    (re.compile(r"\bhalf (?:of )?a (?:percentage[- ])?point\b|\ba half(?:-| )(?:percentage[- ])?point\b|半個百分點|半厘", re.I), lambda m: '50bp'),
]


def figures(text: str) -> list[str]:
    """The figures the two languages must share: decimals, percentages and rate moves."""
    text = re.sub(r'(?<=\d),(?=\d{3}(?!\d))', '', text)
    moves: list[str] = []
    for pattern, token in RATE_MOVES:
        text = pattern.sub(lambda m: moves.append(token(m)) or ' ', text)
    return moves + [n[:-2] if n.endswith('.0') else n for n in FIGURE.findall(text)]


def numbers(text: str) -> list[str]:
    """Figures in a text, with thousands separators removed and trailing .0 dropped."""
    text = re.sub(r'(?<=\d),(?=\d{3}(?!\d))', '', text)
    return [n[:-2] if n.endswith('.0') else n for n in NUMBER.findall(text)]


# ---- Claude API ------------------------------------------------------------------------

def call(auth, body: dict) -> dict:
    request = urllib.request.Request(API_URL, data=json.dumps(body).encode(), method='POST', headers={
        **auth.headers(), 'anthropic-version': '2023-06-01', 'content-type': 'application/json'})
    try:
        with urllib.request.urlopen(request, timeout=540) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        raise RuntimeError(f'Claude API returned HTTP {error.code}: {error.read().decode(errors="replace")[:1200]}') from None


class Meter:
    def __init__(self):
        self.input = self.output = self.searches = 0
        self.cost = 0.0

    def add(self, data: dict, model: str = MODEL):
        usage = data.get('usage', {})
        tokens_in = int(usage.get('input_tokens', 0)) + int(usage.get('cache_creation_input_tokens', 0)) + int(usage.get('cache_read_input_tokens', 0))
        tokens_out = int(usage.get('output_tokens', 0))
        searches = int((usage.get('server_tool_use') or {}).get('web_search_requests', 0))
        price = PRICES.get(model, PRICE_PER_MTOK)
        self.input, self.output, self.searches = self.input + tokens_in, self.output + tokens_out, self.searches + searches
        self.cost += tokens_in / 1e6 * price['input'] + tokens_out / 1e6 * price['output'] + searches * PRICE_PER_SEARCH

    @property
    def usd(self) -> float:
        return self.cost


RESEARCH = """You research market and economic news for the daily brief of TickerLantern, an education site a Canadian financial advisor uses with long-term investors: people investing for retirement, a home or their children's education over 5 years or more. Many of them read the brief's Traditional Chinese edition.

Today is {weekday}, {today} (Vancouver time). Find the 2 to 4 developments from {start} to {today} that matter most to these investors, most important first. {day_note}

What matters, roughly in this order:
1. Central bank decisions and what the bank said (Bank of Canada, U.S. Federal Reserve, European Central Bank, Bank of England, Bank of Japan, People's Bank of China).
2. Inflation, jobs, growth and housing data, above all from Statistics Canada and the United States.
3. Large moves in the main markets (S&P/TSX Composite, S&P 500, Nasdaq, Hang Seng, government bond yields, the Canadian dollar, oil, gold) and the reasons the sources give.
4. Government policy that changes the picture: trade and tariffs, budgets, taxes, and the rules for registered accounts (TFSA, RRSP, FHSA, RESP).
5. Other global events that moved markets.
Leave out single-company news unless it moved a whole market, and leave out forecasts, opinion pieces and stock tips.

{feeds_note}Search results are limited to established news outlets, official sites and finance portals. On a portal such as Yahoo Finance, use only wire-service articles (The Canadian Press, Reuters, AP, Bloomberg) and market data, never opinion, stock tips or promotional articles. For every figure prefer the official source (the central bank or statistics agency itself), then The Canadian Press and the other established newsrooms. If sources disagree on a figure, report the official one.

For each development give: what happened and on which day; the key figures, each quoted with its citation; why it matters to long-term investors, as the sources explain it; and the sectors it most affects and why (energy, materials, industrials, consumer discretionary, consumer staples, health care, financials, information technology, communication services, utilities, real estate, bonds).
Finally, use one search for the calendar of the next two weeks (Statistics Canada and major U.S. data releases, central bank decisions) and list the scheduled events with the day of each, citing where you found them.
{previous}"""

FEEDS_NOTE = ("This message also carries items published in the window by the Bank of Canada, the Federal Reserve, "
              "Statistics Canada and the European Central Bank (from their own feeds), CBC Business headlines, and closing "
              "market data. Start from them: they are the official word on decisions and data. Cite them like search results, "
              "and use web search for the reasons and reactions they leave out, for anything they miss, and for the calendar.\n\n")

DAY_NOTES = {
    0: 'It is Monday: include how markets closed on Friday and anything that happened over the weekend.',
    5: 'It is Saturday and markets are closed: cover the most important developments of the week that the previous brief did not, and how the main markets ended the week.',
    6: "It is Sunday and markets are closed: cover anything important from the weekend, otherwise the week's main themes that the previous brief did not cover, and look carefully at what is scheduled for the week ahead.",
}
WEEKDAY_NOTE = 'Focus on the latest trading day and anything since.'

# Words the checks reject, listed in the writing prompt so drafts avoid them the first time
# (tests/test_daily_brief.py keeps these lists in step with ADVICE_EN and ADVICE_ZH).
ADVICE_EN_WORDS = ['buy', 'sell', 'recommend', 'you should', 'you must', 'guarantee', 'overweight', 'underweight', 'undervalued',
                   'overvalued', 'bargain', 'outperform', 'underperform', 'top pick', 'will rise', 'will fall', 'will drop',
                   'will climb', 'will rebound', 'will recover', 'will surge', 'will soar', 'will plunge']
ADVICE_ZH_WORDS = ADVICE_ZH.pattern.split('|')

WRITE = (
    "You write the daily brief for TickerLantern, an education site a Canadian financial advisor opens with long-term investors: "
    "clients and families in Canada investing for 5 years or more, many of whom are not finance experts and many of whom read the "
    "Traditional Chinese edition. Use only the research notes and quoted sources supplied.\n\n"
    "<goal>\nIn about two minutes a reader should understand what happened, what it could mean in the months ahead, how a long-term "
    "investor might look at it, and why a diversified long-term plan still makes sense, with the risks shown as honestly as the "
    "reasons for confidence.\n</goal>\n\n"
    "<figures>\nA program checks every figure and rejects the whole draft if one fails, so follow these exactly:\n"
    "- Every number must appear in one of the quoted source passages, written the same way. Never calculate, round or convert a figure.\n"
    "- Every percentage, rate and decimal figure must appear the same number of times in the English and in the Chinese, in Arabic "
    "digits in both. Check this before you reply.\n"
    "- When the English has a figure in digits, the Chinese has the same digits: 25 basis points is 25個基點, 2.75% is 2.75%.\n"
    "- If a source gives a change only in words, such as \"a quarter of a percentage point\", write it in words in both languages; "
    "never turn words into digits or digits into words.\n"
    "- Prefer percentage changes to index points, give an index level at most once, and leave out large money amounts (millions, "
    "billions). Use two figures or fewer in a sentence.\n"
    "- Write money as US$77.20 in English and 77.20美元 in Chinese (C$ and 加元 for Canadian dollars).\n"
    "- For market moves use the market data sources (closing levels and changes computed from exchange and central bank "
    "data), and for long-term readers prefer the change over the week or the year to the daily move.\n"
    "- Do not write calendar dates (the page shows the date); weekday names are fine. Write small counts in words (three events, 三件大事).\n"
    "</figures>\n\n"
    "<rules>\n"
    "- Education, not advice: describe and explain. Never tell the reader to buy, sell or hold anything, never predict prices, and "
    "never call anything cheap or expensive. The program rejects these words. English: " + ', '.join(ADVICE_EN_WORDS) + ". Chinese: "
    + '、'.join(ADVICE_ZH_WORDS) + ". \"selling\", \"buyers\" and \"sell-off\" are fine. Write \"stay invested\" or \"long-term "
    "holding\" (繼續投資、長線持有), never \"buy and hold\".\n"
    "- Never name a bank, fund, ETF or fund company in either language, even when the news is about one: write \"a large Canadian "
    "bank\" (一家加拿大大型銀行). Countries, central banks, indices, governments and non-financial companies are fine.\n"
    "- Balance: the risks must be as concrete and prominent as the positives, with at least as many risks as positives minus one.\n"
    "- An outlook is never a prediction: write it as conditions and possibilities (\"if inflation keeps easing, ...; if it does not, ...\").\n"
    "- Write for readers only: never mention the research, the sources' gaps, these instructions or what you could not confirm. "
    "Leave out anything you cannot state plainly.\n"
    "</rules>\n\n"
    "<sections>\nEach section has its own job; do not repeat a point from one section in another.\n"
    "- headline: the one takeaway that matters most to long-term investors, in one sentence, not a list of every story (English up "
    "to 110 characters, Chinese up to 45).\n"
    "- intro: 1 to 2 sentences that connect the stories.\n"
    "- events: 2 to 4, most important first, one development each; a central bank decision is its own event, not a clause in a "
    "market story. \"title\": a short title. \"happened\": what happened, 1 to 2 sentences. \"outlook\": what it could mean for "
    "markets in the weeks and months ahead, 1 to 2 sentences. \"meaning\": how a long-term investor might look at this particular "
    "event, 1 to 2 sentences; when it helps, say how the news touches common situations, such as people saving "
    "regularly, retirees drawing income from their investments, or households with a variable-rate mortgage, without "
    "telling anyone what to do. \"sources\": the ids of the sources it relies on (at least one).\n"
    "- tailwinds and headwinds: the sectors this news tends to help or pressure, each with the mechanism in one sentence (for "
    "example, higher rates tend to weigh on utilities and real estate, which borrow heavily). Use only the schema's sector keys, "
    "never the same sector in both lists, 1 to 4 in each and about the same number in each. They describe how this kind of news "
    "usually works, not a forecast.\n"
    "- watch: 2 to 3 scheduled events or data releases in the next week or two from the research, each with its weekday (or \"next week\" when the day is not given) and why it matters.\n"
    "- longTerm: 2 to 3 points on what this news means for a long-term plan overall.\n"
    "- positives: 3 to 4 durable reasons long-term investors stay invested, tied to this week's news where the sources allow, and "
    "otherwise well-established principles stated without figures.\n"
    "- risks: 2 to 4 concrete things from the research that could go wrong.\n"
    "- habits: 2 to 3 things many long-term investors do in general, chosen to fit this week's news (for example rebalancing to a "
    "target mix after a big move in one sector, keeping up regular contributions, keeping emergency cash separate, or reviewing a "
    "plan with an advisor when their life changes rather than when headlines change). Describe what many investors do; never tell "
    "the reader what to do.\n"
    "Keep every passage to one or two short sentences: English under 400 characters, Chinese under 190.\n</sections>\n\n"
    "<language>\nEnglish: plain and calm, for Canadian readers; explain in a few words any term a client may not know.\n"
    "Chinese: Traditional characters, standard written Chinese for Hong Kong readers (not Mandarin wording and not spoken "
    "Cantonese), saying the same thing as the English with the same figures. Use Hong Kong financial terms: 聯儲局, 加拿大央行, "
    "歐洲央行, 英倫銀行, 日本央行, 加息, 減息, 息口, 通脹, 債息, 多倫多綜合指數, 標普500指數, 納斯達克指數, 恒生指數, 美元, 加元, "
    "百分點, 基點.\n</language>\n\n"
    "Reply with the JSON object the schema describes, with \"en\" and \"zh\" holding the same number of events and points and the "
    "same source ids."
)


def plan(previous: dict, today: str) -> tuple[str, list[str]]:
    """The research window's first day and the stories to skip.

    Normally the window runs from the previous brief (at least 2 days, at most 7), so a gap of
    several days is covered, and the previous brief's stories are skipped. A second run on the
    same day rewrites that day's brief: it reuses the window and skip list of the first run.
    """
    day = date.fromisoformat(today)
    try:
        previous_day = date.fromisoformat(previous.get('asOf', ''))
    except ValueError:
        previous_day = None
    if previous_day and previous_day >= day:
        research = previous.get('research') or {}
        return research.get('from') or (day - timedelta(days=7)).isoformat(), list(research.get('covered') or [])
    gap = (day - previous_day).days if previous_day else 2
    covered = [e['title'] for e in previous.get('en', {}).get('events', []) if isinstance(e, dict) and e.get('title')]
    return (day - timedelta(days=min(max(gap, 2), 7))).isoformat(), covered


def search_domains(env=None) -> list[str]:
    """ALLOWED_DOMAINS plus any sites a manual test run adds (BRIEF_EXTRA_DOMAINS, comma-separated)."""
    env = os.environ if env is None else env
    extra = [d.strip().lower() for d in re.split(r'[,\s]+', env.get('BRIEF_EXTRA_DOMAINS', '')) if d.strip()]
    return list(dict.fromkeys(ALLOWED_DOMAINS + [d for d in extra if DOMAIN.match(d)]))


def searching(auth, body: dict) -> dict:
    """call() for the research step. If the API refuses some allowed domains (their sites block its crawler),
    drops them for the rest of the run, says so in a warning, and asks again once."""
    try:
        return call(auth, body)
    except RuntimeError as error:
        found = UNREACHABLE.search(str(error))
        gone = set(re.findall(r"'([^']+)'", found.group(1))) if found else set()
        tool = body['tools'][0]
        if not gone or not gone & set(tool['allowed_domains']):
            raise
        tool['allowed_domains'] = [d for d in tool['allowed_domains'] if d not in gone]
        warn(f'Web search cannot reach {", ".join(sorted(gone))}; left out (remove from ALLOWED_DOMAINS).')
        return call(auth, body)


def research(auth, today: str, meter: Meter, covered: list[str], start: str | None = None,
             model: str = RESEARCH_MODEL, documents: list[dict] | None = None,
             published: dict | None = None) -> tuple[str, list[dict]]:
    day = date.fromisoformat(today)
    start = start or (day - timedelta(days=2)).isoformat()
    previous = ('The previous brief already covered: ' + '; '.join(covered) + '. Repeat one of these only if there is a material new development, and say what is new.') if covered else ''
    prompt = RESEARCH.format(weekday=day.strftime('%A'), today=today, start=start, previous=previous,
                             day_note=DAY_NOTES.get(day.weekday(), WEEKDAY_NOTE), feeds_note=FEEDS_NOTE if documents else '')
    messages = [{'role': 'user', 'content': list(documents) + [{'type': 'text', 'text': prompt}] if documents else prompt}]
    published = published or {}
    tools = [{'type': 'web_search_20250305', 'name': 'web_search', 'max_uses': MAX_SEARCHES, 'allowed_domains': search_domains(),
              'user_location': {'type': 'approximate', 'city': 'Vancouver', 'region': 'British Columbia', 'country': 'CA', 'timezone': 'America/Vancouver'}}]
    content: list[dict] = []
    stops: list[str] = []
    for _ in range(4):  # long searches may pause the turn; continue it
        data = searching(auth, {'model': model, 'max_tokens': RESEARCH_MAX_TOKENS, 'messages': messages, 'tools': tools})
        meter.add(data, model)
        stops.append(str(data.get('stop_reason')))
        content += data.get('content', [])
        if data.get('stop_reason') != 'pause_turn':
            break
        messages = messages[:1] + [{'role': 'assistant', 'content': content}]
    notes, sources, by_url = [], [], {}

    def source(url: str, title: str, age: str | None = None) -> dict:
        if title and NAMES.search(title):  # the page lists source titles and never names a bank or fund company
            title = ''
        if url not in by_url:
            by_url[url] = {'id': len(sources) + 1, 'url': url, 'title': title or urlparse(url).hostname, 'pageAge': age, 'quotes': []}
            sources.append(by_url[url])
        elif age and not by_url[url].get('pageAge'):
            by_url[url]['pageAge'] = age
        return by_url[url]

    for block in content:
        if block.get('type') == 'web_search_tool_result' and isinstance(block.get('content'), list):
            for r in block['content']:
                if r.get('type') == 'web_search_result' and r.get('url', '').startswith('https://') and not TIPS.search(r.get('title') or ''):
                    source(r['url'], r.get('title', ''), r.get('page_age'))
        elif block.get('type') == 'text':
            marks = []
            for c in block.get('citations') or []:
                url = c.get('url') or c.get('source') or ''  # web results carry "url", supplied feed items "source"
                if url.startswith('https://') and not TIPS.search(c.get('title') or ''):
                    s = source(url, c.get('title', ''), published.get(url))
                    if c.get('cited_text') and c['cited_text'] not in s['quotes']:
                        s['quotes'].append(c['cited_text'])
                    marks.append(str(s['id']))
            notes.append(block.get('text', '') + (f" [sources {', '.join(sorted(set(marks), key=int))}]" if marks else ''))
    if not any(s['quotes'] for s in sources):
        kinds = Counter(b.get('type') for b in content)
        errors = sorted({str(b['content'].get('error_code')) for b in content
                         if b.get('type') == 'web_search_tool_result' and isinstance(b.get('content'), dict)})
        cites = sum(len(b.get('citations') or []) for b in content if b.get('type') == 'text')
        print(f'Research with {model}: stop {"/".join(stops)}; blocks {dict(kinds)}; citations {cites}; search errors {errors or "none"}; '
              f'text starts: {"".join(notes)[:160]!r}')
    return ''.join(notes).strip(), sources


# ---- Checks ----------------------------------------------------------------------------

def passages(part: dict) -> list[str]:
    bits = [part.get('headline', ''), part.get('intro', '')]
    for e in part.get('events', []):
        if isinstance(e, dict):
            bits += [e.get('title', ''), e.get('happened', ''), e.get('outlook', ''), e.get('meaning', '')]
    for key in SECTOR_LISTS:
        bits += [x.get('why', '') for x in part.get(key, []) if isinstance(x, dict)] if isinstance(part.get(key), list) else []
    for key in SECTIONS:
        bits += part.get(key, []) if isinstance(part.get(key), list) else []
    return [b for b in bits if isinstance(b, str)]


def text_of(part: dict) -> str:
    return ' '.join(passages(part))


def check(reply: dict, sources: list[dict]) -> list[str]:
    problems: list[str] = []
    ids = {s['id'] for s in sources}
    for lang in ('en', 'zh'):
        part = reply.get(lang)
        if not isinstance(part, dict):
            return [f'"{lang}" must be an object']
        for key in ('headline', 'intro'):
            if not isinstance(part.get(key), str) or not part[key].strip():
                problems.append(f'"{lang}.{key}" must be a non-empty string')
        events = part.get('events')
        if not isinstance(events, list) or not 2 <= len(events) <= 4:
            problems.append(f'"{lang}.events" must hold 2 to 4 events')
            events = []
        for i, e in enumerate(events, 1):
            if not isinstance(e, dict) or not all(isinstance(e.get(k), str) and e[k].strip() for k in ('title', 'happened', 'outlook', 'meaning')):
                problems.append(f'{lang} event {i} needs "title", "happened", "outlook" and "meaning"')
            elif not isinstance(e.get('sources'), list) or not e['sources'] or not all(isinstance(x, int) and x in ids for x in e['sources']):
                problems.append(f'{lang} event {i} must cite at least one of the supplied source ids')
        for key, (low, high) in SECTIONS.items():
            items = part.get(key)
            if not isinstance(items, list) or not low <= len(items) <= high or not all(isinstance(x, str) and x.strip() for x in items):
                problems.append(f'"{lang}.{key}" must hold {low} to {high} non-empty points')
        for key in SECTOR_LISTS:
            items = part.get(key)
            if not isinstance(items, list) or not 1 <= len(items) <= 4 or not all(isinstance(x, dict) and x.get('sector') in SECTORS and isinstance(x.get('why'), str) and x['why'].strip() for x in items):
                problems.append(f'"{lang}.{key}" must hold 1 to 4 entries, each an allowed "sector" key with a "why"')
            elif len({x['sector'] for x in items}) != len(items):
                problems.append(f'"{lang}.{key}" lists a sector twice')
        long_limit = 420 if lang == 'en' else 200
        if any(len(x) > long_limit for x in passages(part)) or len(str(part.get('headline', ''))) > (130 if lang == 'en' else 55):
            problems.append(f'{lang} has a headline or passage that is too long')
        if found := NAMES.search(text_of(part)) or (lang == 'zh' and NAMES_ZH.search(text_of(part))):
            problems.append(f'{lang} names "{found.group(0)}"; never name a fund, bank or fund company')
    if problems:
        return problems
    en, zh = reply['en'], reply['zh']
    if len(en['events']) != len(zh['events']) or any(len(en[k]) != len(zh[k]) for k in SECTIONS):
        problems.append('English and Chinese must have the same number of events and points in each section')
    elif any(sorted(a['sources']) != sorted(b['sources']) for a, b in zip(en['events'], zh['events'])):
        problems.append('each Chinese event must cite the same source ids as its English event')
    if len(en['risks']) < len(en['positives']) - 1:
        problems.append('give the risks about as much room as the positives')
    for key in SECTOR_LISTS:
        if sorted(x['sector'] for x in en[key]) != sorted(x['sector'] for x in zh[key]):
            problems.append(f'English and Chinese "{key}" must list the same sectors')
    if {x['sector'] for x in en['tailwinds']} & {x['sector'] for x in en['headwinds']}:
        problems.append('a sector cannot be in both tailwinds and headwinds')
    if abs(len(en['tailwinds']) - len(en['headwinds'])) > 1:
        problems.append('give tailwinds and headwinds about the same number of entries')
    if found := ADVICE_EN.search(text_of(en)):
        problems.append(f'English uses "{found.group(0)}"; describe and explain, never advise or predict')
    if found := ADVICE_ZH.search(text_of(zh)):
        problems.append(f'Chinese uses "{found.group(0)}"; describe and explain, never advise or predict')
    for lang in ('en', 'zh'):
        if found := BACKSTAGE.search(text_of(reply[lang])):
            problems.append(f'{lang} says "{found.group(0)}"; write for readers only and never mention the research or what could not be confirmed')
    if found := SIMPLIFIED.search(text_of(zh)):
        problems.append(f'Chinese contains the Simplified character "{found.group(0)}"; write Traditional Chinese for Hong Kong readers')
    quoted = set(LABELS) | {str(int(today_year()) + k) for k in (-1, 0, 1)}
    for s in sources:
        for q in s['quotes'] + [s['title']]:
            quoted |= set(numbers(q))
    for lang in ('en', 'zh'):
        text = re.sub(r'\d{1,2}\s*月份?', '月', text_of(reply[lang])) if lang == 'zh' else text_of(reply[lang])  # 11月 is a month name, not a figure
        stray = sorted(set(numbers(text)) - quoted, key=lambda n: float(n))
        if stray:
            problems.append(f'{lang} quotes figures that are not in any quoted source passage: {", ".join(stray)}')
    en_figures, zh_figures = Counter(figures(text_of(en))), Counter(figures(text_of(zh)))
    if en_figures != zh_figures:
        differ = sorted((n for n in set(en_figures) | set(zh_figures) if en_figures[n] != zh_figures[n]), key=lambda n: (n.endswith('bp'), float(n.rstrip('bp'))))
        detail = '; '.join(f'{n}: {en_figures[n]} in English, {zh_figures[n]} in Chinese' for n in differ)
        problems.append('English and Chinese must quote the same rates, percentages and decimal figures, each the same number of times '
                        f'(differs: {detail}). Write each the same way in both languages: the same digits where a quoted source has '
                        'them, otherwise words in both (a quarter of a percentage point, 四分之一個百分點)')
    return problems


EVENT = {'type': 'object', 'additionalProperties': False, 'required': ['title', 'happened', 'outlook', 'meaning', 'sources'], 'properties': {
    'title': {'type': 'string'}, 'happened': {'type': 'string'}, 'outlook': {'type': 'string'}, 'meaning': {'type': 'string'},
    'sources': {'type': 'array', 'items': {'type': 'integer'}}}}
SECTOR_ITEM = {'type': 'object', 'additionalProperties': False, 'required': ['sector', 'why'], 'properties': {
    'sector': {'type': 'string', 'enum': SECTORS}, 'why': {'type': 'string'}}}
PART = {'type': 'object', 'additionalProperties': False, 'required': ['headline', 'intro', 'events', *SECTOR_LISTS, *SECTIONS], 'properties': {
    'headline': {'type': 'string'}, 'intro': {'type': 'string'}, 'events': {'type': 'array', 'items': EVENT},
    **{k: {'type': 'array', 'items': SECTOR_ITEM} for k in SECTOR_LISTS},
    **{k: {'type': 'array', 'items': {'type': 'string'}} for k in SECTIONS}}}
SCHEMA = {'type': 'object', 'additionalProperties': False, 'required': ['en', 'zh'], 'properties': {'en': PART, 'zh': PART}}


def write(auth, messages: list[dict], meter: Meter) -> tuple[str, dict]:
    """One call with a JSON schema (structured outputs), so the reply always parses."""
    data = call(auth, {'model': MODEL, 'max_tokens': WRITE_MAX_TOKENS, 'system': WRITE, 'messages': messages,
                          'output_config': {'format': {'type': 'json_schema', 'schema': SCHEMA}}})
    meter.add(data)
    text = ''.join(b.get('text', '') for b in data.get('content', []) if b.get('type') == 'text')
    if data.get('stop_reason') == 'max_tokens':
        raise ValueError('the reply was cut off at the token limit; keep every passage short')
    try:
        return text, json.loads(text)
    except json.JSONDecodeError as error:
        raise ValueError(f'reply was not valid JSON ({error})') from None


def parse(text: str) -> dict:
    start, end = text.find('{'), text.rfind('}')
    if start < 0 or end <= start:
        raise ValueError('no JSON object in the reply')
    return json.loads(text[start:end + 1])


def clean(part: dict) -> dict:
    out = {k: part[k].strip() for k in ('headline', 'intro')}
    out['events'] = [{'title': e['title'].strip(), 'happened': e['happened'].strip(), 'outlook': e['outlook'].strip(), 'meaning': e['meaning'].strip(), 'sources': sorted(set(e['sources']))} for e in part['events']]
    for key in SECTOR_LISTS:
        out[key] = [{'sector': x['sector'], 'why': x['why'].strip()} for x in part[key]]
    for key in SECTIONS:
        out[key] = [x.strip() for x in part[key]]
    return out


def warn(message: str) -> None:
    print(f'::warning title=Daily brief::{message}')


def kept(previous: dict, today: str) -> int:
    """Exit code when no new brief was written: 1 once the brief on the site is STALE_AFTER_DAYS old."""
    try:
        days = (date.fromisoformat(today) - date.fromisoformat(previous.get('asOf', ''))).days
    except ValueError:
        return 0
    if days < STALE_AFTER_DAYS:
        return 0
    print(f"::error title=Daily brief::The brief on the site is from {previous['asOf']}, {days} days ago, and no new one could be written.")
    return 1


def gather(start: str, today: str) -> tuple[list[dict], dict, list[dict]]:
    """Feed items and market data for this run (each feed fails on its own), with a log line."""
    documents, log, published = feeds.feed_documents(start, today)
    market, market_log = feeds.market_sources(today)
    print('Feeds: ' + '; '.join(log + market_log))
    return feeds.market_documents(market) + documents, published, market


def add_market(sources: list[dict], market: list[dict]) -> None:
    """Every market line becomes a quote the writer can use, whether or not research cited it."""
    for m in market:
        found = next((s for s in sources if s['url'] == m['url']), None)
        if found:
            found['quotes'] += [q for q in m['quotes'] if q not in found['quotes']]
            found['title'] = m['title']
        else:
            sources.append({'id': max((s['id'] for s in sources), default=0) + 1, 'url': m['url'], 'title': m['title'],
                            'pageAge': m.get('pageAge'), 'quotes': list(m['quotes'])})


def show(doc: dict) -> None:
    """A test brief, readable in the Actions log."""
    for lang in ('en', 'zh'):
        part = doc[lang]
        print(f'--- {lang}: {part["headline"]}\n{part["intro"]}')
        for e in part['events']:
            print(f'* {e["title"]} {e["sources"]}\n  {e["happened"]}\n  {e["outlook"]}\n  {e["meaning"]}')
        for key in (*SECTOR_LISTS, *SECTIONS):
            items = [f'{x["sector"]}: {x["why"]}' if isinstance(x, dict) else x for x in part[key]]
            print(f'{key}: ' + ' | '.join(items))
    for src in doc['sources']:
        print(f'[{src["id"]}] {urlparse(src["url"]).hostname} | {src["title"]} | {src["url"]}')


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--dry-run', action='store_true', help='print the brief and its sources; leave data/daily-brief.json alone')
    parser.add_argument('--feeds-only', action='store_true', help='print what the feeds return for this run; no Claude calls')
    args = parser.parse_args()
    meter, today = Meter(), local_today()
    previous = json.loads(OUT.read_text()) if OUT.exists() else {}
    if args.feeds_only:
        start, _ = plan(previous, today)
        documents, _, market = gather(start, today)
        for d in documents:
            print(f'- {d["title"]} | {d["source"]}\n  ' + ' / '.join(c['text'] for c in d['content'])[:300])
        return 0
    try:
        auth = credentials()
    except AuthError as error:
        warn(f'{error} The previous brief is kept.')
        return kept(previous, today)
    start, covered = plan(previous, today)
    try:
        documents, published, market = gather(start, today)
        for model in RESEARCH_MODELS:
            notes, sources = research(auth, today, meter, covered, start, model, documents=documents, published=published)
            if notes and any(s['quotes'] for s in sources):
                break
            if model != RESEARCH_MODELS[-1]:
                warn(f'Research with {model} returned no cited passages; trying {RESEARCH_MODELS[-1]}.')
        if not notes or not any(s['quotes'] for s in sources):
            warn('Research returned no cited passages; the previous brief is kept.')
            return kept(previous, today)
        add_market(sources, market)
        listing = [{'id': s['id'], 'title': s['title'], 'site': urlparse(s['url']).hostname, 'published': s.get('pageAge'), 'quoted_passages': s['quotes']} for s in sources if s['quotes']]
        cited = {s['id'] for s in sources if s['quotes']}
        usable = [s for s in sources if s['id'] in cited]
        messages = [{'role': 'user', 'content': f'Date: {today}.\n\nResearch notes:\n{notes}\n\nSources (cite by id):\n' + json.dumps(listing, ensure_ascii=False, indent=1)}]
        reply, problems = None, ['no reply']
        for attempt in (1, 2):
            text = ''
            try:
                text, reply = write(auth, messages, meter)
                problems = check(reply, usable)
            except ValueError as error:
                problems = [str(error)]
            if not problems:
                break
            print(f'Attempt {attempt} rejected: ' + '; '.join(problems))
            fix = 'Please fix these problems and reply with the corrected JSON:\n- ' + '\n- '.join(problems)
            messages += ([{'role': 'assistant', 'content': text}] if text else []) + [{'role': 'user', 'content': fix}]
            if not text:  # nothing to correct (cut off or unreadable): ask again from the same research, shorter
                messages = [{'role': 'user', 'content': messages[0]['content'] + (SHORTER if 'cut off' in problems[0] else '')}]
    except RuntimeError as error:
        warn(f'{str(error).rstrip(".")}. The previous brief is kept.')
        return kept(previous, today)
    if problems:
        warn('Brief failed its checks twice (' + '; '.join(problems)[:300] + f'). The previous brief is kept. Cost about US${meter.usd:.2f}.')
        return kept(previous, today)
    used = sorted({i for e in reply['en']['events'] for i in e['sources']})
    keep = {s['id']: s for s in usable}
    doc = {
        'schemaVersion': 1,
        'generatedAt': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'asOf': today,
        'model': MODEL,
        'researchModel': model,
        'en': clean(reply['en']), 'zh': clean(reply['zh']),
        'sources': [{'id': i, 'title': keep[i]['title'], 'url': keep[i]['url'], 'published': keep[i].get('pageAge')} for i in used],
        'usage': {'inputTokens': meter.input, 'outputTokens': meter.output, 'searches': meter.searches, 'estimatedUsd': round(meter.usd, 3)},
        'research': {'from': start, 'covered': covered},
    }
    if args.dry_run:
        show(doc)
        print(f'Dry run, the live brief was not changed: {doc["en"]["headline"]} ({meter.searches} searches, about US${meter.usd:.2f})')
        return 0
    OUT.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + '\n')
    print(f'Wrote {OUT.relative_to(ROOT)}: {doc["en"]["headline"]} ({meter.searches} searches, about US${meter.usd:.2f})')
    return 0


if __name__ == '__main__':
    sys.exit(main())
