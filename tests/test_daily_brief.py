"""Checks for scripts/daily_brief.py that need no network or API key."""
import copy
import io
import json
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from datetime import date, timedelta
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'scripts'))
import daily_brief as wb  # noqa: E402

SOURCES = [
    {'id': 1, 'url': 'https://www.example-central-bank.ca/rates', 'title': 'Policy rate held at 2.25%', 'quotes': ['The bank held its policy rate at 2.25% on Wednesday.']},
    {'id': 2, 'url': 'https://www.example-stats.ca/jobs', 'title': 'Labour force survey', 'quotes': ['Employment rose by 1,200 and the unemployment rate was 6.5%.']},
    {'id': 3, 'url': 'https://www.example-news.com/markets', 'title': 'Stocks end week higher', 'quotes': ['The index gained 1.4% for the week.']},
]


def part(lang):
    en = lang == 'en'
    return {
        'headline': 'Rates on hold and steady jobs set a calm week' if en else '利率不變，就業平穩，市場一週表現平靜',
        'intro': 'Three events shaped the week.' if en else '本週有三件大事。',
        'events': [
            {'title': 'Rate held at 2.25%' if en else '利率維持2.25%', 'happened': 'The central bank held its rate.' if en else '央行維持利率不變。', 'outlook': 'If inflation keeps easing, borrowing costs could stay steady.' if en else '如果通脹繼續回落，借貸成本或可保持平穩。', 'meaning': 'Borrowing costs stay where they were.' if en else '借貸成本維持不變。', 'sources': [1]},
            {'title': 'Jobs up 1,200' if en else '就業增加1,200個', 'happened': 'Unemployment was 6.5%.' if en else '失業率為6.5%。', 'outlook': 'Steady hiring supports spending.' if en else '招聘平穩有助支持消費。', 'meaning': 'Hiring is steady.' if en else '招聘情況平穩。', 'sources': [2]},
            {'title': 'Stocks up 1.4%' if en else '股市上升1.4%', 'happened': 'The index rose for the week.' if en else '指數按週上升。', 'outlook': 'Short moves often reverse.' if en else '短期升跌經常逆轉。', 'meaning': 'One week says little about the long run.' if en else '一週表現對長遠走勢參考價值不大。', 'sources': [3]},
        ],
        'tailwinds': [{'sector': 'financials', 'why': 'Steady rates keep lending margins stable.' if en else '利率平穩令銀行息差保持穩定。'}],
        'headwinds': [{'sector': 'real_estate', 'why': 'Rates staying high keep borrowing costly.' if en else '利率維持高企令借貸成本偏高。'}],
        'watch': ['The next jobs report.', 'Next week\'s inflation data.'] if en else ['下一份就業報告。', '下週的通脹數據。'],
        'longTerm': ['Nothing this week changes a long-term plan.', 'Diversification did its job.'] if en else ['本週的事件不會改變長線計劃。', '分散投資發揮了作用。'],
        'positives': ['Company earnings tend to grow over time.', 'Dividends add to returns.', 'Time in the market has mattered more than timing.'] if en else ['企業盈利長遠傾向增長。', '股息會增加回報。', '留在市場的時間比捉時機更重要。'],
        'risks': ['Inflation could stay high.', 'Trade tensions could hurt growth.'] if en else ['通脹可能持續高企。', '貿易緊張可能拖慢增長。'],
        'habits': ['Many rebalance back to a target mix.', 'Many keep regular contributions going.', 'Many keep emergency cash separate.'] if en else ['很多人會重新平衡至目標比例。', '很多人會繼續定期供款。', '很多人會把應急現金分開存放。'],
    }


def good():
    return {'en': part('en'), 'zh': part('zh')}


