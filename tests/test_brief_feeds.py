"""Checks for scripts/brief_feeds.py with recorded-style payloads (no network)."""
import json
import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'scripts'))
import brief_feeds as bf  # noqa: E402

BOC_RSS = b"""<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Press releases</title>
<item><title>Bank of Canada raises policy rate by 25 basis points to 2&#190;%</title>
<link>https://www.bankofcanada.ca/2026/12/fad-press-release-2026-12-09/</link><pubDate>Wed, 09 Dec 2026 14:45:00 +0000</pubDate>
<description><![CDATA[<p>The Bank of Canada today increased its target for the overnight rate to 2&frac34;%.</p>]]></description></item>
<item><title>An older release</title><link>https://www.bankofcanada.ca/2026/10/old/</link>
<pubDate>Wed, 28 Oct 2026 14:45:00 GMT</pubDate><description>Old.</description></item>
</channel></rss>"""
STATCAN_ATOM = b"""<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom"><title>The Daily</title>
<entry><title type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml">Consumer Price Index, <span class="refper">November 2026</span></div></title><link href="https://www150.statcan.gc.ca/n1/daily-quotidien/261210/dq261210a-eng.htm"/>
<updated>2026-12-10T13:30:00Z</updated><summary>The CPI rose 3.2% year over year in November.</summary></entry>
<entry><title>Aquaculture statistics, 2025</title><link href="https://www150.statcan.gc.ca/n1/daily-quotidien/261210/dq261210c-eng.htm"/>
<updated>2026-12-10T13:30:00Z</updated><summary>Aquaculture.</summary></entry>
<entry><title>Labour Force Survey, November 2026</title><link href="https://www150.statcan.gc.ca/n1/daily-quotidien/261204/dq261204a-eng.htm"/>
<updated>2026-12-04T13:30:00Z</updated><summary>Employment rose.</summary></entry>
</feed>"""
FED_RSS = b"""<rss version="2.0"><channel><item><title>Federal Reserve issues FOMC statement</title>
<link><![CDATA[https://www.federalreserve.gov/newsevents/pressreleases/monetary20261209a.htm]]></link>
<pubDate><![CDATA[Wed, 9 Dec 2026 19:00:00 GMT]]></pubDate><description><![CDATA[Federal Reserve issues FOMC statement]]></description></item></channel></rss>"""
CBC_RSS = b"""<rss version="2.0"><channel>
<item><title>Loonie slips as oil falls</title><link>http://www.cbc.ca/news/business/loonie-1.1</link><pubDate>Fri, 11 Dec 2026 20:00:00 GMT</pubDate><description>Not https.</description></item>
<item><title>TSX ends week lower</title><link>https://www.cbc.ca/news/business/tsx-1.2</link><pubDate>Fri, 11 Dec 2026 22:00:00 GMT</pubDate><description>&lt;p&gt;Stocks ended lower.&lt;/p&gt;</description></item>
</channel></rss>"""


def feeds_fetch(url):
    if 'bankofcanada.ca/content_type' in url:
        return BOC_RSS
    if 'statcan' in url:
        return STATCAN_ATOM
    if 'federalreserve.gov' in url:
        return FED_RSS
    if 'theglobeandmail.com' in url:
        return CBC_RSS
    if 'globalnews.ca' in url:
        return b'<rss version="2.0"><channel><title>Money</title></channel></rss>'
    raise TimeoutError('timed out')  # the ECB feed is down in this test


