/* Everything this extension knows about Veo's page lives here, so when a
   Veo release moves something there is one file to fix. Only the plain,
   human-named classes are used — never the generated `name_part__hash`
   ones, which change with every Veo build.

   Never read or store the <video> src: it carries Veo's access token. */

import skinCss from './veo-skin.css?inline';
import { htmlVideoPlayer, type Cue, type CueKind, type SourceInfo, type VideoSource } from './source';
import { sport } from '../sports';
import { matchSlug } from './veoSport';
export { matchSlug };
import { veoCameraModel, type CameraData, type Mat3, type Vec3 } from './veoCamera';

export interface VeoMarker { label: string; seconds: number; }

/* Veo's markers by label, matched without case: its halves', every
   sport's, then the sport's own (its `cues`: what each means there). Each
   has its kind, its ids' group, and how far ahead of the moment itself it
   sits (what Track takes from it comes this many seconds later; Half start
   is on the kick-off). */
const HALVES: {label: string; kind: CueKind; group: string; delay: number}[] = [
  {label: 'Half start', kind: 'halfStart', group: 'half', delay: 0},
  {label: 'Half end', kind: 'halfEnd', group: 'half', delay: 3},
];
const kindOf = (label: string) => {
  const l = label.toLowerCase();
  return HALVES.find(h => h.label.toLowerCase() === l)
    ?? Object.entries(sport().cues ?? {}).map(([kind, c]) => ({kind, ...c})).find(c => c.label.toLowerCase() === l);
};
export const delayFor = (label: string) => kindOf(label)?.delay ?? 0;


/** Looked up fresh every time; React may swap the element. */
export function findVideo(): HTMLVideoElement | null {
  return document.querySelector<HTMLVideoElement>('section.player video');
}

/** Veo's AI-detected events, from the markers on its progress bar. Each
    marker sits at `left: N%` of the bar, i.e. N% of the recording. */
export function readMarkers(): VeoMarker[] {
  const v = findVideo();
  if(!v || !isFinite(v.duration)) return [];
  const out: VeoMarker[] = [];
  document.querySelectorAll<HTMLElement>('.progress-bar-markers .marker[aria-label]').forEach(el => {
    const pct = parseFloat(el.style.left);
    if(isNaN(pct)) return;
    out.push({label: el.getAttribute('aria-label') || '', seconds: v.duration * pct / 100});
  });
  return out.sort((a,b) => a.seconds - b.seconds);
}


/* Builds before the Veo tab kept Firestore in memory left its multi-tab
   cache in Veo's localStorage: tens of thousands of keys, most of the
   origin's 5 MB, which Veo's own page needs. Nothing writes them now. */
export function clearOldFirestoreKeys(){
  try {
    for(const k of Object.keys(localStorage))
      if(k.startsWith('firestore_') && k.includes('/livetag-4fe27/')) localStorage.removeItem(k);
  } catch { /* storage blocked: nothing to clear */ }
}

/** The recording's date, from its slug ("20261108-twfc-u14-v-becks-…"), as YYYY-MM-DD. */
export function matchDate(slug: string): string {
  const m = slug.match(/^(\d{4})(\d{2})(\d{2})-/);
  return m ? m[1]+'-'+m[2]+'-'+m[3] : '';
}

/** "TWRFC u14blue vs OAs - 27 Sep 2026" → ['TWRFC u14blue', 'OAs'] */
export function matchTeams(): [string, string] | null {
  const raw = (document.querySelector('.match-information .title-text')?.textContent
    || document.title.replace(/^Veo\s*\|\s*/, '')).trim();
  const m = raw.match(/^(.+?)\s+(?:vs?\.?|v)\s+(.+?)(?:\s+-\s+.*)?$/i);
  return m ? [m[1].trim(), m[2].trim()] : null;
}

/* ---- Camera data, for placing map items by clicking the video ----

   Veo publishes each recording's camera calibration and, for the
   follow-cam render, where its virtual camera points in every frame. Its
   own "Draw on pitch" and player tracking use them to put things on the
   grass; veoCamera.ts repeats that maths.

   The file links are signed CDN URLs carrying an access token, like the
   video src: they live only in loadCameraData's locals. Never log or
   store them. */

/** Matrices come as 16 comma-separated values, row-major. */
function parseMat4(s: string): {rot: Mat3; pos: Vec3} | null {
  const a = String(s || '').split(',').map(Number);
  if(a.length !== 16 || a.some(v => !isFinite(v))) return null;
  return {rot: [a[0],a[1],a[2], a[4],a[5],a[6], a[8],a[9],a[10]], pos: [a[3], a[7], a[11]]};
}