class Checks(unittest.TestCase):
    def test_a_faithful_brief_passes(self):
        self.assertEqual(wb.check(good(), SOURCES), [])

    def test_thousands_separators_and_trailing_zero(self):
        self.assertEqual(wb.numbers('1,200 jobs, 6.50 and 2.0%'), ['1200', '6.50', '2'])

    def test_figures_must_come_from_quoted_passages(self):
        reply = good(); reply['en']['events'][2]['title'] = 'Stocks up 1.9%'; reply['zh']['events'][2]['title'] = '股市上升1.9%'
        self.assertTrue(any('not in any quoted source passage' in p for p in wb.check(reply, SOURCES)))

    def test_languages_must_quote_the_same_rates_and_percentages(self):
        reply = good(); reply['zh']['events'][1]['happened'] = '失業率上升。'
        self.assertTrue(any('same rates, percentages' in p for p in wb.check(reply, SOURCES)))
        # The retry is told exactly which figures differ, so the second attempt can fix them.
        self.assertTrue(any('(differs: 6.5: 1 in English, 0 in Chinese)' in p for p in wb.check(reply, SOURCES)))
        reply = good(); reply['zh']['events'][0]['title'] = '利率維持2.5%'
        self.assertTrue(wb.check(reply, SOURCES))

    def test_numbers_in_names_and_terms_are_allowed(self):
        reply = good()
        reply['en']['events'][2]['happened'] = 'The S&P 500 and the 10-year yield rose in Q3.'
        reply['zh']['events'][2]['happened'] = '標普500指數和十年期債息在第三季上升。'
        self.assertEqual(wb.check(reply, SOURCES), [])

    def test_chinese_month_names_pass_and_chinese_bank_names_fail(self):
        reply = good(); reply['zh']['events'][1]['happened'] = '11月失業率為6.5%。'
        self.assertEqual(wb.check(reply, SOURCES), [])
        reply = good(); reply['zh']['habits'][0] = '加拿大皇家銀行的客戶。'
        self.assertTrue(any('皇家銀行' in p for p in wb.check(reply, SOURCES)))


class Research(unittest.TestCase):
    def test_sources_quotes_and_titles(self):
        reply = {'stop_reason': 'end_turn', 'usage': {'input_tokens': 10, 'output_tokens': 5, 'server_tool_use': {'web_search_requests': 2}}, 'content': [
            {'type': 'web_search_tool_result', 'tool_use_id': 's1', 'content': [
                {'type': 'web_search_result', 'url': 'https://www.example.ca/a', 'title': 'RBC profit beats estimates', 'page_age': 'December 4, 2026'},
                {'type': 'web_search_result', 'url': 'http://insecure.example.com/b', 'title': 'Insecure'}]},
            {'type': 'text', 'text': 'Bank profits rose.', 'citations': [{'type': 'web_search_result_location', 'url': 'https://www.example.ca/a', 'title': 'RBC profit beats estimates', 'cited_text': 'Profit rose 12%.'}]}]}
        sent = []
        original = wb.call
        wb.call = lambda key, body: sent.append(body) or reply
        try:
            notes, sources = wb.research('k', '2026-12-05', wb.Meter(), ['Rate held'])
        finally:
            wb.call = original
        self.assertEqual(notes, 'Bank profits rose. [sources 1]')
        self.assertEqual([(s['id'], s['title'], s['quotes']) for s in sources], [(1, 'www.example.ca', ['Profit rose 12%.'])])
        self.assertEqual(sent[0]['tools'][0]['type'], 'web_search_20250305')
        self.assertIn('already covered: Rate held', sent[0]['messages'][0]['content'])

    def test_every_event_cites_a_real_source(self):
        reply = good(); reply['en']['events'][0]['sources'] = [9]
        self.assertTrue(any('source ids' in p for p in wb.check(reply, SOURCES)))
        reply = good(); reply['zh']['events'][0]['sources'] = [2]
        self.assertTrue(any('same source ids' in p for p in wb.check(reply, SOURCES)))

    def test_names_advice_and_simplified_chinese_are_rejected(self):
        for lang, text, word in [('en', 'This is a good time to buy.', 'buy'), ('en', 'Funds from Vanguard track it.', 'Vanguard'),
                                 ('zh', '你應該留意。', '你應該'), ('zh', '这个市场。', 'Simplified')]:
            reply = good(); reply[lang]['habits'][0] = text
            self.assertTrue(any(word in p for p in wb.check(reply, SOURCES)), text)

    def test_sectors_are_fixed_keys_listed_the_same_way_in_both_languages(self):
        reply = good(); reply['en']['tailwinds'][0]['sector'] = 'banks'
        self.assertTrue(any('allowed "sector" key' in p for p in wb.check(reply, SOURCES)))
        reply = good(); reply['zh']['tailwinds'][0]['sector'] = 'energy'
        self.assertTrue(any('same sectors' in p for p in wb.check(reply, SOURCES)))
        reply = good()
        for lang in ('en', 'zh'):
            reply[lang]['headwinds'] = [dict(reply[lang]['tailwinds'][0])]
        self.assertTrue(any('both tailwinds and headwinds' in p for p in wb.check(reply, SOURCES)))
        reply = good()
        for lang in ('en', 'zh'):
            reply[lang]['tailwinds'] = [{'sector': k, 'why': 'x'} for k in ('financials', 'energy', 'materials')]
        self.assertTrue(any('same number of entries' in p for p in wb.check(reply, SOURCES)))

    def test_sector_calls_are_rejected(self):
        reply = good(); reply['en']['tailwinds'][0]['why'] = 'Banks should outperform.'
        self.assertTrue(any('outperform' in p for p in wb.check(reply, SOURCES)))
        reply = good(); reply['zh']['tailwinds'][0]['why'] = '銀行股會跑贏大市。'
        self.assertTrue(any('跑贏' in p for p in wb.check(reply, SOURCES)))

    def test_page_and_script_share_the_sector_keys(self):
        js = (Path(__file__).resolve().parent.parent / 'src/meet/daily.js').read_text()
        import re
        block = js[js.index('export const SECTORS = {'):js.index('};', js.index('export const SECTORS = {'))]
        self.assertEqual(sorted(re.findall(r'(\w+): \[', block)), sorted(wb.SECTORS))

    def test_a_sell_off_can_be_reported(self):
        reply = good(); reply['en']['events'][2]['happened'] = 'A midweek sell-off reversed by Friday.'
        self.assertEqual(wb.check(reply, SOURCES), [])

    def test_risks_get_room_and_shape_is_enforced(self):
        reply = good()
        for lang in ('en', 'zh'):
            reply[lang]['positives'] = reply[lang]['positives'] + [reply[lang]['positives'][0]]
            reply[lang]['risks'] = reply[lang]['risks'][:1]
        self.assertTrue(wb.check(reply, SOURCES))
        broken = copy.deepcopy(good()); broken['en']['events'] = broken['en']['events'][:1]
        self.assertTrue(any('2 to 4 events' in p for p in wb.check(broken, SOURCES)))


