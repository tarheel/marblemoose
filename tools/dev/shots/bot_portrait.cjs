// Takes Marblebot's portrait for the logo (public/bot/marblebot.webp): the game's own 3D robot, waving, on a clear background.
// Needs the dev server (npx vite --port 5199) and Playwright. Writes /tmp/bot0.png to /tmp/bot3.png; crop one to its edges
// and save it as WebP, about 450 wide. Usage: node bot_portrait.cjs
const { chromium } = require('playwright'); const fs=require('fs');
(async()=>{ const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader']});
const pg=await b.newPage({viewport:{width:600,height:400}}); pg.on('pageerror',e=>console.log(String(e)));
await pg.goto('http://localhost:5199/marblemoose/'); await pg.waitForFunction('window.marblemoose&&window.marblemoose.bot',null,{timeout:90000}); await pg.waitForTimeout(1500);
const out=await pg.evaluate(async()=>{ const main=performance.getEntriesByType('resource').map(r=>r.name).find(n=>/deps\/three\.js/.test(n)); const T=await import(main);
 const env=performance.getEntriesByType('resource').map(r=>r.name).find(n=>/RoomEnvironment/.test(n)); const R=env&&(await import(env)).RoomEnvironment;
 const m=window.marblemoose; const bot=m.bot; window.requestAnimationFrame=()=>0; await new Promise(r=>setTimeout(r,300));
 const res=[]; const W=840,H=880; const r=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true}); r.setSize(W,H); r.toneMapping=m.view.renderer.toneMapping; r.toneMappingExposure=m.view.renderer.toneMappingExposure; 
 const s=new T.Scene(); if(R){const p=new T.PMREMGenerator(r); s.environment=p.fromScene(new R(),0.04).texture; s.environmentIntensity=0.55;}
 const sun=new T.DirectionalLight(0xfff4e0,2.6); sun.position.set(4,7,6); s.add(sun,new T.HemisphereLight(0xcfe8ff,0x8a7a60,1.1));
 const old=bot.group.parent; 
 for(const at of [0.35,0.65]){ bot.play('wave'); bot.play&&0; const cam=new T.PerspectiveCamera(24,W/H,0.1,100);
  s.add(bot.group); bot.group.position.set(0,0,0); bot.group.rotation.set(0,0,0); bot.group.scale.setScalar(1);
  const cp=new T.Vector3(0,2.6,13); let t=0; while(t<at){ bot.update(0.02,cp); t+=0.02;} bot.group.position.set(0,0,0);
  bot.group.children.forEach(c=>{ if(c!==bot.rig) c.visible=false; }); const box=new T.Box3().setFromObject(bot.group); const yaw=bot.group.rotation.y;
  res.push('info '+JSON.stringify({yaw,box,pos:bot.group.position}));
  cam.position.set(Math.sin(yaw+Math.PI/2+0.3)*13,3.2,Math.cos(yaw+Math.PI/2+0.3)*13); 
  for(const off of [-0.12,0.05]){ const a=yaw+off; cam.position.set(Math.sin(a+0.25)*12.5,3.0,Math.cos(a+0.25)*12.5); cam.lookAt(Math.cos(a)*0.35,2.3,-Math.sin(a)*0.35); r.render(s,cam); res.push(r.domElement.toDataURL('image/png')); } }
 return res; });
let i=0; for(const o of out){ if(o.startsWith('info')) console.log(o); else fs.writeFileSync(`/tmp/bot${i++}.png`,Buffer.from(o.split(',')[1],'base64')); }
await b.close(); })();
