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
import re
import sys
import urllib.error
import urllib.request
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse

sys.path.insert(0, str(Path(__file__).resolve().parent))
from market_commentary import NAMES, SIMPLIFIED  # noqa: E402  (same rules as the Markets note)
from claude_auth import AuthError, credentials  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'data/daily-brief.json'
MODEL = 'claude-opus-5-5'
PRICE_PER_MTOK = {'input': 4.0, 'output': 20.0}  # USD, Claude API pricing page, read 5 Dec 2026
PRICE_PER_SEARCH = 0.01                         # USD 10 per 1,000 searches
API_URL = 'https://api.anthropic.com/v1/messages'
MAX_SEARCHES = 5
STALE_AFTER_DAYS = 2  # a brief this old with no new one fails the run

ADVICE_EN = re.compile(r"\b(?:buy|sell(?!-off)|recommend\w*|you should|you must|guarantee\w*|overweight|underweight|undervalued|overvalued|bargain|outperform\w*|underperform\w*|top picks?|will (?:rise|fall|drop|climb|rebound|recover|surge|soar|plunge))\b", re.I)
# Chinese names of the same banks and fund companies.
NAMES_ZH = re.compile(r"皇家銀行|道明|滿地可銀行|豐業銀行|帝國商業銀行|加拿大國家銀行|匯豐|宏利|永明|貝萊德|先鋒領航|富達|景順|萬信")
ADVICE_ZH = re.compile(r"買入|賣出|沽出|沽售|你應該|建議你|必定|保證|增持|減持|抄底|一定會|必然會|低估|高估|跑贏|跑輸|首選|必升|必跌|將會上升|將會下跌")
NUMBER = re.compile(r"\d+(?:\.\d+)?")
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


def today_year() -> str:
    return datetime.now(timezone.utc).strftime('%Y')


def figures(text: str) -> list[str]:
    """The figures the two languages must share: decimals and percentages."""
    text = re.sub(r'(?<=\d),(?=\d{3}(?!\d))', '', text)
    return [n[:-2] if n.endswith('.0') else n for n in FIGURE.findall(text)]


def numbers(text: str) -> list[str]:
    """Figures in a text, with thousands separators removed and trailing .0 dropped."""
    text = re.sub(r'(?<=\d),(?=\d{3}(?!\d))', '', text)
    return [n[:-2] if n.endswith('.0') else n for n in NUMBER.findall(text)]


# ---- Claude API ------------------------------------------------------------------------

def call(auth, body: dict) -> dict:
    request = urllib.request.Request(API_URL, data=json.dumps(body).encode(), method='POST', headers={
        **auth.headers(), 'anthropic-version': '2023-06-01', 'content-type': 'application/json'})
    try:
        with urllib.request.urlopen(request, timeout=300) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        raise RuntimeError(f'Claude API returned HTTP {error.code}: {error.read().decode(errors="replace")[:400]}') from None


class Meter:
    def __init__(self):
        self.input = self.output = self.searches = 0

    def add(self, data: dict):
        usage = data.get('usage', {})
        self.input += int(usage.get('input_tokens', 0)) + int(usage.get('cache_creation_input_tokens', 0)) + int(usage.get('cache_read_input_tokens', 0))
        self.output += int(usage.get('output_tokens', 0))
        self.searches += int((usage.get('server_tool_use') or {}).get('web_search_requests', 0))

    @property
    def usd(self) -> float:
        return self.input / 1e6 * PRICE_PER_MTOK['input'] + self.output / 1e6 * PRICE_PER_MTOK['output'] + self.searches * PRICE_PER_SEARCH


RESEARCH = """You research the latest market and economic news for TickerLantern, an education site a Canadian financial advisor uses with long-term investors (people investing for retirement, a home or their children's education over 5 years or more).
Today is {today}. Search the web and find the 2 to 4 developments from {start} to {today} that matter most to such investors: central bank decisions, inflation, jobs and growth data, large market moves, major policy or tax changes in Canada, and global events that moved markets. Cover Canada and the world.
Prefer primary and established sources (central banks, Statistics Canada, government sites, Reuters, AP, The Canadian Press, The Globe and Mail, CBC, BNN Bloomberg, Financial Times, Wall Street Journal, CNBC). Ignore opinion pieces, forecasts and stock tips.
For each event, report what happened, when, and the key figures, citing the source for every figure. Note which sectors (energy, materials, industrials, consumer discretionary, consumer staples, health care, financials, technology, communication services, utilities, real estate, and bonds) it most affects and why, as reported by the sources. Also list scheduled events in the next two weeks that the sources mention (central bank decisions, major data releases).
{previous}"""

