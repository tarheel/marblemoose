const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(process.argv[2] || path.join(__dirname, '..', 'public', 'prototype', 'index.html'), 'utf8');
const src = html.match(/<script id="physics">([\s\S]*?)<\/script>/)[1];
const m = { exports: {} };
new Function('module', src)(m);
const MP = m.exports;

function spiral() { const a=[]; for (let i=0;i<=170;i++){const t=i/170, th=t*Math.PI*4.5+0.6, r=1.7+6.3*t; a.push([r*Math.cos(th)*1.25, r*Math.sin(th)]);} return a; }
function zigzag() { const a=[]; for (let k=0;k<6;k++){ const z=-7+k*2.8; const xs = k%2? [11,-11]:[-11,11]; for (let i=0;i<=40;i++) a.push([xs[0]+(xs[1]-xs[0])*i/40, z]); } return a; }
function scribble(seed) { let s=seed; const rnd=()=>{s=(s*1664525+1013904223)>>>0; return s/4294967296;}; const a=[]; let x=(rnd()-.5)*20, z=(rnd()-.5)*12, d=rnd()*6.28; const n=40+Math.floor(rnd()*300); for(let i=0;i<n;i++){ d+=(rnd()-.5)*1.6; x+=Math.cos(d)*0.35; z+=Math.sin(d)*0.35; x=Math.max(-13.8,Math.min(13.8,x)); z=Math.max(-8.8,Math.min(8.8,z)); a.push([x,z]); } return a; }

function run(name, stroke, g, nMarbles) {
  const tr = MP.buildTrack(stroke);
  if (!tr) return { name, g, skipped: true };
  const world = { g, tracks: [tr], marbles: [], home: 0 };
  const H = 1/240, gap = 0.5*Math.sqrt(9.81/g);
  let t = 0, spawned = 0, maxSpeed = 0, nan = false, tFirst = null, maxOff = 0;
  const limit = 400;
  while (t < limit) {
    if (spawned < nMarbles && t >= spawned*gap) { MP.spawn(world, tr); spawned++; }
    MP.step(world, H); t += H;
    for (const b of world.marbles) {
      if (!(b.x===b.x && b.vx===b.vx)) nan = true;
      const sp = Math.hypot(b.vx,b.vy,b.vz); if (sp > maxSpeed) maxSpeed = sp;
    }
    if (tFirst === null && world.home > 0) tFirst = t;
    if (world.home === nMarbles) break;
  }
  const vmaxTheory = Math.sqrt(2*g*(tr.maxy+1));
  return { name, g, len: +tr.len.toFixed(1), slope: +tr.slope.toFixed(3), top: +tr.maxy.toFixed(1), home: world.home, of: nMarbles,
    tFirst: tFirst && +tFirst.toFixed(1), tAll: +t.toFixed(1), maxSpeed: +maxSpeed.toFixed(1), vCap: +vmaxTheory.toFixed(1), nan, energyOK: maxSpeed <= vmaxTheory*1.05 };
}
const rows = [];
for (const g of [9.81, 1.62, 24.79]) { rows.push(run('spiral', spiral(), g, 5)); rows.push(run('zigzag', zigzag(), g, 5)); }
console.table(rows);
let fuzz = { built:0, skipped:0, allHome:0, someLost:0, nan:0, energyBad:0 }, lost=[];
for (let s=1; s<=60; s++) { const r = run('scribble'+s, scribble(s*7919), [9.81,1.62,24.79][s%3], 3);
  if (r.skipped) { fuzz.skipped++; continue; } fuzz.built++; if (r.nan) fuzz.nan++; if (!r.energyOK) fuzz.energyBad++;
  if (r.home===r.of) fuzz.allHome++; else { fuzz.someLost++; lost.push(`${r.name} g=${r.g} len=${r.len} home=${r.home}/${r.of}`);} }
console.log('fuzz', fuzz); console.log(lost.slice(0,12).join('\n'));
// too-short line must be rejected
console.log('short line rejected:', MP.buildTrack([[0,0],[1,0]]) === null, '| tap rejected:', MP.buildTrack([[0,0]]) === null);
const ok = rows.every(r => r.home===r.of && !r.nan && r.energyOK) && fuzz.nan===0 && fuzz.energyBad===0;
console.log(ok ? 'PASS' : 'FAIL'); process.exit(ok?0:1);
