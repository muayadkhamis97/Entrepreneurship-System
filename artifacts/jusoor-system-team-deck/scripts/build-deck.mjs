// Generates src/data/slides/*.sdm.yaml and the manifest (JSON is valid YAML).
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const outDir = path.join(root, 'src/data/slides');
fs.mkdirSync(outDir, { recursive: true });

const theme = {
  colors: {
    background: '#FFFFFF',
    surface: '#F8F7FA',
    foreground: '#1F3445',
    muted: '#526777',
    accent: '#3F6F8F',
    border: '#E8E2ED',
    brand: '#C0212E',
    brandDeep: '#8E1520',
    white: '#FFFFFF',
  },
  fonts: { display: 'DM Sans', body: 'DM Sans' },
};

const assets = {
  logoWhite: { src: 'assets/tpl/image7.png', mimeType: 'image/png', width: 915, height: 1604 },
  redMark: { src: 'assets/template-red-mark.png', mimeType: 'image/png', width: 375, height: 989 },
  redBar: { src: 'assets/tpl/image6.png', mimeType: 'image/png', width: 1755, height: 671 },
  coordinator: { src: 'assets/role-coordinator.png', mimeType: 'image/png', width: 1310, height: 601 },
  staff: { src: 'assets/role-staff.png', mimeType: 'image/png', width: 1310, height: 601 },
  participant: { src: 'assets/role-participant.png', mimeType: 'image/png', width: 1310, height: 595 },
  trainer: { src: 'assets/role-trainer.png', mimeType: 'image/png', width: 1310, height: 674 },
  mentor: { src: 'assets/role-mentor.png', mimeType: 'image/png', width: 1310, height: 627 },
  judge: { src: 'assets/role-judge.png', mimeType: 'image/png', width: 1310, height: 627 },
};

const tok = (t) => ({ kind: 'token', token: t });
const solid = (t, opacity) => (opacity === undefined ? { kind: 'solid', color: tok(t) } : { kind: 'solid', color: tok(t), opacity });

let n = 0;
const uid = (p) => `${p}${++n}`;

function text(frame, paras, opts = {}) {
  return {
    id: opts.id ?? uid('t'),
    type: 'text',
    frame,
    body: {
      paragraphs: paras,
      verticalAlign: opts.valign ?? 'top',
      insetsPt: { top: 0, right: 0, bottom: 0, left: 0 },
    },
  };
}
const p = (str, style = {}, extra = {}) => ({
  runs: [{ text: str, font: tok(style.font ?? 'body'), sizePt: style.size ?? 11, weight: style.weight ?? 400, color: tok(style.color ?? 'foreground'), ...(style.ls ? { letterSpacingPt: style.ls } : {}) }],
  lineHeight: style.lh ?? 1.25,
  ...extra,
});
const rect = (frame, fill, o = {}) => ({
  id: uid('r'),
  type: 'shape',
  frame,
  geometry: o.radius ? { kind: 'preset', preset: 'roundRect', cornerRadius: o.radius } : { kind: 'preset', preset: 'rect' },
  fill,
  ...(o.stroke ? { stroke: o.stroke } : {}),
});
const img = (frame, assetId, alt, fit = 'contain') => ({ id: uid('i'), type: 'image', frame, assetId, fit, altText: alt });
const line = (pts, color = 'border', w = 1, dash) => ({ id: uid('l'), type: 'line', frame: { x: Math.min(...pts.map((q) => q.x)), y: Math.min(...pts.map((q) => q.y)), width: Math.max(1, Math.max(...pts.map((q) => q.x)) - Math.min(...pts.map((q) => q.x))), height: Math.max(1, Math.max(...pts.map((q) => q.y)) - Math.min(...pts.map((q) => q.y))) }, points: pts, stroke: { color: tok(color), widthPt: w, ...(dash ? { dash } : {}) } });