DAYS = ['2025-12-31', '2026-12-03', '2026-12-04', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11']
CLOSES = [100.0, 110.0, 112.0, 111.0, 113.0, 112.5, 110.0, 109.56]
VALET_DAYS = ['2026-12-03', '2026-12-04', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11']


def chart():
    stamps = [int(datetime.fromisoformat(d + 'T14:30:00+00:00').timestamp()) for d in DAYS]
    return json.dumps({'chart': {'result': [{'meta': {'gmtoffset': -18000}, 'timestamp': stamps,
                                             'indicators': {'quote': [{'close': CLOSES}]}}]}}).encode()


def market_fetch(url):
    if 'query1.finance.yahoo.com' in url:
        if 'HSI' in url:
            raise RuntimeError('HTTP Error 429')
        return chart()
    if 'bankofcanada.ca/valet' in url:
        fx = [1.3650, 1.3700, 1.3720, 1.3750, 1.3780, 1.3790, 1.3800]
        yld = [3.20, 3.29, 3.30, 3.33, 3.35, 3.38, 3.41]
        policy = [2.5, 2.5, 2.5, 2.5, 2.75, 2.75, 2.75]
        rows = [{'d': d, 'FXUSDCAD': {'v': f'{a:.4f}'}, 'BD.CDN.10YR.DQ.YLD': {'v': f'{b:.2f}'}, 'V39079': {'v': f'{c:.2f}'}}
                for d, a, b, c in zip(VALET_DAYS, fx, yld, policy)]
        return json.dumps({'observations': rows}).encode()
    if 'fredgraph.csv?id=DGS10' in url:
        return b'observation_date,DGS10\n2026-12-03,4.00\n2026-12-04,4.06\n2026-12-07,4.08\n2026-12-08,.\n2026-12-08,4.10\n2026-12-09,4.12\n2026-12-10,4.15\n'
    if 'DFEDTARL' in url:
        return b'observation_date,DFEDTARL\n2026-12-10,4.00\n'
    if 'DFEDTARU' in url:
        return b'observation_date,DFEDTARU\n2026-12-10,4.25\n'
    raise AssertionError(url)


class Feeds(unittest.TestCase):
    def test_rss_and_atom_items_are_read_with_their_dates(self):
        boc = bf.parse_feed(BOC_RSS)
        self.assertEqual(boc[0]['title'], 'Bank of Canada raises policy rate by 25 basis points to 2¾%')
        self.assertEqual(boc[0]['summary'], 'The Bank of Canada today increased its target for the overnight rate to 2¾%.')
        self.assertEqual(boc[0]['published'], datetime(2026, 12, 9, 14, 45, tzinfo=timezone.utc))
        atom = bf.parse_feed(STATCAN_ATOM)
        self.assertEqual(atom[0]['url'], 'https://www150.statcan.gc.ca/n1/daily-quotidien/261210/dq261210a-eng.htm')
        self.assertEqual(atom[0]['title'], 'Consumer Price Index, November 2026')  # nested XHTML title
        self.assertEqual(atom[0]['published'], datetime(2026, 12, 10, 13, 30, tzinfo=timezone.utc))
        self.assertEqual(bf.parse_feed(CBC_RSS)[1]['summary'], 'Stocks ended lower.')

    def test_only_items_in_the_window_and_major_releases_become_citable_blocks(self):
        blocks, log, published = bf.feed_documents('2026-12-05', '2026-12-12', fetch=feeds_fetch)
        titles = [b['title'] for b in blocks]
        self.assertEqual(titles, ['Bank of Canada raises policy rate by 25 basis points to 2¾%', 'Federal Reserve issues FOMC statement',
                                  'Consumer Price Index, November 2026', 'TSX ends week lower', 'Loonie slips as oil falls'])
        self.assertEqual(blocks[4]['source'], 'https://www.cbc.ca/news/business/loonie-1.1')  # plain http upgraded
        self.assertEqual(log, ['Bank of Canada 1 of 2, newest 2026-12-09', 'Federal Reserve 1 of 1, newest 2026-12-09',
                               'Statistics Canada 1 of 3, newest 2026-12-10', 'European Central Bank failed (timed out)',
                               'The Globe and Mail 2 of 2, newest 2026-12-11',
                               'Global News Money empty (b\'<rss version="2.0"><channel><title>Money</title></channel></rss>\')'])
        first = blocks[0]
        self.assertEqual(first['type'], 'search_result')
        self.assertEqual(first['citations'], {'enabled': True})
        self.assertEqual(first['source'], 'https://www.bankofcanada.ca/2026/12/fad-press-release-2026-12-09/')
        self.assertEqual(first['content'][0]['text'], 'Bank of Canada, Wednesday December 9, 2026: The Bank of Canada today increased its target for the overnight rate to 2¾%.')
        self.assertEqual(blocks[1]['content'][0]['text'], 'Federal Reserve, Wednesday December 9, 2026: Federal Reserve issues FOMC statement')
        self.assertEqual(published['https://www.cbc.ca/news/business/tsx-1.2'], '2026-12-11')


class Markets(unittest.TestCase):
    def test_market_lines_are_computed_exactly_and_failures_are_logged(self):
        sources, log = bf.market_sources('2026-12-14', fetch=market_fetch)
        yahoo, boc, fred = sources
        self.assertEqual(yahoo['url'], bf.YAHOO_PAGE)
        self.assertEqual(yahoo['quotes'][0], 'S&P/TSX Composite: closed at 109.56 on Friday; down 0.4% on the day, '
                                             'down 2.2% over five trading days and up 9.6% so far this year.')
        self.assertIn('U.S. crude oil (WTI futures): US$109.56 a barrel at the close on Friday; down 2.2% over five trading days '
                      'and up 9.6% so far this year.', yahoo['quotes'])
        self.assertEqual(len(yahoo['quotes']), 5)  # Hang Seng failed
        self.assertEqual(boc['quotes'], [
            'Canadian dollar: 72.46 U.S. cents (US$1 = C$1.3800) on Friday, Bank of Canada daily rate; down 0.7% against the U.S. dollar over the past week.',
            'Government of Canada 10-year bond yield: 3.41% on Friday; up 12 basis points over the past week.',
            'Bank of Canada policy interest rate (target for the overnight rate): 2.75%.'])
        self.assertEqual(fred['quotes'], ['U.S. 10-year Treasury yield: 4.15% on Thursday; up 15 basis points over the past week.',
                                          'U.S. federal funds target range: 4% to 4.25%.'])
        self.assertIn('Hang Seng failed (HTTP Error 429)', log)
        self.assertIn('markets 5 of 6', log)
        self.assertEqual(yahoo['pageAge'], '2026-12-11')

    def test_stale_market_data_is_left_out(self):
        sources, log = bf.market_sources('2027-01-20', fetch=market_fetch)
        self.assertEqual([s['url'] for s in sources], [bf.BOC_PAGE, bf.FRED_PAGE])  # only the policy and target rates remain
        self.assertEqual(sources[0]['quotes'], ['Bank of Canada policy interest rate (target for the overnight rate): 2.75%.'])
        self.assertIn('S&P/TSX Composite stale', log)

    def test_market_lines_become_citable_blocks_for_research(self):
        sources, _ = bf.market_sources('2026-12-14', fetch=market_fetch)
        blocks = bf.market_documents(sources)
        self.assertEqual(blocks[0]['source'], bf.YAHOO_PAGE)
        self.assertEqual(len(blocks[0]['content']), 5)
        self.assertTrue(all(b['citations'] == {'enabled': True} for b in blocks))


class Links(unittest.TestCase):
    def test_relative_and_plain_http_links_are_made_absolute_https(self):
        base = 'https://www150.statcan.gc.ca/n1/rss/dai-quo/0-eng.atom'
        self.assertEqual(bf.absolute('/n1/daily-quotidien/261211/dq261211b-eng.htm', base),
                         'https://www150.statcan.gc.ca/n1/daily-quotidien/261211/dq261211b-eng.htm')
        self.assertEqual(bf.absolute('dq261211b-eng.htm', 'https://www150.statcan.gc.ca/n1/daily-quotidien/261211/'),
                         'https://www150.statcan.gc.ca/n1/daily-quotidien/261211/dq261211b-eng.htm')
        self.assertEqual(bf.absolute('http://www.cbc.ca/news/x', base), 'https://www.cbc.ca/news/x')
        atom = b'<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Building permits, October 2026</title><link href="/n1/daily-quotidien/261211/dq261211b-eng.htm"/><updated>2026-12-11T08:30:00-05:00</updated></entry></feed>'
        self.assertEqual(bf.parse_feed(atom, base)[0]['url'], 'https://www150.statcan.gc.ca/n1/daily-quotidien/261211/dq261211b-eng.htm')


class Rss1(unittest.TestCase):
    def test_bank_of_canada_rss_1_items_and_opinion_columns(self):
        rdf = (b'<?xml version="1.0"?><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/" '
               b'xmlns:dc="http://purl.org/dc/elements/1.1/"><channel rdf:about="https://www.bankofcanada.ca/"><title>Press releases</title></channel>'
               b'<item rdf:about="https://www.bankofcanada.ca/2026/12/fad-press-release-2026-12-09/"><title>Bank of Canada raises the policy rate by 25 basis points</title>'
               b'<link>https://www.bankofcanada.ca/2026/12/fad-press-release-2026-12-09/</link><description>The Bank of Canada today increased its target.</description>'
               b'<dc:date>2026-12-09T09:45:00-05:00</dc:date></item></rdf:RDF>')
        items = bf.parse_feed(rdf, 'https://www.bankofcanada.ca/content_type/press-releases/feed/')
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]['title'], 'Bank of Canada raises the policy rate by 25 basis points')
        self.assertEqual(items[0]['url'], 'https://www.bankofcanada.ca/2026/12/fad-press-release-2026-12-09/')
        self.assertEqual(items[0]['published'].isoformat(), '2026-12-09T09:45:00-05:00')
        self.assertTrue(bf.OPINION.search('https://www.theglobeandmail.com/business/commentary/article-new-centrism/'))
        self.assertIsNone(bf.OPINION.search('https://www.theglobeandmail.com/business/article-bc-oil-gas-royalties/'))


if __name__ == '__main__':
    unittest.main()