class StuckBrief(unittest.TestCase):
    """A brief that cannot be renewed stays on the page, but after 2 days the run fails (red in Actions)."""

    def test_exit_code_turns_red_after_two_days(self):
        with redirect_stdout(io.StringIO()) as out:
            self.assertEqual(wb.kept({'asOf': '2026-12-11'}, '2026-12-12'), 0)
            self.assertEqual(wb.kept({}, '2026-12-12'), 0)
            self.assertEqual(wb.kept({'asOf': '2026-12-05'}, '2026-12-12'), 1)
        self.assertIn('::error title=Daily brief::The brief on the site is from 2026-12-05, 7 days ago', out.getvalue())

    def test_main_in_actions_without_sign_in_keeps_the_brief_and_ignores_a_personal_key(self):
        today = date.fromisoformat(wb.local_today())
        env = {'GITHUB_ACTIONS': 'true', 'ANTHROPIC_API_KEY': 'sk-personal', 'ACTIONS_ID_TOKEN_REQUEST_URL': 'https://token.example/req',
               'ACTIONS_ID_TOKEN_REQUEST_TOKEN': 't', 'ANTHROPIC_FEDERATION_RULE_ID': '', 'ANTHROPIC_ORGANIZATION_ID': '',
               'ANTHROPIC_SERVICE_ACCOUNT_ID': '', 'ANTHROPIC_WORKSPACE_ID': ''}
        with tempfile.TemporaryDirectory() as folder:
            out_file = Path(folder) / 'daily-brief.json'
            for age, code in ((0, 0), (3, 1)):
                written = json.dumps({'asOf': (today - timedelta(days=age)).isoformat()})
                out_file.write_text(written)
                with mock.patch.object(wb, 'OUT', out_file), mock.patch.dict(os.environ, env), \
                        mock.patch.object(sys, 'argv', ['daily_brief.py']), redirect_stdout(io.StringIO()) as log:
                    self.assertEqual(wb.main(), code)
                self.assertEqual(out_file.read_text(), written)
                self.assertIn('repository variables', log.getvalue())
                self.assertNotIn('sk-personal', log.getvalue())