// Template "Red Banner" panel: round2DiagRect (top-left + bottom-right rounded)
function panel(w) {
  const h = 1038, r = 114;
  return {
    id: uid('panel'),
    type: 'shape',
    name: 'Red banner',
    frame: { x: 24, y: 22, width: w, height: h },
    geometry: { kind: 'path', viewBox: { width: w, height: h }, path: `M ${r} 0 L ${w} 0 L ${w} ${h - r} Q ${w} ${h} ${w - r} ${h} L 0 ${h} L 0 ${r} Q 0 0 ${r} 0 Z` },
    fill: solid('brand'),
  };
}
const logo = () => img({ x: 0, y: 0, width: 120, height: 211 }, 'logoWhite', 'Jusoor logo');
const kicker = (frame, s, color = 'white') => text(frame, [p(s.toUpperCase(), { size: 9, weight: 700, color, ls: 2 })]);
const pageNum = (i, color = 'muted') => text({ x: 1760, y: 1000, width: 110, height: 30 }, [p(String(i).padStart(2, '0'), { size: 9, weight: 600, color }, { align: 'right' })]);

// Standard content slide chrome: red banner on the left with title.
function chrome(i, w, eyebrow, title, sub) {
  const els = [panel(w), logo()];
  els.push(kicker({ x: 84, y: 300, width: w - 110, height: 30 }, eyebrow));
  els.push(text({ x: 84, y: 346, width: w - 110, height: 360 }, [p(title, { font: 'display', size: 30, weight: 700, color: 'white', lh: 1.08 })]));
  if (sub) els.push(text({ x: 84, y: 720, width: w - 120, height: 260 }, [p(sub, { size: 12, color: 'white', lh: 1.4 })]));
  els.push(pageNum(i));
  return els;
}

function card(x, y, w, h, num, title, body) {
  return [
    rect({ x, y, width: w, height: h }, solid('surface'), { radius: 10, stroke: { color: tok('border'), widthPt: 1 } }),
    rect({ x, y: y + 24, width: 5, height: 36 }, solid('brand')),
    text({ x: x + 32, y: y + 24, width: 60, height: 36 }, [p(num, { size: 10, weight: 700, color: 'brand' })], { valign: 'middle' }),
    text({ x: x + 84, y: y + 22, width: w - 110, height: 40 }, [p(title, { font: 'display', size: 14, weight: 700 })], { valign: 'middle' }),
    text({ x: x + 84, y: y + 70, width: w - 110, height: h - 84 }, [p(body, { size: 10.5, color: 'muted', lh: 1.35 })]),
  ];
}

const doc = (elements, bg = solid('background')) => ({ format: 'replit.sdm', version: 1, size: { width: 1920, height: 1080 }, background: bg, theme, assets, elements });

const slides = [];

// 1 Cover
{
  const els = [
    img({ x: 0, y: 0, width: 410, height: 1080 }, 'redMark', 'Template brand mark', 'fill'),
    logo(),
  ];
  for (let r = 0; r < 2; r++) for (let c = 0; c < 5; c++) els.push(rect({ x: 269 + c * 42, y: 812 + r * 42, width: 30, height: 30 }, solid('white')));
  els.push(kicker({ x: 520, y: 260, width: 900, height: 30 }, 'Program team briefing'));
  els.push(text({ x: 520, y: 310, width: 1250, height: 330 }, [p('Jusoor Entrepreneurship Program System', { font: 'display', size: 50, weight: 700, color: 'white', lh: 1.04 })]));
  els.push(rect({ x: 524, y: 668, width: 120, height: 6 }, solid('white')));
  els.push(text({ x: 520, y: 706, width: 1100, height: 160 }, [p('One shared workspace for guiding founders from applications to demo-day grants.', { size: 18, color: 'white', lh: 1.35 })]));
  slides.push({ id: 'cover', title: 'Jusoor Entrepreneurship Program System', description: 'Cover: the purpose of the shared program workspace.', doc: doc(els, solid('brand')) });
}