const transpose = (m: Mat3): Mat3 => [m[0],m[3],m[6], m[1],m[4],m[7], m[2],m[5],m[8]];

/* Since Nov 2026 Veo's API signs in by a Bearer token, not the session
   cookie: asked with the cookie alone, it answers as to a public viewer,
   with no camera data. Veo's sign-in (OIDC, auth.veo.co) keeps the token
   in localStorage, which this content script shares; Veo renews it there
   before it expires. Read for each request, held only for it: never
   stored, logged or sent anywhere but Veo's own API. */
function veoAuth(): string | null {
  try {
    const key = Object.keys(localStorage).find(k => k.startsWith('oidc.user:https://auth.veo.co:'));
    const u = key ? JSON.parse(localStorage.getItem(key) || 'null') : null;
    if(!u || typeof u.access_token !== 'string' || !u.access_token) return null;
    if(typeof u.expires_at === 'number' && u.expires_at * 1000 < Date.now() + 10_000) return null;
    return 'Bearer ' + u.access_token;
  } catch { return null; }
}

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

/* Veo's API, signed in. With no fresh token yet (the page still signing
   in, or renewing one that ran out), or one refused, it tries again for
   half a minute. */
async function veoGet(path: string): Promise<unknown> {
  const url = location.origin + '/api/app/' + path;
  for(let i = 0; i < 15; i++){
    const auth = veoAuth();
    if(auth){
      const r = await fetch(url, {credentials: 'same-origin', headers: {authorization: auth}});
      if(r.ok) return r.json();
      if(r.status !== 401 && r.status !== 403) return null;
    }
    await wait(2000);
  }
  return null;
}
const matchPath = (slug: string) => 'matches/' + encodeURIComponent(slug) + '/';

/** Calibration, field and per-frame directions for the follow-cam render,
    or null when anything is missing (Setup then says why). */
export async function loadCameraData(slug: string): Promise<CameraData | null> {
  try {
    const list = await veoGet(matchPath(slug) + 'videos/');
    const std = Array.isArray(list) ? list.find((v: {render_type?: string}) => v && v.render_type === 'standard') : null;
    if(!std || typeof std.render_settings !== 'string' || typeof std.camera_directions !== 'string') return null;
    const [settings, csv] = await Promise.all([
      fetch(std.render_settings).then(r => r.ok ? r.json() : null),
      fetch(std.camera_directions).then(r => r.ok ? r.text() : null),
    ]);
    const al = settings && settings.alignment;
    if(!al || typeof csv !== 'string') return null;
    const c2w = parseMat4(al.camera2world), c2l = parseMat4(al.camera2logic);
    const fieldLength = Number(al.field_length), fieldWidth = Number(al.field_width);
    if(!c2w || !c2l || !(fieldLength > 0) || !(fieldWidth > 0)) return null;
    /* From 6.2 the file holds camera→logic, before that logic→camera. The
       part used is a pure rotation, so its inverse is its transpose. */
    const v = String(settings.calibration_version);
    let logic2camera: Mat3;
    if(v === '6.2' || v === '6.3') logic2camera = transpose(c2l.rot);
    else if(v === '6.0' || v === '6.1') logic2camera = c2l.rot;
    else return null;

    const rows = csv.trim().split('\n');
    const dirs = new Float32Array(rows.length * 3);
    for(let i = 0; i < rows.length; i++){
      const p = rows[i].split(',');
      dirs[i*3] = +p[0]; dirs[i*3+1] = +p[1]; dirs[i*3+2] = +p[2];
    }
    if(!rows.length || dirs.some(x => !isFinite(x))) return null;
    return {camRot: c2w.rot, camPos: c2w.pos, logic2camera, fieldLength, fieldWidth, dirs};
  } catch {
    return null;
  }
}

/* What Veo's records say of the match (its match API). The recording's
   start is its end less its length: Veo's `start` is the time typed when
   the match was set up (a round 12:00 on recordings that started at
   10:20), so it isn't used. */