WRITE = """You write the daily brief for TickerLantern, an education site a Canadian financial advisor opens with long-term investors. Use only the research and quoted sources supplied.

Rules:
- Every figure you write must appear in one of the quoted source passages, written the same way. Never compute new figures. Leave out large money amounts (millions, billions, trillions); rates, percentages and directions are what readers need. Use Arabic digits for those figures in both languages, and write small counts in words (three events, 三件大事). Do not write calendar dates (the page shows the date); weekday names are fine.
- Education, not advice: never tell the reader to buy, sell or hold anything, never predict prices, never call anything cheap, undervalued or overvalued. "habits" describe what many long-term investors do in general (for example rebalancing back to a target mix, continuing regular contributions, keeping emergency cash separate, reviewing their plan with an advisor when their life changes, not when headlines change).
- Never name a fund, ETF, bank or fund company. Countries, central banks, indices, governments and non-financial companies are fine.
- Balance: "risks" must be as concrete and prominent as "positives". "positives" are durable reasons long-term investors stay invested, tied to this week's news where the sources allow, and otherwise well-established principles stated without figures.
- Plain, calm language a client understands. English for Canadian readers. Chinese in Traditional characters, standard written Chinese for Hong Kong readers (not Mandarin wording), saying the same thing with the same figures.
- Each event cites the ids of the sources it relies on (at least one).
- For each event: "happened" is what happened; "outlook" is what it could mean for markets in the weeks and months ahead, written as conditions and possibilities ("if inflation keeps easing, ..."), never as a prediction; "meaning" is how a long-term investor might look at it.
- "tailwinds" and "headwinds": the sectors this news tends to help or pressure, each with the mechanism in one sentence (for example, higher rates tend to weigh on utilities and real estate, which borrow heavily, while lifting banks' lending margins). Use only the sector keys the schema allows, never the same sector in both lists, and give both lists about the same number of entries. These describe how this kind of news usually works, not a forecast.
- "watch": scheduled events or data in the next week or two from the research, and why each matters. Weekday names are fine; no dates.

Reply with the JSON object the schema describes, with "en" and "zh" holding the same number of events and points and the same source ids.
Sizes: headline one sentence (English up to 110 characters, Chinese up to 45); intro 1 to 2 sentences; 2 to 4 events, "happened", "outlook" and "meaning" 1 to 2 sentences each; tailwinds 1 to 4 and headwinds 1 to 4; watch 2 to 3; longTerm 2 to 3 points (what the news means for long-term investors overall); positives 3 to 4; risks 2 to 4; habits 2 to 3; each point one or two short sentences."""


def research(auth, today: str, meter: Meter, covered: list[str]) -> tuple[str, list[dict]]:
    start = (datetime.fromisoformat(today) - timedelta(days=2)).date().isoformat()
    previous = ('The previous brief already covered: ' + '; '.join(covered) + '. Repeat one of these only if there is a material new development, and say what is new.') if covered else ''
    messages = [{'role': 'user', 'content': RESEARCH.format(today=today, start=start, previous=previous)}]
    tools = [{'type': 'web_search_20250305', 'name': 'web_search', 'max_uses': MAX_SEARCHES,
              'user_location': {'type': 'approximate', 'city': 'Vancouver', 'region': 'British Columbia', 'country': 'CA', 'timezone': 'America/Vancouver'}}]
    content: list[dict] = []
    for _ in range(4):  # long searches may pause the turn; continue it
        data = call(auth, {'model': MODEL, 'max_tokens': 4000, 'messages': messages, 'tools': tools})
        meter.add(data)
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
                if r.get('type') == 'web_search_result' and r.get('url', '').startswith('https://'):
                    source(r['url'], r.get('title', ''), r.get('page_age'))
        elif block.get('type') == 'text':
            marks = []
            for c in block.get('citations') or []:
                if c.get('url', '').startswith('https://'):
                    s = source(c['url'], c.get('title', ''))
                    if c.get('cited_text') and c['cited_text'] not in s['quotes']:
                        s['quotes'].append(c['cited_text'])
                    marks.append(str(s['id']))
            notes.append(block.get('text', '') + (f" [sources {', '.join(sorted(set(marks), key=int))}]" if marks else ''))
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
        differ = sorted((n for n in set(en_figures) | set(zh_figures) if en_figures[n] != zh_figures[n]), key=float)
        detail = '; '.join(f'{n}: {en_figures[n]} in English, {zh_figures[n]} in Chinese' for n in differ)
        problems.append('English and Chinese must quote the same rates, percentages and decimal figures, each the same number of times '
                        f'(differs: {detail}). Write each one as digits the same number of times in both languages, for example '
                        '0.25 percentage point and 0.25個百分點, never "a quarter point" in one language and a number in the other')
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
    data = call(auth, {'model': MODEL, 'max_tokens': 8000, 'system': WRITE, 'messages': messages,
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


def main() -> int:
    argparse.ArgumentParser(description=__doc__.splitlines()[0]).parse_args()
    meter, today = Meter(), datetime.now(timezone.utc).date().isoformat()
    previous = json.loads(OUT.read_text()) if OUT.exists() else {}
    try:
        auth = credentials()
    except AuthError as error:
        warn(f'{error} The previous brief is kept.')
        return kept(previous, today)
    covered = [e['title'] for e in previous.get('en', {}).get('events', [])]
    try:
        notes, sources = research(auth, today, meter, covered)
        if not notes or not any(s['quotes'] for s in sources):
            warn('Research returned no cited passages; the previous brief is kept.')
            return kept(previous, today)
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
            if not text:  # nothing to correct: ask again from the same research
                messages = messages[:1]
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
        'en': clean(reply['en']), 'zh': clean(reply['zh']),
        'sources': [{'id': i, 'title': keep[i]['title'], 'url': keep[i]['url'], 'published': keep[i].get('pageAge')} for i in used],
        'usage': {'inputTokens': meter.input, 'outputTokens': meter.output, 'searches': meter.searches, 'estimatedUsd': round(meter.usd, 3)},
    }
    OUT.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + '\n')
    print(f'Wrote {OUT.relative_to(ROOT)}: {doc["en"]["headline"]} ({meter.searches} searches, about US${meter.usd:.2f})')
    return 0


if __name__ == '__main__':
    sys.exit(main())
