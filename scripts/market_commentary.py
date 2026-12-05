#!/usr/bin/env python3
"""Daily AI-written summary for the Markets page.

Reads the comparable valuation readings the Markets card shows (MARKET in the
generated src/meet/facts.js, so run `node scripts/build-facts.mjs` first), asks
Claude for a short summary in English and Traditional Chinese, checks it, and
writes data/market-commentary.json. The build shows it on /markets only while
every reading it used still matches the page (src/meet/commentary.js).

Checks before anything is written:
  * every figure in the text is one of the readings, gaps, counts or changes
    supplied (nothing invented), and the English and Chinese quote the same figures;
  * no fund, bank or fund company is named and no buy/sell language is used;
  * the Chinese is in Traditional characters.
A reply that fails is retried once with the problems listed; if it still fails,
the previous file is kept and the run reports a warning.

Needs ANTHROPIC_API_KEY (the TickerLantern workspace key in the Claude Console).
Without it the script reports a warning and changes nothing. Standard library only.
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
from datetime import datetime, timezone
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FACTS_JS = ROOT / 'src/meet/facts.js'
FEED = ROOT / 'data/indices.json'
OUT = ROOT / 'data/market-commentary.json'

MODEL = 'claude-sonnet-5-5'
PRICE_PER_MTOK = {'input': 2.0, 'output': 10.0}  # USD, Claude API pricing page, read 5 Dec 2026
API_URL = 'https://api.anthropic.com/v1/messages'

# Same list as tests/meeting-pages.test.mjs: meeting pages never name these.
NAMES = re.compile(r"\b(?:RBC|Royal Bank|TD Bank|TD Canada Trust|TD|BMO|Bank of Montreal|Scotiabank|Bank of Nova Scotia|CIBC|National Bank of Canada|Desjardins|HSBC|Manulife|Sun Life|Canada Life|Vanguard|iShares|BlackRock|Fidelity|Mackenzie|Invesco|AGF|PH&N|Phillips, Hager|Wealthsimple|Questrade|Tangerine|EQ Bank|Select Balanced|Select Growth|Select Conservative|VBAL|VGRO|XBAL|XEQT|ZBAL)\b")
ADVICE_EN = re.compile(r"\b(?:buy|buying|sell|selling|recommend\w*|should|must|guarantee\w*|overweight|underweight|undervalued|overvalued|bargain|crash\w*|will (?:rise|fall|drop|climb))\b", re.I)
ADVICE_ZH = re.compile(r"買入|賣出|沽出|沽售|建議|應該|必定|保證|低估|高估|增持|減持|抄底|必然|一定會")
SIMPLIFIED = re.compile(r"[们这个为场价东来时说数据经际发会过对业还与关现变应总两门]")
NUMBER = re.compile(r"\d+(?:\.\d+)?")


def market_from_facts(text: str) -> dict:
    match = re.search(r"^export const MARKET = (\{.*\});$", text, re.M)
    if not match:
        raise SystemExit('MARKET not found in src/meet/facts.js; run node scripts/build-facts.mjs first')
    return json.loads(match.group(1))


def fmt(value: float, places: int = 1) -> str:
    """Number.prototype.toFixed: the exact binary value, ties away from zero, so figures match the page."""
    return str(Decimal(abs(value)).quantize(Decimal(1).scaleb(-places), rounding=ROUND_HALF_UP))


def build_inputs(market: dict, previous: dict | None) -> dict:
    """The readings the model may use, with every figure pre-computed and pre-rounded."""
    rows = [r for r in market['rows'] if r.get('comparable')]
    before = {r['id']: r for r in (previous or {}).get('inputs', {}).get('rows', [])}
    readings = []
    for r in sorted(rows, key=lambda x: x['pe'] / x['mean'] - 1, reverse=True):
        gap = r['pe'] / r['mean'] - 1  # the card's own arithmetic, so the rounded gap matches the chart
        item = {
            'market': r['name'], 'region': r['region'],
            'forward_pe_now': fmt(r['pe']), 'ten_year_average_pe': fmt(r['mean']),
            'gap_percent': fmt(gap * 100, 0), 'position': 'above its average' if gap > 0 else 'at or below its average',
            'reading_dated': r['asOf'],
        }
        old = before.get(r['id'])
        if old and abs(old['pe'] - r['pe']) >= 0.05:
            item['previous_forward_pe'] = fmt(old['pe'])
            item['change_since_previous'] = fmt(abs(r['pe'] - old['pe']))
            item['direction_since_previous'] = 'higher' if r['pe'] > old['pe'] else 'lower'
        readings.append(item)
    above = sum(1 for x in readings if x['position'] == 'above its average')
    return {
        'markets_compared': len(readings), 'above_average': above, 'at_or_below_average': len(readings) - above,
        'previous_summary_date': (previous or {}).get('generatedAt', '')[:10] or None,
        'readings': readings,
        'rows': [{'id': r['id'], 'pe': r['pe'], 'mean': r['mean']} for r in rows],
    }


def name_numbers(inputs: dict) -> set[str]:
    return {n for x in inputs['readings'] for n in NUMBER.findall(x['market'])}


def allowed_numbers(inputs: dict) -> set[str]:
    out = {'10', '12'} | name_numbers(inputs)  # "10-year", "12 months", "S&P 500"
    out |= {str(inputs[k]) for k in ('markets_compared', 'above_average', 'at_or_below_average')}
    for x in inputs['readings']:
        out |= {x['forward_pe_now'], x['ten_year_average_pe'], x['gap_percent']}
        out |= {x[k] for k in ('previous_forward_pe', 'change_since_previous') if k in x}
    # A figure written without its trailing ".0" is the same figure.
    out |= {v[:-2] for v in out if v.endswith('.0')}
    return out


def text_of(part: dict) -> str:
    return ' '.join([part.get('headline', ''), *part.get('points', [])])


def check(reply: dict, inputs: dict) -> list[str]:
    problems = []
    for lang in ('en', 'zh'):
        part = reply.get(lang)
        if not isinstance(part, dict) or not isinstance(part.get('headline'), str) or not isinstance(part.get('points'), list):
            return [f'"{lang}" must be an object with a "headline" string and a "points" list']
        if not 2 <= len(part['points']) <= 4 or not all(isinstance(p, str) and p.strip() for p in part['points']):
            problems.append(f'"{lang}.points" must hold 2 to 4 non-empty sentences')
        limit = 120 if lang == 'en' else 60
        if len(part['headline']) > limit:
            problems.append(f'"{lang}.headline" is longer than {limit} characters')
        if any(len(p) > (320 if lang == 'en' else 160) for p in part['points']):
            problems.append(f'a "{lang}" point is too long; keep each to one or two short sentences')
        if found := NAMES.search(text_of(part)):
            problems.append(f'"{lang}" names "{found.group(0)}"; never name a fund, bank or fund company')
    if problems:
        return problems
    en, zh = text_of(reply['en']), text_of(reply['zh'])
    if found := ADVICE_EN.search(en):
        problems.append(f'English uses "{found.group(0)}"; describe the readings, never advise or predict')
    if found := ADVICE_ZH.search(zh):
        problems.append(f'Chinese uses "{found.group(0)}"; describe the readings, never advise or predict')
    if found := SIMPLIFIED.search(zh):
        problems.append(f'Chinese contains the Simplified character "{found.group(0)}"; write Traditional Chinese for Hong Kong readers')
    allowed = allowed_numbers(inputs)
    for lang, text in (('en', en), ('zh', zh)):
        stray = sorted({n for n in NUMBER.findall(text) if n not in allowed})
        if stray:
            problems.append(f'{lang} quotes figures that are not in the readings: {", ".join(stray)}')
    names = name_numbers(inputs)
    figures = lambda text: Counter(n for n in NUMBER.findall(text) if n not in names)
    if figures(en) != figures(zh):
        problems.append('English and Chinese must quote exactly the same figures, each the same number of times')
    return problems


SYSTEM = """You write a short daily note for the Markets page of TickerLantern, an education site a Canadian financial advisor opens in front of clients.
You are given forward price-to-earnings readings for the markets whose current and ten-year figures share one definition. Summarise what they show today.

