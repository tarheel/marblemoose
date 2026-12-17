// @ts-nocheck
import * as fs from 'fs';
import { test } from 'vitest';
import { rapier } from './helpers';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { Gate, Pileup, Dominoes } from '../src/core/machines';
import { WORLDS } from '../src/core/constants';
const log = (...a) => fs.appendFileSync('/tmp/out.txt', a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ') + '\n');
const shuf = (a, b) => { let s=0,n=0; for (let i=0;i<b.length;i++) for (let j=i+1;j<b.length;j++){n++; if (a.indexOf(b[i])>a.indexOf(b[j])) s++;} return s/n; };
// Order into the piece vs order out of it, many lead-ins; also longest standstill after the gate opens.
for (const id of ['straight','pileup','dominoes','plinko','well']) test(id, async () => {
  const leads = [[],['straight'],['long'],['curve-l'],['curve-r'],['chute'],['chute','chute'],['spiral-l'],['s-r'],['wave'],['uturn-l'],['plinko'],['lanes'],['well'],['pinball'],['lift'],['frog'],['volcano'],['dominoes'],['pileup']];
  for (const w of [WORLDS.jupiter, WORLDS.earth]) { const sh=[], spread=[], bad=[]; 
  for (const lead of leads) {
    const ids=['start',...lead,id,'straight','finish'], R = await rapier(), run = new Run(ids, 22); if (run.ids.length!==ids.length) { bad.push(lead.join('+')+' refused'); continue; }
    const sim = new Sim(R); sim.setGravity(w.g); sim.setTrack(run.swept, run.extras, run.finish, run.machines); sim.machines[0].race(sim, 10);
    const ix = lead.length+1, pl = run.placements[ix], din=[], dout=[], tout=[]; const scale=Math.sqrt(w.g/9.81); let t=0;
    for (; t < 120/scale && sim.home < 10; t += STEP) { sim.step(); for (const m of sim.marbles) { const p=Math.max(m.at,m.reach); if (p>=pl.from+1 && !din.includes(m)) din.push(m); if (p>=pl.to-2 && !dout.includes(m)) { dout.push(m); tout.push(t*scale);} } }
    if (sim.home<10) bad.push(lead.join('+')+' home '+sim.home);
    const st = sim.machines.filter(m=>m instanceof Dominoes).reduce((a,m)=>a+m.stalls,0); if (st) bad.push(lead.join('+')+' stalls '+st);
    sh.push(shuf(din,dout)); spread.push(tout[9]-tout[0]);
  }
  log(id, w.label, 'shuffle mean', (sh.reduce((a,b)=>a+b,0)/sh.length).toFixed(2), 'n', sh.length, 'exit spread s: median', [...spread].sort((a,b)=>a-b)[spread.length>>1].toFixed(1), 'max', Math.max(...spread).toFixed(1), 'bad', bad); }
}, 900000);