class Prompts(unittest.TestCase):
    """The research window, the search sources and the prompt's word lists."""

    def test_window_runs_from_the_previous_brief_and_a_same_day_rerun_rewrites_it(self):
        brief = lambda as_of, **extra: {'asOf': as_of, 'en': {'events': [{'title': 'Rate held'}]}, **extra}
        self.assertEqual(wb.plan(brief('2026-12-11'), '2026-12-12'), ('2026-12-10', ['Rate held']))   # daily: at least 2 days
        self.assertEqual(wb.plan(brief('2026-12-05'), '2026-12-12'), ('2026-12-05', ['Rate held']))   # a gap: since the last brief
        self.assertEqual(wb.plan(brief('2026-11-20'), '2026-12-12'), ('2026-12-05', ['Rate held']))   # at most 7 days
        self.assertEqual(wb.plan({}, '2026-12-12'), ('2026-12-10', []))
        rerun = brief('2026-12-12', research={'from': '2026-12-08', 'covered': ['Jobs report']})
        self.assertEqual(wb.plan(rerun, '2026-12-12'), ('2026-12-08', ['Jobs report']))           # same day: same plan as the first run
        self.assertEqual(wb.plan(brief('2026-12-13'), '2026-12-12'), ('2026-12-05', []))           # older file without a plan

    def test_research_searches_established_sources_and_knows_the_weekday(self):
        sent = []
        original = wb.call
        wb.call = lambda auth, body: sent.append(body) or {'stop_reason': 'end_turn', 'usage': {}, 'content': []}
        try:
            wb.research('k', '2026-12-12', wb.Meter(), [], '2026-12-05')
        finally:
            wb.call = original
        tool, prompt = sent[0]['tools'][0], sent[0]['messages'][0]['content']
        self.assertIn('cbc.ca', tool['allowed_domains'])
        self.assertIn('statcan.gc.ca', tool['allowed_domains'])
        self.assertNotIn('fool.ca', tool['allowed_domains'])
        self.assertIn('Today is Saturday, 2026-12-12', prompt)
        self.assertIn('from 2026-12-05 to 2026-12-12', prompt)
        self.assertIn('markets are closed', prompt)

    def test_the_prompt_lists_exactly_the_words_the_checks_reject(self):
        for word in wb.ADVICE_EN_WORDS:
            self.assertTrue(wb.ADVICE_EN.search(f'Markets {word} today.'), word)
            self.assertIn(word, wb.WRITE)
        for word in ('selling', 'buyers', 'sell-off', 'stay invested', 'long-term holding'):
            self.assertIsNone(wb.ADVICE_EN.search(word), word)
        for word in wb.ADVICE_ZH.pattern.split('|'):
            self.assertIn(word, wb.WRITE)
        for word in ('繼續投資', '長線持有', '一家加拿大大型銀行', '四分之一個百分點', '77.20美元'):
            self.assertIsNone(wb.ADVICE_ZH.search(word) or wb.NAMES_ZH.search(word), word)

    def test_the_brief_is_dated_by_the_vancouver_day(self):
        self.assertRegex(wb.local_today(), r'^\d{4}-\d{2}-\d{2}$')
        self.assertEqual(wb.LOCAL.key, 'America/Vancouver')


class UnreachableSites(unittest.TestCase):
    def test_refused_domains_are_dropped_and_the_search_asked_again_once(self):
        sent = []
        refusal = ("Claude API returned HTTP 400: {\"type\":\"error\",\"error\":{\"type\":\"invalid_request_error\",\"message\":"
                   "\"The following domains are not accessible to our user agent: ['cnn.com', 'npr.org']. Read more: ...\"}}")

        def fake(auth, body):
            sent.append(list(body['tools'][0]['allowed_domains']))
            if len(sent) == 1:
                raise RuntimeError(refusal)
            return {'stop_reason': 'end_turn', 'usage': {}, 'content': []}

        original = wb.call
        wb.call = fake
        try:
            with redirect_stdout(io.StringIO()) as log:
                wb.research('k', '2026-12-14', wb.Meter(), [])
        finally:
            wb.call = original
        self.assertEqual(len(sent), 2)
        self.assertIn('cnn.com', sent[0])
        self.assertNotIn('cnn.com', sent[1]); self.assertNotIn('npr.org', sent[1]); self.assertIn('cbc.ca', sent[1])
        self.assertIn('Web search cannot reach cnn.com, npr.org', log.getvalue())
        self.assertIn('cnn.com', wb.ALLOWED_DOMAINS)  # the module list itself is left alone

    def test_other_errors_are_not_retried(self):
        original = wb.call
        wb.call = lambda auth, body: (_ for _ in ()).throw(RuntimeError('Claude API returned HTTP 529: overloaded'))
        try:
            with self.assertRaises(RuntimeError):
                wb.research('k', '2026-12-14', wb.Meter(), [])
        finally:
            wb.call = original

    def test_no_known_blocked_site_is_listed(self):
        for domain in ('reuters.com', 'apnews.com', 'ft.com', 'wsj.com', 'nytimes.com', 'bbc.com', 'marketwatch.com', 'financialpost.com', 'economist.com'):
            self.assertNotIn(domain, wb.ALLOWED_DOMAINS)