// 2 Lifecycle
{
  const els = chrome(2, 560, 'Program lifecycle', 'One journey, one record', 'Every stage reads from and adds to the same founder and business record.');
  const stages = [
    ['Applications', 'Intake, review and acceptance into a cohort.'],
    ['Bootcamp / Hackathon', 'Intensive sessions, attendance and team formation.'],
    ['Incubation', 'Modules, assignments, mentoring and progress updates.'],
    ['Pitch Day', 'Judges assess each pitch against shared criteria.'],
    ['Demo-Day Grants', 'Awards recorded, receipt confirmed, corrections kept.'],
  ];
  const x0 = 700, y0 = 92, step = 186;
  els.push(line([{ x: x0 + 40, y: y0 + 40 }, { x: x0 + 40, y: y0 + 40 + step * 4 }], 'border', 2));
  stages.forEach(([t, d], i) => {
    const y = y0 + i * step, last = i === 4;
    els.push({ id: uid('dot'), type: 'shape', frame: { x: x0, y, width: 80, height: 80 }, geometry: { kind: 'preset', preset: 'ellipse' }, fill: solid(last ? 'brand' : 'background'), stroke: { color: tok('brand'), widthPt: 2 }, body: { paragraphs: [p(String(i + 1).padStart(2, '0'), { size: 13, weight: 700, color: last ? 'white' : 'brand' }, { align: 'center' })], verticalAlign: 'middle' } });
    els.push(text({ x: x0 + 130, y: y - 4, width: 1000, height: 56 }, [p(t, { font: 'display', size: 20, weight: 700 })]));
    els.push(text({ x: x0 + 130, y: y + 48, width: 1000, height: 40 }, [p(d, { size: 12, color: 'muted' })]));
  });
  slides.push({ id: 'lifecycle', title: 'Program lifecycle', description: 'Applications to bootcamp or hackathon, incubation, pitch day and demo-day grants.', doc: doc(els) });
}

// 3 Operations
{
  const els = chrome(3, 560, 'Program operations', 'Running the program in one place', 'Staff and coordinators manage the operational backbone without spreadsheets passed between inboxes.');
  const items = [
    ['Programs', 'Set up each program and its stages.'],
    ['Businesses', 'One profile per founder venture.'],
    ['Applications', 'Review, decide and convert to cohort.'],
    ['Cohorts', 'Group accepted founders and teams.'],
    ['Assignments', 'Issue work and track submissions.'],
    ['Invitations', 'Invite participants and team members.'],
    ['Sessions', 'Schedule trainings and events.'],
    ['Attendance', 'Record who joined each session.'],
    ['Updates', 'Share progress and announcements.'],
    ['Chat', 'Message across the program team.'],
  ];
  const cw = 570, ch = 158, gx = 30, gy = 22, x0 = 680, y0 = 70;
  items.forEach(([t, d], i) => els.push(...card(x0 + (i % 2) * (cw + gx), y0 + Math.floor(i / 2) * (ch + gy), cw, ch, String(i + 1).padStart(2, '0'), t, d)));
  slides.push({ id: 'operations', title: 'Program operations', description: 'Programs, businesses, applications, cohorts, assignments, invitations, sessions, attendance, updates and chat.', doc: doc(els) });
}

// 4 Founder learning
{
  const els = chrome(4, 560, 'Founder learning', 'What founders see and do', 'A single learning home that follows each founder through the program.');
  const items = [
    ['Learning dashboard', 'Today, next steps and open work at a glance.'],
    ['Schedules', 'Upcoming sessions and program dates.'],
    ['Modules & materials', 'Structured content for each stage.'],
    ['Workbooks', 'Guided exercises saved to the business.'],
    ['Assignments', 'Submit work and receive feedback.'],
    ['Trainer questions', 'Ask trainers directly, in context.'],
    ['Teams & peers', 'See teammates and the wider cohort.'],
    ['Progress', 'Track completion across the journey.'],
  ];
  const cw = 570, ch = 206, gx = 30, gy = 24, x0 = 680, y0 = 70;
  items.forEach(([t, d], i) => els.push(...card(x0 + (i % 2) * (cw + gx), y0 + Math.floor(i / 2) * (ch + gy), cw, ch, String(i + 1).padStart(2, '0'), t, d)));
  slides.push({ id: 'founder-learning', title: 'Founder learning', description: 'Dashboard, schedules, modules, workbooks, assignments, trainer questions, teams and progress.', doc: doc(els) });
}

