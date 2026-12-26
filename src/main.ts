import { sightSound } from './railSights3d';
import { freshStartButton } from './freshStart';
import { DANCES, DANCE_IDS } from './core/dances';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import './style.css';
import './challenge.css';
import { Run, WHY, WHY_COASTER_SLOW, WOULD, EditResult } from './core/run';
import { Sim, Marble, STEP, along, offTrack } from './core/sim';
import { Wheel, Trains, Gumball, Tornado, Gate, Volcano, Coaster, Trebuchet, type Machine } from './core/machines';
import { pieceGeom, pieceDef, PIECES } from './core/pieces';
import { PieceMenu } from './pieceMenu';
import { PieceHandles } from './pieceHandles';
import { Rocket } from './core/machines';
import { WORLDS, WorldName, G0, PAINTS, RACERS, START_HEIGHT, NEW_START_HEIGHT, START_MIN, START_MAX, START_STEP } from './core/constants';
import { View } from './view';
import { loadLineup, lineup, setLineup, saveLineup, withPrize, racerName, prizes } from './core/marbles';
import { unlock } from './unlocks';
import { MarblePicker } from './marblePicker';
import { blocked, pickVantage, followVantage, eyeAt, FOLLOW } from './core/vantage';
import { Hole, beamSolid } from './core/hole';
import { loadCurrent, saveCurrent, listSlots, isSaved, addSlot, removeSlot } from './save';
import { Sound } from './audio';
import { SONGS } from './music';
import { STUDIO_SONGS, LAND_SONG } from './studio/songs';
import { loadSettings, saveSettings } from './settings';
import { TIMES_OF_DAY, type TimeOfDay } from './daylight';
import { SettingsPanel } from './settingsPanel';
import { CoasterSounds, rideEye, rideEyeBuf, type PhotoSpot } from './coasterRide';
import { tunnelsOf } from './core/tunnels';
import { trainAt, trainEye } from './trainRide';
import { tunnelEye, lineDeep } from './tunnels3d';
import { Beavers, DISASTERS, Disaster, DisasterKind, METEOR, SIRENS, SKY_PHI, TornadoStorm, breakable, offered, startDisaster } from './core/disasters';
import { DisasterView } from './disasters3d';
import { CREATURES, creatureAt } from './core/creatures';
import { CreatureView } from './creatures/view';
import { WORLD_ICONS } from './core/world/list';
import { worldSound } from './world3d/sounds';
import { DisasterEnd, DisasterTape } from './disasterEnd';
import { startCloud, Cloud } from './cloud';
import { parentCorner } from './parent/corner';
import { Terrain, terrainOf, mapOf, MAPS } from './core/terrain';
import { landSection } from './landPanel';
import { scenerySection } from './sceneryPanel';
import { DEFAULT_SKIN, skinOf, type SkinId } from './core/scenery';
import { REAL_SKINS } from './real/index';
import { FrameMeter, FrameCost, FpsReadout, AutoGraphics, Sharpness, type Quality, type ReportInfo } from './perf';
import { TestScenes } from './testScenes';
import { RaceBoard } from './raceBoard';
import { RaceDrama, trackLeft, type Runner, type DramaEvent } from './core/drama';
import { PhotoFinish } from './photoFinish';
import { inTheWay, Veil } from './sightline';
import { marbleEye } from './marbleEye';
import { RidePlace } from './ridePlace';
import { FinishReplay, REPLAY } from './replay';
import { ask } from './ask';
import { wheelZoomFactor } from './wheelZoom';
import { GAME_VERSION } from './cloud/config';
import type { Graphics } from './settings';
import { Challenges, openTutorial } from './challengePanel';
import { Splash } from './splash';
import { Demo } from './demo';
import type { DemoRun } from './core/demo';
import { BotView } from './bot3d';
import { BotMind } from './core/botMind';
import { BotBubble } from './botBubble';
import { LOOPS, BIG_TOYS, type Moment } from './botLines';
import { Voice, controlNames, type Talk } from './voice';
import { voice as guideVoice, readAloud } from './guide';
import { levelTerrain, levelGravity, STRIKE_SEED, spent, price, type Level } from './core/challenge';
import { surprisePiece, finishPieces, ideaPieces } from './core/assist';
import { GestureCard, GhostHand, HELLO, gestureOf, seen, markSeen } from './onboard';
import { SecretsView } from './secrets3d';
import { SecretSounds } from './secretSounds';
import { RidePhotoCard } from './ridePhotoCard';
import { SecretLog } from './core/secrets';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const MAX_MARBLES = 60;
const TAG: Record<string, string> = { later: 'later', coins: 'coins', tree: 'tree', low: 'too low', blocked: 'no room', ended: 'has finish', high: 'too high', slow: 'too slow', rails: '', coaster: '', short: 'too short', unknown: '', hill: 'hill', wet: 'water' };
/** How many earlier versions of the run Undo can go back to. */
const UNDO_STEPS = 50;
const nameOf = (id: string) => (pieceDef(id)?.name ?? id).toLowerCase();
/** What an edit in the middle tried to do: at piece `i`, take out `del` pieces and put in `add`. */
interface Tried { i: number; del: number; add: number }