class CutOff(unittest.TestCase):
    def test_a_cut_off_draft_is_asked_again_shorter_and_the_limit_has_room(self):
        self.assertGreaterEqual(wb.WRITE_MAX_TOKENS, 16000)
        asked = []

        def fake_write(auth, messages, meter):
            asked.append(messages)
            if len(asked) == 1:
                raise ValueError('the reply was cut off at the token limit; keep every passage short')
            return json.dumps(good()), good()

        with tempfile.TemporaryDirectory() as folder:
            out_file = Path(folder) / 'daily-brief.json'
            out_file.write_text(json.dumps({'asOf': '2000-01-01'}))
            with mock.patch.object(wb, 'OUT', out_file), mock.patch.object(wb, 'ROOT', Path(folder)), mock.patch.object(wb, 'credentials', lambda: 'auth'), mock.patch.object(wb, 'gather', lambda *a: ([], {}, [])), \
                    mock.patch.object(wb, 'research', lambda *a, **k: ('Notes. [sources 1, 2, 3]', copy.deepcopy(SOURCES))), \
                    mock.patch.object(wb, 'write', fake_write), mock.patch.object(sys, 'argv', ['daily_brief.py']), \
                    redirect_stdout(io.StringIO()):
                self.assertEqual(wb.main(), 0)
            written = json.loads(out_file.read_text())
        self.assertEqual(len(asked), 2)
        self.assertNotIn('cut off', asked[0][0]['content'])
        self.assertTrue(asked[1][0]['content'].endswith(wb.SHORTER))
        self.assertEqual(len(asked[1]), 1)
        self.assertEqual(written['en']['headline'], good()['en']['headline'])
        self.assertIn('research', written)


class Backstage(unittest.TestCase):
    def test_notes_about_the_research_never_reach_readers(self):
        for lang, text in [('en', 'Canada releases inflation data (the research did not give a weekday).'),
                           ('en', 'U.S. inflation details, which could not be confirmed.'),
                           ('zh', '加拿大公布通脹數據（研究資料未有提供具體星期）。')]:
            reply = good(); reply[lang]['watch'][0] = text
            self.assertTrue(any('write for readers only' in p for p in wb.check(reply, SOURCES)), text)
        self.assertEqual(wb.check(good(), SOURCES), [])

    def test_research_looks_up_the_calendar_and_the_writer_is_told_to_write_for_readers(self):
        self.assertIn('one search for the calendar of the next two weeks', wb.RESEARCH)
        self.assertIn('never mention the research', wb.WRITE)
        self.assertIn('"next week" when the day is not given', wb.WRITE)


class Cost(unittest.TestCase):
    def test_research_runs_on_the_cheaper_model_and_is_priced_as_such(self):
        sent = []
        original = wb.call
        wb.call = lambda auth, body: sent.append(body) or {'stop_reason': 'end_turn', 'content': [],
                                                           'usage': {'input_tokens': 1_000_000, 'output_tokens': 0, 'server_tool_use': {'web_search_requests': 5}}}
        meter = wb.Meter()
        try:
            wb.research('k', '2026-12-14', meter, [])
        finally:
            wb.call = original
        self.assertEqual(sent[0]['model'], wb.RESEARCH_MODEL)
        self.assertAlmostEqual(meter.usd, wb.PRICES[wb.RESEARCH_MODEL]['input'] + 5 * wb.PRICE_PER_SEARCH)
        meter.add({'usage': {'input_tokens': 0, 'output_tokens': 1_000_000}})  # a writing call: Opus prices
        self.assertAlmostEqual(meter.usd, wb.PRICES[wb.RESEARCH_MODEL]['input'] + 5 * wb.PRICE_PER_SEARCH + wb.PRICES[wb.MODEL]['output'])
        self.assertIn('25個基點', wb.WRITE)


