"""The gauge's AAII feed reader (scripts/sentiment_gauge.py): standard library only."""
import sys
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'scripts'))
import sentiment_gauge as G  # noqa: E402

ITEM = """<item><title>{title}</title><pubDate>{when}</pubDate><content:encoded><![CDATA[{body}]]></content:encoded></item>"""
FEED = """<?xml version="1.0"?><rss xmlns:content="http://purl.org/rss/1.0/modules/content/" version="2.0"><channel>{items}</channel></rss>"""
RESULTS = ("<p>This week's special question: They are too bullish: 24.5%</p><p>The bull-bear spread (bullish minus bearish sentiment) "
           "increased 11.8 percentage points to &#8211;8.9%.</p><p>This week's Sentiment Survey results:</p><ul><li>Bullish: 33.3%, up 2.6 points</li>"
           "<li>Neutral: 24.4%, up 6.7 points</li><li>Bearish: 42.2%, down 9.2 points</li></ul><p>Historical averages: Bullish: 37.5% Neutral: 31.0% Bearish: 31.5%</p>")


class WeekEnding(unittest.TestCase):
    def test_last_wednesday_before_the_post(self):
        self.assertEqual(G.week_ending(date(2026, 12, 10)), date(2026, 12, 9))    # Thursday release
        self.assertEqual(G.week_ending(date(2026, 12, 12)), date(2026, 12, 9))    # Saturday article
        self.assertEqual(G.week_ending(date(2026, 12, 8)), date(2026, 12, 2))     # Tuesday: last week's results
        self.assertEqual(G.week_ending(date(2026, 12, 9)), date(2026, 12, 2))     # Wednesday: this week not out yet


class Feed(unittest.TestCase):
    def test_reads_results_not_special_questions(self):
        xml = FEED.format(items=ITEM.format(title='AAII Sentiment Survey: Pessimism Backtracks', when='Sat, 21 Nov 2026 16:31:08 GMT', body=RESULTS))
        [row] = G.parse_feed(xml)
        self.assertEqual(row['week_ending'], date(2026, 11, 18))
        self.assertEqual((row['bullish'], row['neutral'], row['bearish']), (33.3, 24.4, 42.2))
        self.assertEqual(row['spread'], -8.9)

    def test_one_row_per_week_and_bad_totals_refused(self):
        bad = RESULTS.replace('Neutral: 24.4%', 'Neutral: 14.4%')
        items = ''.join([ITEM.format(title='A', when='Sat, 21 Nov 2026 16:31:08 GMT', body=RESULTS), ITEM.format(title='B', when='Fri, 20 Nov 2026 15:30:36 GMT', body=RESULTS),
                         ITEM.format(title='C', when='Sat, 14 Nov 2026 15:30:59 GMT', body=bad), ITEM.format(title='D', when='Mon, 16 Nov 2026 15:30:45 GMT', body='<p>No survey here.</p>')])
        rows = G.parse_feed(FEED.format(items=items))
        self.assertEqual([r['week_ending'] for r in rows], [date(2026, 11, 18)])

    def test_stated_spread_used_only_when_close(self):
        far = RESULTS.replace('to &#8211;8.9%', 'to &#8211;2.0%')
        [row] = G.parse_feed(FEED.format(items=ITEM.format(title='A', when='Sat, 21 Nov 2026 16:31:08 GMT', body=far)))
        self.assertEqual(row['spread'], -8.9)        # bullish minus bearish, since the stated figure disagrees


class Zones(unittest.TestCase):
    def test_zones(self):
        self.assertEqual([G.zone(v) for v in (10, 41.9, 42, 63, 63.1)], ['pessimism', 'pessimism', 'neutral', 'neutral', 'optimism'])


if __name__ == '__main__':
    unittest.main()


class Economy(unittest.TestCase):
    def test_readings_and_comparisons(self):
        months = [f'{y}-{m:02d}-01' for y in range(1992, 2027) for m in range(1, 13)][:-1]
        series = {'UMCSENT': [(d, 80.0) for d in months[:-1]] + [(months[-1], 50.0)],
                  'RSAFS': [(d, 100 * 1.05 ** (i / 12)) for i, d in enumerate(months)],
                  'A191RL1Q225SBEA': [(d, 2.0) for d in months[::3][:-1]] + [(months[::3][-1], 4.3)],
                  'UNRATE': [(d, 5.0) for d in months[:-12]] + [(d, 4.0) for d in months[-12:]]}
        e = G.economy_from(series)
        self.assertEqual(e['consumerSentiment']['value'], 50.0); self.assertEqual(e['consumerSentiment']['previous'], 80.0)
        self.assertAlmostEqual(e['retailSales']['value'], 5.0, places=1); self.assertAlmostEqual(e['retailSales']['average'], 5.0, places=1)
        self.assertEqual(e['gdp']['value'], 4.3); self.assertEqual(e['gdp']['previous'], 2.0)
        self.assertEqual(e['unemployment']['value'], 4.0); self.assertEqual(e['unemployment']['previous'], 5.0)
        self.assertEqual(e['since'], '1993')