// 5-7 Role screens
function roleSlide(i, id, title, eyebrow, roles) {
  const els = [panel(440), logo()];
  els.push(kicker({ x: 80, y: 300, width: 340, height: 30 }, eyebrow));
  els.push(text({ x: 80, y: 344, width: 340, height: 300 }, [p(title, { font: 'display', size: 26, weight: 700, color: 'white', lh: 1.08 })]));
  els.push(text({ x: 80, y: 900, width: 330, height: 90 }, [p('Screens are illustrative previews of the system, not live program data.', { size: 9, color: 'white', lh: 1.35 })]));
  els.push(pageNum(i));
  const W = 960, x = 510, gap = 44;
  const hs = roles.map((r) => Math.round((W * assets[r.asset].height) / assets[r.asset].width));
  let y = Math.round((1080 - (hs[0] + hs[1] + gap)) / 2);
  roles.forEach((r, k) => {
    const h = hs[k];
    els.push(rect({ x: x - 8, y: y - 8, width: W + 16, height: h + 16 }, solid('surface'), { radius: 12, stroke: { color: tok('border'), widthPt: 1 } }));
    els.push(img({ x, y, width: W, height: h }, r.asset, `Illustrative preview of the ${r.name} view`, 'cover'));
    const tx = 1520;
    els.push(kicker({ x: tx, y: y + 4, width: 340, height: 24 }, 'Illustrative preview', 'muted'));
    els.push(text({ x: tx, y: y + 32, width: 350, height: 60 }, [p(r.name, { font: 'display', size: 22, weight: 700, color: 'brand' })]));
    els.push(rect({ x: tx, y: y + 98, width: 60, height: 4 }, solid('brand')));
    els.push(text({ x: tx, y: y + 124, width: 350, height: h - 124 }, r.scope.map((s) => p(s, { size: 11.5, color: 'foreground', lh: 1.3 }, { bullet: { kind: 'character', character: '–' }, indentPt: 14, hangingIndentPt: 14, spaceAfterPt: 6 }))));
    y += h + gap;
  });
  return { id, doc: doc(els) };
}
slides.push({ ...roleSlide(5, 'coordinator-staff', 'Coordinator and staff', 'Role scope', [
  { asset: 'coordinator', name: 'Coordinator', scope: ['Owns a program end to end', 'Configures cohorts and stages', 'Oversees grants and outcomes'] },
  { asset: 'staff', name: 'Program staff', scope: ['Works in assigned programs', 'Coordinates support and delivery', 'Manages sessions and attendance'] },
]), title: 'Coordinator and staff', description: 'Two illustrative screens with the operational scope of coordinators and staff.' });
slides.push({ ...roleSlide(6, 'participant-trainer', 'Participant and trainer', 'Role scope', [
  { asset: 'participant', name: 'Participant', scope: ['Follows the learning journey', 'Submits assignments and workbooks', 'Asks trainers questions'] },
  { asset: 'trainer', name: 'Trainer', scope: ['Delivers modules and sessions', 'Answers founder questions', 'Reviews submitted work'] },
]), title: 'Participant and trainer', description: 'Illustrative screens for founders and trainers.' });
slides.push({ ...roleSlide(7, 'mentor-judge', 'Mentor and judge', 'Role scope', [
  { asset: 'mentor', name: 'Mentor', scope: ['Offers bookable mentoring time', 'Writes session reports', 'Follows assigned businesses'] },
  { asset: 'judge', name: 'Judge', scope: ['Assesses pitches on criteria', 'Saves drafts before submitting', 'Sees only assigned pitches'] },
]), title: 'Mentor and judge', description: 'Illustrative screens for mentors and judges.' });