class ResearchFallback(unittest.TestCase):
    def test_opus_researches_again_when_the_cheaper_model_finds_nothing_citable(self):
        used = []

        def fake_research(auth, today, meter, covered, start, model, **feeds):
            used.append(model)
            return ('', []) if model == wb.RESEARCH_MODEL else ('Notes. [sources 1, 2, 3]', copy.deepcopy(SOURCES))

        with tempfile.TemporaryDirectory() as folder:
            out_file = Path(folder) / 'daily-brief.json'
            out_file.write_text(json.dumps({'asOf': '2000-01-01'}))
            with mock.patch.object(wb, 'OUT', out_file), mock.patch.object(wb, 'ROOT', Path(folder)), \
                    mock.patch.object(wb, 'credentials', lambda: 'auth'), mock.patch.object(wb, 'gather', lambda *a: ([], {}, [])), mock.patch.object(wb, 'research', fake_research), \
                    mock.patch.object(wb, 'write', lambda auth, messages, meter: (json.dumps(good()), good())), \
                    mock.patch.object(sys, 'argv', ['daily_brief.py']), redirect_stdout(io.StringIO()) as log:
                self.assertEqual(wb.main(), 0)
            written = json.loads(out_file.read_text())
        self.assertEqual(used, [wb.RESEARCH_MODEL, wb.MODEL])
        self.assertEqual(written['researchModel'], wb.MODEL)
        self.assertIn('trying claude-opus-5-5', log.getvalue())

    def test_an_empty_research_reply_is_described_in_the_log(self):
        original = wb.call
        wb.call = lambda auth, body: {'stop_reason': 'end_turn', 'usage': {}, 'content': [
            {'type': 'web_search_tool_result', 'content': {'type': 'web_search_tool_result_error', 'error_code': 'too_many_requests'}},
            {'type': 'text', 'text': 'I could not find anything.'}]}
        try:
            with redirect_stdout(io.StringIO()) as log:
                notes, sources = wb.research('k', '2026-12-14', wb.Meter(), [], None, wb.RESEARCH_MODEL)
        finally:
            wb.call = original
        self.assertEqual(sources, [])
        self.assertIn('search errors [\'too_many_requests\']', log.getvalue())
        self.assertIn('citations 0', log.getvalue())


class DryRun(unittest.TestCase):
    def test_extra_sites_for_a_test_run_are_added_once_and_checked(self):
        domains = wb.search_domains({'BRIEF_EXTRA_DOMAINS': 'example-news.com, google.com/finance  cbc.ca, https://bad, ;rm'})
        self.assertEqual(domains[:len(wb.ALLOWED_DOMAINS)], wb.ALLOWED_DOMAINS)
        self.assertEqual(domains[len(wb.ALLOWED_DOMAINS):], ['example-news.com', 'google.com/finance'])
        self.assertEqual(wb.search_domains({}), wb.ALLOWED_DOMAINS)

    def test_a_dry_run_prints_the_brief_and_leaves_the_live_file_alone(self):
        with tempfile.TemporaryDirectory() as folder:
            out_file = Path(folder) / 'daily-brief.json'
            out_file.write_text(json.dumps({'asOf': '2000-01-01'}))
            with mock.patch.object(wb, 'OUT', out_file), mock.patch.object(wb, 'ROOT', Path(folder)), \
                    mock.patch.object(wb, 'credentials', lambda: 'auth'), mock.patch.object(wb, 'gather', lambda *a: ([], {}, [])), \
                    mock.patch.object(wb, 'research', lambda *a, **k: ('Notes. [sources 1, 2, 3]', copy.deepcopy(SOURCES))), \
                    mock.patch.object(wb, 'write', lambda auth, messages, meter: (json.dumps(good()), good())), \
                    mock.patch.object(sys, 'argv', ['daily_brief.py', '--dry-run']), redirect_stdout(io.StringIO()) as log:
                self.assertEqual(wb.main(), 0)
            self.assertEqual(json.loads(out_file.read_text()), {'asOf': '2000-01-01'})
        self.assertIn('Dry run, the live brief was not changed', log.getvalue())
        self.assertIn(good()['zh']['headline'], log.getvalue())
        self.assertIn('www.example-central-bank.ca | Policy rate held at 2.25%', log.getvalue())

    def test_the_workflow_skips_publishing_on_a_dry_run(self):
        text = (Path(__file__).resolve().parent.parent / '.github/workflows/daily-brief.yml').read_text()
        self.assertIn("if: ${{ !inputs.dry_run && !inputs.feeds_only }}", text)
        self.assertIn("python scripts/daily_brief.py ${{ inputs.dry_run && '--dry-run' || '' }} ${{ inputs.feeds_only && '--feeds-only' || '' }}", text)


