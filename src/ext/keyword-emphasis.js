// One rule for static screens and text replaced by timers, counters and tutorials.
(function(root){
 'use strict';
 const pattern=()=>/\b(?:study[\s\u00a0-]+sessions?|breaks?|bricks?|plots?|roads?|residential|commercial|industrial)\b/gi;
 const breakPattern=()=>/\bbreaks?\b/gi;
 // Preserve the existing end-session action label rather than newly emphasizing it.
 const skip='.build-tool-label,.sc-pill,.sc-step-label,[data-brick-inline],.sc-brick-card,.sc-brand,[data-name="End-session"],h1,h2,h3,h4,h5,h6,[role="heading"],script,style,textarea,input,select,option,svg,canvas,[contenteditable],.website-input,.browser-input';
 const breakSkip='.build-tool-label,script,style,textarea,input,select,option,svg,canvas,[contenteditable],.website-input,.browser-input';
 function iconFor(term){
  const key=term.toLowerCase().replace(/[\s\u00a0-]+/g,' ');
  if(/^breaks?$/.test(key))return 'assets/keyword-break.svg?v=filled-c-steam-1';
  if(/^bricks?$/.test(key))return 'assets/bricks.svg?v=original-brick-1';
  if(/^plots?$/.test(key))return 'assets/keyword-plot.svg?v=duotone-c-1';
  if(/^roads?$/.test(key))return 'assets/road.svg?v=duotone-c-1';
  if(/^study sessions?$/.test(key))return 'assets/keyword-study-block.svg?v=duotone-c-1';
  if(['residential','commercial','industrial'].includes(key))return 'assets/tool-'+key+'.svg?v=duotone-c-1';
  return '';
 }
 function addIcon(strong,term,previous){
  const src=iconFor(term);if(!src||Array.from(strong.childNodes).some(n=>n.className==='study-keyword-icon'))return false;
  // Replace an existing inline currency icon instead of displaying two.
  if(previous?.nodeType===1&&previous.tagName.toLowerCase()==='img'&&previous.getAttribute('src')===src)previous.remove();
  const icon=strong.ownerDocument.createElement('img');icon.className='study-keyword-icon';icon.src=src;icon.alt='';icon.setAttribute('aria-hidden','true');
  strong.className=(strong.className||'')+' study-keyword study-icon-keyword';
  const isBreak=/^breaks?$/i.test(term);
  if(isBreak)strong.className+=' study-break-keyword';
  // Every inline keyword uses the same trailing icon, on all screens and states.
  strong.append(icon);strong.className+=' study-keyword-icon-after';
  return true;
 }
 function emphasize(element,breakOnly=false){
  const excluded=breakOnly?breakSkip:skip;
  if(!element||element.nodeType!==1||element.closest(excluded))return 0;
  let changed=0;
  const doc=element.ownerDocument,walker=doc.createTreeWalker(element,4),texts=[];
  while(walker.nextNode())texts.push(walker.currentNode);
  for(const text of texts){
   if(!text.parentElement||text.parentElement.closest(excluded))continue;
   const bold=text.parentElement.closest('strong,b');
   if(bold){
    const term=bold.textContent.trim();
    if(!breakOnly||/^breaks?$/i.test(term)){
     if(addIcon(bold,term,bold.previousSibling))changed++;
     if(!breakPattern().test(term)||/^breaks?$/i.test(term))continue;
    }
   }
   // In a longer already-bold sentence, decorate only the Break word.
   const matches=[...text.data.matchAll(breakOnly||bold?breakPattern():pattern())];if(!matches.length)continue;
   const fragment=doc.createDocumentFragment();let start=0;
   for(const match of matches){
    fragment.append(doc.createTextNode(text.data.slice(start,match.index)));
    const strong=doc.createElement('strong');strong.className='study-keyword';
    strong.textContent=match[0];
    addIcon(strong,match[0],text.data.slice(0,match.index).trim()===''?text.previousSibling:null);
    fragment.append(strong);
    start=match.index+match[0].length;
   }
   fragment.append(doc.createTextNode(text.data.slice(start)));text.replaceWith(fragment);changed+=matches.length;
  }
  return changed;
 }
 root.StudyCityKeywords={emphasize,pattern,iconFor};
 if(!root.document||typeof root.MutationObserver!=='function')return;
 const doc=root.document;
 function start(){
  const city=doc.body.dataset.keywordScope==='city';
  const scope='#screenSurface,#bricksGuide,#popupLayer,#prototypeTestControls,#studyCompleteNotice';
  const apply=()=>{let changed=emphasize(doc.body,true);if(city)changed+=emphasize(doc.body);else doc.querySelectorAll(scope).forEach(el=>{changed+=emphasize(el);});if(changed)root.dispatchEvent(new Event('study-city-keywords'));};
  const options={childList:true,characterData:true,subtree:true};
  const observer=new root.MutationObserver(()=>{
   // Disconnect while wrapping text so our own <strong> nodes don't trigger a loop.
   observer.disconnect();apply();observer.observe(doc.body,options);
  });
  apply();observer.observe(doc.body,options);
 }
 if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',start,{once:true});else start();
})(globalThis);