/** A small line drawing of a piece, made from its own centerline. */
function icon(id: string): string {
  const g = pieceGeom(id), top = g.def.icon === 'top';
  if (g.def.glyph) return `<svg viewBox="0 0 56 56" aria-hidden="true">${g.def.glyph}</svg>`;
  const pts = g.samples.map(s => (top ? [s.x, s.z] : [s.x, -s.y]));
  const tub = g.finish ? { x: g.finish.x, y: 0, r: g.finish.r } : null;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (tub) { x1 = Math.max(x1, tub.x + tub.r); y0 = Math.min(y0, -tub.r); y1 = Math.max(y1, tub.r); }
  // Seen from above, pieces share one scale (as long as a Long), so a Straight looks half as long as a Long.
  const k = 42 / Math.max(x1 - x0, y1 - y0, top ? 10 : 0.001), ox = 28 - ((x0 + x1) / 2) * k, oy = 28 - ((y0 + y1) / 2) * k;
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${(x * k + ox).toFixed(1)} ${(y * k + oy).toFixed(1)}`).join('');
  const dot = `<circle class="dot" cx="${(pts[0][0] * k + ox).toFixed(1)}" cy="${(pts[0][1] * k + oy).toFixed(1)}" r="5"/>`;
  const bowl = tub ? `<circle class="tub" cx="${(tub.x * k + ox).toFixed(1)}" cy="${(tub.y * k + oy).toFixed(1)}" r="${(tub.r * k).toFixed(1)}"/>` : '';
  return `<svg viewBox="0 0 56 56" aria-hidden="true">${bowl}<path class="line" d="${d}"/>${dot}</svg>`;
}

async function boot() {
  // The splash screen shows at once, while the game loads behind it (splash.ts).
  const splash = new Splash();
  await RAPIER.init();
  const canvas = $<HTMLCanvasElement>('scene');
  const saved = loadCurrent();
  /** The ground the run is built on (Settings, Land). Saved with the run. */
  let terrain: Terrain = terrainOf(saved?.map);
  loadLineup();                                       // the player's marbles (src/core/marbles.ts) become RACERS before anything draws them
  const view = new View(canvas), sim = new Sim(RAPIER, terrain), sound = new Sound();
  sightSound.bell = () => sound.crossingBell();                  // the railway crossings' bells (railSights3d.ts)
  // Marblebot 3000 stands beside the run (bot3d.ts) and rolls to where the player builds; the scenery where it stands is left out.
  const bot = new BotView();
  view.scene.add(bot.group);
  const clearFor = (b: { x: number; z: number; r: number } | null) => { if (b) view.scenery.standAside(view.scenery.props().filter(p => Math.hypot(p.x - b.x, p.z - b.z) < b.r + p.r).map(p => p.id)); };
  const standBot = () => clearFor(bot.place(run, run.terrain));
  bot.onMove = clearFor;                                            // it moved aside by itself (out of the Finish's view)
  view.water.onSplash = s => sound.splash(s);
  // Toys with secrets (secrets3d.ts): hidden things the pieces do now and then, quiet surprises (no list of finds; the log keeps
  // running counts, such as the duck's riders, and which have happened).
  const secretLog = new SecretLog(), ridePhotos = new RidePhotoCard();
  const secretSounds = new SecretSounds(sound);
  const secretFound = (id: string) => { secretLog.find(id); };
  const secrets = new SecretsView({
    sound: secretSounds, log: secretLog, now: () => new Date(), skin: () => view.skinId,
    found: secretFound,
    ridePhoto: spots => ridePhoto(spots),
    design: racer => lineup()[racer]?.design ?? '',
    bot: moves => moves.forEach((m, k) => setTimeout(() => bot.play(m as Parameters<typeof bot.play>[0]), k * 1600)),
  });
  view.scene.add(secrets.group);
  view.onMachines = (ms, r) => secrets.setRun(r, ms, view.machineViewList);
  sightSound.troll = () => secretSounds.troll(); sightSound.found = id => secretFound(id);
  Object.assign(sightSound, { chirp: () => secretSounds.chirp(), steam: () => secretSounds.steam(), honk: () => secretSounds.carHonk(), iceCream: () => secretSounds.iceCream(), moo: () => secretSounds.moo2(), count: (k: string) => secretLog.add(k, 1) });
  // Disasters (core/disasters.ts): the one happening now, if any, and its drawing. Rebuild shows while anything is broken.
  const fx = new DisasterView(view);
  let heardSlaps = 0;
  let nextKnock = 0;
  let disaster: Disaster | null = null;
  /** Whether the camera is following a marble or watching a disaster this frame (then zooming keeps that in the middle). */
  let tracking = false;
  /**
   * When a disaster is over (owner, 2026-12-22): a card says what it destroyed and offers See replay, Rebuild and Close
   * (disasterEnd.ts). The replay lays the track again as it was when the disaster began and plays the same disaster again
   * from the same seed, with the marbles as they were taped, from another side.
   */
  const tape = new DisasterTape();
  /** How long Rebuild's backward play takes (seconds). */
  const REWIND_SECS = 1.8;
  let began: { kind: DisasterKind; seed: number; aim: number; before: number[]; ground: Terrain; trains: { piece: number; put: (m: Machine) => void }[] } | null = null;
  let replaying: { meshes: Map<number, THREE.Mesh> } | null = null;
  let endFor: Disaster | null = null, overFor = 0, tapeT = 0;
  const endCard = new DisasterEnd({ replay: () => replayDisaster(), rebuild: () => $('rebuild').click() });
  function stopGhosts() { if (replaying) for (const m of replaying.meshes.values()) view.removeMarble(m); replaying = null; }
  function replayDisaster() {
    const b = began; if (!b) return;
    dropAllMarbles(); sim.home = 0; sim.finished = []; results.length = 0; showResults(); setPaused(false);
    rebuilt(false);
    if (b.before.length) { sim.breakPieces(b.before); view.setBroken(sim.broken); view.setMachines(sim.machines, run); }
    if (b.ground !== run.terrain) { sim.setTerrain(b.ground); view.setGround(b.ground); }
    // The trains start from where they were then.
    for (const { piece, put } of b.trains) { const m = sim.machines.find(q => q.piece === piece); if (m) put(m); }
    replaying = { meshes: new Map() };
    launchDisaster(b.kind, b.aim, b.seed);
    // From another side than the first time.
    view.goal = { theta: (view.goal ?? view.cam).theta + 1.3, phi: (view.goal ?? view.cam).phi };
  }
  /** Each frame while a disaster is on: tapes the marbles (or, in a replay, shows them as taped), and puts the card up once it is over. */
  function disasterTape(dt: number) {
    const d = disaster!;
    tapeT += dt;
    if (replaying) {
      const now = tape.at(tapeT), seen = new Set<number>();
      for (const [id, pose] of now) {
        let mesh = replaying.meshes.get(id);
        if (!mesh) { mesh = view.addMarble(pose.racer); replaying.meshes.set(id, mesh); }
        mesh.position.set(pose.p.x, pose.p.y, pose.p.z); mesh.quaternion.set(pose.q.x, pose.q.y, pose.q.z, pose.q.w); mesh.visible = true;
        seen.add(id);
      }
      for (const [id, mesh] of replaying.meshes) if (!seen.has(id)) mesh.visible = false;
    } else if (endFor !== d) tape.record(tapeT, sim.marbles);
    if (!d.done || endFor === d) return;
    // Once the damage is done, the camera pulls back to show the whole run again (owner, 2026-12-25). It lets go of the marble
    // it was following, or that would pull it straight back; Follow, or the next GO, takes it up again.
    if (overFor === 0 && !testing) { setFollow(false); view.frame(run, true); }
    overFor += dt;
    if (overFor < 1.5 || (replaying && tapeT < tape.end)) return;
    endFor = d;
    const wasReplay = !!replaying;
    stopGhosts();
    if (testing || demo?.on || ch?.level || aiming) return;            // (aiming the next one already: the card would cover the question)
    endCard.show(DISASTERS.find(k => k.id === d.kind)?.name ?? 'disaster', !!began && (wasReplay || tape.length > 0), !!creatureAt(d.kind));
  }
  function endDisaster() { stopAiming(); endCard.hide(); stopGhosts(); endFor = null; if (disaster) sound.stopSiren(); disaster?.dispose(sim); disaster = null; fx.clear(); $('rebuild').hidden = true; if (sim.terrain !== run.terrain) { sim.setTerrain(run.terrain); view.setGround(run.terrain); } }
  /** How long the swap strip's verdicts took last time (for checking on a slow device). */
  const stats = { verdictMs: 0, verdicts: 0, slices: 0 };
  if (import.meta.env.DEV) (window as unknown as { marblemoose: unknown }).marblemoose = { view, sim, sound, stats, bot, go: () => startRace(), get run() { return run; }, select: (i: number) => select(i), get fx() { return fx; }, startDisaster, get tests() { return tests; }, get drama() { return drama; }, get photo() { return photo; }, get board() { return board; }, get secrets() { return secrets; }, get secretLog() { return secretLog; } };      // for poking at it while developing; not in the built site
  const settings = loadSettings();
  // Graphics (Settings): Auto draws at 'nice' until the first seconds of a race show this device is slow (see AutoGraphics).
  const auto = new AutoGraphics();
  /** Auto also trims the picture's sharpness when the device starts missing the screen's refreshes (see Sharpness). */
  /** On Auto the sharpness may climb past Nice's own (1.5) to the screen's full 2 on a device that stays smooth there. */
  const sharpCap = () => Math.min(window.devicePixelRatio || 1, 2);
  const sharp = new Sharpness(sharpCap(), view.sharpest);
  let sharpNext: number | null = null;
  /** Auto has just dropped to Simple: applied just before the next picture too, as changing the canvas empties it (a flash of plain blue in the race). */
  let qualityNext = false;
  /** For timing the graphics chip: reading one pixel back makes the page wait until the chip has finished the picture. */
  const onePixel = new Uint8Array(4);
  const quality = (): Quality => (settings.graphics === 'auto' ? auto.level : settings.graphics);
  view.setQuality(quality());
  sound.muted = !settings.sound; sound.setVolumes(settings.musicVol, settings.sfxVol); sound.setSong(settings.music);
  // Browsers only allow sound after a touch, so touches switch it on (see Sound.unlock for why so many kinds).
  for (const kind of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(kind, () => sound.unlock(), { capture: true, passive: true });
  // Marblebot's voice (voice.ts): guide lines and messages, and with "Everything" the name of each control as it is tapped
  // (a message from the same tap, such as a refusal, cuts the name off).
  const talker = new Voice(sound); talker.talk = settings.talk;
  talker.onTalk = secs => bot.talk(secs);                           // the 3D Marblebot's mouth moves while it speaks
  guideVoice.speak = t => talker.speak(t); guideVoice.speakAll = t => void talker.speakAll(t); guideVoice.stop = () => talker.stop();
  // Marblebot in the scene: what it says and when (core/botMind.ts: rarely, never the same line twice, quiet while the
  // player is busy), a bubble over its head with its words (tap it to hear them again), and its beeps when it only acts.
  const mind = new BotMind();
  const bubble = new BotBubble(t => readAloud([t]));
  const secs = () => performance.now() / 1000;
  let lastTouch = secs(), botIdle = false, botIds: string[] = [], botLead: unknown = null, botLeadAt = 0;
  const botWhen: Record<string, number> = {};
  window.addEventListener('pointerdown', () => { mind.touched(secs()); lastTouch = secs(); if (botIdle) { botIdle = false; bot.setIdle(false); } }, { capture: true, passive: true });
  /** Moment `m` happened: maybe a line (with the bubble), else maybe a beep. */
  function botSays(m: Moment, beep?: 'boop' | 'laugh' | 'uhoh' | 'wow') {
    const line = mind.line(m, secs(), talker.speaking || document.body.classList.contains('guided'));
    if (line) { bubble.show(line); talker.speak(line, 'chat'); } else if (beep) sound.botBeep(beep);
  }
  /** A reaction to something in the run, at most every `gap` seconds of its kind (a stream of marbles flushing is one moment). */
  function botReacts(kind: string, gap = 8) { if (secs() - (botWhen[kind] ?? -Infinity) < gap) return false; botWhen[kind] = secs(); return true; }
  /** The run changed: Marblebot goes beside the piece that changed and, now and then, says something about it. */
  function botFollows(fresh: boolean) {
    const before = botIds; botIds = run.ids.slice();
    if (fresh || before.length <= 1) { standBot(); if (fresh) return; }
    let i = 0; while (i < run.ids.length && run.ids[i] === before[i]) i++;
    if (i >= run.ids.length) return;                                // a piece taken off the end: it stays where it is
    clearFor(bot.goTo(run, run.terrain, i, view.camera.position));
    if (run.ids.length !== before.length + 1 || i !== run.ids.length - 1) return;
    const id = run.ids[i];
    const m: Moment | null = i === 1 ? 'first' : i === 10 ? 'ten' : i === 20 ? 'twenty' : i === 30 ? 'thirty' : LOOPS.has(id) ? 'loop' : pieceDef(id)?.role === 'finish' ? 'finish' : BIG_TOYS.has(id) ? 'big' : null;
    if (m) botSays(m);
  }
  /** A tap on Marblebot: one of its moves, a beep, and now and then a line. */
  const ray = new THREE.Raycaster();
  function botTapped(x: number, y: number): boolean {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), view.camera);
    if (!bot.hit(ray)) return false;
    if (secrets.botTapped()) return true;                       // ten quick taps: a secret (it spins and spins)
    const t = mind.tap(secs(), talker.speaking);
    bot.play(t.id);
    sound.botBeep(t.id === 'laugh' || t.id === 'joke' ? 'laugh' : t.id === 'dizzy' || t.id === 'juggle' ? 'uhoh' : t.id === 'spin' || t.id === 'magnify' ? 'wow' : 'boop');
    if (t.say) { bubble.show(t.say); talker.speak(t.say, 'chat'); }
    return true;
  }
  const botTop = new THREE.Vector3();
  /** What the run's mechanisms just did, as Marblebot (and the passers-by) see it. */
  function botHears(type: string, piece: number, which?: number) {
    const at = run.placements[piece]?.at;
    if (type === 'beep' || type === 'start') { bot.countdown(type === 'start' ? 2 : which ?? 0); if (type === 'start' && at) view.life.gawk(at.x, at.z); }
    else if (type === 'warp' && botReacts('warp')) { bot.play('peek'); botSays('hole', 'uhoh'); }
    else if (type === 'flush' && botReacts('flush')) { bot.play('chest'); botSays('toilet', 'wow'); }
    else if ((type === 'erupt' || type === 'launch' || type === 'jackpot') && at && botReacts('loud', 4)) { view.life.gawk(at.x, at.z); bot.look(at.x, at.y, at.z, 3); }
  }
  // What says its name when tapped: things to choose between, so a child who can't read yet can hear them (pieces and their
  // tabs, paint, terrain and scenery, disasters, and the marble picker's designs, colors and materials). Every other button
  // is quiet (owner, 2026-12-24: "a lot of short button names that Marblebot probably shouldn't be saying").
  const NAMED = '#tabs .tab, #palette .piece:not(.helper), #paints .pot, .choices.land button, .choices.scenery button, #disaster-list button, .mp-tab, .mp-cell, .mp-color, .mp-mat';
  document.addEventListener('click', e => {
    const b = (e.target as HTMLElement | null)?.closest?.<HTMLElement>('button, [role="button"], [role="tab"]');
    if (!b || !talker.wants('ui') || !b.matches(NAMED)) return;
    const names = controlNames(b);
    const name = names.find(t => talker.has(t)) ?? names[0];
    if (name) talker.speak(name, 'ui');
  }, true);
  // A new player (nothing saved) starts on a blank run, and Marblebot says hello (onboard.ts); the finished example
  // run that used to be here is in Watch mode now (owner, 2026-12-20).
  // (A blank run is saved at once, so one that is still blank and has not had the hello counts as new too: a reload
  // before building keeps the hello.)
  const newcomer = !saved?.ids?.length || (saved.ids.length < 2 && !seen('hello'));
  let run = new Run(!saved?.ids?.length ? ['start'] : saved.ids, !saved?.ids?.length ? NEW_START_HEIGHT : saved.start, saved?.colors, terrain);
  let paint: number | null = null;       // the chosen paint pot; null is the rainbow
  let world: WorldName = saved && WORLDS[saved.world] ? saved.world : 'earth';
  let count = Math.min(10, Math.max(1, saved?.count || 5));
  let total = 0, clock = 0, follow = true;
  const queue: number[] = [];
  const looks = new Map<Marble, { mesh: THREE.Mesh; shrink: number; vx: number; vy: number; vz: number; wet?: number }>();
  const hint = $('hint');
  let hintTimer = 0;
  /** Whether the run is at a dead end (see refreshPalette). */
  let stuck = false;
  const NOTHING_FITS = 'Nothing fits here. Tap Remove to take off the last piece and try something new.';
  // In a tunnel or cutting (tunnels.ts): every piece laid there leaves a way out, so this should not happen; if it does, back out.
  const NOTHING_FITS_UNDER = 'No way out of the hill from here. Tap Remove to back the track out of the hill.';
  const UNDER_WHY = 'No way out of the hill that way. Try another piece.';
  /** Is the run's end in a tunnel or cutting? */
  const underground = () => { const tn = tunnelsOf(run); return !!tn && tn.kind[run.onLine && tn.total > tn.n ? tn.total - 1 : tn.n - 1] !== 0; };
  const nothingFits = () => (underground() ? NOTHING_FITS_UNDER : NOTHING_FITS);

  /** Shows a message, and says it aloud unless `quiet` (tapping Moon says only "Moon": owner, 2026-12-24). */
  function say(text: string, hold = 2400, quiet = false) {
    hint.textContent = text; hint.hidden = false;
    // Spoken; and if the player has asked for read-aloud, spoken even with Marblebot's talking off or the sound off.
    if (text && !quiet) { if (guideVoice.readAloud && !talker.wants('guide')) readAloud([text]); else talker.speak(text); }
    clearTimeout(hintTimer);
    if (hold) hintTimer = window.setTimeout(() => { hint.hidden = true; }, hold);
  }
  /** True while the test scenes play: their runs are never saved (see TestScenes). */
  let testing = false;
  /** The live race order (raceBoard.ts), in place of the old "x of y home" count. */
  const board = new RaceBoard($('board'));
  /** The finish replay: the last seconds before the winner got home, played back slowly after the race (replay.ts). */
  const replay = new FinishReplay();
  let playing: { t: number; meshes: Map<number, THREE.Mesh> } | null = null;
  function stopReplay() {
    if (!playing) return;
    for (const m of playing.meshes.values()) view.removeMarble(m);
    playing = null;
    showParked(true);
  }
  /** The marbles resting in the Finish step aside while the replay shows them coming home. */
  function showParked(on: boolean) { for (const m of sim.parked) { const l = looks.get(m); if (l) l.mesh.visible = on; } }
  function forgetReplay() { stopReplay(); replay.clear(); }
  /** The racer the player picked to cheer for (the camera follows it, and it gets its own cheer home), or -1. */
  let myMarble = Number(localStorage.getItem('marblemoose.mine') ?? -1);
  if (!Number.isInteger(myMarble) || myMarble < -1 || myMarble >= RACERS.length) myMarble = -1;
  board.mine = myMarble;
  /** Race drama (core/drama.ts): lead changes, a photo finish's slow motion and photo, and Marblebot calling the race. */
  const drama = new RaceDrama(), photo = new PhotoFinish();
  /** Track left to the finish from each sample of the run's path (made again when the run changes). */
  let trackLeftOf: { sw: unknown; left: Float32Array } = { sw: null, left: new Float32Array(0) };
  /** The winner, when the finish is close: its picture is taken straight after this frame is drawn. */
  let snapOf: Marble | null = null;
  /** The soonest any racer will reach the finish, in seconds, as of the last frame. */
  let soonest = Infinity;
  function dramaReset() { drama.reset(); photo.hide(); photo.drop(); snapOf = null; }
  /** Challenge mode (challengePanel.ts): null until it is set up near the end of boot. While a level is played, its run is kept with the level's progress, not saved as the player's own. */
  let ch: Challenges | null = null;
  /** The marbles were just taken off (Stop, another run opened): the race did not end by itself, so nothing is said about how it went. */
  let cleared = false;
  /** Settings "One finger pans" swaps what one and two fingers do; the gesture pictures follow it (onboard.ts). */
  const oneFingerMoves = () => settings.oneFinger === 'move';
  const ghostHand = new GhostHand(oneFingerMoves);
  /** Watch mode (demo.ts): null until it is set up near the end of boot. While watching, the run shown is never saved. */
  let demo: Demo | null = null;
  /** The scenery a demo is shown in, while watching (the player's own choice is left as it is). */
  let demoSkin: SkinId | null = null;
  const persist = () => {
    if (testing || demo?.on) return;
    if (ch?.level) { ch.update(); return; }
    saveCurrent({ ids: run.ids, colors: run.colors, world, count, map: mapOf(terrain), start: run.startHeight });
  };

  /* The piece menu: category tabs over the strip (src/pieceMenu.ts) */
  const palette = $('palette');
  const menu = new PieceMenu(palette, $('tabs'), icon, { pick: addPiece, say, shake: b => shake(b), refresh: () => refreshPalette(), surprise: () => surprise(), finish: () => void finishIt() }), cards = menu.cards;
  function addPiece(id: string, b: HTMLButtonElement) {
    if (mode !== 'add' && sel >= 0) { tryEdit(id, b); return; }
    const slid = beforeFinish(id);
    if (slid) {
      const at = run.ids.length - 1, no = slid.ok ? ch?.refusal(slid.run, run.ids) : null;
      if (!slid.ok) { say(slid.at === at ? WHY[slid.why] : `The next ${nameOf(slid.id)} ${WOULD[slid.why]}.`, 3200); shake(b); return; }
      if (no) { say(no.say); shake(b); return; }
      hint.hidden = true;
      commit(slid.run); paintable(at);
      return;
    }
    const ids = run.ids.slice(), colors = run.colors.slice();
    const v = run.append(id, paint);
    if (!v.ok && stuck) { say(nothingFits(), 0); shake(b); select(run.ids.length - 1); return; }
    if (!v.ok) {
      // "Too slow, add a chute" is no help when a chute would be too low itself: then the cure is a lift.
      const why = v.why === 'slow' && run.onLine !== 'coaster' && !fits('chute') ? 'low' : v.why;
      // Straight after a chute, "add a chute first" sounds like the chute did not count: ask for another.
      const slow = run.ids[run.ids.length - 1] === 'chute' ? 'Still too slow. Add another chute.' : WHY.slow;
      say(why === 'slow' && run.onLine === 'coaster' ? WHY_COASTER_SLOW : early(id, why) ? STATION_FIRST[pieceDef(id)?.line ?? 'rail'] : why === 'slow' ? slow : (why === 'hill' || why === 'low') && underground() ? UNDER_WHY : WHY[why], why === 'ended' ? 4200 : undefined);
      shake(b);
      // A station on a finished run: choose the finish, so its Remove button is right there. (Not for a second Finish: the
      // next piece tapped would replace the one there.)
      if (why === 'ended' && id !== 'finish') select(run.ids.length - 1);
      // Point at the piece that cures it, if it would go on now.
      const cure = why === 'low' || why === 'hill' ? 'lift' : why === 'slow' && run.onLine !== 'coaster' ? 'chute' : null;
      if (cure && cure !== id && fits(cure)) menu.point(cure);
      return;
    }
    // A challenge level's own limits: coins, and places the run may not go.
    const no = ch?.refusal(run, ids);
    if (no) { run.undo(); say(no.say); shake(b); return; }
    hint.hidden = true;
    commit(run, { ids, colors, look: true });
    paintable(run.ids.length - 1);
  }
  /** A moment to paint the piece just added: the pots come out, and one tapped now paints it. */
  function paintable(ix: number) {
    fresh = ix; clearTimeout(freshTimer); freshTimer = window.setTimeout(() => { fresh = -1; showPots(); }, 5000); showPots();
  }
  /**
   * On a finished run a piece goes in just before the Finish, which moves along (owner, 2026-12-21: a run that has its
   * finish should not stop you adding). Null when that is not the way: the run is unfinished, or the piece is a
   * station or another Finish (those still say the run has its finish).
   */
  function beforeFinish(id: string): EditResult | null {
    const last = run.ids.length - 1;
    return run.ended && run.insertChoices(last).includes(id) ? run.insertAfter(last, id, paint) : null;
  }
  /**
   * Help for the smallest builders (core/assist.ts): Random piece adds one that fits; Finish it for me adds the fewest
   * pieces to end in a Finish. Both add like the strip does (Undo takes them back) and are free play only.
   */
  function addMany(ids: string[]) {
    const before = run.ids.slice(), colors = run.colors.slice();
    for (const id of ids) if (!run.append(id, paint).ok) break;
    if (run.ids.length === before.length) return false;
    hint.hidden = true;
    commit(run, { ids: before, colors, look: true });
    return true;
  }
  function surprise() {
    const id = surprisePiece(run);
    if (!id) { say(run.ended ? 'Your run is finished. Press GO!' : 'Nothing fits here. Try Undo.'); bot.play('ask'); return; }
    addMany([id]); say(`Surprise! ${pieceDef(id)?.name ?? id}!`, 2500);
  }
  async function finishIt() {
    const was = run, len = run.ids.length;
    if (run.ended) { say('Your run is finished. Press GO!'); return; }
    const ids = finishPieces(run);
    if (!ids) { say('I couldn\'t find a way to finish from here. Try Undo.'); bot.play('ask'); return; }
    // It may add several pieces, so it asks first (owner, 2026-12-21).
    if (!(await ask('Shall Marblebot finish the run for you? Undo takes it back.', 'Finish it for me'))) return;
    if (run !== was || run.ids.length !== len) return;               // changed while asking
    addMany(ids); say(ids.length === 1 ? 'There! A Finish. Press GO!' : 'There! I added a few pieces and a Finish. Press GO!', 3500);
  }
  /** Whether a piece would go on the end now (tried and taken off again). */
  function fits(id: string): boolean { if (!run.append(id).ok) return false; run.undo(); return true; }
  /** A line's piece off a line: the rules call it unknown; the menu shows it, waiting for its station. */
  const early = (id: string, why: string) => why === 'unknown' && pieceDef(id)?.role === 'rail' && !run.onLine;
  const STATION_FIRST: Record<string, string> = { rail: 'Start with a train station.', coaster: 'Start with a coaster station.' };
  /** A tornado's roar grows as it comes nearer the camera (owner, 2026-12-22): from about half, far off, to full close by. */
  const roarOf = (d: TornadoStorm) => { const b = d.base, c = view.camera.position; return d.level * (0.45 + 0.55 * Math.max(0, 1 - Math.hypot(b.x - c.x, b.z - c.z) / 70)); };
  const shake = (b: HTMLElement) => { b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); bot.play('ask'); };   // (a refusal: Marblebot tilts its head, then has an idea)
  function tag(b: HTMLElement, text: string) {
    b.querySelector('.why')?.remove();
    if (text) { const t = document.createElement('i'); t.className = 'why'; t.textContent = text; b.appendChild(t); }
  }
  function refreshPalette() {
    if (mode !== 'add' && sel >= 0) { stripChoices(); return; }
    palette.classList.remove('choosing');
    // While a line (a railway or the coaster) is unfinished the menu holds that line's tab only (the others are locked).
    const level = ch?.level && !ch.level.lesson ? ch.level : null, left = level ? level.coins - spent(run.ids) : 0;
    // The Suggestions tab: a few pieces that fit now (not in a level, on a line, or once the run is finished).
    menu.setIdeas(ch?.level || run.onLine || run.ended ? null : ideaPieces(run));
    menu.toEnd(run.onLine);
    for (const [id, b] of cards) {
      if (level) b.dataset.price = String(price(id)); else delete b.dataset.price;
      if (b.hidden) continue;
      const slid = beforeFinish(id);
      let v = (slid ?? run.check(id)) as { ok: boolean; why?: string };
      // In a challenge level: enough coins left, and clear of the level's trees (tried by adding it and taking it off).
      if (v.ok && level && price(id) > left) v = { ok: false, why: 'coins' };
      else if (slid?.ok && ch?.level) { const no = ch!.refusal(slid.run, run.ids); if (no) v = { ok: false, why: no.tag }; }
      else if (v.ok && level?.zones?.length) {
        const before = run.ids.slice();
        if (run.append(id).ok) { const no = ch!.refusal(run, before); run.undo(); if (no) v = { ok: false, why: no.tag }; }
      }
      b.classList.toggle('no', !v.ok); b.classList.remove('wait');
      tag(b, v.ok ? '' : early(id, v.why!) ? 'station first' : TAG[v.why!]);
      b.setAttribute('aria-disabled', String(!v.ok));
    }
    lookForDeadEnd();
  }
  /** A dead end: no finish yet, and no piece in any tab fits. Say what to do, and keep saying it until something fits. */
  function lookForDeadEnd() {
    const was = stuck;
    stuck = !run.ended && run.ids.length > 1 && !PIECES.some(p => run.check(p.id).ok);
    if (stuck) say(nothingFits(), 0);
    else if (was && (hint.textContent === NOTHING_FITS || hint.textContent === NOTHING_FITS_UNDER)) hint.hidden = true;
    // Choose the last piece, so the Remove the hint names is right there under it (after the change that led here settles).
    if (stuck && !was) setTimeout(() => { if (stuck && sel < 0) select(run.ids.length - 1); }, 0);
  }

  /*
   * Changing a piece in the middle (owner, 2026-12-24: "tap to swap", option A of three). Tap a piece to choose it: it gets
   * a glowing outline, a + at each end and Remove under it (pieceHandles.ts), and the strip turns into the pieces that could
   * take its place, each tagged with whether it fits. Tap one and it is swapped. Tap a + first and the piece goes in there
   * instead. A piece that cannot be swapped (the start, a station) has the + after it chosen from the outset.
   * The rest of the run is re-laid by the same rules as adding; if a later piece no longer fits, nothing changes and
   * the hint says which piece and why.
   */
  let sel = -1, mode: 'add' | 'swap' | 'insert' = 'add', asking = false;
  /** With a + chosen (insert): the place in the run the next piece takes. */
  let gap = -1;
  /** The paint pots show while a piece is chosen, for a few seconds after one is added (a pot then paints it), or when the Paint button opens them. */
  let potsOpen = false, fresh = -1, freshTimer = 0;
  /** Verdicts for the strip in swap or insert mode, worked out a slice at a time so the page stays responsive. */
  let verdicts = new Map<string, EditResult>(), verdictJob = 0;
  const bar = $('edit');
  function choices(): string[] {
    const all = mode === 'swap' ? run.swapChoices(sel) : mode === 'insert' ? run.insertChoices(gap - 1) : [], allow = ch?.allowed();
    return allow ? all.filter(id => allow.has(id)) : all;
  }
  /** Where in the run a piece picked in Replace or Insert goes. */
  const spot = () => mode === 'swap' ? sel : gap;
  function attempt(id: string, prefix?: Run): EditResult {
    const r = mode === 'swap' ? run.replaceAt(sel, id, prefix) : run.insertAfter(gap - 1, id, paint, prefix);
    const no = r.ok ? ch?.refusal(r.run, run.ids) : null;
    return no ? { ok: false, why: no.tag as 'blocked', at: spot(), id } : r;
  }
  /** A verdict's tag: the trouble with the piece itself ("too low"), or with a later piece ("loop too slow"). */
  function verdictTag(r: EditResult): string {
    if (r.ok || !TAG[r.why]) return r.ok ? '' : 'no';
    const own = r.at === spot();
    if (!own && r.why === 'ended') return 'goes last';               // a Finish in the middle
    return own ? TAG[r.why] : `${nameOf(r.id)} ${TAG[r.why]}`;
  }
  function stripChoices() {
    palette.classList.add('choosing');
    menu.choose(new Set(choices()), run.ids[sel]);
    countFits();
    for (const [id, b] of cards) {
      if (b.hidden) continue;
      const r = verdicts.get(id);
      b.classList.toggle('wait', !r);
      b.classList.toggle('no', !!r && !r.ok);
      b.setAttribute('aria-disabled', String(!!r && !r.ok));
      tag(b, r ? verdictTag(r) : '…');
    }
  }
  const countFits = () => menu.setCounts(id => { const r = verdicts.get(id); return r && r.ok; });
  function startVerdicts() {
    const job = ++verdictJob, ids = choices(), at = spot(), prefix = run.prefix(at);
    verdicts = new Map();
    let k = 0, spent = 0, slices = 0;
    const slice = () => {
      if (job !== verdictJob) return;
      const t0 = performance.now();
      while (k < ids.length && performance.now() - t0 < 12) {
        const id = ids[k++], r = attempt(id, prefix);
        verdicts.set(id, r.ok ? { ok: true, run: prefix } : r);        // keep the answer, not the whole new run
        const b = cards.get(id);
        if (b) { b.classList.remove('wait'); b.classList.toggle('no', !r.ok); b.setAttribute('aria-disabled', String(!r.ok)); tag(b, verdictTag(r)); }
      }
      spent += performance.now() - t0; slices++;
      countFits();
      if (k < ids.length) setTimeout(slice, 0);
      else Object.assign(stats, { verdictMs: Math.round(spent), verdicts: ids.length, slices });
    };
    stripChoices();
    setTimeout(slice, 0);
  }

  /** The sentence for a refused edit, naming the piece that would no longer fit. */
  function refusal(r: Exclude<EditResult, { ok: true }>, t: Tried): string {
    if ((r.why as string) === 'coins') return 'Not enough coins for that.';
    if ((r.why as string) === 'later') return 'Not now. You can change everything in your own run.';
    if ((r.why as string) === 'tree') return 'The tree is in the way.';
    if (r.at < t.i + t.add) return `That ${nameOf(r.id)} ${WOULD[r.why]} here.`;
    return `The next ${nameOf(r.id)} ${WOULD[r.why]}.`;
  }
  /** Says why an edit was refused, and makes the piece that would not fit blink red. */
  function refuse(r: EditResult, t: Tried, b?: HTMLElement) {
    if (r.ok) return;
    say(refusal(r, t), 3200);
    if (b) shake(b);
    const old = r.at < t.i + t.add ? sel : r.at - t.add + t.del;      // where that piece is in the run as it stands
    view.mark('warn', [old]);
  }
  function tryEdit(id: string, b?: HTMLElement) {
    const r = attempt(id), t: Tried = mode === 'swap' ? { i: sel, del: 1, add: 1 } : { i: spot(), del: 0, add: 1 };
    if (!r.ok) { refuse(r, t, b); return; }
    // After an insert the next + is chosen, so several pieces can go in one after another.
    if (mode === 'swap') commit(r.run, { sel: t.i });
    else if (id === 'finish') commit(r.run);
    else commit(r.run, { sel: t.i, gap: t.i + 1 });
    // The pieces have moved along: bring the chosen one, and its + buttons, back into view.
    if (follow) setFollow(false);
    view.showSelected();
  }
  /** The places beside piece `ix` where a piece may go: in front of it, and after it (not after the Finish). */
  const gapsOf = (ix: number) => [ix, ix + 1].filter(g => g > 0 && run.insertSpot(g - 1) === g && run.insertChoices(g - 1).length);
  /** Chooses a piece (-1: none), to be swapped, or with `at` the + there chosen. */
  function select(ix: number, at = -1) {
    sel = ix >= 0 && ix < run.ids.length ? ix : -1; asking = false; verdictJob++;
    const gaps = sel < 0 ? [] : gapsOf(sel);
    gap = gaps.includes(at) ? at : sel >= 0 && !run.swapChoices(sel).length ? gaps[gaps.length - 1] ?? -1 : -1;
    mode = sel < 0 ? 'add' : gap > 0 ? 'insert' : 'swap';
    view.mark('sel', sel >= 0 ? [sel] : []);
    drawBar();
    if (sel < 0) refreshPalette(); else { lookForDeadEnd(); startVerdicts(); }
  }
  /** Where two pieces meet in the world: the start of piece `g`, or the end of the run. */
  function jointAt(g: number): THREE.Vector3 {
    const end = g >= run.ids.length, ix = end ? g - 1 : g, line = pieceDef(run.ids[ix])?.role === 'rail' ? run.centerOf(ix).pop() : null;
    if (line) return new THREE.Vector3(...(end ? line.slice(-3) : line.slice(0, 3)) as [number, number, number]);
    const p = end ? run.end : run.placements[g].at;
    return new THREE.Vector3(p.x, p.y, p.z);
  }
  const handles = new PieceHandles({
    // A second tap on the chosen + goes back to swapping the piece.
    put: g => { const back = mode === 'insert' && gap === g; select(sel, back ? -1 : g); palette.scrollLeft = 0; },
    remove: () => {
      const span = run.deleteSpan(sel);
      if (!span) return;
      if (span[1] - span[0] <= 1) { deleteSelected(); return; }
      // A whole line goes: show all of it, and ask first.
      asking = true; drawBar();
      view.mark('sel', Array.from({ length: span[1] - span[0] }, (_, k) => span[0] + k));
    },
  });
  function deleteSelected() {
    const span = run.deleteSpan(sel);
    if (!span) return;
    const r = run.removeAt(sel), t: Tried = { i: span[0], del: span[1] - span[0], add: 0 };
    if (!r.ok) { const ix = sel; select(ix); refuse(r, t, handles.remove); return; }
    commit(r.run, { sel: -1 });
  }
  function button(id: string, text: string, onClick: () => void, cls = '') {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'toy ' + cls; b.id = id; b.textContent = text;
    b.addEventListener('click', onClick);
    return b;
  }
  function drawBar() {
    showPots();
    bar.hidden = sel < 0;
    $('launch').hidden = sel >= 0;
    document.body.classList.toggle('piece-chosen', sel >= 0);
    if (sel < 0) { handles.hide(); return; }
    const id = run.ids[sel], def = pieceDef(id);
    const what = document.createElement('span'); what.className = 'what';
    const items: HTMLElement[] = [what];
    if (asking) {
      handles.hide();
      what.textContent = `Remove the whole ${def?.line === 'coaster' ? 'coaster' : 'railway'}?`;
      items.push(button('ed-yes', 'Yes, remove', deleteSelected, 'danger'), button('ed-no', 'No', () => select(sel)));
    } else {
      handles.show(gapsOf(sel).map(g => ({ at: jointAt(g), gap: g, on: mode === 'insert' && g === gap })), run.deleteSpan(sel) ? view.chosenBox : null);
      what.textContent = mode === 'insert' ? 'Tap a piece to put at the +' : `Tap a piece to replace the ${nameOf(id)}`;
      // The start moves up or down; everything after it moves with it.
      // In a challenge the start stays put: the rings and the circle are placed from it.
      if (sel === 0 && !inLevel) items.push(button('ed-higher', '▲ Higher', () => moveStart(START_STEP)), button('ed-lower', '▼ Lower', () => moveStart(-START_STEP)));
      items.push(button('ed-done', 'Done', () => select(-1), 'done'));
    }
    bar.replaceChildren(...items);
  }
  /** Moves the start (and so the whole run) up or down, if every piece still fits there. */
  function moveStart(by: number) {
    const h = run.startHeight + by;
    if (h < START_MIN || h > START_MAX) { say(by > 0 ? 'That\'s as high as the start goes.' : 'That\'s as low as the start goes.'); return; }
    const next = new Run(run.ids, h, run.colors, terrain);
    if (next.ids.length < run.ids.length) {
      const k = next.ids.length;
      say(`The ${nameOf(run.ids[k])} would be too ${by > 0 ? 'high' : 'low'}.`);
      view.mark('warn', [k]);
      return;
    }
    commit(next, { sel: 0 });
  }
  function paintPiece(ix: number, color: number | null) {
    const ids = run.ids.slice(), colors = run.colors.slice();
    if (run.paint(ix, color)) { commit(run, { ids, colors, sel: ix, gap: ix === sel ? gap : -1 }); }
  }

  /* Undo: one step back for any change to the run (adding, deleting, swapping, painting, clearing, opening a save). */
  const past: { ids: string[]; colors: (number | null)[]; start: number }[] = [];
  function showUndo() { $('back').setAttribute('aria-disabled', String(!past.length)); }
  function remember(ids: string[], colors: (number | null)[], start = run.startHeight) {
    past.push({ ids, colors, start }); if (past.length > UNDO_STEPS) past.shift();
    showUndo();
  }
  /**
   * The run changed: from `ids` and `colors` (the run before, if `run` was changed in place) to `next`. Rebuilds the
   * view and the physics. A change in the middle moves everything after it, so a race under way goes back to the start
   * (as Reset does) and the mechanisms start afresh. A change at the end keeps marbles and mechanisms going.
   */
  function commit(next: Run, o: { ids?: string[]; colors?: (number | null)[]; look?: boolean; sel?: number; gap?: number; undoing?: boolean } = {}) {
    const ids = o.ids ?? run.ids.slice(), colors = o.colors ?? run.colors.slice(), moved = next.startHeight !== run.startHeight;
    if (!o.undoing) remember(ids, colors);
    run = next;
    if (moved || Run.midChange(ids, run.ids)) {
      if (sim.marbles.length || queue.length) { resetRace(); say('Changed! Marbles back to the start.'); }
      rebuilt(false, true);
    } else if (ids.length === run.ids.length && ids.every((x, k) => x === run.ids[k])) {
      view.setRun(run); view.setBroken(sim.broken); view.setMachines(sim.machines, run);              // paint only
    } else rebuilt(!!o.look);
    persist();
    select(o.sel ?? -1, o.gap);
  }

  /** Call after the run changes: redraw it, hand it to the physics, and update what may be added next. */
  function rebuilt(lookAtEnd: boolean, fresh = false) {
    endDisaster();                                                  // laying the track again mends anything a disaster broke
    sharp.hold(3);                                                  // a run just built is slow for a moment; not the sharpness's doing
    forgetReplay();                                                 // a replay of another run would not match the track
    clearParked();                                                  // the Finish may have moved
    view.setRun(run);
    botFollows(fresh);
    sim.setTrack(run.swept, run.extras, run.finish, run.machines, fresh);
    sim.setTunnels(tunnelsOf(run));                                 // the trench and lids under the run's tunnels and cuttings, if any
    view.setMachines(sim.machines, run);
    refreshPalette();
    if (lookAtEnd) { const e = run.end; view.focus.set(e.x, e.y, e.z); }
  }

  /**
   * The world choice is set aside for now: everything plays on Earth's look with Jupiter's gravity,
   * so marbles go briskly (every piece is tested at that strength). Saves still record a world.
   * The scenery picks the gravity instead (owner, 2026-12-18): each scene plays at its own world's gravity, all sped up by
   * the same factor so the planets keep their true ratios and the Earth scenes keep the brisk pace every piece is tested
   * at (Jupiter's real gravity, about 2.5 times Earth's). So the Moon is slow and a Jupiter scene would be faster still.
   */
  const PLAY = { look: 'earth' as WorldName, g: WORLDS.jupiter.g };
  const FASTER = WORLDS.jupiter.g / WORLDS.earth.g;
  const SKIN_WORLD: Partial<Record<SkinId, WorldName>> = { moon: 'moon', jupiter: 'jupiter' };
  const gravityOf = (skin: SkinId) => WORLDS[SKIN_WORLD[skin] ?? 'earth'].g * FASTER;
  let inLevel = false;                                              // challenge levels always play at the usual pace: their race times are set for it
  /** Sets the gravity the scenery `skin` plays at. Mid-race too: the machines read it every step. */
  /** The level being played, while in one: its scenery and gravity, if it sets them (core/challenge.ts levelGravity). */
  let level: Level | null = null;
  function applyGravity(skin: SkinId) { sim.setGravity(inLevel ? (level ? levelGravity(level) : PLAY.g) : gravityOf(skin)); }
  function setWorld(name: WorldName) {
    world = name;
    document.body.dataset.world = PLAY.look;
    applyGravity(settings.skin); view.setWorld(PLAY.look);
    document.querySelectorAll<HTMLElement>('.world').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.world === name)));
  }
  function setCount(n: number) { count = Math.min(10, Math.max(1, Math.round(n) || 1)); if (myMarble >= count) setMine(-1); }
  function setMine(i: number) { myMarble = i; board.mine = i; localStorage.setItem('marblemoose.mine', String(i)); }
  /**
   * Select marbles: how many race, and each racer's design, color and material (src/marblePicker.ts). It is the step
   * after GO (owner, 2026-12-21, to clear the screen: it was a box of its own beside GO), and its Start drops them.
   */
  const picker = new MarblePicker({
    count: () => count, setCount: n => { setCount(n); persist(); },
    mine: () => myMarble, setMine,
    changed: () => view.racersChanged(),
    start: () => startRace(),
  });
  /** A prize just won goes on the player's racer (the first one if none is theirs yet), and that racer becomes theirs. */
  function raceWith(id: string) {
    const specs = lineup(), i = myMarble >= 0 && myMarble < specs.length ? myMarble : 0;
    const was = specs[i], now = withPrize(was, id), j = specs.findIndex((s, k) => k !== i && racerName(s) === racerName(now));
    specs[i] = now;
    if (j >= 0) specs[j] = was;          // a racer already had that name: the two swap looks rather than clash
    setLineup(specs); saveLineup(); view.racersChanged(); setMine(i);
  }
  /** A secret prize won in free play: kept, and Marblebot says where to find it. */
  function secretWon(id: string) {
    if (!unlock(id)) return;
    const x = prizes().find(p => p.id === id);
    if (x) say(`You found a secret marble: ${x.name}! It's in Select marbles now.`, 5000);
  }
  /** Takes away the marbles left resting in the Finish from earlier races (sim.parked). */
  function clearParked() {
    for (const m of sim.parked) { const l = looks.get(m); if (l) view.removeMarble(l.mesh); looks.delete(m); }
    sim.clearParked();
  }
  function dropAllMarbles() {
    for (const [, l] of looks) view.removeMarble(l.mesh);
    looks.clear(); sim.clearMarbles(); queue.length = 0; total = 0; board.clear(); forgetReplay(); dramaReset(); cleared = true;
  }
  function load(ids: string[], w: WorldName, n: number, colors: (number | null)[] = [], ground = terrain, start = START_HEIGHT) {
    dropAllMarbles();
    if (ground !== terrain) { terrain = ground; sim.setTerrain(ground); past.length = 0; showUndo(); refreshLand(); }   // undo does not cross a change of ground
    run = new Run(ids, start, colors, terrain);
    setWorld(WORLDS[w] ? w : 'earth'); setCount(n);
    rebuilt(false, true);
    select(-1);
    view.frame(run, false, ch?.framePoints());
    persist();
  }

  /* Buttons */
  $('back').addEventListener('click', () => {
    const s = past.pop();
    if (!s) return;
    showUndo();
    commit(new Run(s.ids, s.start, s.colors, terrain), { undoing: true });
  });
  // New run asks first in a dialog (ask.ts) when there is anything built; Undo can still bring the old run back.
  $('clear').addEventListener('click', async () => {
    if (run.ids.length > 1 && !(await ask('Start a new run? This one goes away (Undo brings it back).', 'New run'))) return;
    $('saves').hidden = true;
    remember(run.ids.slice(), run.colors.slice());
    load(['start'], world, count, [], terrain, NEW_START_HEIGHT);
    say('Add a piece.', 0);
  });
  document.querySelectorAll<HTMLElement>('.world').forEach(b => b.addEventListener('click', () => { setWorld(b.dataset.world as WorldName); persist(); }));
  // Pan: arrow buttons that slide the view while held (for anyone who does not know the two-finger drag).
  const pad = $('move-pad');
  const showPad = (on: boolean) => { pad.hidden = !on; $('move-open').setAttribute('aria-pressed', String(on)); };
  $('move-open').addEventListener('click', () => showPad(pad.hidden !== false));
  // A touch anywhere else (the run, another button, a sheet) puts the arrows away (owner, 2026-12-20).
  document.addEventListener('pointerdown', e => {
    const t = e.target as Node | null;
    if (!pad.hidden && t && !pad.contains(t) && !$('move-open').contains(t)) showPad(false);
  }, true);
  let panHeld: [number, number] | null = null;
  const panTick = () => { if (!panHeld) return; view.panScreen(panHeld[0] * 9, panHeld[1] * 9); requestAnimationFrame(panTick); };
  pad.querySelectorAll<HTMLButtonElement>('button').forEach(b => {
    b.addEventListener('pointerdown', e => {
      e.preventDefault(); if (follow) setFollow(false);
      const was = panHeld; panHeld = b.dataset.pan!.split(',').map(Number) as [number, number]; if (!was) panTick();
    });
    for (const end of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(end, () => { panHeld = null; });
  });
  // The camera's reset: the whole run in view, from the usual angle (and no longer following a marble).
  $('view-all').addEventListener('click', () => { setFollow(false); view.frame(run, true, ch?.framePoints()); });
  /** Set when Follow is turned on: the next frame with a marble to follow sends the camera to its starting place. */
  let toVantage = false;
  function setFollow(on: boolean) { follow = toVantage = on; $('follow').setAttribute('aria-pressed', String(on)); }
  $('follow').addEventListener('click', () => setFollow(!follow));
  // Ride along: while the camera follows, it rides in the front car of a coaster, on a train and through a tunnel. Settings
  // "Follow from behind" also rides behind the marble itself everywhere else. Watch races follows just the same (owner, 2026-12-24).
  // (Owner, 2026-12-21: a Ride button beside Follow confused. Follow now rides along by itself where watching from
  // outside shows little, on a coaster, on a train and through a tunnel; Settings "Follow from behind" rides behind the marble everywhere.)
  const behind = () => settings.followCam === 'behind';
  const eye = rideEyeBuf(), rideAt = { eye: new THREE.Vector3(), look: new THREE.Vector3(), up: new THREE.Vector3(), deep: 0 };
  /** The followed marble's place on the track, smoothed for the ride views. */
  const place = new RidePlace();
  /** The coaster the followed marble is riding, if the ride view can be used now. */
  function riddenCoaster(lead: Marble | null): Coaster | null {
    if (!follow || !lead || !lead.riding) return null;
    const p = lead.body.translation();
    let best: Coaster | null = null, bd = 4;
    for (const m of sim.machines) {
      if (!(m instanceof Coaster) || m.riders === 0 || !(m.phase === 'out' || m.phase === 'stop' || m.phase === 'tip')) continue;
      for (const c of m.poses()) { const d = Math.hypot(c.x - p.x, c.y - p.y, c.z - p.z); if (d < bd) { bd = d; best = m; } }
    }
    return best;
  }
  /** The marble whose train the ride view was on last frame. */
  let aboard: Marble | null = null;
  /** On a railway: puts the ride view on the train the followed marble rides (trainRide.ts) into `eye`. False if it rides none, or the line is broken. */
  function trainRide(lead: Marble | null): boolean {
    if (!follow || !lead || !lead.riding) return false;
    const p = lead.body.translation();
    for (const m of sim.machines) if (m instanceof Trains) { const k = trainAt(m, p); if (k >= 0) { if (!trainEye(m, k, eye)) return false; aboard = lead; return true; } }
    return false;
  }

  /* Disasters (in the Menu; not in a challenge level): the picker; Rebuild lays the track again and takes the marbles off, ready for GO. */
  const pick = $('disaster-pick'), pickList = $('disaster-list');
  const pickButtons = DISASTERS.map(d => {
    const b = document.createElement('button');
    b.className = 'toy'; b.type = 'button';
    b.innerHTML = `<span class="big" aria-hidden="true">${({ meteor: '☄️', lightning: '⚡', earthquake: '🫨', tornado: '🌪️', flood: '🌊', hail: '🧊', beavers: '🦫', wildfire: '🔥', tsunami: '🏄', eruption: '🌋', candy: '🍭', ...WORLD_ICONS } as Record<string, string>)[d.id] ?? creatureAt(d.id)?.icon}</span>${d.name}`;
    b.addEventListener('click', () => {
      if (b.getAttribute('aria-disabled') === 'true') { say(breakable(run).length ? 'Nothing left standing. Press Rebuild.' : 'Build some track first.'); return; }
      pick.hidden = true;
      if (d.aims) { select(-1); endCard.hide(); aiming = d.id; $('aim-text').textContent = d.id === 'ufo' ? 'Tap a piece for the UFO to beam up' : `Tap a piece for the ${d.name.toLowerCase()} to hit`; $('aim-bar').hidden = false; }
      else launchDisaster(d.id);
    });
    pickList.appendChild(b);
    return { b, d };
  });
  /** Aiming: the disaster chosen waits for a tap on a piece (or Anywhere, for its own random choice). */
  let aiming: DisasterKind | null = null;
  /** The run's middle while a disaster plays wide (null for a giant creature, which has its own nearer shot). */
  let wideOn: THREE.Vector3 | null = null;
  /** The question goes away when it is answered, and when the run, the land or the scenery changes under it. */
  function stopAiming() { aiming = null; $('aim-bar').hidden = true; }
  function launchDisaster(id: DisasterKind, aim = -1, seed?: number) {
    stopAiming();
    clearParked();                                                  // a disaster may throw the Finish about
    seed ??= (Math.random() * 2 ** 32) >>> 0;
    endCard.hide(); endFor = null; overFor = 0; tapeT = 0;
    if (!replaying) { tape.clear(); began = { kind: id, seed, aim, before: [...sim.broken], ground: sim.terrain, trains: sim.machines.flatMap(m => (m instanceof Trains || m instanceof Coaster ? [{ piece: m.piece, put: m.mark() }] : [])) }; }
    disaster = startDisaster(id, run, seed, sim.broken, aim);
    { const d0: Disaster = disaster; if (d0 instanceof Beavers) d0.setTrees(view.scenery.props().filter(p => p.group === 'tree').map(p => ({ id: p.id, x: p.x, z: p.z, h: p.h }))); }
    const siren = SIRENS[id]; if (siren) sound.siren(siren);
    if (!replaying) { bot.disaster(); if (!disaster.quiet) botSays('disaster', 'uhoh'); }
    $('rebuild').hidden = false;
    // Move the camera to a good view of it: its own distance and height, and for some, looking toward where it comes from.
    const f = disaster.focus, shot = disaster.shot;
    // The world reacts, a little: birds burst out of the trees near it, and walkers stop to look, then hurry on.
    { const at = f ?? view.focus; fx.flush(at.x, at.z); fx.prepare(run); view.life.scare(at.x, at.z); }
    // Wide enough to take in most of the run, so the action round it is not missed (owner, 2026-12-25: too zoomed in).
    // A giant creature keeps its own, nearer shot: it is the show.
    const span = view.span(run), creature = !!creatureAt(id) || !!(shot as { near?: boolean }).near;
    wideOn = creature ? null : span.centre;
    if (f) {
      view.focus.set(f.x, f.y, f.z);
      if (shot.toward) view.goal = { theta: Math.atan2(f.x - shot.toward.x, f.z - shot.toward.z), phi: shot.phi };
      else view.goal = { theta: view.cam.theta, phi: shot.phi };
      view.zoomTo(creature ? shot.radius : Math.min(150, Math.max(shot.radius * 1.3, span.radius * 0.7)));
    } else if (shot.phi >= SKY_PHI) view.goal = { theta: view.cam.theta, phi: Math.max(view.cam.phi, shot.phi) };   // hail: wherever the player looks, the sky shows
  }
  $('aim-random').addEventListener('click', () => { if (aiming) launchDisaster(aiming); });
  $('aim-cancel').addEventListener('click', stopAiming);
  $('disasters').addEventListener('click', () => {
    if (disaster && !disaster.done) { say('Wait for this one to finish.'); return; }
    const nothing = breakable(run, sim.broken).length === 0;
    for (const { b, d } of pickButtons) b.setAttribute('aria-disabled', String(d.breaks && nothing));
    // Some disasters only happen where they could: nothing burns on snow, the Moon or candy.
    for (const { b, d } of pickButtons) b.hidden = !offered(d.id, run.terrain.id, settings.skin);
    CreatureView.fetch(CREATURES.map(c => c.id).filter(id => offered(id, run.terrain.id, settings.skin)));   // so it is ready when it is chosen
    pick.hidden = false;
  });
  $('disaster-close').addEventListener('click', () => { pick.hidden = true; });
  pick.addEventListener('click', e => { if (e.target === pick) pick.hidden = true; });
  // Rebuild needs no question: nothing the player made is lost (the run never changes), only the marbles come off.
  $('rebuild').addEventListener('click', () => {
    if (fx.rewinding) return;
    dropAllMarbles(); sim.home = 0; sim.finished = []; results.length = 0; showResults(); setPaused(false);
    // Played backward first (owner, 2026-12-22): what fell flies back into place, then the track is laid again.
    endCard.hide(); stopGhosts(); sound.stopSiren();
    if (fx.wreckage && !testing) { disaster?.dispose(sim); disaster = null; fx.rewind(REWIND_SECS); sound.rewind(REWIND_SECS); }
    else rebuilt(false);
  });

  /* Settings: things not needed mid-build or mid-race. Add a section for each new kind of setting. */
  const panel = new SettingsPanel(), keep = () => saveSettings(settings);
  const sounds = panel.section('sound', 'Sound');
  const soundOn = panel.toggle(sounds, 'sound', 'Sound', settings.sound, on => { settings.sound = on; sound.setMuted(!on); keep(); soundOff(); });
  // The note button beside Menu is a shortcut for that switch: all sound on or off (owner, 2026-12-21).
  $('sound-toggle').addEventListener('click', () => soundOn.click());
  const sfxVol = panel.slider(sounds, 'sfx-vol', 'Sound effects', settings.sfxVol, v => { settings.sfxVol = v; sound.setVolumes(settings.musicVol, v); keep(); });
  const talkBox = document.createElement('p'); talkBox.className = 'set-label'; talkBox.textContent = 'Marblebot talks'; sounds.appendChild(talkBox);
  panel.choices(sounds, 'Marblebot talks', [{ id: 'all', label: 'Everything' }, { id: 'guide', label: 'Guide only' }, { id: 'off', label: 'Off' }], settings.talk, id => {
    settings.talk = id as Talk; talker.talk = settings.talk; keep();
    if (id === 'off') talker.stop(); else talker.speak(id === 'all' ? 'I\'ll say what you tap, and help you build.' : 'I\'ll help you build.');
  }, true);
  const talkChoices = sounds.querySelector<HTMLElement>('.choices.even')!;
  // The voice model's license asks for this to be said (docs/handoffs/VOICE.md).
  const voiceNote = document.createElement('p'); voiceNote.className = 'set-note'; voiceNote.textContent = 'Marblebot\'s voice is made by a computer.'; sounds.appendChild(voiceNote);
  const tunes = panel.section('music', 'Music');
  // The music follows rules (the scenery's songs while building, the race theme while racing), so there is no
  // tune to choose: only music on or off.
  const musicOn = panel.toggle(tunes, 'music-on', 'Music', settings.music !== 'off', on => setMusic(on));
  /** Music on or off (the note button on the top bar turns all sound off instead). */
  function setMusic(on: boolean) {
    settings.music = on ? LAND_SONG : 'off'; sound.setSong(settings.music); keep();
    musicOn.setAttribute('aria-pressed', String(on));
  }
  /** With the sound off, the music, volume and Marblebot talks controls are greyed out (they would do nothing). */
  function soundOff() {
    const off = !settings.sound;
    $('sound-toggle').setAttribute('aria-pressed', String(!off));
    musicOn.setAttribute('aria-disabled', String(off));
    talkBox.classList.toggle('off', off); talkChoices.classList.toggle('off', off);
    talkChoices.querySelectorAll('button').forEach(b => { b.disabled = off; });
    musicOn.disabled = off; musicVol.disabled = off; sfxVol.disabled = off;
    musicVol.closest('.slide')?.classList.toggle('off', off); sfxVol.closest('.slide')?.classList.toggle('off', off);
  }
  const musicVol = panel.slider(tunes, 'music-vol', 'Music volume', settings.musicVol, v => { settings.musicVol = v; sound.setVolumes(v, settings.sfxVol); keep(); });
  soundOff();
  // Land: the map the run is built on. Choosing one starts a new run on it (after asking, if anything is built).
  const refreshLand = landSection(panel, () => terrain, () => run.ids.length > 1, t => {
    load(['start'], world, count, [], t, NEW_START_HEIGHT); panel.close(); say('New land! Add a piece.', 0);
  });
  // Scenery: a look for the world (sky, ground colors, props), kept on the device. It never touches the run.
  view.setSkin(settings.skin);
  scenerySection(panel, settings.skin, id => {
    stopAiming(); settings.skin = id; view.setSkin(id); applyGravity(id); keep();
    if (SKIN_WORLD[id] === 'moon') say('Moon gravity: everything moves slowly.', 2400, true);
    else if (SKIN_WORLD[id] === 'jupiter') say('Jupiter gravity: everything moves fast!', 2400, true);
  });
  // Time of day (daylight.ts): the sky follows the real clock where the player is, or holds a chosen time of today.
  view.clock.mode = settings.timeOfDay;
  const timeSet = panel.section('time', 'Time of day');
  panel.choices(timeSet, 'Time of day', TIMES_OF_DAY, settings.timeOfDay, id => {
    settings.timeOfDay = id as TimeOfDay; view.clock.mode = settings.timeOfDay; view.clock.setFast(0); keep();
  }, true);
  const timeNote = document.createElement('p'); timeNote.className = 'set-note';
  timeNote.textContent = 'Real follows the sun and moon where you are: sunrise, day, sunset, and a moonlit night. The others keep the sky at that time.';
  timeSet.appendChild(timeNote);
  // Graphics: for a grown-up. The level, a frame rate readout, and test scenes that measure how well this device draws.
  /** Draws at the level now wanted, and redraws the mechanisms so their toy looks (looks.ts) match it. */
  function applyQuality() {
    const q = quality();
    if (q !== view.graphics) { view.setQuality(q); view.setMachines(sim.machines, run); }
    // Auto running Nice and the fixed Nice are the same level, so the sharpness is put right whether or not the level
    // changed: Auto begins again from the level's own, and a fixed level always draws at its own.
    sharp.reset(sharpCap(), view.sharpest); ownSharpness();
  }
  /** The sharpness the setting calls for now: Auto's adjusted one, or a fixed level's own (never one Auto left behind). */
  function ownSharpness() { sharpNext = null; view.setSharpness(settings.graphics === 'auto' ? sharp.ratio : view.sharpest); }
  // Camera: what one finger does (the owner wants to try both ways, 2026-12-18).
  const camSet = panel.section('camera', 'Camera');
  panel.choices(camSet, 'One finger', [{ id: 'turn', label: 'One finger turns' }, { id: 'move', label: 'One finger pans' }], settings.oneFinger, id => { settings.oneFinger = id as 'turn' | 'move'; keep(); }, true);
  panel.choices(camSet, 'Follow', [{ id: 'side', label: 'Follow from the side' }, { id: 'behind', label: 'Follow from behind' }], settings.followCam, id => { settings.followCam = id as 'side' | 'behind'; keep(); }, true);
  const camNote = document.createElement('p'); camNote.className = 'set-note';
  camNote.textContent = 'Turns: one finger swings around the run, two fingers pan the view, pinch zooms. Pans: one finger slides the view like a map, two fingers swing around it, pinch zooms. Reset brings the whole run back into view; Pan shows arrows. Follow during race keeps up with the leader, riding along on a coaster and through a tunnel; Follow from behind rides behind the leading marble all the way.';
  camSet.appendChild(camNote);
  const gfx = panel.section('graphics', 'Graphics');
  panel.choices(gfx, 'Graphics', [{ id: 'auto', label: 'Auto' }, { id: 'simple', label: 'Simple' }, { id: 'nice', label: 'Nice' }, { id: 'best', label: 'Best' }], settings.graphics, id => {
    settings.graphics = id as Graphics; keep(); applyQuality();
  });
  const gfxNote = document.createElement('p'); gfxNote.className = 'set-note';
  gfxNote.textContent = 'Simple is the fastest. Nice adds soft light and shine. Best is Nice, sharper. Auto is Nice, as sharp as this device can draw smoothly, and Simple on a device that is still slow.';
  gfx.appendChild(gfxNote);
  const readout = new FpsReadout(), meter = new FrameMeter();
  readout.shown = settings.showFps;
  const gfxRow = document.createElement('div'); gfxRow.className = 'row'; gfx.appendChild(gfxRow);
  panel.toggle(gfxRow, 'show-fps', 'Show frame rate', settings.showFps, on => { settings.showFps = on; readout.shown = on; keep(); });
  const testButton = document.createElement('button'); testButton.type = 'button'; testButton.className = 'toy'; testButton.id = 'test-scenes'; testButton.textContent = 'Test scenes';
  gfxRow.appendChild(testButton);
  const costButton = document.createElement('button'); costButton.type = 'button'; costButton.className = 'toy'; costButton.id = 'test-costs'; costButton.textContent = 'What costs what';
  gfxRow.appendChild(costButton);
  // The Small scene at Nice with one part of the skin's realistic look changed each time (testScenes.ts, startParts).
  const partsButton = document.createElement('button'); partsButton.type = 'button'; partsButton.className = 'toy'; partsButton.id = 'scenery-parts'; partsButton.textContent = 'Scenery parts';
  gfxRow.appendChild(partsButton);
  const steadyButton = document.createElement('button'); steadyButton.type = 'button'; steadyButton.className = 'toy'; steadyButton.id = 'test-steady'; steadyButton.textContent = 'Steady test';
  gfxRow.appendChild(steadyButton);
  const chipButton = document.createElement('button'); chipButton.type = 'button'; chipButton.className = 'toy'; chipButton.id = 'test-chip'; chipButton.textContent = 'Chip timing';
  gfxRow.appendChild(chipButton);
  // Every disaster this scenery offers, mid-race, one after another (testScenes.ts, startDisasters).
  const disasterTest = document.createElement('button'); disasterTest.type = 'button'; disasterTest.className = 'toy'; disasterTest.id = 'test-disasters'; disasterTest.textContent = 'Disaster test';
  gfxRow.appendChild(disasterTest);
  // The rare dancing creature (src/rare3d.ts), brought at once to try it: each press picks the next move.
  const rareButton = document.createElement('button'); rareButton.type = 'button'; rareButton.className = 'toy'; rareButton.id = 'test-rare'; rareButton.textContent = 'Bring the dancer';
  let rareMove = 0;
  rareButton.addEventListener('click', () => { const id = DANCE_IDS[rareMove++ % DANCE_IDS.length]; view.rare.summon(id); rareButton.textContent = `Dancer coming: ${DANCES[id].name}`; });
  gfxRow.appendChild(rareButton);
  // A whole day and night in a minute (daylight.ts), to see sunrise and sunset without waiting; press again to stop.
  const fastDay = document.createElement('button'); fastDay.type = 'button'; fastDay.className = 'toy'; fastDay.id = 'fast-day'; fastDay.textContent = 'Fast day';
  fastDay.addEventListener('click', () => { const on = !view.clock.fastOn; view.clock.setFast(on ? 60 : 0); fastDay.textContent = on ? 'Fast day: on' : 'Fast day'; });
  gfxRow.appendChild(fastDay);
  // Erases what the game has saved here, to see it as a new player does (freshStart.ts); it asks first.
  const freshStart = freshStartButton();
  gfxRow.appendChild(freshStart.button); gfxRow.after(freshStart.ask);
  const testNote = document.createElement('p'); testNote.className = 'set-note';
  // The frame rate readout and the test scenes are for finding out how well a device draws: shown only with ?debug in the address.
  // Which build this is, to tell whether a change has reached the device yet (date and commit).
  const verNote = document.createElement('p'); verNote.className = 'set-note'; verNote.id = 'game-version'; verNote.textContent = `Version ${GAME_VERSION}`;
  gfx.insertBefore(verNote, gfxRow);
  if (!new URLSearchParams(location.search).has('debug')) { gfxRow.hidden = true; testNote.hidden = true; verNote.hidden = true; }
  testNote.textContent = 'Test scenes plays four races for 20 seconds each and shows how smoothly they ran, ready to copy or screenshot. What costs what plays short races 22 times, about three minutes in all, leaving one thing out of the picture every other time, to show what slows this device down. Scenery parts does the same with the first race at Nice, changing one part of the realistic scenery every other time, about three minutes (on the scenery shown, or Meadow if it has no realistic look). Steady test holds one still picture for 45 seconds at each of three sharpness levels, to show whether this device slows down by itself. Chip timing draws two still pictures in short bursts with rests between, about a minute, and shows how long the graphics chip takes over each part of them. Disaster test starts every disaster this scenery has during a race, 18 seconds each, about three minutes, and shows how smoothly each ran. Every test plays on the scenery shown. Your own run comes back afterward.';
  gfx.appendChild(testNote);
  /** What was showing before the test scenes, to put back afterward. */
  let before: { ids: string[]; start: number; colors: (number | null)[]; terrain: Terrain; cam: typeof view.cam; focus: THREE.Vector3; target: THREE.Vector3; follow: boolean } | null = null;
  /** Page open to the first picture drawn, ms (performance.now counts from the page starting to load). */
  let loadMs = 0;
  /** The scenery the tests play on. */
  let testSkin: SkinId = DEFAULT_SKIN;
  const NAMES_Q: Record<Quality, string> = { simple: 'Simple', nice: 'Nice', best: 'Best' };
  const tuneName = (id: string) => id === 'off' ? 'off' : id === LAND_SONG ? 'Matches the land' : SONGS.find(t => t.id === id)?.name ?? STUDIO_SONGS.find(t => t.id === id)?.style ?? id;
  function deviceHint(): string {
    const ua = navigator.userAgent, inside = ua.match(/\(([^)]*)\)/)?.[1] ?? '';
    const browser = ua.match(/(CriOS|FxiOS|EdgiOS|Edg|Chrome|Firefox)\/[\d.]+/)?.[0] ?? ua.match(/Version\/[\d.]+.*Safari/)?.[0] ?? '';
    return `${inside}; ${browser}; ${navigator.maxTouchPoints || 0} touch points; ${navigator.hardwareConcurrency || '?'} cores`;
  }
  const tests = new TestScenes({
    view,
    show(ids, ground, start) {
      dropAllMarbles();
      if (ground !== terrain) { terrain = ground; sim.setTerrain(ground); }
      run = new Run(ids, start, [], terrain);
      rebuilt(false, true); select(-1);
      return run;
    },
    race(n) {
      const gate = sim.machines.find(m => m instanceof Gate) as Gate | undefined;
      if (!gate) return;
      clearParked(); sim.home = 0; sim.finished = []; total = 0; results.length = 0; showResults();
      for (const m of gate.race(sim, n)) looks.set(m, { mesh: view.addMarble(m.racer), shrink: 1, vx: 0, vy: 0, vz: 0 });
      total += n;
    },
    restore() {
      const b = before!;
      dropAllMarbles(); sim.home = 0; sim.finished = []; results.length = 0; showResults();
      if (b.terrain !== terrain) { terrain = b.terrain; sim.setTerrain(terrain); }
      run = new Run(b.ids, b.start, b.colors, terrain);
      rebuilt(false, true); select(-1); refreshLand();
      view.setSkin(settings.skin); applyGravity(settings.skin);
      Object.assign(view.cam, b.cam); view.focus.copy(b.focus); view.target.copy(b.target); view.goal = null; view.radiusGoal = null;
      setFollow(b.follow);
      before = null; testing = false; ownSharpness();
    },
    info(): ReportInfo {
      const gl = view.renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
      let gpu = 'unknown';
      try { gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); } catch { /* some browsers hide it */ }
      return {
        loadMs, pixelRatio: window.devicePixelRatio || 1, drawRatio: view.renderer.getPixelRatio(), canvas: { w: canvas.width, h: canvas.height },
        graphics: `${settings.graphics === 'auto' ? 'Auto' : NAMES_Q[settings.graphics]}, running ${NAMES_Q[view.graphics]}; scenery ${skinOf(testSkin).name}`, device: deviceHint(), gpu, version: GAME_VERSION, date: new Date().toISOString().slice(0, 10),
        sound: `${settings.sound ? 'on' : 'off'}, music: ${tuneName(settings.music)}`,
      };
    },
    disaster(kind, seed) { launchDisaster(kind, -1, seed); },
    skin() { return testSkin; },
  });
  const startTests = (costs: boolean, parts = false, steady = false, chip = false, disasters = false) => {
    before = { ids: run.ids.slice(), start: run.startHeight, colors: run.colors.slice(), terrain, cam: { ...view.cam }, focus: view.focus.clone(), target: view.target.clone(), follow };
    // Every test plays on the scenery shown (Louis, 2026-12-18: each skin's frame rate is measured on that skin). Scenery parts needs a
    // realistic look, so it falls back to Meadow on a skin without one.
    const skin = !parts || REAL_SKINS[settings.skin] ? settings.skin : DEFAULT_SKIN;
    testSkin = skin;
    testing = true; setPaused(false); setFollow(false); view.setSkin(skin); applyGravity(skin);
    panel.close(); hint.hidden = true;
    // A measurement at a fixed level, and the two that leave things out, draw at the level's own sharpness, not at one
    // Auto has lowered (only Test scenes on Auto shows Auto's sharpness at work).
    if (settings.graphics !== 'auto' || costs || parts || steady || chip) { sharpNext = null; view.setSharpness(view.sharpest); view.lean = false; }
    if (disasters) tests.startDisasters(); else if (chip) tests.startChip(); else if (steady) tests.startSteady(); else if (parts) tests.startParts(skin); else tests.start(costs);
    if (parts) view.setSharpness(view.sharpest);          // Scenery parts plays at Nice whatever the setting
  };
  testButton.addEventListener('click', () => startTests(false));
  costButton.addEventListener('click', () => startTests(true));
  partsButton.addEventListener('click', () => startTests(false, true));
  steadyButton.addEventListener('click', () => startTests(false, false, true));
  chipButton.addEventListener('click', () => startTests(false, false, false, true));
  disasterTest.addEventListener('click', () => startTests(false, false, false, false, true));
  // Pause stops time: the physics, the marbles waiting to drop, and the sounds of rolling. Reset takes every marble off, ready for GO.
  let paused = false;
  function setPaused(on: boolean) {
    paused = on;
    const b = $('demo-pause'); b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'Resume' : 'Pause';
  }
  function resetRace() { ch?.cancelRace(); dropAllMarbles(); sim.home = 0; sim.finished = []; results.length = 0; showResults(); setPaused(false); }
  $('reset').addEventListener('click', () => { if (playing) stopReplay(); else resetRace(); });
  $('replay').addEventListener('click', () => {
    if (!replay.ready || playing || sim.marbles.length) return;
    setFollow(false); view.zoomTo(5);
    playing = { t: replay.start, meshes: new Map() };
    showParked(false);
  });
  /**
   * GO is one green play and pause button (owner, 2026-12-21). With no race on it opens Select marbles, whose Start
   * begins the race (a challenge level has its own ten marbles, so there it starts at once); in a race it pauses and
   * goes on. The red square beside it stops the race.
   */
  const racingNow = () => sim.marbles.length > 0 || queue.length > 0;
  $('go').addEventListener('click', () => {
    if (paused) { setPaused(false); return; }
    if (racingNow()) { setPaused(true); return; }
    if (!canStart()) return;
    if (ch?.level) startRace(); else picker.open();
  });
  /** What the GO button shows: play or pause. */
  let goShows = '';
  function drawGo() {
    const now = paused ? 'resume' : racingNow() ? 'pause' : 'go';
    if (now === goShows) return;
    goShows = now;
    const b = $('go');
    b.classList.toggle('pausing', now === 'pause');
    b.setAttribute('aria-label', now === 'go' ? 'Go: drop the marbles' : now === 'pause' ? 'Pause' : 'Resume');
    b.querySelector('span')!.textContent = now === 'go' ? 'GO' : now === 'pause' ? 'Pause' : 'Resume';
  }
  /** Whether a race can start now; if not, says why. */
  function canStart(): boolean {
    if (run.ids.length < 2) { say('Add a piece first.'); return false; }
    // A train or coaster with no end station never leaves: the marbles would sit in it for good, with nothing said.
    if (run.onLine) { say(WHY[run.onLine === 'coaster' ? 'coaster' : 'rails'], 4000); menu.point(run.onLine === 'coaster' ? 'cst-end' : 'station-end'); return false; }
    const gate = sim.machines.find(m => m instanceof Gate) as Gate | undefined;
    if (!gate) return false;
    if (!gate.ready(sim)) { say('Wait for this race to start.'); return false; }
    return true;
  }
  /** Seconds the racers have waited in the pen for the camera to reach them; the countdown starts once it has (see tick), or after HOLD_MOST. */
  let heldFor = 0;
  const HOLD_LEAST = 0.4, HOLD_MOST = 3;
  /** Lines the racers up in the start's pen; once the camera is there the light counts them down and the gate lets them go together. */
  function startRace() {
    if (!canStart()) return;
    hint.hidden = true;
    setPaused(false);
    const gate = sim.machines.find(m => m instanceof Gate) as Gate;
    // A level's disaster broke the track last race: mend it first (the rewind plays), then GO again.
    if (ch?.level?.disaster && (disaster || sim.broken.size)) { $('rebuild').click(); say('Fixing the track first. Then press GO again.'); return; }
    if (ch && !ch.go()) return;
    const n = Math.min(count, MAX_MARBLES - sim.marbles.length);
    if (n <= 0) { say('Wait for some marbles to finish.'); return; }
    document.dispatchEvent(new Event('race-start'));                 // a shared run counts its plays (src/cloud)
    if (!sim.marbles.length) {
      // A fresh race: clear the finishing order, follow the leader, close in.
      clearParked(); sim.home = 0; sim.finished = []; total = 0; results.length = 0; showResults(); board.clear(); forgetReplay(); dramaReset(); secrets.newRace();
      setFollow(true);
    }
    const field = gate.race(sim, n, Gate.randomSpots(gate.spec.spots.length), true);
    heldFor = 0;
    for (const m of field) looks.set(m, { mesh: view.addMarble(m.racer), shrink: 1, vx: 0, vy: 0, vz: 0 });
    board.add(field.map(m => m.racer)); drama.add(field.map(m => m.racer));
    total += n;
  }

  /* The finishing order: a colored dot and a place for each racer home, and a cheer for the winner. */
  const results: number[] = [];
  const ORD = ['1st', '2nd', '3rd'];
  function showResults() {
    const box = $('podium');
    box.replaceChildren(...results.map((r, i) => {
      const li = document.createElement('li'), dot = document.createElement('i'), b = document.createElement('b');
      dot.style.background = '#' + RACERS[r].color.toString(16).padStart(6, '0'); b.textContent = ORD[i] ?? `${i + 1}th`;
      li.append(dot, b); li.title = RACERS[r].name; return li;
    }));
    box.hidden = true;   // the race order (#board) shows places now
  }


  /* Paint pots: the chosen color goes on new pieces, and on any piece that is tapped. */
  const pots = $('paints');
  const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
  const NAMES = ['Yellow', 'Pink', 'Blue', 'White', 'Purple', 'Orange', 'Green', 'Red'];
  function addPot(color: number | null, label: string) {
    const b = document.createElement('button');
    b.className = 'pot' + (color === null ? ' rainbow' : ''); b.type = 'button';
    b.setAttribute('aria-label', label); b.setAttribute('aria-pressed', String(color === paint));
    if (color !== null) b.style.background = hex(color);
    b.dataset.color = String(color);
    b.addEventListener('click', () => {
      choosePot(color);
      // With a piece chosen, a pot paints it straight away; so it does the piece just added.
      if (sel >= 0) paintPiece(sel, color);
      else if (fresh >= 0 && fresh < run.ids.length) {
        const ids = run.ids.slice(), colors = run.colors.slice(), keep = fresh;
        if (run.paint(keep, color)) commit(run, { ids, colors });
        fresh = keep; clearTimeout(freshTimer); freshTimer = window.setTimeout(() => { fresh = -1; showPots(); }, 5000);
        drawBar();
      } else drawBar();
    });
    pots.appendChild(b);
  }
  /** Makes a pot (null: the rainbow) the one new pieces are painted from. */
  function choosePot(color: number | null) {
    paint = color; showPots();
    pots.querySelectorAll<HTMLElement>('.pot').forEach(o => o.setAttribute('aria-pressed', String(o.dataset.color === String(color))));
  }
  function showPots() {
    const open = sel >= 0 || potsOpen || fresh >= 0;
    document.querySelector('.paints-wrap')?.classList.toggle('open', open);
    const t = $('paint-toggle'), sw = t.querySelector('i')!;
    t.setAttribute('aria-expanded', String(open));
    sw.className = 'swatch' + (paint === null ? ' rainbow' : ''); sw.style.background = paint === null ? '' : '#' + paint.toString(16).padStart(6, '0');
  }
  $('paint-toggle').addEventListener('click', () => { potsOpen = !(potsOpen || fresh >= 0 || sel >= 0); if (!potsOpen) { fresh = -1; if (sel >= 0) select(-1); } showPots(); });
  addPot(null, 'Rainbow');
  PAINTS.forEach((c, i) => addPot(c, NAMES[i]));

  /* Saved runs */
  const sheet = $('saves'), slotList = $('slots');
  /** Opening another run replaces this one: asks first if it is not in My runs (Undo cannot bring it back from another land). */
  const mayReplace = async () => run.ids.length < 2 || isSaved({ ids: run.ids, colors: run.colors, world, count, map: mapOf(terrain), start: run.startHeight })
    || ask("Open this run? The one you're building isn't saved, so it will go away.", 'Open');
  function drawSlots() {
    const slots = listSlots();
    $('slots-empty').hidden = slots.length > 0;
    slotList.textContent = '';
    for (const s of slots) {
      const li = document.createElement('li');
      const name = document.createElement('span'); name.className = 'name';
      name.textContent = s.name;
      const small = document.createElement('small'); small.textContent = `${s.ids.length - 1} pieces` + (s.map ? `, ${MAPS.find(m => m.id === s.map!.id)?.name ?? 'Flat'}` : '');
      name.appendChild(small);
      const open = document.createElement('button'); open.className = 'toy'; open.textContent = 'Open';
      open.addEventListener('click', async () => { if (!(await mayReplace())) return; remember(run.ids.slice(), run.colors.slice()); load(s.ids, s.world, s.count, s.colors, terrainOf(s.map), s.start); sheet.hidden = true; });
      const del = document.createElement('button'); del.className = 'toy'; del.textContent = 'Delete';
      del.addEventListener('click', async () => { if (!(await ask('Delete this saved run?', 'Delete'))) return; removeSlot(s.savedAt); cloud?.removed(s); drawSlots(); });
      li.append(name, open, ...(cloud?.slotButtons(s) ?? []), del); slotList.appendChild(li);
    }
    cloud?.addCloudSlots(slotList);
  }
  $('saves-open').addEventListener('click', () => { drawSlots(); sheet.hidden = false; });
  $('saves-close').addEventListener('click', () => { sheet.hidden = true; });
  sheet.addEventListener('click', e => { if (e.target === sheet) sheet.hidden = true; });
  $('save-now').addEventListener('click', () => {
    const slot = addSlot({ ids: run.ids, colors: run.colors, world, count, map: mapOf(terrain), start: run.startHeight });
    if (!slot) say('No more room. Delete one first.'); else cloud?.saved(slot);
    drawSlots();
  });

  /* The online side (src/cloud): players, cloud saves, sharing, the gallery. Null when no server is configured. */
  const cloud: Cloud | null = startCloud({
    load: r => { load(r.ids, r.world, r.count, r.colors, terrainOf(r.map), r.start); },
    current: () => ({ ids: [...run.ids], colors: [...run.colors], world, count, map: mapOf(terrain), start: run.startHeight }),
    mayReplace, say, panel, redrawSaves: () => { if (!sheet.hidden) drawSlots(); },
    progressIn: what => {
      if (what.lineup) { loadLineup(); view.racersChanged(); }
      if (what.stars) ch?.reloadProgress();
    },
  });
  // The parent corner (src/parent): the last section of Settings, behind the grown-ups question.
  parentCorner({ panel, cloud, racing: () => sim.marbles.length > 0 });

  /* Camera: one finger turns it; two fingers pinch, twist and slide. */
  const touches = new Map<number, { x: number; y: number }>();
  let tap: { x: number; y: number; t: number; moved: number } | null = null;
  let g0: { cx: number; cy: number; dist: number; ang: number } | null = null;
  /** A two-finger gesture always pans; pinching and turning only join in once the fingers have clearly spread or turned. */
  let gStart: { dist: number; ang: number; zoom: boolean; twist: boolean } | null = null;
  /** Desktop: a right-button or Shift drag pans. */
  let mousePan = false;
  const gesture = () => {
    const [a, b] = [...touches.values()];
    return { cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, dist: Math.hypot(b.x - a.x, b.y - a.y), ang: Math.atan2(b.y - a.y, b.x - a.x) };
  };
  canvas.addEventListener('pointerdown', e => {
    try { canvas.setPointerCapture(e.pointerId); } catch { /* fine without capture */ }
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    tap = touches.size === 1 ? { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 } : null;
    g0 = touches.size === 2 ? gesture() : null;
    gStart = g0 ? { dist: g0.dist, ang: g0.ang, zoom: false, twist: false } : null;
    mousePan = e.pointerType === 'mouse' && (e.button === 2 || e.shiftKey);
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', e => {
    const p = touches.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (tap) tap.moved += Math.abs(dx) + Math.abs(dy);
    if (touches.size === 1 && mousePan) { view.panScreen(dx, dy); if (follow) setFollow(false); }
    else if (touches.size === 1 && settings.oneFinger === 'move' && e.pointerType !== 'mouse') { view.panScreen(dx, dy); if (follow) setFollow(false); }
    else if (touches.size === 1) view.orbit(dx, dy);
    else if (touches.size === 2) {
      const g1 = gesture();
      if (g0) {
        const st = gStart!;
        let turned = g1.ang - st.ang; if (turned > Math.PI) turned -= 2 * Math.PI; if (turned < -Math.PI) turned += 2 * Math.PI;
        st.zoom ||= Math.abs(Math.log(Math.max(1, g1.dist) / Math.max(1, st.dist))) > 0.12;
        st.twist ||= Math.abs(turned) > 0.3;
        if (st.zoom) view.zoom(g0.dist / Math.max(1, g1.dist), tracking ? undefined : { x: g1.cx, y: g1.cy });   // toward the fingers, unless the camera is following something
        let da = g1.ang - g0.ang; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
        if (st.twist) view.twist(da);
        if (Math.hypot(g1.cx - g0.cx, g1.cy - g0.cy) > 0.5) {
          if (settings.oneFinger === 'move') view.orbit(g1.cx - g0.cx, g1.cy - g0.cy);       // one finger moves, so two turn
          else { view.panScreen(g1.cx - g0.cx, g1.cy - g0.cy); if (follow) setFollow(false); }
        }
      }
      g0 = g1;
    }
  });
  const lift = (e: PointerEvent) => { touches.delete(e.pointerId); g0 = null; };
  canvas.addEventListener('pointerup', e => {
    // A quick touch on Marblebot makes it react (it is not a piece).
    if (tap && tap.moved < 10 && performance.now() - tap.t < 450 && !aiming && botTapped(e.clientX, e.clientY)) { tap = null; return; }
    // A quick touch that did not drag chooses the piece under it; on empty ground it lets go of the chosen one.
    if (tap && tap.moved < 24 && performance.now() - tap.t < 700 && aiming) {
      // Aiming a disaster: a tap on (or near) a piece it can hit starts it there. A finger wobbles more than a mouse.
      const can = breakable(run, sim.broken), ix = view.pickNear(e.clientX, e.clientY, new Set(can));
      if (ix >= 0 && can.includes(ix)) launchDisaster(aiming, ix);
      else say(ix >= 0 ? 'That one can\'t break. Tap another piece.' : 'Tap a piece of the track.');
    } else if (tap && tap.moved < 10 && performance.now() - tap.t < 450 && !demo?.on) {
      const ix = view.pick(e.clientX, e.clientY);
      if (ix >= 0) secrets.tap(ix, sim);
      select(ix === sel ? -1 : ix);                                   // (a second tap lets go of it)
      // Move the camera to a newly chosen piece (and stop following a marble, which would pull it away again).
      if (sel >= 0) { if (follow) setFollow(false); view.showSelected(); }
    }
    tap = null;
  });
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  // Desktop: the mouse wheel and a trackpad pinch (Chrome and Firefox send it as a wheel event with ctrlKey) zoom.
  canvas.addEventListener('wheel', e => { view.zoom(wheelZoomFactor(e, canvas.clientHeight), tracking ? undefined : { x: e.clientX, y: e.clientY }); e.preventDefault(); }, { passive: false });
  // Safari on a Mac sends a trackpad pinch as gesture events instead. On the iPad a pinch also comes as touches, which
  // already zoom, so these only count while no finger is down.
  let gScale = 1;
  const gestureZoom = (e: Event) => {
    const g = e as Event & { scale: number; clientX: number; clientY: number };
    e.preventDefault();
    if (touches.size > 0) { gScale = g.scale; return; }
    if (e.type !== 'gesturestart' && g.scale > 0) view.zoom(gScale / g.scale, tracking ? undefined : { x: g.clientX, y: g.clientY });
    gScale = g.scale || 1;
  };
  for (const t of ['gesturestart', 'gesturechange', 'gestureend']) canvas.addEventListener(t, gestureZoom, { passive: false });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  window.addEventListener('resize', () => view.resize());

  /** On the line whose first station is `piece`, the train whose engine is nearest the camera's view. */
  function nearestTrain(piece: number): number {
    const tr = sim.machines.find(m => m instanceof Trains && m.piece === piece) as Trains | undefined;
    if (!tr) return -1;
    let best = -1, bd = Infinity;
    tr.poses().forEach((p, k) => { const d = Math.hypot(p.engine.x - view.focus.x, p.engine.y - view.focus.y, p.engine.z - view.focus.z); if (d < bd) { bd = d; best = k; } });
    return best;
  }

  /* Frame loop */
  const ears = new CoasterSounds();
  let acc = 0, last = 0, hidden = 0, sinceLook = 0, handsOff = 10;
  const shown = { home: -1, total: -1 };
  const veil = new Veil();
  let wasGoing = false, sinceVeil = 0, shownReplay = false;
  /** One frame of the finish replay: the racers where they were, slowly, the camera close on the winner. */
  function playReplay(dt: number) {
    const p = playing!;
    p.t += dt * REPLAY.speed;
    if (p.t >= replay.end) { stopReplay(); return; }
    for (const [r, v] of replay.at(p.t)) {
      let mesh = p.meshes.get(r);
      if (!mesh) { mesh = view.addMarble(r); p.meshes.set(r, mesh); }
      mesh.position.set(v[0], v[1], v[2]); mesh.quaternion.set(v[3], v[4], v[5], v[6]);
      if (r === replay.winner) view.focus.set(v[0], v[1], v[2]);
    }
  }
  /** Set when no marble is moving: they all shrink away and the race ends (see the frame loop). */
  let stillEnd = false;
  /** Seconds every marble left must have sat still for the race to end. */
  const STILL_END = 2;
  /** Seconds a marble may roll about on the ground before it is out: on the Moon it would go on for minutes (owner, 2026-12-21). */
  const DOWN_END = 3;
  /**
   * Seconds (of Earth time) a marble may sit still on the track before it is taken off as stuck. Long, because a marble
   * waiting its turn for the claw or the rocket sits still too: up to 28 s on the Moon (at 12 s, some never got home).
   */
  const STUCK = 40;
  const cost = new FrameCost();

  /** What race drama (core/drama.ts) found this frame: flash, crowd, the photo. */
  function onDrama(e: DramaEvent) {
    if (e.type === 'lead') {
      board.flash(e.racer); sound.ooh();
    } else if (e.type === 'won') {
      // Marblebot no longer calls the race (owner, 2026-12-21); it says who won, and a close finish shows its photo.
      const name = RACERS[e.racer].name, mine = e.racer === myMarble;
      if (e.photo) photo.show(e.racer, e.second, e.gap);
      say(mine ? `${name} wins! Your marble won!` : `${name} wins!`, mine || e.photo ? 3500 : 3000);
    }
  }

  /**
   * The coaster's ride photo (toys' secrets), from the first of `spots` that sees the riders with nothing in the way, with a
   * flash; false if none does (or the train is in a tunnel). Taken just before the frame is drawn, which draws over it.
   */
  function ridePhoto(spots: PhotoSpot[]): boolean {
    const bores = tunnelsOf(run), land = bores ? bores.drawn(run.terrain) : run.terrain;
    const spot = spots.find(({ eye: [ex, ey, ez], look: [lx, ly, lz] }) => {
      const e = { x: ex, y: ey, z: ez }, l = { x: lx, y: ly, z: lz };
      if (ey < Math.max(land.height(ex, ez), sim.water) + 0.4 || (bores && lineDeep(bores, lx, ly, lz) > 0)) return false;
      // The pieces' rough shapes, but for those the train itself is in.
      const solid = run.occluders.filter(b => Math.hypot(b.x - lx, b.y - ly, b.z - lz) > b.r + 1.5);
      return !blocked(run.swept, solid, e, l, -100, land) && !inTheWay(view.scenery.props(), e, l).length;
    });
    const shot = spot && view.snapshot(spot.eye, spot.look, 640, 480);
    if (!shot) return false;
    ridePhotos.photo(shot);
    const flash = document.createElement('div'); flash.className = 'ride-flash'; document.body.appendChild(flash); window.setTimeout(() => flash.remove(), 400);
    return true;
  }
  /** The finish-line picture: a crop of what was just drawn, around the winner (photoFinish.ts). */
  const snapAt = new THREE.Vector3();
  function snapWinner(m: Marble) {
    snapOf = null;
    const p = m.body.translation(), c = view.renderer.domElement;
    snapAt.set(p.x, p.y, p.z).project(view.camera);
    if (Math.abs(snapAt.x) > 0.95 || Math.abs(snapAt.y) > 0.95 || snapAt.z > 1) return;    // not in the picture
    photo.snap(c, (snapAt.x + 1) / 2 * c.width, (1 - snapAt.y) / 2 * c.height, c.height * 0.45);
  }

  function tick(now: number) {
    const tStart = performance.now();
    tests.begin();
    const real = (now - last) / 1000 || 0, dt = Math.min(0.05, real); last = now;
    const going = sim.marbles.length > 0 || queue.length > 0;
    drawGo(); $('go').hidden = !!playing; $('reset').hidden = !going && !paused && !playing;
    // While a race (or its replay) runs, almost every control steps aside so it can be watched; GO turns into Pause, with Stop beside it.
    document.body.classList.toggle('racing', (going || paused || !!playing) && sel < 0 && !testing);
    const canReplay = !going && !playing && replay.ready && !testing && !ch?.level;
    if (shownReplay !== canReplay) { shownReplay = canReplay; $('replay').hidden = !canReplay; }
    if (playing) playReplay(dt);
    // A race that ends with nobody home: say why, if it is the missing finish.
    if (wasGoing && !going) ridePhotos.show();
    if (wasGoing && !going && !cleared && !paused && !testing && !demo?.on && sim.home === 0) {
      if (!ch?.level && !run.ids.includes('finish')) say('No one got home. Add a Finish at the end so the marbles can get home!', 4500);
      // The camera followed the last marble out over the ground: bring the run back into view, or a child is left looking at grass.
      if (follow && !disaster) view.frame(run, true);
    }
    wasGoing = going; cleared = false;
    board.draw(real);
    // No slow motion during the race (owner, 2026-12-21: it looked like the marbles got stuck); a close finish is seen
    // again slowly with Replay finish afterwards.
    if (!paused) { clock += dt; acc += dt; }
    while (queue.length && queue[0] <= clock) {
      const m = sim.spawn();
      if (!m) { if (sim.marbles.length) break; queue.shift(); total = Math.max(0, total - 1); continue; }     // the top is still occupied: wait for room
      queue.shift();
      const v0 = m.body.linvel();
      looks.set(m, { mesh: view.addMarble(), shrink: 1, vx: v0.x, vy: v0.y, vz: v0.z });
    }
    let steps = 0;
    const tPhys = performance.now();
    while (acc >= STEP && steps < 8) { sim.step(); if (disaster && !disaster.done) disaster.step(sim, STEP); acc -= STEP; steps++; }
    const physMs = performance.now() - tPhys;
    if (disaster) {
      let broke = false, hailNoise = 0;
      for (const e of disaster.events) {
        fx.handle(e, run, disaster);
        if (e.type === 'world') worldSound(sound, e);
        else if (e.type === 'fall') sound.whoosh(METEOR.fall);
        else if (e.type === 'impact') { sound.boom(); bot.impact(e.x, e.z, e.r); view.life.gawk(e.x, e.z, 40); }
        else if (e.type === 'strike') {
          // Thunder comes late by the distance (sound goes about 343 m a second; the scene is in meters).
          const late = Math.hypot(e.x - view.camera.position.x, e.y - view.camera.position.y, e.z - view.camera.position.z) / 343;
          if (e.far) sound.thunderFar(late); else sound.thunder(late);
        }
        else if (e.type === 'rain') sound.rain(e.secs);
        else if (e.type === 'creature') sound.creature(disaster.kind, e.what, e.k);
        else if (e.type === 'far') sound.thunderFar();
        else if (e.type === 'quake') sound.rumble(e.secs, 0.3, 2);           // heard from the first jolt
        else if (e.type === 'open') sound.boom();
        else if (e.type === 'chomp') sound.chomp();
        else if (e.type === 'fire') sound.fire(e.secs);
        else if (e.type === 'wave') { sound.rumble(3, 1, 2); sound.flood(e.secs); }
        else if (e.type === 'drawback') sound.rumble(e.secs, e.secs, 0.6);           // a far-off roar, building, as the sea draws back
        else if (e.type === 'slap') sound.slap();
        else if (e.type === 'timber') sound.crumble();
        else if (e.type === 'funnel') { /* its roar is the wind, below */ }
        else if (e.type === 'flood') sound.flood(e.secs);
        else if (e.type === 'rise') sound.rumble(e.secs, 0.5, 2);
        else if (e.type === 'erupt') { sound.erupt(); sound.boom(); }
        else if (e.type === 'fireball') { sound.boom(); sound.erupt(); sound.rumble(5, 0.05, 2.5); }
        else if (e.type === 'bomb') sound.boom();
        else if (e.type === 'ashbolt') sound.thunderFar(Math.hypot(e.x - view.camera.position.x, e.y - view.camera.position.y, e.z - view.camera.position.z) / 343);
        else if (e.type === 'lava') sound.hiss(0.4);
        else if (e.type === 'hail') sound.hailStorm(e.secs);
        else if (e.type === 'dark') { /* drawing only */ }
        else if (e.type === 'hailstone') { if (e.big) { sound.hail(1); sound.crumble(); } else if (hailNoise++ < 4) sound.hail(e.strength); }
        else if (e.type === 'break') broke = true;
      }
      disaster.events.length = 0;
      if (broke) { sound.crumble(); view.setBroken(sim.broken); view.setMachines(sim.machines, run, true); }
    }
    const wasRewinding = fx.rewinding;
    fx.update(paused ? 0 : dt, disaster);
    fx.pull = sim.g / G0;
    for (; fx.explosions > 0; fx.explosions--) sound.boom();
    { const k = fx.takeKnock(); if (k > 2.5 && clock > nextKnock) { nextKnock = clock + 0.12; sound.domino(Math.min(1, k / 12)); } }     // wreckage clattering down
    if (fx.slaps > heardSlaps) { heardSlaps = fx.slaps; sound.slap(); }
    // Trains and coaster cars that ran off a gap fly back to the line with the rest.
    if (fx.rewinding) for (const m of sim.machines) if (m instanceof Trains || m instanceof Coaster) m.wreck.gather(fx.rewound);
    if (wasRewinding && !fx.rewinding) rebuilt(false);
    if (disaster && !paused) disasterTape(dt);
    const capped = steps === 8;
    if (capped) acc = 0;

    // The finishing order, as the physics saw them get home.
    for (const m of sim.finished) if (m.racer >= 0 && !results.includes(m.racer)) {
      results.push(m.racer); showResults(); board.home(m.racer);
      if (results.length === 1) {
        bot.cheer(RACERS[m.racer % RACERS.length].color); sound.fanfare(); ch?.firstHome(sim.clock); replay.home(sim.clock, m.racer); const p = m.body.translation(); view.life.gawk(p.x, p.z);
        if (drama.slowing || soonest < 0.4) snapOf = m;              // a close finish: take the finish-line picture
        // Secrets: your marble wins in the heaviest place (Jupiter), on the Moon (cheese), or at night (ghost).
        if (m.racer === myMarble && !inLevel && !testing && !document.body.classList.contains('watching')) {
          const w = SKIN_WORLD[settings.skin];
          if (w === 'jupiter') secretWon('jupiter'); else if (w === 'moon') secretWon('cheese');
          if (view.isNight()) secretWon('ghost');
        }
      }
      // The winner's cheer waits until it is decided whether this was a photo finish (onDrama, 'won').
      for (const e of drama.home(m.racer)) onDrama(e);
      // How the picked marble did.
      const name = RACERS[m.racer].name, place = results.length;
      if (m.racer === myMarble && place > 1) say(place <= 3 ? `${name} came ${ORD[place - 1]}. So close!` : `${name} made it home!`, 3500);
    }
    // Sounds for what the mechanisms just did.
    if (tests.active) for (const e of sim.events) tests.notes.event(e.type);
    for (const e of sim.events) botHears(e.type, e.piece, e.which);
    // A level's disaster strikes when its time comes: at the last piece before the Finish, the same way every race.
    { const due = ch?.due(sim.clock); if (due && !disaster) { const pool = breakable(run, sim.broken); launchDisaster(due.kind, pool[pool.length - 1] ?? -1, STRIKE_SEED); } }
    for (const e of sim.events) {
      if (e.type === 'start') { ch?.gateOpened(sim.clock); if (!drama.over && sim.home === 0) drama.start(); }
      if (e.type === 'drum') sound.drum(e.which ?? 0, e.strength);
      else if (e.type === 'boing') sound.boing(e.which ?? 0, e.strength);
      else if (e.type === 'coin') sound.coin();
      else if (e.type === 'croak') sound.croak(e.which ?? 0);
      else if (e.type === 'spit') sound.spit();
      else if (e.type === 'quack') sound.quack();
      else if (e.type === 'wobble') sound.squeeze();
      else if (e.type === 'load' && sim.machines.some(m => m.piece === e.piece && m.kind === 'gondola')) sound.chime();
      else if (e.type === 'bumper') sound.bumper(e.which ?? 0);
      else if (e.type === 'flip') sound.flip();
      else if (e.type === 'sling') sound.sling();
      else if (e.type === 'lane') sound.lane(e.which ?? 0);
      else if (e.type === 'jackpot') sound.jackpot();
      else if (e.type === 'rumble') sound.rumble(Volcano.RUMBLE * Math.sqrt(G0 / sim.g));
      else if (e.type === 'erupt') sound.erupt();
      else if (e.type === 'beamout') sound.beamOut(Hole.OUT * Math.sqrt(G0 / sim.g));
      else if (e.type === 'beamin') sound.beamIn(Hole.IN * Math.sqrt(G0 / sim.g));
      else if (e.type === 'warp') { /* put down in the white hole: beamin was its sound */ }
      else if (e.type === 'fling') sound.fling(Trebuchet.swing() * Math.sqrt(G0 / sim.g));
      else if (e.type === 'wind') sound.winch(Trebuchet.WIND * Math.sqrt(G0 / sim.g));
      else if (e.type === 'countdown') sound.beep(false);
      else if (e.type === 'launch') { sound.beep(true); sound.liftoff((Rocket.flight().t1 + Rocket.flight().t2) * Math.sqrt(G0 / sim.g)); }
      else if (e.type === 'hatch') sound.puff();
      else if (e.type === 'land') sound.touchdown();
      else if (e.type === 'whirr') sound.whirr(e.which === 1, (e.strength ?? 0.5) * Math.sqrt(G0 / sim.g));
      else if (e.type === 'grab') sound.grab();
      else if (e.type === 'prize') sound.prize();
      else if (e.type === 'slip') sound.slip();
      else if (e.type === 'jingle') sound.jingle(Math.sqrt(sim.g / G0));
      else if (e.type === 'pop') sound.pop();
      else if (e.type === 'lid') sound.clunk();
      else if (e.type === 'domino') sound.domino(e.strength);
      else if (e.type === 'release') sound.release();
      else if (e.type === 'beep') sound.beep(false);
      else if (e.type === 'start') sound.beep(true);
      else if (e.type === 'crank') sound.crank((Gumball.TURN[1] - Gumball.TURN[0]) * Gumball.VISIT);
      else if (e.type === 'flush') sound.flush(Math.sqrt(G0 / sim.g));
      else if (e.type === 'plop') sound.plop();
      else if (e.type === 'feed') sound.tick();
      else if (e.type === 'chuff') { if (e.which === nearestTrain(e.piece)) sound.chuff(e.strength ?? 1); }   // one engine heard at a time, not a clatter
      else if (e.type === 'whistle') sound.whistle(e.which);
      else if (e.type === 'derail') sound.crumble();
      else sound.ding();
    }
    secrets.hear(sim.events, sim);
    sim.events.length = 0;

    let lead: Marble | null = null, inside: Marble | null = null, leadFar = -Infinity, rolling = 0, clacks = 0;
    if (trackLeftOf.sw !== run.swept) trackLeftOf = { sw: run.swept, left: trackLeft(run.swept.P, run.swept.n) };
    const runners: Runner[] = [];
    const slow = Math.sqrt(G0 / sim.g);
    for (const m of [...sim.marbles]) {
      const l = looks.get(m); if (!l) continue;
      const p = m.body.translation(), r = m.body.rotation(), v = m.body.linvel();
      const stray = !m.home && m.at < 0, busy = m.held;
      // A sudden change of speed is a knock. Steady speed in the track is the rolling rumble.
      const jolt = Math.hypot(v.x - l.vx, v.y - l.vy, v.z - l.vz) * slow;
      if (steps > 0 && jolt > 1.6 && clacks < 4) { sound.clack((jolt - 1.2) / 7, m.racer >= 0 ? RACERS[m.racer % RACERS.length].kind : 'glass'); clacks++; }
      l.vx = v.x; l.vy = v.y; l.vz = v.z;
      if (!busy && m.at >= 0) rolling += Math.min(1, (Math.hypot(v.x, v.y, v.z) * slow) / 7);
      const floor = (sim.tunnels?.ground(run.terrain) ?? run.terrain).height(p.x, p.z), afloat = sim.afloat(m);   // in a tunnel, the floor of its trench
      if (afloat) view.life.notice(p.x, p.z);                                                 // a shark may come and circle it (drawing only)
      // A marble in water floats and drifts (so it never sits still): it is out of the race as one on the ground is. A splash as it lands.
      if (afloat && l.wet === undefined && v.y < -1.5 * Math.sqrt(sim.g / G0)) sound.splash(Math.min(1, (-v.y * slow) / 8));
      l.wet = afloat ? (l.wet ?? 0) + dt : undefined;
      // Home and settled in the Finish: it stays there, out of the race, until the next race (sim.park).
      if (m.home && ((m.homeFor > 1.5 * slow && m.rest > 0.25) || m.homeFor > 6 * slow || stillEnd)) {
        l.mesh.position.set(p.x, p.y, p.z); l.mesh.quaternion.set(r.x, r.y, r.z, r.w); l.mesh.scale.setScalar(1);
        sim.park(m); continue;
      }
      if (!busy && (stillEnd || (stray && (m.rest > 3 || (l.wet ?? 0) > 3 || m.down > DOWN_END)) || m.rest > STUCK * slow || m.age > 400 * slow || p.y < floor - 10 || !(p.x === p.x))) l.shrink -= dt * 3.5;
      if (l.shrink <= 0) { if (!m.home && m.racer >= 0) board.out(m.racer); view.removeMarble(l.mesh); looks.delete(m); sim.remove(m); continue; }
      // Going through a black hole: drawn in the beam at one end or the other (or not at all, while it is only light).
      const q = m.beam ?? p;
      l.mesh.position.set(q.x, q.y, q.z); l.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      l.mesh.visible = !m.beam || beamSolid(m.beam);
      if (l.shrink < 1) l.mesh.scale.setScalar(l.shrink);
      const far = along(m, run.terrain, sim.water, sim.tunnels);                                         // riders count as ahead of those still waiting (see along)
      if (far > leadFar) { leadFar = far; lead = m; }
      if (m.racer >= 0) board.progress(m.racer, far);
      if (m.racer >= 0 && !m.home) runners.push({ racer: m.racer, far, left: m.at >= 0 ? trackLeftOf.left[m.at] ?? Infinity : Infinity, speed: Math.hypot(v.x, v.y, v.z) });
      if (!m.home && m.at < 0 && p.y > Math.max(floor, sim.water) + 0.6) inside ??= m;           // in a mechanism (or in the air), not on the track
    }
    if (!paused && steps > 0) replay.record(sim.clock, sim.marbles.filter(m => m.racer >= 0));
    if (!paused) for (const e of drama.update(steps * STEP, runners)) onDrama(e);
    soonest = Math.min(Infinity, ...runners.map(r => r.left / Math.max(0.3, r.speed)));
    // Nothing moving any more (owner, 2026-12-20: "race should end when no marbles are moving"): every marble left is home
    // or has sat still a while, none is held by a mechanism that will move it on, and none is waiting to drop. Then the
    // race ends now, instead of waiting out each marble's own time limit on the track (STUCK).
    stillEnd = !paused && !queue.length && sim.marbles.length > 0 && sim.marbles.some(m => !m.home)
      && sim.marbles.every(m => m.home || (!m.held && !m.riding && m.rest > STILL_END * slow));
    // In a challenge level, a race is over when every marble is home or out; then it is judged.
    if (ch?.level && !paused) ch.leader(lead?.racer ?? -1, dt, sim.home > 0);           // lead changes, for the style star
    if (ch?.level && !sim.marbles.length && !queue.length) ch.raceOver(sim.home);
    ch?.frameTick(dt);
    if (!paused) demo?.tick(dt);
    lead ??= inside;                                                // with nothing left on the track, watch the mechanisms finish
    // The picked marble, if it is racing and not home yet, is the one the camera follows.
    if (myMarble >= 0) { const m = sim.marbles.find(x => x.racer === myMarble && !x.home); if (m) lead = m; }
    // Riders all rank alike (see along): stay on the train we ride, not hop to one being loaded, until a marble is really ahead.
    else if (aboard && lead !== aboard && aboard.riding && lead && lead.at < 0 && Math.abs(lead.reach - aboard.reach) < 10 && sim.marbles.includes(aboard)) lead = aboard;
    if (follow && lead) { const p = lead.beam ?? lead.body.translation(); view.focus.set(p.x, p.y, p.z); }
    // Follow has just been turned on (or a race has begun): go to its one best place (vantage.ts), wherever the camera was.
    if (follow && lead && toVantage) {
      toVantage = false;
      const near = lead.at >= 0 ? lead.at : Math.max(0, lead.reach), bored = tunnelsOf(run), b = bot.group.position, a = followVantage(run.swept, run.occluders, lead.body.translation(), near, bored ? bored.drawn(run.terrain) : run.terrain, { x: b.x, y: b.y + 1.8, z: b.z, r: 2.2 });
      const turn = a.theta - view.cam.theta;
      view.goal = { theta: view.cam.theta + Math.atan2(Math.sin(turn), Math.cos(turn)), phi: a.phi };    // the short way round
      view.zoomTo(FOLLOW.radius);
    }
    const watch = disaster?.focus;                                  // while a disaster is happening, watch it
    if (watch) {
      view.focus.set(watch.x, watch.y, watch.z);
      if (wideOn) view.focus.lerp(wideOn, 0.3);                     // leaning toward the run's middle, so more of it shows
    }
    tracking = !!(watch || (follow && lead));
    // The ride view, if the followed marble is riding a coaster or a train; otherwise (or if anything is odd) the usual camera.
    // Not while a disaster is happening: riding along in a wagon, one would miss it.
    const riding = watch ? null : riddenCoaster(lead);
    aboard = null;
    const placed = follow && lead ? place.update(run.swept, lead.at, lead.body.translation(), lead.body.linvel(), paused ? 0 : dt) : -1;
    const bores = tunnelsOf(run);
    if (watch) view.ride = null;
    else if (riding ? rideEye(riding, eye) : trainRide(lead)) { rideAt.eye.fromArray(eye.eye); rideAt.look.fromArray(eye.look); rideAt.up.fromArray(eye.up); rideAt.deep = bores ? lineDeep(bores, eye.eye[0], eye.eye[1], eye.eye[2]) : 0; view.ride = rideAt; }
    else if (follow && lead && bores && tunnelEye(bores, run.swept, placed, place.v, rideAt, behind())) view.ride = rideAt;   // through a tunnel
    else if (behind() && follow && lead && !lead.home && marbleEye(run.swept, lead.at >= 0 ? placed : -1, lead.body.translation(), lead.body.linvel(), rideAt)) view.ride = rideAt;   // behind the marble itself
    else view.ride = null;

    // If built pieces stand between the camera and the marble it is following, swing round to a clear view.
    handsOff = touches.size ? 0 : handsOff + dt;
    sinceLook += dt;
    // In a tunnel the marble shows through the hill (its ghost), so the camera stays put; in a cutting the ground is cut away.
    if (follow && lead && !watch && !view.ride && lead.at >= 0 && sinceLook > 0.2 && !bores?.bored(lead.at)) {
      const p = lead.body.translation(), sw = run.swept, angles = view.goal ?? view.cam, land = bores ? bores.drawn(run.terrain) : run.terrain;
      hidden = blocked(sw, run.occluders, eyeAt(p, angles, view.cam.radius, land), p, lead.at, land) ? hidden + sinceLook : 0;
      sinceLook = 0;
      if (hidden > 0.35 && handsOff > 1.5) {
        const better = pickVantage(sw, run.occluders, p, lead.at, angles, view.cam.radius, land);
        if (better) { view.goal = better; hidden = 0; }
      }
    } else if (!follow || !lead) hidden = 0;
    // Trees and rocks between the camera and what it follows are left out for now, so they never hide a marble on the
    // track (or in a toy). A marble that has left the track hides none: it rolls through them, and they would blink.
    sinceVeil += dt;
    if (sinceVeil > 0.15) {
      const loose = sim.marbles.filter(offTrack), at = watch ?? (follow && lead && !offTrack(lead) ? lead.body.translation() : null);
      view.scenery.veil(at || sim.marbles.length ? veil.update(view.scenery.props(), view.camera.position, at, loose.map(m => m.body.translation()), sinceVeil) : veil.clear());
      sinceVeil = 0;
    }

    if (shown.home !== sim.home || shown.total !== total) {
      shown.home = sim.home; shown.total = total;
      $('home').textContent = String(sim.home); $('total').textContent = String(total);
      $('score').classList.toggle('win', total > 0 && sim.home >= total);
    }
    sound.roll(paused ? 0 : Math.min(1, rolling / 3));
    sound.wind(paused ? 0 : Math.max(disaster instanceof TornadoStorm ? roarOf(disaster) : 0, ...sim.machines.map(m => (m instanceof Tornado ? m.wind : 0))));
    // The coaster: chain, screams, brakes, harnesses and the bell, and its roar (the loudest coaster's).
    let roar = 0;
    for (const m of sim.machines) if (m instanceof Coaster) roar = Math.max(roar, ears.update(m, sim.clock, 1 / slow, sound));
    sound.roar(paused ? 0 : roar);
    // The Ferris wheel has its own tune, which plays while marbles ride it and a little after.
    sound.night(view.day.night, dt);
    sound.setLand(demoSkin ?? settings.skin, terrain.id);
    sound.music(!paused && sim.machines.some(m => m instanceof Wheel && m.busy && m.spec.look !== 'hamster'), dt, 1 / slow, !paused && (sim.marbles.length > 0 || queue.length > 0));
    // A busy hamster squeaks now and then.
    if (!paused && sim.machines.some(m => m instanceof Wheel && m.busy && m.spec.look === 'hamster') && Math.random() < dt / 2.5) sound.squeak();
    tests.before();
    const tDraw = performance.now(), ri = view.renderer.info, progs = ri.programs?.length ?? 0, texs = ri.memory.textures, geos = ri.memory.geometries;
    // A new sharpness clears the picture, so it is set here, just before drawing, never after (the page would flash).
    if (qualityNext) { qualityNext = false; applyQuality(); }
    if (sharpNext !== null) { view.setSharpness(sharpNext); sharpNext = null; }
    // A device that had to give up sharpness also draws its shadows every other picture (the first thing given up
    // costs the least to look at). Never under a measurement at a fixed level or one that leaves things out.
    if (!tests.costing) view.lean = settings.graphics === 'auto' && sharp.stepped;
    // Marblebot: in a race its head follows the leader (a hop when the lead changes); away a while, it sits and polishes a marble.
    bot.racing = sim.marbles.length > 0 && !results.length;
    if (bot.racing && lead) {
      const p = lead.body.translation(); bot.watch(p.x, p.y, p.z);
      if (lead !== botLead) { if (botLead && secs() - botLeadAt > 5) { bot.play('surprise'); botLeadAt = secs(); } botLead = lead; }
    } else botLead = null;
    const away = secs() - lastTouch > 60 && !sim.marbles.length && !demo?.on;
    if (away && !botIdle) { botIdle = true; bot.setIdle(true); }
    bot.update(paused ? 0 : dt, view.camera.position);
    bubble.update(view.camera, botTop.copy(bot.group.position).setY(bot.group.position.y + 5.2));
    secrets.update(paused ? 0 : dt, sim);
    view.render(dt, sim.clock);
    if (sel >= 0) {
      // Between the top row and the bar, clear of Marblebot's words (the guide's bubble), wherever they are.
      const room = { left: 72, right: innerWidth - 12, top: 84, bottom: bar.getBoundingClientRect().top - 12 };
      const words = document.querySelector('.guide-bubble:not([hidden])')?.getBoundingClientRect();
      if (words && words.top > innerHeight * 0.35) room.bottom = Math.min(room.bottom, words.top - 12); else if (words) room.top = Math.max(room.top, words.bottom + 10);
      handles.update(view.camera, room);
    }
    // The countdown waits for the camera (owner, 2026-12-21: it was nearly over by the time the start was in view).
    if (!paused && !playing) {
      const held = sim.machines.find(m => m instanceof Gate && m.holding) as Gate | undefined;
      if (held && (heldFor += dt) > HOLD_LEAST && (view.arrived || heldFor > HOLD_MOST)) held.release(sim);
    }
    if (snapOf) snapWinner(snapOf);
    const tEnd = performance.now(), drawMs = tEnd - tDraw;
    // Once a second while a test plays: how long the graphics chip takes over this picture (see TestScenes.gpu).
    if (tests.active && tests.gpuDue) { const gl = view.renderer.getContext(), t = performance.now(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, onePixel); tests.gpu(performance.now() - t); }
    if (tests.active) { const n = tests.notes; n.programs += Math.max(0, (ri.programs?.length ?? 0) - progs); n.textures += Math.max(0, ri.memory.textures - texs); n.geometries += Math.max(0, ri.memory.geometries - geos); }
    if (!loadMs) loadMs = tEnd;
    const drawn = view.renderer.info.render;
    meter.frame(now, drawn.calls, drawn.triangles);
    cost.set(physMs, steps, drawMs, tEnd - tStart, capped, real * 1000);
    readout.update(now, meter, cost);
    tests.after(real, cost);
    if (settings.graphics === 'auto' && !tests.costing) {
      // Sharpness first; only a device still slow at the softest picture goes down to Simple. The test scenes on Auto
      // show the sharpness at work, but never change the level under a measurement.
      const r = sharp.feed(real);
      if (r !== null) sharpNext = r;                       // applied just before the next picture is drawn
      if (!tests.active && sharp.floored && auto.feed(real, sim.marbles.length > 0 && !paused) === 'simple') qualityNext = true;
    }
  }
  /*
   * The loop keeps going whatever goes wrong in a frame: one uncaught error used to stop it for good, and the game froze
   * (camera, buttons, everything). An error the physics engine cannot get past (it poisons the whole world) keeps
   * failing every frame; after half a second of that the page reloads, at most once a minute, with the run as saved.
   */
  let failing = 0;
  function frame(now: number) {
    try { tick(now); failing = 0; }
    catch (err) {
      if (failing++ === 0) console.error(err);
      if (failing === 30) {
        const was = Number(sessionStorage.getItem('marblemoose-recovered') ?? 0);
        if (Date.now() - was > 60_000) { sessionStorage.setItem('marblemoose-recovered', String(Date.now())); location.reload(); }
        else say('Something went wrong. Reload the page to play again.', 0);
      }
    }
    requestAnimationFrame(frame);
  }

  /* Challenge mode: levels play on their own land and run; the player's own run is put aside and comes back after. */
  let mine: { ids: string[]; colors: (number | null)[]; world: WorldName; count: number; terrain: Terrain; start: number; past: typeof past } | null = null;
  /** The paint chosen before the level or the tutorial. */
  let minePaint: number | null = null;
  ch = new Challenges({
    enter(l, start) {
      // A level with its own scenery (the Moon) shows it; going on to a level without one brings the player's back.
      if ((l.skin ?? settings.skin) !== (level?.skin ?? settings.skin)) view.setSkin(l.skin ?? settings.skin);
      inLevel = true; level = l; applyGravity(settings.skin);
      if (!mine) minePaint = paint;
      if (!mine) mine = { ids: run.ids.slice(), colors: run.colors.slice(), world, count, terrain, start: run.startHeight, past: past.splice(0) };
      past.length = 0;
      resetRace(); hint.hidden = true;
      menu.limit(ch!.allowed());
      load(start?.ids ?? ['start'], world, 10, start?.colors ?? [], levelTerrain(l));
      past.length = 0; showUndo();
    },
    leave() {
      const b = mine; mine = null; inLevel = false;
      const own = level?.skin; level = null;
      resetRace(); menu.limit(null); view.scenery.restore();
      if (own) view.setSkin(settings.skin);
      applyGravity(settings.skin);
      if (b) { load(b.ids, b.world, b.count, b.colors, b.terrain, b.start); past.length = 0; past.push(...b.past); showUndo(); }
      choosePot(minePaint);                              // a color picked in there (the tutorial asks for one) would paint every piece after
      say('Back to your own run.');
    },
    run: () => run, racing: () => sim.marbles.length > 0 || queue.length > 0, home: () => sim.home, looked: () => ({ ...view.moved }), resetRace,
    tab: () => menu.tab, card: id => cards.get(id), tabEl: cat => document.querySelector<HTMLElement>(`#tabs .tab[data-cat="${cat}"]`),
    toScreen(x, y, z) {
      const p = new THREE.Vector3(x, y, z).project(view.camera);
      if (p.z > 1 || Math.abs(p.x) > 0.95 || Math.abs(p.y) > 0.95) return null;
      const r = canvas.getBoundingClientRect();
      return { x: r.left + (p.x + 1) / 2 * r.width, y: r.top + (1 - p.y) / 2 * r.height };
    },
    frame(points) {
      setFollow(false);
      const all = [new THREE.Vector3(0, run.startHeight, 0), ...points];
      const box = new THREE.Box3().setFromPoints(all), c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
      // From the side, a little above: the start on the left, the run heading right.
      view.focus.set(c.x, c.y * 0.8, c.z); view.target.copy(view.focus);
      Object.assign(view.cam, { theta: 0.25, phi: 1.05, radius: Math.min(150, Math.max(30, Math.hypot(size.x, size.y, size.z) * 1.15 + 22)) });
      view.goal = null; view.radiusGoal = null;
    },
    clearScenery(spots) {
      view.scenery.restore();
      for (const p of view.scenery.props()) if (spots.some(s => Math.hypot(p.x - s.x, p.z - s.z) < s.r + p.r)) view.scenery.hide(p.id);
    },
    say, scene: view.scene,
    whole: () => { setFollow(false); view.frame(run, true, ch?.framePoints()); }, selected: () => sel >= 0, warn: pieces => view.mark('warn', pieces, 8),
    hands: () => (matchMedia('(pointer: fine)').matches ? 'mouse' : oneFingerMoves() ? 'touch-pan' : 'touch'),
    // The pictures show fingers: not for a mouse.
    ghost: look => { if (!matchMedia('(pointer: fine)').matches) ghostHand.show(gestureOf(look)); },
    raceWith,
  });
  $('challenges-open').addEventListener('click', () => ch!.openMap());

  /* The Menu (owner, 2026-12-21: too many buttons on top): My runs, Challenges, Watch races, Settings and How to play.
     Each closes the menu and opens its own screen (their own listeners do that part). */
  const menuSheet = $('menu');
  $('menu-open').addEventListener('click', () => { menuSheet.hidden = false; });
  $('menu-close').addEventListener('click', () => { menuSheet.hidden = true; });
  menuSheet.addEventListener('click', e => { if (e.target === menuSheet || (e.target as HTMLElement).closest('.menu-list button')) menuSheet.hidden = true; });

  /* Watch mode (demo.ts): runs from the library, a quick tour of each, then a race of ten; the player's run comes back after. */
  let kept: { ids: string[]; colors: (number | null)[]; world: WorldName; count: number; terrain: Terrain; start: number; past: typeof past } | null = null;
  demo = new Demo({
    show(d: DemoRun) {
      if (!kept) kept = { ids: run.ids.slice(), colors: run.colors.slice(), world, count, terrain, start: run.startHeight, past: past.splice(0) };
      resetRace(); endDisaster(); hint.hidden = true; select(-1);
      demoSkin = d.skin; view.setSkin(d.skin);
      load(d.ids, world, 10, [], terrainOf(d.map), d.start);
      applyGravity(d.skin);
      past.length = 0; showUndo();
      return run;
    },
    restore() {
      const b = kept; kept = null; demoSkin = null;
      resetRace(); view.scenery.restore(); view.setSkin(settings.skin);
      if (b) {
        load(b.ids, b.world, b.count, b.colors, b.terrain, b.start);
        past.length = 0; past.push(...b.past); showUndo();
      }
      applyGravity(settings.skin);
      say('Back to your own run.');
    },
    go: () => startRace(),
    racing: () => sim.marbles.length > 0 || queue.length > 0,
    follow: on => setFollow(on),
    say, view,
  });
  demo.onChange = on => { document.body.classList.toggle('watching', on); $('demo-bar').hidden = !on; };
  const watch = () => {
    if (ch?.level) { say('Leave this level first, then tap Watch.'); return; }
    panel.close(); sheet.hidden = true; pick.hidden = true;
    demo!.start();
  };
  $('watch-open').addEventListener('click', watch);
  // Pause holds the whole show: the race, and the camera tour (demo.tick waits while paused).
  $('demo-pause').addEventListener('click', () => setPaused(!paused));
  $('demo-next').addEventListener('click', () => { setPaused(false); demo!.next(); });
  $('demo-stop').addEventListener('click', () => { setPaused(false); demo!.stop(); });

  load(run.ids, world, count, run.colors, terrain, run.startHeight);
  if (!newcomer && run.ids.length < 2) say('Add a piece.', 0);
  // Helping new players (onboard.ts): Marblebot's hello on a new player's blank run, the gestures card, the ghost hand.
  const onboard = { card: new GestureCard(oneFingerMoves), hand: ghostHand };
  const hello = () => {
    if (seen('hello') || ch?.level || demo?.on || run.ids.length > 1) return;
    markSeen('hello'); ch!.guide.start(HELLO);
  };
  // The ghost hand in free play: after half a minute of building without ever turning, sliding or zooming the view,
  // show how to look around, once on this device.
  let buildingSince = 0;
  setInterval(() => {
    if (seen('ghost-turn') || ch?.level || demo?.on || splash.shown || document.hidden || disaster || endCard.shown) return;
    const m = view.moved;
    if (m.around + m.zoom + m.slide > 0) { markSeen('ghost-turn'); return; }
    if (run.ids.length < 3) { buildingSince = 0; return; }
    if (!buildingSince) buildingSince = performance.now();
    if (performance.now() - buildingSince > 30_000 && !ch?.guide.active && !(sim.marbles.length > 0) && !disaster) { markSeen('ghost-turn'); ghostHand.show('turn'); }
  }, 2000);
  // "Show me how" opens the tutorial: Marblebot has the player build, race and look round a practice run.
  splash.ready({ play: () => { if (newcomer) hello(); }, tutorial: openTutorial, watch, gestures: () => onboard.card.open() });
  $('help-open').addEventListener('click', () => splash.show());
  requestAnimationFrame(t => { last = t; requestAnimationFrame(frame); });
}

boot().catch(err => {
  const hint = document.getElementById('hint');
  if (hint) { hint.textContent = 'The game couldn\'t start on this device.'; hint.hidden = false; }
  console.error(err);
});
