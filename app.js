'use strict';
const $ = id => document.getElementById(id);
const defaults = {
  name: '', email: '', phone: '', headline: '', facts: '',
  skills: 'RPA, Orchestrator, workflow automation, Salesforce, SAP, Excel, SLA, case management, IP renewals',
  min_lpa: 4, max_lpa: 20, years_experience: 3, include_managers: true,
  search_locations: 'Noida, Gurugram, Gurgaon',
  search_roles: 'workflow automation, process automation, AI automation, RPA, operations analyst, operations associate, senior associate, process excellence, process improvement, IP renewals, case management',
};
const storageKey = 'personal-jobbot-v1';
const salaryBands = [[4,6],[6,7],[7,8],[8,12],[12,15],[15,20]];
let selectedBand = -1;
let state = {profile: {...defaults}, tracker: [], salaryBandsVersion: 1};
let snapshot = {jobs: [], errors: [], checked_at: ''};
try {
  const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
  if (saved?.profile && Array.isArray(saved.tracker)) {
    const profile = {...defaults,...saved.profile};
    if (!saved.salaryBandsVersion && Number(profile.min_lpa) === 8 && Number(profile.max_lpa) === 20) {
      profile.min_lpa = defaults.min_lpa;
    }
    state = {...saved, profile, salaryBandsVersion: 1};
  }
} catch { /* A new profile can still be created. */ }
const statusList = ['Saved', 'Applied', 'Interview', 'Rejected', 'Offer', 'Skipped'];
const notice = (message, bad = false) => {
  $('notice').textContent = message;
  $('notice').classList.toggle('error', bad);
};
function save(next) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(next));
    state = next;
    return true;
  } catch {
    notice('Browser storage is full or disabled. Export the tracker before clearing any site data.', true);
    return false;
  }
}
function el(tag, text = '', css = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  if (css) node.className = css;
  return node;
}
function button(label, fn) {
  const node = el('button', label);
  node.type = 'button';
  node.onclick = fn;
  return node;
}
function terms(text) {
  return [...new Set(text.toLowerCase().split(/[,;\n]+/).map(x => x.trim()).filter(Boolean))];
}
function has(text, term) {
  const safe = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[\s-]+/g, '[\\s-]+');
  return new RegExp('(?:^|[^a-z0-9])' + safe + 's?(?:$|[^a-z0-9])', 'i').test(text);
}
function https(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}
function add(job) {
  const previous = state.tracker.find(item => item.key === job.key);
  if (previous) return previous;
  const {key, company, title, location, url} = job;
  const stashed = {key, company, title, location, url, status: 'Saved', note: '', applied: '',
    saved: new Date().toISOString(), resume: '', lines: []};
  if (save({...state, tracker: [...state.tracker, stashed]})) return stashed;
  return null;
}
function change(key, values) {
  return save({...state, tracker: state.tracker.map(item => item.key === key ? {...item, ...values} : item)});
}
function isFresh() {
  return Date.now() - Date.parse(snapshot.checked_at) < 33 * 3600 * 1000;
}
function bandLabel(band) {
  return `₹${band[0]}–${band[1]} LPA`;
}
function fitsBand([low, high], [min, max]) {
  if (low === high) return low >= min && (low < max || max === salaryBands.at(-1)[1] && low === max);
  return high > min && low < max;
}
const salaryFilters = el('div', '', 'actions');
salaryFilters.setAttribute('role', 'group');
salaryFilters.setAttribute('aria-label', 'Salary bands');
$('salaryHeading').parentElement.after(salaryFilters);
const bandButtons = [null,...salaryBands].map((band,index) => {
  const choice = button(band ? bandLabel(band) : 'All bands', () => {
    selectedBand = index - 1;
    render();
  });
  salaryFilters.append(choice);
  return choice;
});
function render() {
  const matches = isFresh() ? snapshot.jobs.map(job => evaluateJob(job,state.profile)).filter(Boolean)
    .sort((a,b)=>b.score-a.score || (b.job.published || '').localeCompare(a.job.published || '')) : [];
  const salaryMatched=matches.filter(row=>row.salary);
  const unknown=matches.filter(row=>!row.salary);
  const metrics = [[salaryMatched.length, 'Posted pay matches'], [unknown.length, 'Pay undisclosed'], [state.tracker.length, 'Tracked'],
    [state.tracker.filter(x => x.applied).length, 'Applied']];
  $('metrics').replaceChildren(...metrics.map(([value,label]) => {
    const card = el('div','','metric'); card.append(el('strong',String(value)),el('span',label)); return card;
  }));
  const activeBand = salaryBands[selectedBand];
  const visible = activeBand ? salaryMatched.filter(row => fitsBand(row.salary, activeBand)) : salaryMatched;
  bandButtons.forEach((control,index) => {
    const band = salaryBands[index - 1];
    const count = band ? salaryMatched.filter(row => fitsBand(row.salary,band)).length : salaryMatched.length;
    control.textContent = `${band ? bandLabel(band) : 'All bands'} (${count})`;
    const active = index === selectedBand + 1;
    control.setAttribute('aria-pressed', String(active));
    control.classList.toggle('primary',active);
  });
  $('salaryHeading').textContent = `Jobs with posted pay in ${activeBand ? bandLabel(activeBand) :
    bandLabel([state.profile.min_lpa,state.profile.max_lpa])}`;
  $('list').replaceChildren(...(visible.length ? visible.slice(0,10).map(jobCard) :
    [el('p','No matching openings with posted pay in this band on the latest scan.','empty')]));
  $('unknownSummary').textContent = `Relevant roles with salary undisclosed (${unknown.length})`;
  $('undisclosed').hidden = !unknown.length;
  $('unknownList').replaceChildren(...unknown.slice(0,10).map(jobCard));
  $('history').replaceChildren(...(state.tracker.length ? [...state.tracker].reverse().map(trackCard) :
    [el('p','Save an opening to start tracking it.','empty')]));
}
function header(job, subtitle) {
  const card = el('article','','entry');
  card.append(el('h3',job.title),el('p',[job.company,job.location,subtitle].filter(Boolean).join(' · '),'meta'));
  return card;
}
async function verify(job, card, control) {
  control.disabled = true;
  const target = window.open('about:blank','_blank');
  if (target) target.opener = null;
  try {
    const [source, slug, id] = job.key.split(':');
    if (!/^[\w-]{1,100}$/.test(slug) || !/^[\w-]{1,160}$/.test(id)) throw Error('Open the employer website to verify availability.');
    const urls = {
      greenhouse: `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs/${id}`,
      lever: `https://api.lever.co/v0/postings/${slug}/${id}?mode=json`,
      ashby: `https://api.ashbyhq.com/posting-api/job-board/${slug}`,
    };
    if (!urls[source]) throw Error('Employer verification is unavailable.');
    const response = await fetch(urls[source], {signal: AbortSignal.timeout(9000)});
    if ([404,410].includes(response.status)) {
      snapshot.jobs = snapshot.jobs.filter(item => item.key !== job.key);
      render();
      throw Error('The employer no longer lists this job.');
    }
    if (!response.ok) throw Error('The employer feed could not be rechecked. Review the listing on the portal.');
    const result = await response.json();
    const current = source === 'ashby' ? result.jobs.find(item => item.isListed !== false && item.jobUrl?.split('/').at(-1) === id) : result;
    if (!current) {
      snapshot.jobs = snapshot.jobs.filter(item => item.key !== job.key);
      render();
      throw Error('The employer no longer lists this job.');
    }
    const url = https(current.applyUrl || current.absolute_url || current.jobUrl || job.url);
    if (!url) throw Error('No valid employer link available.');
    if (target) target.location.replace(url);
    else card.append(externalLink(url,'Open verified employer portal'));
    notice('Opening checked against the employer feed.');
  } catch (error) {
    target?.close();
    notice(error.message || 'The employer feed could not be rechecked.', true);
    if (card.isConnected && https(job.url) && !card.querySelector('.fallback-link')) {
      const fallback = externalLink(job.url,'Visit employer to verify manually');
      fallback.classList.add('fallback-link');
      card.append(fallback);
    }
  } finally {
    control.disabled = false;
  }
}
function externalLink(url,label) {
  const link = el('a',label,'button');
  link.href = https(url);
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}
function jobCard(match) {
  const {job,score,level,minYears,responsibilities,resumeSkills}=match;
  const experience = minYears===null ? 'Years not specified' : `${minYears}+ years requested`;
  const card = header(job,`${level} · Match ${score}/100 · ${experience}`);
  card.append(el('p',payText(match),'pay'));
  card.append(el('p',[...new Set([...responsibilities,...resumeSkills])].slice(0,7).join(' · '),'meta'));
  const actions = el('div','','actions');
  const open = button('Check & open portal', () => verify(job,card,open));
  actions.append(open,button('Save to tracker',()=>{if(add(job)){render();notice('Added to the tracker.');}}),
    button('Download tailored PDF',()=>makeResume(job)));
  const details = el('details'); details.append(el('summary','Job description'),el('p', job.description));
  card.append(actions,details);
  return card;
}
function trackCard(item) {
  const card = header(item,item.status);
  const select = el('select'); select.setAttribute('aria-label','Application status');
  select.append(...statusList.map(value=>new Option(value,value))); select.value = item.status;
  const note = el('input'); note.value = item.note; note.placeholder='Confirmation or notes'; note.setAttribute('aria-label','Application note');
  const form = el('div','','status-fields');
  form.append(select,note,button('Update',()=>{
    const applied = item.applied || (['Applied','Interview','Rejected','Offer'].includes(select.value) ? new Date().toISOString() : '');
    if(change(item.key,{status:select.value,note:note.value,applied})){render();notice('Application status saved.');}
  }));
  const actions = el('div','','actions');
  if (https(item.url)) {
    const open = button('Check & open portal',()=>verify(item,card,open)); actions.append(open);
  }
  if (item.resume) actions.append(button('Download saved PDF',()=>download(item.resume,pdf(item.lines),'application/pdf')));
  card.append(form,actions);
  if(item.resume) card.append(el('p',item.resume,'meta'));
  return card;
}
function makeResume(job) {
  const p = state.profile;
  if (!p.name.trim() || !p.facts.trim()) { show('profile'); notice('Add your name and verified experience before making a resume.',true); return; }
  const existing = add(job);
  if (!existing) return;
  if (existing.resume) {
    download(existing.resume,pdf(existing.lines),'application/pdf');
    return;
  }
  const description = job.title + ' ' + job.description;
  const skills = terms(p.skills).sort((a,b)=> Number(has(description,b))-Number(has(description,a)));
  const bullets = p.facts.split(/\r?\n/);
  const scoreLine = line => skills.filter(skill=>has(description,skill) && has(line,skill)).length;
  for (let i=0; i<bullets.length;) {
    if (!/^\s*[-•]/.test(bullets[i])) { i++; continue; }
    let end=i+1;
    while (end<bullets.length && /^\s*[-•]/.test(bullets[end])) end++;
    bullets.splice(i,end-i,...bullets.slice(i,end).sort((a,b)=>scoreLine(b)-scoreLine(a)));
    i=end;
  }
  const lines = [p.name,p.headline,[p.email,p.phone].filter(Boolean).join(' | '),'',
    ...(skills.length ? ['SKILLS',skills.join(', '),''] : []),...bullets].slice(0,180);
  const name = ('Resume_'+job.company+'_'+job.title).replace(/[^a-z0-9_]+/gi,'_').slice(0,90)+'.pdf';
  if (change(job.key,{resume:name,lines})) { download(name,pdf(lines),'application/pdf'); render(); }
}
function pdf(lines) {
  const sanitize = line => line.normalize('NFKD').replace(/[–—•]/g,'-').replace(/[^\x20-\x7e]/g,'')
    .replace(/[\\()]/g,'\\$&');
  const pages = [];
  let commands = [], y=748;
  for (const line of lines) {
    for (const part of (line.match(/.{1,88}(?:\s|$)|.{1,88}/g)||[''])) {
      if (y<45) { pages.push(commands.join('\n')); commands=[]; y=748; }
      commands.push(`BT /F 10 Tf 44 ${y} Td (${sanitize(part.trim())}) Tj ET`); y-=14;
    }
  }
  pages.push(commands.join('\n'));
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>','', '<< /Type /Font /BaseFont /Helvetica /Subtype /Type1 >>'];
  const children = [];
  for (const page of pages) {
    const id = objects.length+1;
    children.push(id+' 0 R');
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F 3 0 R >> >> /Contents ${id+1} 0 R >>`,
      `<< /Length ${page.length} >>\nstream\n${page}\nendstream`);
  }
  objects[1] = `<< /Type /Pages /Count ${pages.length} /Kids [${children.join(' ')}] >>`;
  let out = '%PDF-1.4\n';
  const offsets = objects.map((obj,i)=>{ const offset=out.length; out+=`${i+1} 0 obj\n${obj}\nendobj\n`; return offset; });
  const xref = out.length;
  out+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n` + offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('');
  return out+`trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
}
function download(name,text,type) {
  const url = URL.createObjectURL(new Blob([text],{type}));
  const link = el('a'); link.href=url; link.download=name; link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
}
$('export').onclick = () => {
  const rows = [['Company','Job','Location','Status','Saved at','Applied at','Employer URL','Resume','Notes'],
    ...state.tracker.map(x=>[x.company,x.title,x.location,x.status,x.saved,x.applied,x.url,x.resume,x.note])];
  let cell = value => '"' + (/^[\s]*[=+@-]/.test(value) ? "'" : '') + value.replace(/"/g,'""') + '"';
  download('Job_Application_Tracker.csv','\uFEFF' + rows.map(row=>row.map(cell).join(',')).join('\r\n'),'text/csv;charset=utf-8');
};
function show(id) {
  document.querySelectorAll('.pane').forEach(node=>node.hidden=node.id!==id);
  document.querySelectorAll('[data-tab]').forEach(node=>node.dataset.tab===id ? node.setAttribute('aria-current','page') : node.removeAttribute('aria-current'));
}
function fill(profile) {
  for(const key in defaults) {
    const input = $('settings').elements.namedItem(key);
    if (input.type==='checkbox') input.checked=Boolean(profile[key]);
    else input.value=profile[key]??'';
  }
}
document.querySelectorAll('[data-tab]').forEach(node=>node.onclick=()=>show(node.dataset.tab));
$('settings').onsubmit = event => {
  event.preventDefault();
  const draft=Object.fromEntries(new FormData(event.currentTarget));
  for(const key of ['min_lpa','max_lpa','years_experience']) draft[key]=Number(draft[key]);
  draft.include_managers=event.currentTarget.elements.include_managers.checked;
  if (draft.min_lpa>draft.max_lpa) { notice('Minimum salary must be at or below maximum salary.',true); return; }
  if (save({...state,profile:draft})) { selectedBand = -1; render(); notice('Profile saved on this device.'); show('jobs'); }
};
$('import').onchange = async event => {
  try {
    const file = event.target.files[0];
    if (!file) return;
    if(file.size>100000) throw Error('Profile file is too large.');
    const incoming=JSON.parse(await file.text());
    if(!incoming || typeof incoming.facts!=='string') throw Error('Choose a Job Bot profile JSON.');
    const fields={...state.profile};
    for (const key of Object.keys(defaults)) if (typeof incoming[key]===typeof defaults[key]) fields[key]=incoming[key];
    fill(fields);
    notice('Profile imported. Review it and press Save profile.');
  } catch(error) { notice(error.message,true); }
  event.target.value='';
};
async function refresh() {
  $('refresh').disabled = true;
  try {
    const request = await fetch(`jobs.json?t=${Date.now()}`,{cache:'no-store'});
    if(!request.ok) throw Error('The published job feed is unavailable.');
    snapshot = await request.json();
    const when = new Date(snapshot.checked_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'});
    $('feed').textContent = `Daily employer feed · ${when} IST · ${snapshot.sources-snapshot.errors.length}/${snapshot.sources} sources available`;
    if(!isFresh()) notice('Waiting for a fresh daily feed. Your tracker is still available.',true);
    else if(snapshot.errors.length===snapshot.sources) notice('Employer feeds were unavailable on the last refresh.',true);
    else notice('');
  } catch(error) {
    $('feed').textContent='Daily feed unavailable';
    notice(error.message,true);
  } finally { $('refresh').disabled=false; render(); }
}
$('refresh').onclick = refresh;
fill(state.profile);
render();
refresh();