const num = (v: unknown) => typeof v === 'number' && isFinite(v) ? v : null;
const name = (v: unknown) => typeof v === 'string' && v.trim() ? v.trim().slice(0, 80) : '';
async function matchInfo(slug: string): Promise<SourceInfo> {
  const info: SourceInfo = {};
  const teams = matchTeams();
  if(teams) info.teams = teams;
  const date = matchDate(slug);
  if(date && !date.startsWith('1970')) info.date = date;
  try {
    const m = await veoGet(matchPath(slug)) as Record<string, unknown> | null;
    if(!m || typeof m !== 'object') return info;
    const end = Date.parse(String(m.end ?? '')), dur = num(m.duration);
    if(isFinite(end) && dur && dur > 0) info.recordedFrom = end - dur * 1000;
    const score = (m.info as {stats?: {score?: {own?: unknown; opponent?: unknown}}} | undefined)?.stats?.score;
    if(score) info.score = {us: num(score.own), them: num(score.opponent)};
    const us = name(m.own_team_color), them = name(m.opponent_team_color);
    if(us || them) info.colours = {...(us ? {us} : {}), ...(them ? {them} : {})};
  } catch { /* the page's own fallbacks stand */ }
  return info;
}

/* Veo's markers as cues: the kinds the app uses, by label, with an id by
   kind and Veo's own tenth of a second (so an accepted, dismissed or
   corrected one stays so when Veo adds markers). Any other marker is a cue
   with no kind, shown but not used. */
export function veoCue(m: VeoMarker): Cue {
  const k = kindOf(m.label);
  return {id: k ? 'veo-'+k.group+'-'+Math.round(m.seconds * 10) : null, kind: k?.kind ?? null, label: m.label, seconds: m.seconds, delay: k?.delay ?? 0};
}

/* Veo's periods (its match API's periods/, readable with the page's cookie:
   no token): each one's start and end in video seconds. Football's
   recordings have them and no Half start markers; rugby's have none, so
   their markers stand. Read once per recording, in the background: the
   host reads the cues every 2 s, so they come in when they're here. Ids
   by Veo's tenth of a second, as the markers', so Confirm's accept,
   reject and corrections stay with them. */
let periods: {slug: string; cues: Cue[] | null} | null = null;
const secs = (v: unknown) => typeof v === 'number' && isFinite(v) && v >= 0 ? v : null;
function periodCues(slug: string): Cue[] {
  if(periods?.slug !== slug){
    const mine: {slug: string; cues: Cue[] | null} = periods = {slug, cues: null};
    fetch(location.origin+'/api/app/'+matchPath(slug)+'periods/', {credentials: 'same-origin'})
      .then(r => r.ok ? r.json() : null).then((d: unknown) => {
        const list = Array.isArray(d) ? d : Array.isArray((d as {results?: unknown})?.results) ? (d as {results: unknown[]}).results : [];
        mine.cues = list.flatMap((p): Cue[] => {
          const tf = (p as {timeframe?: unknown})?.timeframe;
          const [a, b] = Array.isArray(tf) ? [secs(tf[0]), secs(tf[1])] : [null, null];
          if(a === null || b === null || b <= a) return [];
          return [
            {id: 'veo-pstart-'+Math.round(a * 10), kind: 'halfStart', label: 'Period start', seconds: a, delay: 0},
            {id: 'veo-pend-'+Math.round(b * 10), kind: 'halfEnd', label: 'Period end', seconds: b, delay: 0},
          ];
        }).sort((x, y) => x.seconds - y.seconds);
      }).catch(() => { mine.cues = []; });
  }
  return periods.cues ?? [];
}

/** Veo's cues: its markers, and its periods where it marked no Half start. */
function veoCues(): Cue[] {
  const marks = readMarkers().map(veoCue), slug = matchSlug();
  if(!slug || marks.some(c => c.kind === 'halfStart')) return marks;
  return [...marks, ...periodCues(slug)];
}

const SPEEDS = [1, 1.5, 2, 3, 5];
const veoPlayer = htmlVideoPlayer(findVideo, SPEEDS);

/** Veo's match page as a video source. */
export const VEO: VideoSource = {
  id: 'veo',
  name: 'Veo',
  recording: () => matchSlug(),
  player: () => findVideo() ? veoPlayer : null,
  /* One club match per recording, so everyone tagging it lands on the same
     one without passing codes around. */
  clubId: slug => 'veo-' + slug.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 60),
  storageKey: slug => 'livetag:' + slug,
  layout: {css: skinCss, fonts: 'https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600;700&family=Barlow+Condensed:wght@500;600;700&display=swap'},
  cues: veoCues,
  info: matchInfo,
  camera: async slug => { const d = await loadCameraData(slug); return d && veoCameraModel(d); },
  prepare: clearOldFirestoreKeys,
};
