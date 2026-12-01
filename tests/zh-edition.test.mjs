import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import worker from '../src/worker.js';

async function englishPages(dir='dist'){
 const out=[];
 for(const entry of await readdir(dir,{withFileTypes:true})){
  const path=join(dir,entry.name);
  if(entry.isDirectory()){if(path!=='dist/zh')out.push(...await englishPages(path));}
  else if(entry.name.endsWith('.html'))out.push(path);
 }
 return out;
}
const classes=html=>new Set([...html.matchAll(/class="([^"]*)"/g)].map(match=>match[1]));

test('every English page has a Chinese edition and both link to each other',async()=>{
 const pages=await englishPages();
 assert.ok(pages.length>300);
 for(const en of pages){
  const zh=en.replace(/^dist\//,'dist/zh/');
  assert.ok(existsSync(zh),zh);
  const [english,chinese]=await Promise.all([readFile(en,'utf8'),readFile(zh,'utf8')]);
  // Present mode has no site header: its own bar, drawn in the browser, carries the language link.
  if(!english.includes('class="ml-deck-shell"')){
   assert.match(english,/data-tl-lang="zh"/,en);
   assert.match(chinese,/data-tl-lang="en"/,zh);
  }
  // The Chinese edition is Traditional Chinese; /zh/ addresses are unchanged from the earlier Simplified edition.
  assert.match(chinese,/<html lang="zh-Hant"/,zh);
  assert.match(english,/hreflang="zh-Hant"/,en);
  assert.doesNotMatch(english+chinese,/zh-Hans|zh_CN/,en);
  assert.match(chinese,/<title>[^<]*[一-鿿]/,zh);
 }
});

test('translation leaves class names exactly as in the English markup',async()=>{
 for(const en of await englishPages()){
  const zh=en.replace(/^dist\//,'dist/zh/');
  const source=classes(await readFile(en,'utf8'));
  for(const name of classes(await readFile(zh,'utf8'))){
   if(name==='tl-translation-foot'||name==='tl-translation-banner')continue;
   assert.ok(source.has(name),`${zh}: class "${name}" is not in the English page`);
  }
 }
});

test('Chinese routes canonicalize like English routes',async()=>{
 for(const [from,to] of [['/zh','/zh/'],['/zh/index.html','/zh/'],['/zh/research','/zh/research/'],['/zh/about.html','/zh/about'],['/zh/research/annual-bills-sinking-fund.html','/zh/research/annual-bills-sinking-fund']]){
  const response=await worker.fetch(new Request('https://tickerlantern.com'+from),{});
  assert.equal(response.status,308,from);
  assert.equal(response.headers.get('Location'),'https://tickerlantern.com'+to);
 }
});

test('Chinese structured-note and GIC pages are served by the notes study',async()=>{
 for(const path of ['/zh/notes/research','/zh/notes','/zh/notes/TLN16727','/zh/gics','/zh/indices/SOLCD265','/zh/probabilities','/zh/sources']){
  let forwarded;
  const response=await worker.fetch(new Request('https://tickerlantern.com'+path),{NOTES_RESEARCH:{fetch:async request=>{forwarded=new URL(request.url).pathname;return new Response('study',{headers:{'Content-Type':'text/plain'}});}}});
  assert.equal(response.status,200,path);
  assert.equal(forwarded,path);
 }
 const slash=await worker.fetch(new Request('https://tickerlantern.com/zh/gics/'),{});
 assert.equal(slash.status,308);
 assert.equal(slash.headers.get('Location'),'https://tickerlantern.com/zh/gics');
});

test('Chinese pages link to the Chinese structured-note and GIC pages',async()=>{
 // Product research is kept off the meeting pages; the research desk is where it is linked from.
 const html=await readFile('dist/zh/analysis.html','utf8');
 assert.match(html,/href="\/zh\/notes\/research"/);
 assert.match(html,/href="\/zh\/gics"/);
 assert.doesNotMatch(html,/href="\/(?:notes|gics)\b/);
 assert.doesNotMatch(await readFile('dist/zh/index.html','utf8'),/href="\/(?:zh\/)?(?:notes|gics)\b/);
});

test('Chinese study pages get the Chinese search entry',async()=>{
 const {zhSearchLink}=await import('../src/search-navigation.js');
 assert.match(zhSearchLink,/href="\/zh\/search"/);
 assert.match(zhSearchLink,/<span>搜尋<\/span>/);
});

test('Present mode offers the other language from its own bar',async()=>{
 const script=await readFile('src/meet/present.js','utf8');
 assert.match(script,/dataset\.tlLang\s*=\s*lang === 'zh' \? 'en' : 'zh'/);
 assert.match(script,/href\('\/present', lang === 'zh' \? 'en' : 'zh'\)/);
});

test('the Chinese edition is Traditional Chinese throughout',async()=>{
 const {toHant}=await import('../scripts/hant.mjs');
 const visible=html=>html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,'').replace(/<[^>]+>/g,'\n');
 // Pages written by hand: none of these characters, which exist only in Simplified Chinese, may appear.
 const simplified=/[这们为时发国资产险储经济实观题风买卖让说动问间关开门东车长马见贝页鱼鸟龙书华与专业严个临丽举义乐习乡亏亚亲亿仅从仓仪众优传伤债倾偿儿兴养决况净减凭击创删剂剧办务励劳势区医协单卫厂厅历压县参双变听员响团园围图圆场坏块坚执扩扫扬护报拟拥择挥损换敌数断显晓暂机杀杂权条来杨极构枪检楼欢欧毕气汇汉汤沟没泪泽洁浅测浓涨渐湾湿满滤潜灭灯灵灾炉点炼烂烟烦烧热爱牵独献环现疗盐监盖盘矿码确祸离积称竞笔筹签简粮紧纠红纤约级纪纯纲纳纵纷纸纹纺线练组细织终绍绑结绕绘给络绝统继绩绪续维综缓编缘缩罗罚罢职联肃肠肤肿胀胁胆胜脉脏脑艰艺节苏荐荣药获营萨蓝虑虽补装规视览觉订讨讯训议讲记许论访证评识诉词译试诗诚话询该详误请诸诺读课谁调谈谋谓谢谨贡财责贤败账货质贩贪贫购贯贵贷贸费贺赁赋赌赎赏赔赖赚赛赞赠赶趋跃践轨转轮软轻载辅辆辈辉辞辩边达迁过迈运还进远违连迟适选递逻遗邮邻释针钉钓钞钟钢钥钱铁铃铅铜铝银铺链销锁锅错键镇镜闪闭闲闹闻阅队阳阴阵阶际陆陈随隐难顶项顺须顾顿预领频颗颜额饭饮饰饱馆驱驶驻驾验骑骗鸡鸣黄齐齿龄]/;
 for(const page of ['dist/zh/index.html','dist/zh/conversations/keep-it-in-a-gic.html','dist/zh/conversations/markets-dropped.html','dist/zh/conversations/when-to-start-cpp.html','dist/zh/plan.html','dist/zh/markets.html','dist/zh/meeting.html','dist/zh/glossary.html','dist/zh/sources-and-method.html','dist/zh/analysis.html','dist/zh/research/index.html','dist/zh/research/annual-bills-sinking-fund.html','dist/zh/about.html','dist/zh/valuations.html','dist/zh/search.html']){
  const text=visible(await readFile(page,'utf8')),found=text.match(simplified);
  assert.equal(found,null,`${page}: Simplified character ${found&&found[0]} near "${found?text.slice(Math.max(0,found.index-20),found.index+20):''}"`);
 }
 // Converted library text: converting it again must change nothing, so no Simplified wording is left to convert.
 for(const page of ['dist/zh/research/annual-bills-sinking-fund.html','dist/zh/research/retirement-sequence-risk.html','dist/zh/research/banks.html']){
  const main=(await readFile(page,'utf8')).match(/<main\b[\s\S]*<\/main>/)[0];
  for(const line of visible(main).split('\n'))if(/[一-鿿]/.test(line))assert.equal(toHant(line),line,page);
 }
 for(const file of ['dist/zh/search-index.json','dist/zh-locales/research-annual-bills-sinking-fund.json']){
  const values=[];JSON.stringify(JSON.parse(await readFile(file,'utf8')),(key,value)=>{if(typeof value==='string'&&/[一-鿿]/.test(value))values.push(value);return value;});
  assert.ok(values.length>20,file);
  for(const value of values){const found=value.match(simplified);assert.equal(found,null,`${file}: Simplified character ${found&&found[0]} in "${value.slice(0,40)}"`);}
 }
 // Hong Kong wording and characters in converted text.
 assert.equal(toHant('里面的信息意味着显著的台湾平台账户'),'裏面的資訊意味着顯著的台灣平台賬戶');
 assert.equal(toHant('著名的共同基金随着养老金打印'),'著名的互惠基金隨着退休金列印');
});

test('library amounts are not labelled US dollars unless the English source says so',async()=>{
 const count=text=>(text.match(/美元/g)||[]).length;
 // A guide in Canadian dollars: no "美元" at all, in the page or in its runtime dictionary.
 assert.equal(count(await readFile('dist/zh/research/annual-bills-sinking-fund.html','utf8')),0);
 assert.equal(count(await readFile('dist/zh-locales/research-annual-bills-sinking-fund.json','utf8')),0);
 // A guide about a US-dollar investment keeps the term.
 assert.ok(count(await readFile('dist/zh/research/foreign-investment-cad-cost-acquisition-sale-exchange-rates.html','utf8'))>20);
 const {fixCurrency}=await import('../scripts/zh-currency.mjs');
 assert.equal(fixCurrency('Portfolio value · ends at $450,907.38','投资组合价值 · 结束于 450,907.38 美元'),'投资组合价值 · 结束于 450,907.38 元');
 assert.equal(fixCurrency('US$16.3 billion','163亿美元'),'163亿美元');
 assert.equal(fixCurrency('A dollar-cost averaging plan needs a cash buffer','美元成本平均计划需要现金缓冲'),'平均成本计划需要现金缓冲');
 assert.equal(fixCurrency('Assumed tax on each dollar of interest (%)','每美元利息的假定税款 (%)'),'每元利息的假定税款 (%)');
});
