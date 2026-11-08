/* Everything this extension knows about Veo's page lives here, so when a
   Veo release moves something there is one file to fix. Only the plain,
   human-named classes are used — never the generated `name_part__hash`
   ones, which change with every Veo build.

   Never read or store the <video> src: it carries Veo's access token. */

export interface VeoMarker { label: string; seconds: number; }

/* Veo's markers sit a little ahead of the moment itself, by a different
   amount for each kind, so what Track takes from them comes this many
   seconds later. Half start is on the kick-off. */
const VEO_DELAYS: [RegExp, number][] = [
  [/^half start$/i, 0],
  [/^half end$/i, 3],
  [/^try$/i, 3],
  [/^conversion$/i, 3],
  [/^lineout$/i, 3],
  [/^scrum$/i, 3],
];
export const delayFor = (label: string) => VEO_DELAYS.find(([re]) => re.test(label))?.[1] ?? 0;

export function matchSlug(path = location.pathname): string | null {
  const m = path.match(/^\/matches\/([^/]+)/);
  return m ? m[1] : null;
}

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
   grass; projection.ts repeats that maths.

   The file links are signed CDN URLs carrying an access token, like the
   video src: they live only in loadCameraData's locals. Never log or
   store them. */

export type Mat3 = number[];                 // row-major 3x3
export type Vec3 = [number, number, number];

export interface CameraDir { yaw: number; pitch: number; vfov: number; }

export interface CameraData {
  camRot: Mat3;           // camera → world rotation
  camPos: Vec3;           // camera position in world metres; y points down
  logic2camera: Mat3;
  fieldLength: number;    // Veo's field, centred on the world origin: x along it,
  fieldWidth: number;     //   z across it, camera on the −z side
  dirs: Float32Array;     // yaw, pitch, vertical FOV per frame
}

/* Veo indexes camera directions at NTSC 29.97fps, one frame behind. */
export const CAM_FPS = 30000 / 1001;

export function cameraDirAt(d: CameraData, seconds: number): CameraDir {
  const n = d.dirs.length / 3;
  const i = Math.max(0, Math.min(n - 1, Math.round(seconds * CAM_FPS) - 1)) * 3;
  return {yaw: d.dirs[i], pitch: d.dirs[i+1], vfov: d.dirs[i+2]};
}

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

/* Veo's list of renders for a recording, signed in. With no fresh token
   yet (the page still signing in, or renewing one that ran out), or one
   refused, it tries again for half a minute. */
async function veoVideos(slug: string): Promise<unknown> {
  const url = location.origin + '/api/app/matches/' + encodeURIComponent(slug) + '/videos/';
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

/** Calibration, field and per-frame directions for the follow-cam render,
    or null when anything is missing (Setup then says why). */
export async function loadCameraData(slug: string): Promise<CameraData | null> {
  try {
    const list = await veoVideos(slug);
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

/** The follow-cam is 16:9. The panorama view is square and has no
    per-frame directions, so clicks on it can't be placed. */
export function isStandardView(v: HTMLVideoElement): boolean {
  return v.videoWidth > 0 && Math.abs(v.videoWidth / v.videoHeight - 16/9) < 0.02;
}

/* ---- The multidimensional timeline under the player ----

   Veo draws it with D3: one 36px row per event type, under a time axis.
   It pans under a playhead fixed at the centre and zooms, so where a
   moment sits changes every frame of playback. The axis ticks say where
   they are and what time they mark, which is all it takes to place
   anything else on it. */

export interface VeoTimeline {
  chart: HTMLElement;     // relatively positioned, holds the rows and the playhead
  sidebar: HTMLElement;   // the row labels down the left
  originX: number;        // x of 0s, in chart pixels
  pxPerSec: number;
  axisH: number;          // the time axis above the first row
  rowH: number;
  veoRows: number;
}

/** "08:20" or "1:08:20" → seconds. */
function tickSeconds(s: string): number | null {
  const p = s.trim().split(':').map(Number);
  if(p.length < 2 || p.length > 3 || p.some(n => !isFinite(n))) return null;
  return p.reduce((a, n) => a * 60 + n, 0);
}

export function readTimeline(): VeoTimeline | null {
  const chart = document.querySelector<HTMLElement>('.multidimensional-timeline-content-chart-wrapper');
  const sidebar = document.querySelector<HTMLElement>('.multidimensional-timeline-content-sidebar');
  const axis = chart?.querySelector<SVGSVGElement>('svg.axis');
  if(!chart || !sidebar || !axis) return null;
  const ticks: {x: number; t: number}[] = [];
  axis.querySelectorAll('g.axis-time-axis g.tick').forEach(g => {
    const m = (g.getAttribute('transform') || '').match(/translate\(\s*(-?[\d.e+-]+)/);
    const t = tickSeconds(g.textContent || '');
    if(m && t != null) ticks.push({x: parseFloat(m[1]), t});
  });
  if(ticks.length < 2) return null;
  const a = ticks[0], b = ticks[ticks.length - 1];
  const pxPerSec = (b.x - a.x) / (b.t - a.t);
  if(!(pxPerSec > 0)) return null;
  const grid = chart.querySelectorAll('line.grid-line');
  const rowH = grid.length > 1 ? Math.abs(+grid[1].getAttribute('y1')! - +grid[0].getAttribute('y1')!) || 36 : 36;
  return {
    chart, sidebar, pxPerSec, rowH,
    originX: a.x - a.t * pxPerSec,
    axisH: axis.getBoundingClientRect().height,
    veoRows: sidebar.querySelectorAll('g.sidebar-button').length,
  };
}
