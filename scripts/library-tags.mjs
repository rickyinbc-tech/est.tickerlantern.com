// Filter tags for the Library: one topic, any life stages and any account
// types per guide. Guides carry almost one category each (330 for 364
// guides), so the tags are read from the words of the category, title,
// address and description. The first matching topic wins, most specific first.
const TOPICS = [
  ['retire', /\bretire|\brrifs?\b|\bcpp\b|\bqpp\b|\boas\b|\bgis\b|pension|annuit|longevity|survivor|later-life|life table/],
  ['home', /\bhous(?:e|es|ing)\b|\bhome(?:s|buyers?|owners?)?\b|mortgage|\brent(?:al|ers?|ing|s)?\b|strata|dwelling|residence|property tax|down payment|\bfhsa\b|renovat|real estate|tenant|landlord/],
  ['family', /famil|child|\beducation|\bresps?\b|student|tuition|parental|caregiv|\brdsp\b|disabilit|\bestates?\b|inherit|\bgifts?\b|charit|donat|spous/],
  ['protect', /insur|protection|emergency|\breserves?\b|deposit (?:insurance|coverage)|\bcdic\b|fraud|scam|warranty|resilien|deductible|critical illness/],
  ['debt', /\bdebts?\b|\bloans?\b|credit (?:card|score|line|report|statistic|limit|settlement)|line of credit|borrow|\bcards?\b|instal?ment|refinanc|collateral|\bleas(?:e|es|ing)\b|arrears|overdraft|amortiz|promotional credit/],
  ['tax', /\btax|deduction|\brrsps?\b|\btfsas?\b|registered|withholding|capital (?:gain|loss)|income-tested|clawback|\bcra\b/],
  ['invest', /invest|\b(?:mutual|index|balanced|bond|equity|target-date) funds?\b|fund (?:fee|facts|unit|price|distribution|structure)|\bfunds? (?:and|or)\b|market|portfolio|\betfs?\b|\bbonds?\b|stocks?\b|dividend|allocation|\bfees?\b|\breturns?\b|dollar-cost|balanced|currenc|hedg|\bequity\b|volatil|risk (?:profile|rating|measure)|rebalanc|\bmer\b|\bindex(?:es|ed)?\b|yield|valuation|company|compound/]
];
const STAGES = [
  ['start', /student|tuition|first[- ]home|\bfhsa\b|career|\bpay\b|paycheque|budget|credit (?:card|score)|\brent|emergency|\bdebts?\b|\bcar\b|vehicle|\bleas(?:e|ing)\b|banking|saving|subscription|\bbills?\b|unemployment/],
  ['build', /invest|\bfunds?\b|mortgage|famil|child|\bresps?\b|\btax|\brrsps?\b|\btfsas?\b|insur|\bhome|portfolio|market|\bfees?\b|dividend|allocation|employee option|equity compensation|net worth|wealth/],
  ['pre', /\bretire|pension|\bcpp\b|\boas\b|\brrsps?\b|buyback|bridge|annuit|\bestates?\b|longevity|glide|target-date|sequence/],
  ['retired', /\bretire|\brrifs?\b|\boas\b|\bgis\b|\bcpp\b|withdraw|annuit|survivor|\bestates?\b|longevity|pension|sequence/]
];
const ACCOUNTS = [
  ['tfsa', /\btfsas?\b|tax-free (?:savings )?account/],
  ['rrsp', /\brrsps?\b|\brrifs?\b|\bhbp\b|\bllp\b|home buyers.? plan|pension adjustment/],
  ['fhsa', /\bfhsas?\b|first home savings/],
  ['resp', /\bresps?\b|education savings|\bcesg\b/],
  ['nonreg', /non-registered|taxable (?:account|savings|investing|investor)|capital (?:gain|loss)|dividend (?:tax|credit|withholding)|return of capital|adjusted cost|\bacb\b|fund distribution/]
];
const clean = text => text.toLowerCase().replace(/sinking fund|emergency fund|refund|fund the|funding|take-home/g, ' ');
/** Tags for one guide: [topic, ...stages, ...accounts]. The topic comes from the category, title and address only; the description adds too many passing mentions. */
export function libraryTags(guide) {
  const heading = clean(`${guide.category} ${guide.title} ${guide.slug.replace(/-/g, ' ')}`), all = clean(`${heading} ${guide.description || ''}`);
  const topic = TOPICS.find(([, words]) => words.test(heading))?.[0] || 'cash';
  return [topic, ...STAGES.filter(([, words]) => words.test(all)).map(([key]) => key), ...ACCOUNTS.filter(([, words]) => words.test(all)).map(([key]) => key)];
}