Rules:
- Use only the figures supplied, written exactly as given (one decimal place for P/E, whole-number gap percentages, counts). Never compute new figures, dates or percentages. A gap is above or below the average as "position" says.
- Write Arabic digits for every figure in both languages. Write "ten-year" (十年) in words; do not write dates (the page shows them).
- Education, not advice: describe the readings. Never suggest buying, selling or holding, never predict prices, never call a market cheap, undervalued or overvalued.
- Never name a fund, ETF, bank or fund company. Index names are fine.
- Add one point reminding the reader that a valuation gap says little about the next year or two.
- If changes since the previous summary are supplied, mention the most notable one.
- Plain, calm language a client understands. English for Canadian readers; Chinese in Traditional characters, standard written Chinese for Hong Kong readers (not Mandarin wording), saying the same thing with the same figures.

Deliver the note by calling publish_note.
Headline: one short sentence (English up to 100 characters, Chinese up to 40). Points: 3 sentences, each short."""


NOTE_PART = {'type': 'object', 'required': ['headline', 'points'], 'properties': {'headline': {'type': 'string'}, 'points': {'type': 'array', 'items': {'type': 'string'}}}}
PUBLISH = {'name': 'publish_note', 'description': 'Publish the Markets note in English and Traditional Chinese.',
           'input_schema': {'type': 'object', 'required': ['en', 'zh'], 'properties': {'en': NOTE_PART, 'zh': NOTE_PART}}}


def ask(api_key: str, messages: list[dict]) -> tuple[dict | None, dict]:
    """One forced publish_note call; returns the tool_use block (input is the note) and usage."""
    body = json.dumps({'model': MODEL, 'max_tokens': 1500, 'system': SYSTEM, 'messages': messages,
                       'tools': [PUBLISH], 'tool_choice': {'type': 'tool', 'name': 'publish_note'}}).encode()
    request = urllib.request.Request(API_URL, data=body, method='POST', headers={
        'x-api-key': api_key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json'})
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            data = json.load(response)
    except urllib.error.HTTPError as error:
        detail = error.read().decode(errors='replace')[:400]
        raise RuntimeError(f'Claude API returned HTTP {error.code}: {detail}') from None
    block = next((b for b in data.get('content', []) if b.get('type') == 'tool_use' and isinstance(b.get('input'), dict)), None)
    return block, data.get('usage', {})


def parse(text: str) -> dict:
    start, end = text.find('{'), text.rfind('}')
    if start < 0 or end <= start:
        raise ValueError('no JSON object in the reply')
    return json.loads(text[start:end + 1])


def warn(message: str) -> None:
    print(f'::warning title=Market commentary::{message}')


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--force', action='store_true', help='write a new summary even if the readings have not changed')
    args = parser.parse_args()

    market = market_from_facts(FACTS_JS.read_text())
    feed = json.loads(FEED.read_text())
    previous = json.loads(OUT.read_text()) if OUT.exists() else None
    inputs = build_inputs(market, previous)
    if not inputs['readings']:
        warn('No comparable readings; nothing written.')
        return 0
    if previous and previous.get('inputs', {}).get('rows') == inputs['rows'] and not args.force:
        print('Readings unchanged since the last summary; no API call.')
        return 0
    api_key = os.environ.get('ANTHROPIC_API_KEY', '').strip()
    if not api_key:
        warn('ANTHROPIC_API_KEY is not set (repository secret); the previous summary is kept.')
        return 0

    prompt = {k: v for k, v in inputs.items() if k != 'rows'}
    messages = [{'role': 'user', 'content': 'Readings:\n' + json.dumps(prompt, ensure_ascii=False, indent=1)}]
    used = {'input_tokens': 0, 'output_tokens': 0}
    reply, problems = None, ['no reply']
    for attempt in (1, 2):
        try:
            block, usage = ask(api_key, messages)
        except RuntimeError as error:
            warn(f'{error}. The previous summary is kept.')
            return 0
        for k in used:
            used[k] += int(usage.get(k, 0))
        reply = block['input'] if block else None
        problems = check(reply, inputs) if reply else ['no publish_note call in the reply']
        if not problems:
            break
        print(f'Attempt {attempt} rejected: ' + '; '.join(problems))
        fix = 'Please fix these problems and call publish_note again:\n- ' + '\n- '.join(problems)
        if block:
            messages += [{'role': 'assistant', 'content': [block]},
                         {'role': 'user', 'content': [{'type': 'tool_result', 'tool_use_id': block['id'], 'is_error': True, 'content': fix}]}]
    cost = used['input_tokens'] / 1e6 * PRICE_PER_MTOK['input'] + used['output_tokens'] / 1e6 * PRICE_PER_MTOK['output']
    if problems:
        warn('Summary failed its checks twice (' + '; '.join(problems)[:300] + '). The previous summary is kept.')
        return 0

    dates = sorted(x['reading_dated'] for x in inputs['readings'])
    doc = {
        'schemaVersion': 1,
        'generatedAt': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'model': MODEL,
        'snapshotId': feed.get('snapshotId'),
        'feedPublishedAt': feed.get('publishedAt'),
        'readingsFrom': dates[0], 'readingsTo': dates[-1],
        'en': {'headline': reply['en']['headline'].strip(), 'points': [p.strip() for p in reply['en']['points']]},
        'zh': {'headline': reply['zh']['headline'].strip(), 'points': [p.strip() for p in reply['zh']['points']]},
        'inputs': {'rows': inputs['rows']},
        'usage': {**used, 'estimatedUsd': round(cost, 4)},
    }
    OUT.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + '\n')
    print(f'Wrote {OUT.relative_to(ROOT)}: {doc["en"]["headline"]} ({used["input_tokens"]} in / {used["output_tokens"]} out, about US${cost:.3f})')
    return 0


if __name__ == '__main__':
    sys.exit(main())