class RateMoves(unittest.TestCase):
    def test_one_rate_move_written_different_ways_is_one_figure(self):
        self.assertEqual(wb.figures('The bank raised its rate by 25 basis points to 2.75%.'), ['25bp', '2.75'])
        self.assertEqual(wb.figures('央行把利率上調四分之一個百分點至2.75%。'), ['25bp', '2.75'])
        self.assertEqual(wb.figures('上調25個基點至2.75%'), ['25bp', '2.75'])
        self.assertEqual(wb.figures('raised by a quarter of a percentage point'), ['25bp'])
        self.assertEqual(wb.figures('a half-point cut, 0.5 percentage point, 半個百分點'), ['50bp', '50bp', '50bp'])
        self.assertEqual(wb.figures('unemployment rose 0.3 percentage point'), ['0.3'])

    def test_check_accepts_basis_points_in_english_and_words_in_chinese(self):
        sources = copy.deepcopy(SOURCES); sources[0]['quotes'].append('The bank raised its rate by 25 basis points.')
        reply = good()
        reply['en']['events'][0]['happened'] = 'The central bank raised its rate by 25 basis points.'
        reply['zh']['events'][0]['happened'] = '央行加息四分之一個百分點。'
        self.assertEqual(wb.check(reply, sources), [])
        reply['zh']['events'][0]['happened'] = '央行加息。'
        self.assertTrue(any('25bp: 1 in English, 0 in Chinese' in p for p in wb.check(reply, sources)))


class Portals(unittest.TestCase):
    def test_yahoo_is_searched_but_stock_tip_articles_are_never_sources(self):
        self.assertIn('finance.yahoo.com', wb.ALLOWED_DOMAINS)
        self.assertNotIn('google.com/finance', wb.ALLOWED_DOMAINS)
        reply = {'stop_reason': 'end_turn', 'usage': {}, 'content': [
            {'type': 'web_search_tool_result', 'content': [
                {'type': 'web_search_result', 'url': 'https://finance.yahoo.com/a', 'title': '3 TSX Stocks to Buy Now'},
                {'type': 'web_search_result', 'url': 'https://finance.yahoo.com/b', 'title': 'TSX moves lower on falling oil prices'}]},
            {'type': 'text', 'text': 'Stocks fell.', 'citations': [
                {'url': 'https://finance.yahoo.com/a', 'title': '3 TSX Stocks to Buy Now', 'cited_text': 'Buy these 3 stocks.'},
                {'url': 'https://finance.yahoo.com/b', 'title': 'TSX moves lower on falling oil prices', 'cited_text': 'The TSX fell 0.4%.'}]}]}
        original = wb.call
        wb.call = lambda auth, body: reply
        try:
            notes, sources = wb.research('k', '2026-12-14', wb.Meter(), [])
        finally:
            wb.call = original
        self.assertEqual([(s['url'], s['quotes']) for s in sources], [('https://finance.yahoo.com/b', ['The TSX fell 0.4%.'])])
        self.assertGreaterEqual(wb.RESEARCH_MAX_TOKENS, 16000)


