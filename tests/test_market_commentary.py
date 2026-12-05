"""Checks for scripts/market_commentary.py that need no network or API key."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'scripts'))
import market_commentary as mc  # noqa: E402

MARKET = {'rows': [
    {'id': 'sp500', 'name': 'S&P 500', 'region': 'North America', 'pe': 17.7, 'mean': 19.1, 'asOf': '2026-11-06', 'comparable': True},
    {'id': 'russell2000', 'name': 'Russell 2000', 'region': 'North America', 'pe': 23.85, 'mean': 23.33, 'asOf': '2026-10-28', 'comparable': True},
    {'id': 'japan', 'name': 'MSCI Japan', 'region': 'Asia', 'pe': 15.0, 'mean': 14.0, 'asOf': '2026-11-01', 'comparable': False},
]}


def good():
    return {
        'en': {'headline': '1 of 2 markets sits above its ten-year average',
               'points': ['Russell 2000 is at 23.9 times expected earnings against 23.3, about 2% above.',
                          'S&P 500 is at 17.7 against 19.1, about 7% below.',
                          'A valuation gap says little about the next year or two.']},
        'zh': {'headline': '2個市場中有1個高於十年平均',
               'points': ['羅素2000指數為預期盈利的23.9倍，平均為23.3倍，高約2%。',
                          '標普500指數為17.7倍，平均為19.1倍，低約7%。',
                          '估值差距對未來一兩年的走勢參考價值不大。']},
    }


class Inputs(unittest.TestCase):
    def test_only_comparable_readings_rounded_like_the_page(self):
        inputs = mc.build_inputs(MARKET, None)
        self.assertEqual([x['market'] for x in inputs['readings']], ['Russell 2000', 'S&P 500'])
        self.assertEqual(inputs['readings'][0]['forward_pe_now'], '23.9')  # toFixed(1) of 23.85
        self.assertEqual(inputs['readings'][1]['gap_percent'], '7')
        self.assertEqual((inputs['above_average'], inputs['at_or_below_average']), (1, 1))
        self.assertEqual(mc.fmt(12.5, 0), '13')  # ties away from zero, as Number.prototype.toFixed

    def test_changes_since_the_previous_note(self):
        previous = {'generatedAt': '2026-12-01T00:00:00Z', 'inputs': {'rows': [{'id': 'sp500', 'pe': 18.2, 'mean': 19.1}]}}
        sp = mc.build_inputs(MARKET, previous)['readings'][1]
        self.assertEqual((sp['previous_forward_pe'], sp['change_since_previous'], sp['direction_since_previous']), ('18.2', '0.5', 'lower'))


class Checks(unittest.TestCase):
    def setUp(self):
        self.inputs = mc.build_inputs(MARKET, None)

    def test_a_faithful_note_passes(self):
        self.assertEqual(mc.check(good(), self.inputs), [])

    def test_invented_figures_are_rejected(self):
        reply = good(); reply['en']['points'][1] = 'S&P 500 is at 17.7 against 19.1, about 8% below.'
        self.assertTrue(any('not in the readings' in p for p in mc.check(reply, self.inputs)))

    def test_languages_must_quote_the_same_figures(self):
        reply = good(); reply['zh']['points'][1] = '標普500指數為17.7倍，平均為19.1倍。'
        self.assertTrue(any('same figures' in p for p in mc.check(reply, self.inputs)))

    def test_names_advice_and_simplified_chinese_are_rejected(self):
        for lang, i, text, word in [('en', 2, 'Some investors buy when prices dip.', 'buy'),
                                    ('en', 2, 'Funds from Vanguard track these.', 'Vanguard'),
                                    ('zh', 2, '投資者應該留意。', '應該'),
                                    ('zh', 2, '这个市场。', 'Simplified')]:
            reply = good(); reply[lang]['points'][i] = text
            self.assertTrue(any(word in p for p in mc.check(reply, self.inputs)), text)

    def test_shape_is_enforced(self):
        reply = good(); reply['en']['points'] = ['Only one point.']
        self.assertTrue(mc.check(reply, self.inputs))
        self.assertTrue(mc.check({'en': 'x'}, self.inputs))

    def test_market_is_read_from_the_generated_module(self):
        text = 'export const FACTS = {};\nexport const MARKET = {"publishedAt":"x","rows":[]};\n'
        self.assertEqual(mc.market_from_facts(text), {'publishedAt': 'x', 'rows': []})


if __name__ == '__main__':
    unittest.main()