// 8 Support, assessment and grants
{
  const els = chrome(8, 560, 'Support to award', 'From mentoring to grants', 'Each decision leaves a record the team can review later.');
  const cols = [
    ['Mentoring', ['Mentor availability and booking', 'Session reports after each meeting', 'History per business']],
    ['Pitch assessment', ['Shared judging criteria', 'One assessment per judge and pitch', 'Scores gathered for review']],
    ['Awards & grants', ['Award decisions recorded', 'Grant receipt confirmed', 'Correction history kept']],
  ];
  const cw = 370, gx = 30, x0 = 680, y0 = 120, h = 840;
  cols.forEach(([t, list], i) => {
    const x = x0 + i * (cw + gx);
    els.push(rect({ x, y: y0, width: cw, height: h }, solid('surface'), { radius: 10, stroke: { color: tok('border'), widthPt: 1 } }));
    els.push(rect({ x, y: y0, width: cw, height: 10 }, solid(i === 2 ? 'brand' : 'foreground')));
    els.push(text({ x: x + 36, y: y0 + 56, width: 80, height: 30 }, [p(String(i + 1).padStart(2, '0'), { size: 12, weight: 700, color: 'brand' })]));
    els.push(text({ x: x + 36, y: y0 + 96, width: cw - 72, height: 110 }, [p(t, { font: 'display', size: 22, weight: 700, lh: 1.1 })]));
    list.forEach((s, k) => {
      const yy = y0 + 250 + k * 150;
      els.push(line([{ x: x + 36, y: yy }, { x: x + cw - 36, y: yy }], 'border', 1));
      els.push(text({ x: x + 36, y: yy + 24, width: cw - 72, height: 100 }, [p(s, { size: 13, lh: 1.3 })]));
    });
  });
  slides.push({ id: 'support-assessment-grants', title: 'Mentoring, assessment and grants', description: 'Mentoring and booking, reports, pitch assessment, awards, grant receipt and correction history.', doc: doc(els) });
}

// 9 Insight and integrations
{
  const els = chrome(9, 560, 'Insight and tools', 'Seeing progress, working with existing tools', 'Integrations work only once an account owner authorizes them.');
  const x0 = 680, w = 1180;
  els.push(text({ x: x0, y: 80, width: w, height: 40 }, [p('INSIGHT', { size: 10, weight: 700, color: 'brand', ls: 2 })]));
  [['Analytics', 'Program-wide view'], ['KPIs', 'Agreed measures'], ['Reports', 'Per cohort and role'], ['Exports', 'Data out for review']].forEach(([t, d], i) => {
    const x = x0 + i * 300;
    els.push(rect({ x, y: 130, width: 280, height: 220 }, solid('surface'), { radius: 10, stroke: { color: tok('border'), widthPt: 1 } }));
    els.push(text({ x: x + 30, y: 170, width: 230, height: 50 }, [p(t, { font: 'display', size: 20, weight: 700 })]));
    els.push(text({ x: x + 30, y: 236, width: 230, height: 80 }, [p(d, { size: 11.5, color: 'muted' })]));
  });
  els.push(text({ x: x0, y: 420, width: w, height: 40 }, [p('CONNECTED TOOLS, WHEN AUTHORIZED', { size: 10, weight: 700, color: 'brand', ls: 2 })]));
  [['Google Calendar', 'Session scheduling'], ['Google Sheets', 'Shared data exports'], ['Gmail', 'Invitations and notices'], ['Zoom', 'Online sessions']].forEach(([t, d], i) => {
    const x = x0 + i * 300;
    els.push(rect({ x, y: 470, width: 280, height: 220 }, solid('background'), { radius: 10, stroke: { color: tok('foreground'), widthPt: 1, dash: 'dash' } }));
    els.push(text({ x: x + 26, y: 506, width: 240, height: 56 }, [p(t, { font: 'display', size: 14, weight: 700 })]));
    els.push(text({ x: x + 26, y: 570, width: 240, height: 60 }, [p(d, { size: 11.5, color: 'muted' })]));
    els.push(text({ x: x + 30, y: 636, width: 230, height: 30 }, [p('Requires authorization', { size: 9, weight: 700, color: 'accent' })]));
  });
  els.push(rect({ x: x0, y: 760, width: w - 20, height: 200 }, solid('surface'), { radius: 10 }));
  els.push(rect({ x: x0, y: 760, width: 8, height: 200 }, solid('brand')));
  els.push(text({ x: x0 + 48, y: 790, width: w - 120, height: 50 }, [p('Recording links', { font: 'display', size: 18, weight: 700 })]));
  els.push(text({ x: x0 + 48, y: 846, width: w - 120, height: 100 }, [p('Staff attach a recording link to a session so founders can find it. Recordings are not synced automatically, and no connection is assumed to be active.', { size: 12, color: 'muted', lh: 1.4 })]));
  slides.push({ id: 'insight-integrations', title: 'Analytics and integrations', description: 'Analytics, KPIs, reports and exports, plus Calendar, Sheets, Gmail and Zoom when authorized.', doc: doc(els) });
}

