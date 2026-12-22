'use strict';
(()=>{
 const standalone=matchMedia('(display-mode: standalone)');
 const installed=()=>standalone.matches||navigator.standalone;
 const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const android=/Android/.test(navigator.userAgent);
 let promptEvent=null;
 function hide(){document.documentElement.classList.add('fmInstalled');document.querySelector('.installHint')?.remove()}
 if(installed())hide();
 window.addEventListener('beforeinstallprompt',e=>{
  e.preventDefault();promptEvent=e;
  if(document.querySelector('#panel[open] .installGuide'))guide();
 });
 window.addEventListener('appinstalled',()=>{
  promptEvent=null;hide();
  if(document.querySelector('#panel .installGuide'))document.getElementById('panel').close();
 });
 standalone.addEventListener?.('change',()=>{if(installed())hide()});
 function guide(){
  const content=node('div','installGuide'),badge=node('img');badge.src='/icon-192.png';badge.alt='';
  content.append(badge,node('h3','','TAPPED IN FM'),node('p','','Open your Feed straight from your Home Screen. Streaming and live activity need internet.'));
  if(promptEvent){
   const install=button('Install app',async()=>{
    if(!promptEvent)return;
    const e=promptEvent;promptEvent=null;install.disabled=true;
    try{await e.prompt();if((await e.userChoice).outcome==='accepted'){panel.close();return}}catch{}
    if(panel.open&&content.isConnected)guide();
   },'button primary');
   content.append(install);
  }else{
   const steps=ios?['Open tappedinfm.co.za in Safari.','Tap Share. If needed, tap More first.','Choose Add to Home Screen, enable Open as Web App if shown, then tap Add.']:
   android?['Open tappedinfm.co.za in Chrome.','Tap the ⋮ menu and choose Add to Home screen or Install app.','Confirm Install or Add.']:
   ['Open tappedinfm.co.za in Chrome or Edge.','Select the install icon in the address bar, or find Install in the browser menu.','On a Mac using Safari, choose File, then Add to Dock.'];
   const list=node('ol');for(const line of steps)list.append(node('li','',line));content.append(list);
  }
  modal('Add to Home Screen',content);
 }
 function action(){return button(ios?'Add to Home Screen':'Install app',guide,'fmLink installFM')}
 function offer(target){
  if(installed())return;
  try{if(localStorage.getItem('fm-hide-install'))return}catch{}
  const hint=node('div','installHint'),badge=node('img');badge.src='/icon-192.png';badge.alt='';
  const dismiss=button('×',()=>{hint.remove();try{localStorage.setItem('fm-hide-install','1')}catch{}},'dismissInstall');
  dismiss.setAttribute('aria-label','Dismiss installation suggestion');
  hint.append(badge,node('strong','','TAPPED IN FM'),action(),dismiss);target.append(hint);
 }
 window.fmInstall={action,offer};
 if('serviceWorker' in navigator&&location.hostname!=='tappedin-fm.vercel.app'){
  navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'}).catch(()=>{});
 }
})();
