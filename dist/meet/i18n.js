// Interface wording for the meeting pages, in English and Traditional Chinese.
// Used by the build and by the browser, so every label has one home.
export const UI = {
  en: {
    skip: 'Skip to content', brand: 'TickerLantern', home: 'TickerLantern home',
    nav: { conversations: 'Conversations', plan: 'Plan', markets: 'Markets', library: 'Library' },
    present: 'Present', search: 'Search', meeting: 'Meeting', otherLang: '繁中', otherLangTitle: '閱讀繁體中文版',
    foot: { line: 'Education, not advice. Illustrations rest on the assumptions shown and are not forecasts. Investment returns are not guaranteed and values can fall.', glossary: 'Glossary and phrasebook', sources: 'Sources and method', research: 'Research desk', about: 'About', policy: 'Corrections policy', design: 'Design system', contact: 'Contact', install: 'Works offline once opened' },
    view: { label: 'View', client: 'Client', advisor: 'Advisor' },
    add: 'Add to meeting', added: 'In today’s meeting', presentCard: 'Present this card', copy: 'Copy link', copied: 'Link copied',
    numbers: 'See the numbers', numbersHide: 'Hide the numbers', more: 'Show me more', moreHide: 'Show less', settings: 'More settings', reset: 'Reset',
    takeaway: 'In plain words', assumptions: 'What this assumes', fine: 'Assumptions and sources', sources: 'Sources', asOf: 'as of', readOn: 'read on', stale: 'May be out of date', staleHelp: 'This figure is older than its review date. Check the source before relying on it.', noSources: 'No outside data: arithmetic on the inputs shown.',
    advisor: 'Advisor notes', advisorHint: 'Shown in Advisor view only. Never shown in Present mode or on the recap.', say: 'Say it simply', ask: 'Ask', objections: 'If they say', avoid: 'Take care', think: 'For the client to think about',
    prev: 'Previous', next: 'Next', deeper: 'Go deeper in the Library', allConversations: 'All conversations', proView: 'Open the Pro view',
    homeTitle: 'What did your client just ask?', homeDeck: 'Tap the question. One clear chart answers it, in English or Chinese, with your notes one tap away.', findLabel: 'Find a question', findPlaceholder: 'Type a word or two, such as GIC, retire, fees', everyone: 'Everyone', noMatch: 'No question matches those words.', searchAll: 'Search the whole library', playlists: 'Meeting playlists', playlistsDeck: 'A ready-made agenda for a common meeting. Open one, then add or remove cards.', cards: n => `${n} cards`, open: 'Open',
    convTitle: 'Conversations', convDeck: n => `${n} questions clients ask, each with one chart, a plain-language takeaway and advisor notes.`,
    planTitle: 'Plan', planDeck: 'The same cards with every input open, for working through numbers together.', planOpen: 'Open the calculator',
    marketsTitle: 'Markets', marketsDeck: 'A calm look at prices, for clients. The full valuation workbench is one tap away.',
    meetingTitle: 'Today’s meeting', meetingDeck: 'Line up the cards you want to show. The list is saved in this browser only.', agenda: 'Your agenda', agendaEmpty: 'Nothing here yet. Add cards from any conversation, or start from a playlist below.', startPresent: 'Start presenting', printRecap: 'Open the recap', clear: 'Clear the agenda', up: 'Move up', down: 'Move down', remove: 'Remove', usePlaylist: 'Use this playlist', addMore: 'Add another card',
    presentTitle: 'Present', presentHelp: 'Arrow keys or swipe to move. B blanks the screen. S turns the spotlight on. F is full screen. Esc leaves.', exit: 'Exit', blank: 'Blank screen', spotlight: 'Spotlight', full: 'Full screen', presentEmpty: 'There are no cards to present yet.', toMeeting: 'Build an agenda', of: (i, n) => `${i} of ${n}`, controls: 'Change the numbers',
    recapTitle: 'Meeting recap', recapDeck: 'What we looked at together. The amounts are hypothetical examples, not your accounts.', recapDate: 'Prepared', recapInputs: 'Numbers used', recapThink: 'Questions to think about', recapScan: 'Scan to open these charts again with the same numbers.', recapPrint: 'Print or save as PDF', recapEmpty: 'There is nothing to recap yet.', recapNote: 'Education, not advice. Every chart is labelled as historical data, a hypothetical example or current rules. Illustrations are not forecasts, and returns are not guaranteed.', recapOpen: 'Open this chart',
    glossaryTitle: 'Glossary and phrasebook', glossaryDeck: 'Plain-language meanings in English and Chinese, with a line you can say out loud in Cantonese.', glossaryFind: 'Find a term', sayAloud: 'Say it in Cantonese',
    methodTitle: 'Sources and method', methodDeck: 'Every figure the conversation cards quote, where it came from and when it was read.', figure: 'Figure', value: 'Value', source: 'Source', read: 'Read on',
    hub: 'Research desk', hubDeck: 'Deeper study material for advisors. It is kept apart from the meeting cards and never appears in Present mode.',
    offline: 'You are offline. Pages you have opened before still work.',
    tip: 'Details'
  },
  zh: {
    skip: '跳到主要內容', brand: 'TickerLantern', home: 'TickerLantern主頁',
    nav: { conversations: '客戶對話', plan: '規劃工具', markets: '市場', library: '資料庫' },
    present: '簡報', search: '搜尋', meeting: '會議', otherLang: 'English', otherLangTitle: 'Read this page in English',
    foot: { line: '本網站內容屬教育性質，並非投資建議。示意圖按所列假設計算，並非預測。投資回報並無保證，價值可升可跌。', glossary: '詞彙與常用說法', sources: '資料來源與計算方法', research: '研究專區', about: '關於本站', policy: '更正政策', design: '設計系統', contact: '聯絡', install: '開啟過的頁面可離線使用' },
    view: { label: '檢視模式', client: '客戶', advisor: '顧問' },
    add: '加入會議', added: '已加入今天的會議', presentCard: '簡報這張卡', copy: '複製連結', copied: '已複製連結',
    numbers: '查看數字', numbersHide: '收起數字', more: '了解更多', moreHide: '收起', settings: '更多設定', reset: '重設',
    takeaway: '簡單來說', assumptions: '計算假設', fine: '假設與資料來源', sources: '資料來源', asOf: '截至', readOn: '查閱日期', stale: '資料可能已過時', staleHelp: '這項數字已超過覆核日期。引用前請先查看資料來源。', noSources: '沒有使用外部數據：只按所示的輸入數字計算。',
    advisor: '顧問筆記', advisorHint: '只在顧問模式顯示，不會出現在簡報模式或會議摘要中。', say: '簡單地說', ask: '可以問', objections: '如果客戶說', avoid: '注意', think: '請客戶想一想',
    prev: '上一個', next: '下一個', deeper: '到資料庫深入了解', allConversations: '全部客戶對話', proView: '開啟專業版',
    homeTitle: '客戶剛才問了甚麼？', homeDeck: '點選問題，一張清晰的圖表即時回答，中英文皆可，顧問筆記一按即現。', findLabel: '尋找問題', findPlaceholder: '輸入一兩個字，例如 GIC、退休、收費', everyone: '所有人', noMatch: '找不到相符的問題。', searchAll: '搜尋整個資料庫', playlists: '會議流程', playlistsDeck: '為常見的會面預先編好的議程。開啟後可以再增減卡片。', cards: n => `${n}張卡`, open: '開啟',
    convTitle: '客戶對話', convDeck: n => `${n}個客戶常問的問題，每個都配有一張圖表、一段淺白的重點和顧問筆記。`,
    planTitle: '規劃工具', planDeck: '同樣的卡片，但所有輸入項目全部打開，方便一起計算。', planOpen: '開啟計算工具',
    marketsTitle: '市場', marketsDeck: '為客戶而設、平實的估值概覽。完整的估值工作台一按即達。',
    meetingTitle: '今天的會議', meetingDeck: '排好你想展示的卡片。清單只會儲存在這個瀏覽器內。', agenda: '你的議程', agendaEmpty: '這裏暫時沒有卡片。可以從任何客戶對話加入，或在下面選一個會議流程開始。', startPresent: '開始簡報', printRecap: '開啟會議摘要', clear: '清空議程', up: '上移', down: '下移', remove: '移除', usePlaylist: '使用這個流程', addMore: '再加一張卡',
    presentTitle: '簡報', presentHelp: '用方向鍵或滑動切換。按B令畫面變黑，按S開啟聚光燈，按F全螢幕，按Esc離開。', exit: '離開', blank: '黑屏', spotlight: '聚光燈', full: '全螢幕', presentEmpty: '暫時沒有可以簡報的卡片。', toMeeting: '編排議程', of: (i, n) => `第${i}張，共${n}張`, controls: '更改數字',
    recapTitle: '會議摘要', recapDeck: '我們今天一起看過的內容。金額只是假設例子，並非你的戶口資料。', recapDate: '製作日期', recapInputs: '所用數字', recapThink: '請想一想', recapScan: '掃描二維碼，以相同的數字重新開啟這些圖表。', recapPrint: '列印或儲存為PDF', recapEmpty: '暫時沒有可以摘要的內容。', recapNote: '本摘要屬教育性質，並非投資建議。每張圖表均標明是歷史數據、假設例子或現行規則。示意圖並非預測，回報並無保證。', recapOpen: '開啟這張圖表',
    glossaryTitle: '詞彙與常用說法', glossaryDeck: '中英文的淺白解釋，並附上一句可以直接用廣東話說出來的話。', glossaryFind: '尋找詞彙', sayAloud: '廣東話可以這樣說',
    methodTitle: '資料來源與計算方法', methodDeck: '客戶對話卡片引用的每一項數字、其來源和查閱日期。', figure: '項目', value: '數值', source: '來源', read: '查閱日期',
    hub: '研究專區', hubDeck: '供顧問深入研究的資料，與會議卡片分開存放，不會在簡報模式出現。',
    offline: '你現在處於離線狀態。之前開啟過的頁面仍然可以使用。',
    tip: '詳情'
  }
};

/** URL of a page in a language: zh pages live under /zh. */
export const href = (path, lang) => (lang === 'zh' ? (path === '/' ? '/zh/' : '/zh' + path) : path);
export const cardPath = slug => `/conversations/${slug}`;