// 10 Discussion
{
  const els = chrome(10, 560, 'For discussion', 'Decisions we need from the team', 'Agreeing these lets us start a pilot with clear ownership.');
  const qs = [
    ['Pilot cohort', 'Which cohort runs first, and when?'],
    ['Role owners', 'Who owns each role and its access?'],
    ['Success measures', 'Which measures define a good pilot?'],
    ['Integration owners', 'Who authorizes Calendar, Sheets, Gmail and Zoom?'],
    ['Grants workflow', 'Who approves awards, receipt and corrections?'],
  ];
  qs.forEach(([t, d], i) => {
    const y = 70 + i * 118;
    els.push(text({ x: 690, y, width: 70, height: 60 }, [p(String(i + 1).padStart(2, '0'), { size: 22, weight: 700, color: 'brand' })]));
    els.push(text({ x: 780, y: y + 2, width: 420, height: 50 }, [p(t, { font: 'display', size: 17, weight: 700 })]));
    els.push(text({ x: 1180, y: y + 6, width: 680, height: 60 }, [p(d, { size: 13, color: 'muted' })]));
    els.push(line([{ x: 690, y: y + 92 }, { x: 1860, y: y + 92 }], 'border', 1));
  });
  const fy = 690;
  els.push(rect({ x: 690, y: fy, width: 1170, height: 290 }, solid('background'), { radius: 10, stroke: { color: tok('brand'), widthPt: 1.5, dash: 'dash' } }));
  els.push(rect({ x: 726, y: fy + 34, width: 260, height: 40 }, solid('brand'), { radius: 20 }));
  els.push(text({ x: 726, y: fy + 34, width: 260, height: 40 }, [p('FUTURE PRIORITIES', { size: 9, weight: 700, color: 'white', ls: 2 }, { align: 'center' })], { valign: 'middle' }));
  els.push(text({ x: 1010, y: fy + 38, width: 820, height: 40 }, [p('Not in the current scope. To be ranked after the pilot.', { size: 11, color: 'muted' })], { valign: 'middle' }));
  ['Find support engagements by business or topic', 'Review grant decisions by award status', 'Let judges discard an unfinished draft'].forEach((s, i) => {
    const x = 726 + i * 380;
    els.push(rect({ x, y: fy + 110, width: 4, height: 130 }, solid('brand')));
    els.push(text({ x: x + 26, y: fy + 110, width: 320, height: 140 }, [p(s, { size: 13, weight: 500, lh: 1.3 })]));
  });
  slides.push({ id: 'discussion', title: 'For discussion', description: 'Pilot cohort, role owners, success measures, integration owners, grants workflow and future priorities.', doc: doc(els) });
}

const manifest = slides.map((s, i) => {
  fs.writeFileSync(path.join(outDir, `${s.id}.sdm.yaml`), JSON.stringify(s.doc, null, 2) + '\n');
  return { id: s.id, position: i + 1, kind: 'sdm', filepath: `src/data/slides/${s.id}.sdm.yaml`, title: s.title, description: s.description };
});
fs.writeFileSync(path.join(root, 'src/data/slides-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log('wrote', manifest.length);
