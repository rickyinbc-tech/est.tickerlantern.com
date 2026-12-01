// Library filters: topic, life stage and account type. (Words go in the search box above the list.)
// The guide list is plain HTML; this adds the controls above it in the page's
// language and hides guides that do not match. Tags come from
// /research/library-tags.json, written by the build from each guide's category.
const zh = document.documentElement.lang.startsWith('zh');
const T = (en, hant) => (zh ? hant : en);
const GROUPS = [
  ['topic', T('Topic', '主題'), [['cash', T('Saving and cash flow', '儲蓄與現金流')], ['invest', T('Investing', '投資')], ['tax', T('Tax and accounts', '稅務與賬戶')], ['home', T('Housing', '房屋')], ['debt', T('Debt and credit', '債務與信貸')], ['retire', T('Retirement', '退休')], ['family', T('Family and education', '家庭與教育')], ['protect', T('Insurance and reserves', '保險與儲備')]]],
  ['stage', T('Life stage', '人生階段'), [['start', T('Starting out', '剛起步')], ['build', T('Building wealth', '累積財富')], ['pre', T('Nearing retirement', '臨近退休')], ['retired', T('Retired', '已退休')]]],
  ['account', T('Account', '賬戶'), [['tfsa', 'TFSA'], ['rrsp', 'RRSP / RRIF'], ['fhsa', 'FHSA'], ['resp', 'RESP'], ['nonreg', T('Non-registered', '非註冊')]]]
];
const list = document.querySelector('#planning-guides');
if (list) {
  const tags = await fetch('/research/library-tags.json').then(r => r.json()).catch(() => null);
  if (tags) {
    const items = [...list.querySelectorAll('article.planning-topic')].map(el => { const slug = (el.querySelector('a[href*="/research/"]')?.getAttribute('href') || '').split('/').pop(); return { el, tags: tags[slug] || [] }; });
    const chosen = { topic: '', stage: '', account: '' }, bar = document.createElement('div'), count = document.createElement('p'), more = list.querySelector('details.planning-more');
    bar.className = 'ml-libfilter';
    for (const [key, label, options] of GROUPS) {
      const group = document.createElement('div'), name = document.createElement('span'); group.setAttribute('role', 'group'); group.setAttribute('aria-label', label); name.textContent = label; group.append(name);
      for (const [value, text] of [['', T('All', '全部')], ...options]) { const b = document.createElement('button'); b.type = 'button'; b.className = 'ml-chip'; b.dataset.group = key; b.dataset.value = value; b.setAttribute('aria-pressed', String(value === '')); b.textContent = text; group.append(b); }
      bar.append(group);
    }
    count.className = 'ml-libcount'; count.setAttribute('role', 'status'); bar.append(count);
    const heading = list.querySelector('.guide-list-heading'); if (heading) heading.after(bar); else list.prepend(bar);
    const apply = () => {
      const active = chosen.topic || chosen.stage || chosen.account; let shown = 0;
      for (const item of items) { const ok = (!chosen.topic || item.tags.includes(chosen.topic)) && (!chosen.stage || item.tags.includes(chosen.stage)) && (!chosen.account || item.tags.includes(chosen.account)); item.el.hidden = !ok; if (ok) shown++; }
      if (active && more) more.open = true;
      count.textContent = active ? T(`${shown} of ${items.length} guides`, `${items.length}篇指南中的${shown}篇`) : T(`${items.length} guides`, `共${items.length}篇指南`);
    };
    bar.addEventListener('click', e => { const b = e.target.closest('[data-group]'); if (!b) return; chosen[b.dataset.group] = b.dataset.value; for (const other of bar.querySelectorAll(`[data-group="${b.dataset.group}"]`)) other.setAttribute('aria-pressed', String(other === b)); apply(); });
    apply();
  }
}
