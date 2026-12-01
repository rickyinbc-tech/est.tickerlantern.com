import {searchLink,zhSearchLink} from './search-navigation.js';
// The notes/GIC application draws its own header inside #root after the page
// loads, and redraws it on navigation. This keeps that header in step with the
// rest of the site: the search link beside the logo, and the site's current
// sections in place of the earlier names.
const SECTIONS={'/':['/conversations/','Conversations','客戶對話'],'/valuations':['/markets','Markets','市場'],'/research/':['/research/','Library','資料庫'],'/research/banks':['/analysis','Research desk','研究專區']};
function syncStudyHeader(){
  const header=document.querySelector('#root .tl-header__inner')||document.querySelector('.tl-header__inner');
  if(!header)return;
  const zh=/^\/zh(?:\/|$)/.test(location.pathname);
  if(!header.querySelector('.tl-search-link'))header.querySelector('.tl-brand')?.insertAdjacentHTML('afterend',zh?zhSearchLink:searchLink);
  if(!header.closest('#root'))return;
  for(const link of header.querySelectorAll('.tl-nav a[href]')){
    const path=link.getAttribute('href').replace(/^\/zh(?=\/|$)/,'')||'/',to=SECTIONS[path];
    if(!to)continue;
    const href=(zh?'/zh':'')+to[0],label=zh?to[2]:to[1];
    // Change the existing text node in place, so the application's own redraws still find it.
    if(link.getAttribute('href')!==href)link.setAttribute('href',href);
    if(link.firstChild&&link.firstChild.nodeType===3){if(link.firstChild.nodeValue!==label)link.firstChild.nodeValue=label;}else if(link.textContent!==label)link.textContent=label;
  }
}
syncStudyHeader();
const appRoot=document.querySelector('#root');
if(appRoot)new MutationObserver(syncStudyHeader).observe(appRoot,{childList:true,subtree:true,attributes:true,attributeFilter:['href'],characterData:true});

document.addEventListener('keydown',event=>{
  if(event.defaultPrevented||event.isComposing||event.altKey)return;
  const editing=event.target instanceof Element&&event.target.closest('input,textarea,select,[contenteditable="true"]');
  if((event.key==='/'&&!editing&&!event.metaKey&&!event.ctrlKey)||(event.key.toLowerCase()==='k'&&(event.metaKey||event.ctrlKey))){
    event.preventDefault();
    const input=document.querySelector('#site-search');
    if(input){input.focus();input.select();}else location.assign('/search');
  }
});
