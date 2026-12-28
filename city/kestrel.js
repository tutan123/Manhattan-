'use strict'
// Optional traversal in the normal game. The city owns the renderer, clock,
// streaming queues, menu, controller, and audio context throughout the switch.
;(()=>{
 const files='city physics hit aim camera body hang flight ground stride wallpose mantle overhang climb pose clearance skin effects audio hud run'.split(' ')
 const names={
   fifth:'Fifth Avenue',midtown:'Midtown',empire:'Empire State Building',times:'Times Square',
   street:'Fifth Avenue sidewalk',wall:'Fifth Avenue storefront',roof:'725 Fifth Avenue',
   alley:'Midtown alley',lights:'Times Square displays',glass:'665 Fifth Avenue'
 }
 function stop(hash=location.hash){
   const match=/^#swing(?:\/([a-z]+))?\/?$/i.exec(hash)
   if(!match)return ''
   const key=match[1]?.toLowerCase()
   return Object.hasOwn(names,key)?key:'fifth'
 }
 const scripts=new Map()
 function script(name){
   if(scripts.has(name))return scripts.get(name)
   const el=document.createElement('script')
   el.src='swing/'+name+'.js'
   el.async=false
   const ready=new Promise((resolve,reject)=>{
     el.onload=()=>resolve()
     el.onerror=()=>{scripts.delete(name);el.remove();reject(Error('Kestrel script unavailable: '+name))}
   })
   scripts.set(name,ready)
   document.head.append(el)
   return ready
 }
 function load(){
   window.isSwing=true
   return Promise.all(files.map(script))
 }
 const next=()=>new Promise(resolve=>requestAnimationFrame(resolve))
 // Validate an in-place switch against the same volumes the rig will hit.
 // Ordinary walking and swinging use slightly different shoulder widths.
 // Look just beyond the kerb or cornice. Never relocate to a distant spawn.
 function spawn(city,hit,origin){
   const {x,z,yaw,y}=origin
   function tryPoint(x,z){
     const ground=city.ground(x,z)
     if(!Number.isFinite(ground))return
     const roof=city.roof(x,z)
     const onRoof=roof>ground+.45&&Math.abs(y-1.15-roof)<(origin.grounded?.82:.38)
     const floor=onRoof?roof:ground
     if(origin.grounded&&Math.abs(y-1.15-floor)>1.25)return
     const grounded=origin.grounded||y<=floor+1.16
     const height=grounded?floor+1.15:y
     if(!hit.clear(x,height,z,.365))return
     return {...origin,x,y:height,z,floor,grounded,onRoof}
   }
   const here=tryPoint(x,z)
   if(here)return here
   for(const radius of [.13,.28,.5,.87,1.32,1.94,2.38]){
     for(let i=0;i<16;i++){
       const dir=yaw+(i%2?1:-1)*Math.ceil(i/2)*Math.PI/8
       const spot=tryPoint(x+Math.sin(dir)*radius,z-Math.cos(dir)*radius)
       if(spot)return spot
     }
   }
   return null
 }
 window.CityKestrel=function(k,nav,prime){
   let api,city,active=false,busy=false,booting=false,switched=false,notice,timer
   k.kestrelPad=window.CityPad?.kestrelPad
   function announce(message,loading=false){
     clearTimeout(timer)
     if(!message){if(notice)notice.hidden=true;return}
     if(!notice){
       notice=document.createElement('div')
       notice.id='kestrel-note'
       notice.setAttribute('role','status')
       document.body.append(notice)
     }
     notice.textContent=message
     notice.classList.toggle('loading',loading)
     notice.hidden=false
     if(!loading)timer=setTimeout(()=>{notice.hidden=true},2650)
   }
   function blocked(){
     if(busy||k.arrival?.active)return 'Wait for the city to finish loading.'
     if(active)return ''
     return nav.kestrelBlocked?.()||''
   }
   function flag(on){
     active=window.isSwing=on
     document.body.classList.toggle('in-kestrel',on)
     k.lens?.resetSwing?.()
     k.shadowDirty=true
   }
   function write(hash){
     if(location.hash!==hash)history.replaceState(history.state,'',location.pathname+location.search+hash)
   }
   function locationOfRig(){
     const {s,input}=api
     return {x:s.x,z:s.z,eye:s.y+.505,yaw:input.yaw,pitch:input.pitch,
       land:s.grounded&&!s.onRoof&&!s.climb&&!s.mantle}
   }
   function leave(quiet=false){
     if(busy||!active||!api)return false
     const pose=locationOfRig()
     api.park()
     window.swing=null
     flag(false)
     switched=false
     const where=nav.endKestrel(pose)
     if(stop())write('')
     if(quiet||where!=='fly')announce('')
     else announce('Flying · Press '+(window.CityPad?.active?CityPad.label(1):'F')+' to land')
     return true
   }
   // Direct launch uses the normal title preflight, including the GPU gate.
   async function boot(where,preload){
     booting=busy=true
     await (preload||load())
     city=await window.swingBoot(k,nav,where)
     nav.beginKestrel(true)
     flag(true)
   }
   async function rig(){
     if(booting)api=await window.swingStart(k,nav,true)
   }
   function ready(){
     if(!booting)return
     api.finishBoot()
     api.acceptInput()
     booting=busy=false
   }
   function show(where,first){
     flag(true)
     window.swing=api
     if(first){api.reset(where);api.finishBoot()}
     else api.resume(where)
     if(typeof where==='string')write('#swing/'+where)
     return true
   }
   async function enter(spot){
     const reason=blocked()
     if(reason){if(!busy)announce(reason);return false}
     if(!window.walk||k.photo?.active||k.directory?.open||k.driveHelp?.open)return false
     if(spot!=null&&!Object.hasOwn(names,spot))return false
     if(active&&!spot)return true
     const first=!api,own=!active
     const from=nav.kestrelOrigin(),eye=k.eye.clone()
     busy=true
     try{
       if(first){
         announce('Preparing Kestrel',true)
         await Promise.all([load(),next()])
         // Passing a world position loads geometry without teleporting the
         // navigator, even if the final destination is a named start.
         city=await window.swingBoot(k,nav,from)
       }
       const where=spot||spawn(city,api?.hit||SwingHit(city),from)
       if(!where){announce('Move away from the wall or step outside to swing.');return false}
       if(own){
         if(!nav.beginKestrel()){
           announce(nav.kestrelBlocked()||'Finish the current activity first.')
           return false
         }
         switched=true
       }
       if(first){
         flag(true)
         api=await window.swingStart(k,nav,true,where)
         await prime()
         // Arrival compares the pre-transfer eye to the destination.
         k.eye.copy(eye)
       }
       const go=()=>show(where,first)
       if(spot&&k.arrival)k.arrival.take(names[spot],'Kestrel',go)
       else go()
       api.acceptInput()
       announce('')
       return true
     }catch(err){
       console.warn('Could not enter Kestrel',err)
       if(own){
         ;(api||window.swing)?.park?.()
         window.swing=null
         flag(false)
         if(switched)nav.endKestrel({...from,eye:from.y+.505,land:from.grounded&&!from.onRoof})
         switched=false
       }
       announce('Swing unavailable. You can keep exploring and try again.')
       return false
     }finally{
       busy=false
       window.isSwing=active
     }
   }
   const toggle=()=>active?leave():enter()
   // Fare conversations own K while a job is active. An open menu, map
   // search, photo panel or text field always owns the keyboard.
   window.addEventListener('keydown',e=>{
     if(e.code!=='KeyK'||e.altKey||e.ctrlKey||e.metaKey||e.defaultPrevented||!window.walk||
       window.CityHome?.open||k.fares?.active||k.menu?.open||k.directory?.open||k.photo?.active||
       k.driveHelp?.open||k.arrival?.active||e.target?.isContentEditable||
       /^(INPUT|SELECT|TEXTAREA)$/.test(e.target?.tagName))return
     e.stopImmediatePropagation()
     e.preventDefault()
     if(!e.repeat&&!busy)toggle()
   },true)
   return {boot,rig,ready,enter,leave,toggle,blocked,
     get active(){return active},get busy(){return busy},get loaded(){return !!api}}
 }
 window.CityKestrel.stop=stop
 window.CityKestrel.load=load
})()