class FeedsInResearch(unittest.TestCase):
    def test_feed_items_go_to_research_and_their_citations_become_sources(self):
        sent = []
        block = {'type': 'search_result', 'source': 'https://www.bankofcanada.ca/2026/12/fad-press-release-2026-12-09/',
                 'title': 'Bank of Canada raises policy rate', 'content': [{'type': 'text', 'text': 'The Bank raised its rate to 2.75%.'}],
                 'citations': {'enabled': True}}
        reply = {'stop_reason': 'end_turn', 'usage': {}, 'content': [{'type': 'text', 'text': 'The Bank of Canada raised its rate.', 'citations': [
            {'type': 'search_result_location', 'source': block['source'], 'title': block['title'],
             'cited_text': 'The Bank raised its rate to 2.75%.', 'search_result_index': 0, 'start_block_index': 0, 'end_block_index': 0}]}]}
        original = wb.call
        wb.call = lambda auth, body: sent.append(body) or reply
        try:
            notes, sources = wb.research('k', '2026-12-12', wb.Meter(), [], '2026-12-05', documents=[block],
                                         published={block['source']: '2026-12-09'})
        finally:
            wb.call = original
        content = sent[0]['messages'][0]['content']
        self.assertEqual(content[0], block)
        self.assertEqual(content[-1]['type'], 'text')
        self.assertIn('Start from them: they are the official word on decisions and data.', content[-1]['text'])
        self.assertEqual(sources, [{'id': 1, 'url': block['source'], 'title': 'Bank of Canada raises policy rate', 'pageAge': '2026-12-09',
                                    'quotes': ['The Bank raised its rate to 2.75%.']}])
        self.assertTrue(notes.endswith('[sources 1]'))

    def test_without_feeds_the_prompt_stays_plain_text(self):
        sent = []
        original = wb.call
        wb.call = lambda auth, body: sent.append(body) or {'stop_reason': 'end_turn', 'usage': {}, 'content': []}
        try:
            wb.research('k', '2026-12-12', wb.Meter(), [])
        finally:
            wb.call = original
        self.assertIsInstance(sent[0]['messages'][0]['content'], str)
        self.assertNotIn('Start from them', sent[0]['messages'][0]['content'])

    def test_every_market_line_reaches_the_writer(self):
        sources = [{'id': 1, 'url': 'https://www.cbc.ca/a', 'title': 'CBC', 'pageAge': None, 'quotes': ['Stocks fell.']},
                   {'id': 2, 'url': 'https://finance.yahoo.com/markets/world-indices/', 'title': 'x', 'pageAge': None,
                    'quotes': ['S&P/TSX Composite: closed at 109.56 on Friday.']}]
        market = [{'title': 'Market data: closing levels and changes (Yahoo Finance)', 'url': 'https://finance.yahoo.com/markets/world-indices/',
                   'pageAge': '2026-12-11', 'quotes': ['S&P/TSX Composite: closed at 109.56 on Friday.', 'S&P 500: closed at 6,800.10 on Friday.']},
                  {'title': 'Bank of Canada: exchange rate, bond yield and policy rate', 'url': 'https://www.bankofcanada.ca/rates/',
                   'pageAge': '2026-12-11', 'quotes': ['Bank of Canada policy interest rate (target for the overnight rate): 2.75%.']}]
        wb.add_market(sources, market)
        self.assertEqual(sources[1]['quotes'], ['S&P/TSX Composite: closed at 109.56 on Friday.', 'S&P 500: closed at 6,800.10 on Friday.'])
        self.assertEqual(sources[1]['title'], 'Market data: closing levels and changes (Yahoo Finance)')
        self.assertEqual(sources[2]['id'], 3)
        self.assertEqual(sources[2]['url'], 'https://www.bankofcanada.ca/rates/')

    def test_the_writer_is_told_how_to_use_market_data_and_everyday_situations(self):
        self.assertIn('For market moves use the market data sources', wb.WRITE)
        self.assertIn('retirees drawing income from their investments', wb.WRITE)


class FeedsOnly(unittest.TestCase):
    def test_feeds_only_prints_the_feed_items_without_signing_in(self):
        docs = [{'type': 'search_result', 'source': 'https://www.federalreserve.gov/a', 'title': 'Federal Reserve issues FOMC statement',
                 'content': [{'type': 'text', 'text': 'Federal Reserve, Wednesday December 9, 2026: statement'}], 'citations': {'enabled': True}}]
        with tempfile.TemporaryDirectory() as folder:
            out_file = Path(folder) / 'daily-brief.json'
            out_file.write_text(json.dumps({'asOf': '2000-01-01'}))
            with mock.patch.object(wb, 'OUT', out_file), mock.patch.object(wb, 'gather', lambda *a: (docs, {}, [])), \
                    mock.patch.object(wb, 'credentials', lambda: self.fail('no sign-in in a feeds-only run')), \
                    mock.patch.object(sys, 'argv', ['daily_brief.py', '--feeds-only']), redirect_stdout(io.StringIO()) as log:
                self.assertEqual(wb.main(), 0)
            self.assertEqual(json.loads(out_file.read_text()), {'asOf': '2000-01-01'})
        self.assertIn('- Federal Reserve issues FOMC statement | https://www.federalreserve.gov/a', log.getvalue())


if __name__ == '__main__':
    unittest.main()
