'use strict'
// None of the legacy flight HUD's visibility rules apply to traversal.
window.SwingHUD=function(k){
 const root=document.createElement('aside')
 root.id='kestrel-hud'
 root.setAttribute('aria-label','Kestrel traversal')
 root.innerHTML=`
 <style>
 /* The ordinary walk hints are hidden here. Keep the map on the same
    layer and in one position as pointer lock changes. */
 body:has(> #kestrel-hud:not([hidden])) #minimap{--map-base:clamp(14px,2vw,22px)!important;will-change:transform}
 @media(max-width:1640px){body:has(> #kestrel-hud:not([hidden])) #minimap.big{--map-base:108px!important}}
 @media(max-width:920px){body:has(> #kestrel-hud:not([hidden])) #minimap{--map-base:108px!important}}
 #kestrel-hud{
  --burn:#ffbe61;--edge:clamp(20px,2.15vw,42px);
  position:fixed;inset:0;z-index:4;overflow:hidden;pointer-events:none;user-select:none;contain:layout paint;
  color:#fff;font:550 13px/1.25 "Segoe UI Variable","Segoe UI",system-ui,sans-serif;
  text-shadow:0 1px 3px #000c,0 0 9px #0b0c10bf
 }
 #kestrel-hud[hidden],#kestrel-hud [hidden],body:is(.choosing,.city-open,.photo-mode,.viewing,.city-framing) #kestrel-hud,
 body:has(> dialog[open]:not(.preparing),> #arrival:not([hidden],.preview)) #kestrel-hud{display:none!important}
 #kestrel-hud .kh-gauge,#kestrel-hud .kh-guide{
  position:absolute;bottom:max(var(--edge),env(safe-area-inset-bottom));
  isolation:isolate;white-space:nowrap
 }
 #kestrel-hud .kh-gauge{right:max(var(--edge),env(safe-area-inset-right));width:117px}
 @media(min-width:761px){
  body:has(> #mn-fps:not([hidden])) #kestrel-hud .kh-gauge{bottom:max(50px,env(safe-area-inset-bottom))}
 }
 #kestrel-hud .kh-exit{display:flex;align-items:center;justify-content:flex-end;gap:6px;
   pointer-events:auto;float:right;margin:8px -2px 0 0;padding:3px 2px;
   font:inherit;font-size:11px;font-weight:600;
   color:#fff;text-shadow:inherit;background:transparent}
 #kestrel-hud .kh-exit:is(:hover,:focus-visible){color:var(--burn);background:#111b25a8}
 #kestrel-hud .kh-exit kbd{font-size:10px;color:var(--burn);border-color:#ffbe6199}
 #kestrel-hud .kh-gauge:before,#kestrel-hud .kh-guide:before{
  content:"";position:absolute;inset:-45px -80px -55px;z-index:-1;
  background:radial-gradient(ellipse,#0a1018a8 0%,#0a10186b 36%,transparent 71%)
 }
 #kestrel-hud .kh-brand{display:flex;align-items:center;justify-content:flex-end;gap:7px;
  font-size:10px;font-weight:700;letter-spacing:.2em;padding-bottom:3px}
 #kestrel-hud .kh-brand svg{color:var(--burn);filter:drop-shadow(0 1px 1px #100b0699)}
 #kestrel-hud .kh-read{display:flex;align-items:baseline;justify-content:flex-end;gap:8px;
  font:700 10px/1 "Segoe UI Variable","Segoe UI",system-ui,sans-serif;letter-spacing:.12em}
 #kestrel-hud .kh-read b{font:650 36px/1 "Segoe UI Variable","Segoe UI",system-ui,sans-serif;
  letter-spacing:-.05em;font-variant-numeric:tabular-nums}
 #kestrel-hud .kh-read b{display:inline-flex;overflow:hidden;height:1em;line-height:1;align-self:center}
 #kestrel-hud .kh-read{align-items:center}
 #kestrel-hud .kh-read i{font:inherit;line-height:1;will-change:transform;white-space:pre;
   height:11em;display:block;width:.55em;text-align:center;letter-spacing:0;text-shadow:0 1px 3px #000b}
 #kestrel-hud .kh-meter{position:relative;display:block;margin-top:9px;height:3px;
   background:#ffffff52;box-shadow:0 1px 3px #03060973;transform:skewX(-24deg)}
 #kestrel-hud .kh-meter b{display:block;height:100%;background:var(--burn);
   transform-origin:0 0;transform:scaleX(0);transition:transform 86ms linear}
 #kestrel-hud .kh-meter:after{content:"";position:absolute;inset:0;
  background:repeating-linear-gradient(90deg,transparent 0 calc(10% - 1.5px),#1c1a18a8 calc(10% - 1.5px) 10%)}
 #kestrel-hud .kh-guide{left:50%;transform:translateX(-50%);text-align:center;
  padding:3px 0;opacity:1;transition:opacity .42s ease}
 #kestrel-hud .kh-guide:before{inset:-43px -100px -65px;
  background:radial-gradient(ellipse,#070b12bc 0%,#070b1280 40%,transparent 72%)}
 #kestrel-hud .kh-guide.kh-quiet{opacity:0}
 #kestrel-hud .kh-primary,#kestrel-hud .kh-keys,#kestrel-hud .kh-guide span,#kestrel-hud .kh-starts{
  display:flex;align-items:center;justify-content:center;gap:6px}
 #kestrel-hud .kh-primary{font-size:14px;font-weight:620;letter-spacing:.005em}
 #kestrel-hud .kh-primary i{width:3px;height:3px;border-radius:50%;background:var(--burn);margin:0 5px}
 #kestrel-hud .kh-keys{margin-top:9px;gap:clamp(10px,1.15vw,22px);
  font-size:12px;line-height:18px;font-weight:550;color:#fff}
 #kestrel-hud kbd{font-family:inherit;font-size:10.5px;font-weight:650;
  letter-spacing:.03em;opacity:1;line-height:17px;min-width:19px;text-align:center;
  border:1px solid #ffffffa1;border-radius:4px;background:#0d141da8;padding:0 4px;color:#fff}
 #kestrel-hud .kh-primary kbd{background:var(--burn);color:#23180d;text-shadow:none;
  border:0;font-weight:750;padding:0 6px;font-size:11px;line-height:20px;box-shadow:0 1px 4px #09060459}
 #kestrel-hud .kh-sony kbd{font-family:"Segoe UI Symbol",sans-serif;font-size:12px}
 #kestrel-hud .kh-starts{font-size:11px;gap:15px;margin-top:8px;color:#fff9ef}
 #kestrel-hud .kh-starts kbd{line-height:15px;min-width:17px;border-color:#ffbe6180;color:var(--burn)}
 #kestrel-hud .kh-pip{position:absolute;top:0;left:0;width:26px;height:26px;
  will-change:transform,opacity;overflow:hidden;opacity:0;color:white;transition:opacity .12s}
 #kestrel-hud .kh-pip path{stroke:currentColor;stroke-width:1.5;fill:none;stroke-linecap:round}
 #kestrel-hud .kh-pip circle{fill:var(--burn);stroke:#151515a8;stroke-width:1}
 /* Both targets occupy one small painted strip. Changing aim only
    translates it, so a roof never forces a new SVG raster in flight. */
 #kestrel-hud .kh-pip svg{display:block;width:52px;height:26px;will-change:transform}
 #kestrel-hud .kh-pip.kh-roof svg{transform:translate3d(-26px,0,0)}
 #kestrel-hud .kh-pip .kh-cap{stroke:var(--burn);stroke-width:2.2;stroke-linejoin:round}
 #kestrel-hud .kh-pip .kh-outline{stroke:#120e0cb5;stroke-width:4.2}
 #kestrel-hud .kh-guide{will-change:transform,opacity}
 @media(min-width:761px) and (min-height:421px){
  #kestrel-hud .kh-starts{will-change:opacity,transform}
  #kestrel-hud .kh-guide .kh-starts[hidden]{display:flex!important;opacity:0;transform:translate3d(0,-25px,0)}
  #kestrel-hud .kh-guide:has(.kh-starts[hidden]){transform:translate3d(-50%,25px,0)}
 }
 @media(max-width:1170px){#kestrel-hud .kh-optional{display:none!important}}
 @media(max-width:920px){
  #kestrel-hud{--edge:17px}
  #kestrel-hud .kh-gauge{width:98px}
  #kestrel-hud .kh-read b{font-size:29px}
  #kestrel-hud .kh-brand{font-size:9px;gap:4px}
  #kestrel-hud .kh-keys{gap:10px;font-size:11px}
 }
 @media(max-width:760px){
  #kestrel-hud .kh-gauge{bottom:auto;top:max(var(--edge),env(safe-area-inset-top))}
  #kestrel-hud .kh-guide{bottom:max(9px,env(safe-area-inset-bottom))}
  #kestrel-hud .kh-guide .kh-primary{font-size:13px}
  #kestrel-hud .kh-guide .kh-keys{margin-top:6px;gap:9px}
 }
 @media(max-width:515px){
  #kestrel-hud .kh-guide span{gap:4px}
  #kestrel-hud .kh-guide .kh-keys{flex-wrap:wrap;max-width:95vw;gap:3px 9px}
  #kestrel-hud .kh-guide .kh-starts{flex-wrap:wrap;gap:4px 9px}
  #kestrel-hud .kh-guide .kh-primary{font-size:12px;gap:4px}
  #kestrel-hud .kh-guide .kh-primary i{margin:0 1px}
  #kestrel-hud .kh-secondary{display:none!important}
  #kestrel-hud .kh-guide{width:95vw}
 }
 @media(max-width:375px),(max-height:420px){#kestrel-hud .kh-starts{display:none}}
 @media(max-width:390px){#kestrel-hud .kh-wide{display:none!important}}
 @media(prefers-reduced-motion:reduce){#kestrel-hud .kh-meter b,#kestrel-hud .kh-guide{transition:none}}
 </style>
 <div class="kh-gauge">
  <div class="kh-brand"><svg viewBox="0 0 28 16" width="23" height="14" fill="currentColor" aria-hidden="true">
    <path d="M0 1.3 11 5l3 4.7L17 5 28 1.3 21.4 7 18 7.5 14 15 10 7.5 6.6 7Z"/>
    <path d="M10 1.9 14 3l4-1.1L14 7Z"/></svg>KESTREL</div>
  <div class="kh-read"><b>0</b> MPH</div>
  <span class="kh-meter" aria-hidden="true"><b></b></span>
  <button class="kh-exit" type="button" aria-keyshortcuts="K" title="End swing" hidden><kbd>K</kbd>End swing</button>
 </div>
 <div class="kh-guide">
  <div class="kh-primary"></div>
  <div class="kh-keys"></div>
  <div class="kh-starts" hidden aria-hidden="true">
   <span><kbd>5</kbd> Street</span><span><kbd>6</kbd> Wall</span><span><kbd>7</kbd> Roof</span>
   <span><kbd>8</kbd> Alley</span><span><kbd>9</kbd> Times Sq</span><span><kbd>0</kbd> 665 Fifth</span>
  </div>
 </div>
 <div class="kh-pip" aria-hidden="true"><svg viewBox="0 0 52 26">
  <path d="M4.4 10.4a9 9 0 0 1 6-6m5.2 0a9 9 0 0 1 6 6"/>
  <path d="M21.6 15.6a9 9 0 0 1-6 6m-5.2 0a9 9 0 0 1-6-6"/>
  <circle cx="13" cy="13" r="2.75"/>
  <g transform="translate(26 0)">
  <path class="kh-cap kh-outline" d="M4.4 9 13 3 21.6 9"/>
  <path class="kh-cap" d="M4.4 9 13 3 21.6 9"/>
  <path d="M21.6 15.6a9 9 0 0 1-6 6m-5.2 0a9 9 0 0 1-6-6"/>
  <circle cx="13" cy="13" r="2.75"/>
  </g>
 </svg></div>`
 root.hidden=true
 document.body.appendChild(root)
 const get=q=>root.querySelector(q)
 const guide=get('.kh-guide'),primary=get('.kh-primary'),keys=get('.kh-keys'),starts=get('.kh-starts')
 const speed=get('.kh-read b'),meter=get('.kh-meter b'),pip=get('.kh-pip')
 const integrated=!!k.kestrel,exit=get('.kh-exit'),toggle=get('.kh-exit kbd')
 if(integrated){
   exit.hidden=false
   exit.onclick=()=>{if(!parked&&!k.kestrel.busy&&k.kestrel.active)k.kestrel.toggle()}
 }
 // Composite three prepainted digit strips. Avoid new glyph raster jobs
 // on the graphics thread each time the speed changes.
 speed.replaceChildren()
 const strips=Array.from({length:3},()=>{
   const reel=document.createElement('i')
   reel.setAttribute('aria-hidden','true')
   reel.textContent='0\n1\n2\n3\n4\n5\n6\n7\n8\n9\n '
   speed.append(reel)
   return reel
 })
 function digits(n){
   const value=String(n).padStart(3,' ')
   speed.setAttribute('aria-label',String(n))
   strips.forEach((el,i)=>{
     const y=value[i]===' '?10:Number(value[i])
     el.style.transform='translate3d(0,-'+y+'em,0)'
   })
 }
 digits(0)
 const point=new (k.T||window.THREE).Vector3()
 let pad=null,context='',quiet=false,age=0,last=-1,filtered=0,elapsed=0,visible=false,locked=false
 let wallGrace=0,roofTarget=false,parked=false
 // Only change legends when the traversal state or input device changes.
 const setHints=(kind,mode)=>{
  const switched=kind!==pad||(context==='air')!==(mode==='air')
  pad=kind;context=mode
  const sony=pad==='ps'
  guide.classList.toggle('kh-sony',sony)
  const [swing,zip,jump,drop,sprint,flip,reset]=sony?['R2','L2','×','○','L1','□','△']:
   pad?['RT','LT','A','B','LB','X','Y']:['LMB','RMB','Space','Shift','Q','E','R']
  const move=pad?'LS':'WASD',up=pad?'LS ↑':'W',slow=pad?'Half stick':'C'
  const key=t=>'<kbd>'+t+'</kbd>',dot='<i></i>'
  const hint=(keyName,name,size='')=>'<span class="'+size+'">'+key(keyName)+name+'</span>'
  const extra=(code,name)=>hint(code,name,'kh-optional')
  if(integrated&&switched){
    toggle.textContent=pad?'D-pad →':'K'
    starts.innerHTML=(mode==='air'?hint(pad?'LS ↔':'A / D','Bank into a street')+hint(sprint,'Boost')+
      hint(sony?'R1':pad?'RB':'F','Reel in'):hint(pad?'D-pad ↑':'U','Activities')+hint(pad?'Menu':'I','Controls'))+
      (pad?'':hint('1–0','Starts','kh-secondary'))
  }
  const zipHelp=hint(zip,'Zip to wall or roof')
  const swingHelp=hint(swing,'Swing')
  let lead,actions
  if(mode==='haul'||mode==='crossing'){
   lead=mode==='haul'?'Pulling up to the roof '+dot+key(zip)+' Stop and cling':
     'Continuing up the next wall '+dot+' Release '+key(zip)+' to stop'
   actions=mode==='haul'?hint(jump,'Kick off')+hint(drop,'Drop')+hint(swing,'Swing away'):
      hint(jump,'Jump')+hint(swing,'Swing')
  }else if(mode==='blocked'){
   lead='Overhang '+dot+key(pad?'LS ↔':'A / D')+' Move along the wall'
   actions=hint(jump,'Kick off')+hint(drop,'Drop')+hint(pad?'LS ↓':'S','Climb down')+swingHelp
  }else if(mode==='climb'||mode==='alley'){
   lead=mode==='alley'?key(jump)+' Jump across '+dot+key(move)+' Climb':
     key(move)+' Climb '+dot+' Let go to cling <span class="kh-wide">'+dot+' Hold '+key(up)+' to reach the roof</span>'
   actions=hint(zip,'Zip up')+hint(slow,'Crawl')+hint(sprint,'Wall run')+hint(drop,'Drop')+hint(jump,'Kick off')+
    hint(swing,'Swing away','kh-secondary')
  }else if(mode==='lip'||mode==='lower'){
   lead=mode==='lip'?key(drop)+' Lower onto wall '+dot+key(jump)+' Launch':'Lowering onto wall'
   actions=mode==='lip'?hint(slow,'Walk')+zipHelp+swingHelp:hint(pad?'LS ↓':'S','Climb down')+hint(jump,'Kick off')
  }else if(mode==='roof'||mode==='mantle'){
   lead=(pad?'Use '+key(slow):'Hold '+key(slow))+' to stop at roof edges '+dot+key(jump)+' Launch'
   if(mode==='mantle')lead='Climbing onto the roof'
   actions=extra(move,'Move')+hint(slow,'Walk')+hint(sprint,'Sprint')+zipHelp+swingHelp
  }else if(mode==='near'||mode==='street'||mode==='alleyStart'){
   lead=mode==='alleyStart'?'Hold '+key(up)+' to climb '+dot+key(jump)+' Jump across':
    mode==='near'?'Hold '+key(up)+' to climb '+dot+' Add '+key(sprint)+' to run':
    'Hold '+key(up)+' toward a wall to climb'
   actions=hint(slow,'Walk')+hint(sprint,'Sprint')+hint(jump,'Jump')+hint(zip,'Zip · hold to climb')+swingHelp
  }else{
   lead='Hold '+key(swing)+' to swing '+dot+' Release to launch'
   actions=extra(move,'Steer')+extra(pad?'RS':'Mouse','Look')+zipHelp+hint(drop,'Dive')+
    hint(jump,'Jump')+hint(flip,'Flip')+hint(reset,'Reset','kh-secondary')
  }
  primary.innerHTML=lead
  keys.innerHTML=actions+(pad?'':extra('H','HUD'))
  age=0
 }
 let targetPreview=0
 function target(aim,s,input){
  // Place the target under the loader so it is resident at the first cast.
  if(k.pipeline&&k.coveredTransit&&!window.walk&&++targetPreview<=22){
    visible=true
    roofTarget=targetPreview<=11
    pip.classList.toggle('kh-roof',roofTarget)
    pip.style.opacity='0.82'
    pip.style.transform='translate3d(4px,4px,0) scale(.71)'
    return
  }
  // The camera rig may just have moved, before Three updates matrixWorld in render().
  const cam=k.camera
  if(aim&&cam){
   cam.updateWorldMatrix(true,false)
   point.set(aim.x,aim.y,aim.z).project(cam)
   const {x,y,z}=point
   const aimed=input.lookAge<.58
   // This marker describes a deliberate zip point only. A held line
   // already shows the exact swing attachment and needs no second cue.
   if(!s.zip&&!s.mantle&&(!s.anchor||aimed)&&z>=-1&&z<=1&&Math.abs(x)<.94&&Math.abs(y)<.91){
    visible=true
    if(roofTarget!==!!aim.roof){roofTarget=!!aim.roof;pip.classList.toggle('kh-roof',roofTarget)}
    const opacity=aimed?'0.95':roofTarget||s.waiting?'0.82':'0.58'
    if(pip.style.opacity!==opacity)pip.style.opacity=opacity
    pip.style.transform='translate3d('+Math.round((x+1)*innerWidth*.5-13)+'px,'+Math.round((1-y)*innerHeight*.5-13)+'px,0) scale('+(aimed?.93:.71)+')'
    return
   }
  }
  if(visible){visible=false;pip.style.opacity='0'}
 }
 function update(s,input,dt,aim){
  if(parked||input.hidden){if(!root.hidden)root.hidden=true;return}
  if(root.hidden){root.hidden=false;age=0;last=-1}
  const kind=input.pad?(window.CityPad?.kind||'xbox'):false
  // A glancing impact in flight must not flash an instruction. Keep the
  // approach prompt stable at the wall detector's distance threshold.
  if(s.grounded&&(s.nearWall||s.wall))wallGrace=.20
  else wallGrace=s.grounded?Math.max(0,wallGrace-dt):0
  const mode=s.mantle?.down?'lower':s.mantle?'mantle':s.crossing?'crossing':s.climb?.haul?'haul':
   s.climb?.stuck>.28?'blocked':s.climb?s.alley?'alley':'climb':s.onRoof?s.lip?'lip':'roof':
   s.alleyStart&&s.waiting?'alleyStart':
   wallGrace?'near':s.grounded?'street':'air'
  if(pad!==kind||context!==mode)setHints(kind,mode)
  const shortcuts=(integrated||!pad)&&!!s.waiting
  if(starts.hidden===shortcuts){
    starts.hidden=!shortcuts
    starts.setAttribute('aria-hidden',String(!shortcuts))
  }
  const v=Math.hypot(s.vx,s.vy,s.vz)*2.2369363
  filtered=last<0?v:filtered+(v-filtered)*(1-Math.exp(-dt*10))
  elapsed+=dt
  if(elapsed>=1/16||last<0){
   const n=Math.round(filtered)
   if(n!==last){
    last=n
    digits(n)
    meter.style.transform='scaleX('+Math.min(1,n/125)+')'
   }
   elapsed=0
  }
  if(s.waiting||!input.locked&&locked&&!pad)age=0
  else if(age>0||s.anchor||s.zip||v>2)age+=dt
  locked=input.locked
  if(quiet!==(age>11)){quiet=!quiet;guide.classList.toggle('kh-quiet',quiet)}
  target(aim,s,input)
 }
 function reset(){
   last=-1;age=elapsed=filtered=wallGrace=0;quiet=false
   guide.classList.remove('kh-quiet')
   digits(0);meter.style.transform='scaleX(0)'
 }
 function park(on){
   parked=!!on
   if(!parked)return
   root.hidden=true
   visible=locked=roofTarget=false
   pip.style.opacity='0';pip.classList.remove('kh-roof')
   reset()
 }
 return {update,park,reset,dispose(){root.remove()}}
}
