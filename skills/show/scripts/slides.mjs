// The slides: a fixed set of kinds, one thought each. Every text has a limit, and the browser checks afterwards that it really fits.
import { createHash } from 'node:crypto'
import { need, esc, array } from '../../report/scripts/util.mjs'
import { image, theme } from './theme.mjs'

const say = (v, where, field, most, or) => {
  if (v === undefined && or !== undefined) return or
  need(typeof v === 'string' && v.trim(), where, `"${field}" must be a text`)
  need([...v].length <= most, where, `"${field}" has ${[...v].length} characters and may have ${most}; one slide holds one thought`)
  return v.trim()
}
const size = (s, steps) => steps.find(([n]) => [...s].length <= n)?.[1] ?? steps.at(-1)[1]
const picture = (p, dir, where) => {
  need(p && typeof p === 'object', where, '"image" is { "file", "alt" }')
  return `<img src="${image(p.file, dir, where)}" alt="${esc(say(p.alt, where, 'alt', 200))}">`
}

const KINDS = {
  title(s, where, { logo }) {
    const title = say(s.title, where, 'title', 60)
    const rows = [s.for, s.by].map((v, i) => v === undefined ? '' : `<p>${esc(say(v, where, i ? 'by' : 'for', 60))}</p>`).join('')
    return ['dark cover', `<p class="date">${esc(say(s.date, where, 'date', 40, ''))}</p><h1 style="--size:${size(title, [[24, 124], [42, 104], [60, 88]])}px">${esc(title)}</h1>${s.sub === undefined ? '' : `<p class="sub">${esc(say(s.sub, where, 'sub', 90))}</p>`}<div class="foot"><div>${rows}</div>${logo}</div>`]
  },
  statement(s, where) {
    const text = say(s.text, where, 'text', 110), lead = say(s.lead, where, 'lead', 70, '')
    let html = esc(text)
    if (s.mark !== undefined) {
      const mark = say(s.mark, where, 'mark', 40)
      need(text.includes(mark), where, `"mark" (${mark}) is not in "text"`)
      const at = text.indexOf(mark)
      html = `${esc(text.slice(0, at))}<em>${esc(mark)}</em>${esc(text.slice(at + mark.length))}`
    }
    return [s.ask === true ? 'dark ask' : 'statement', `${lead ? `<p class="lead">${esc(lead)}</p>` : ''}<h2 style="--size:${size(text, [[36, 108], [64, 88], [110, 72]])}px">${html}</h2>`]
  },
  compare(s, where, { dir }) {
    const side = (v, name) => {
      const at = `${where}, ${name}`
      need(v && typeof v === 'object', at, 'is missing')
      return `<div class="${name}"><h2>${esc(say(v.title, at, 'title', 22))}</h2>${v.image ? `<figure>${picture(v.image, dir, at)}</figure>` : ''}<ul>${array(v.points, at, 'points', 4).map(p => `<li>${esc(say(p, at, 'points', 44))}</li>`).join('')}</ul></div>`
    }
    need(!!s.before?.image === !!s.after?.image, where, 'give both sides an image, or neither')
    return [`compare${s.before?.image ? '' : ' bare'}`, side(s.before, 'before') + side(s.after, 'after')]
  },
  screen(s, where, { dir }) {
    return ['screen', `<figure>${picture(s.image, dir, where)}</figure><p class="caption">${esc(say(s.caption, where, 'caption', 90))}</p>`]
  },
  numbers(s, where) {
    const list = array(s.items, where, 'items', 3).map((n, i) => {
      const at = `${where}, item ${i + 1}`
      need(typeof n?.value === 'string', at, '"value" is a text, written as it must be read ("€ 1,200", "24/7")')
      const value = say(n.value, at, 'value', 8)
      return `<div><b style="--size:${size(value, i ? [[4, 104], [8, 84]] : [[2, 420], [4, 290], [6, 200], [8, 150]])}px">${esc(value)}</b><p>${esc(say(n.caption, at, 'caption', 44))}</p></div>`
    })
    return [`numbers n${list.length}`, list.join(''), s.note === undefined ? '' : `<p class="note">${esc(say(s.note, where, 'note', 110))}</p>`]
  },
  steps(s, where) {
    const list = array(s.items, where, 'items', 5, 2).map((n, i) => {
      const at = `${where}, item ${i + 1}`
      return `<li><span>${String(i + 1).padStart(2, '0')}</span><b>${esc(say(n?.name, at, 'name', 18))}</b><p>${esc(say(n.text, at, 'text', 60))}</p></li>`
    })
    return ['steps', `<h2>${esc(say(s.title, where, 'title', 40))}</h2><ol>${list.join('')}</ol>`]
  },
  close(s, where, { logo }) {
    return ['dark close', `<h2>${esc(say(s.title, where, 'title', 24))}</h2><div class="foot"><div>${s.contact === undefined ? '' : `<p>${esc(say(s.contact, where, 'contact', 60))}</p>`}</div>${logo}</div>`]
  },
}
export const kinds = Object.keys(KINDS)

const STYLE = `*{box-sizing:border-box;margin:0;padding:0}ul,ol{list-style:none}
html{background:#000;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font:28px/1.35 Body,sans-serif;font-variant-numeric:lining-nums;color:var(--ink);overflow:hidden}
h1,h2,b{font-family:Head,serif;font-weight:400;letter-spacing:-.015em;text-wrap:balance}p,li{text-wrap:pretty}
.s{position:fixed;left:50%;top:50%;width:1280px;height:720px;margin:-360px 0 0 -640px;transform:scale(var(--k,1));padding:72px 88px;background:var(--paper);overflow:hidden;visibility:hidden;opacity:0;transition:opacity .18s}
.s.on{visibility:visible;opacity:1}
.nr{position:absolute;right:88px;bottom:30px;font-size:18px;color:var(--quiet)}
.dark{background:var(--dark);color:var(--on)}.dark .nr{color:var(--dim)}
.cover,.close{display:flex;flex-direction:column}.date{color:var(--dim);font-size:24px;min-height:34px}
h1{font-size:var(--size);line-height:1.06;margin-top:auto}.sub{font-size:32px;color:var(--dim);margin-top:26px}
.foot{display:flex;justify-content:space-between;align-items:flex-end;gap:40px;margin-top:auto;border-top:1px solid var(--dline);padding:26px 0 14px;min-height:116px;font-size:26px}.foot p+p{color:var(--dim)}.foot img{max-width:220px;max-height:60px}
.cover .nr{display:none}.cover .foot,.close .foot{margin-bottom:6px}
.statement,.ask{display:flex;flex-direction:column;justify-content:center}.statement .lead,.ask .lead{font:400 44px/1.25 Head,serif;margin-bottom:34px}.statement .lead{color:var(--quiet)}.ask .lead{color:var(--dim)}
.statement h2,.ask h2{font-size:var(--size);line-height:1.1}em{font-style:normal;text-decoration:underline;text-decoration-color:var(--accent);text-decoration-thickness:5px;text-underline-offset:.14em;text-decoration-skip-ink:none}
.ask{border-left:14px solid var(--accent);padding-left:74px}
.compare{display:grid;grid-template-columns:5fr 7fr;column-gap:48px}.bare{grid-template-columns:1fr 1fr;align-content:center}
.compare>div{display:flex;flex-direction:column;min-width:0;min-height:0}.compare h2{font-size:42px;line-height:1.15;border-top:1px solid var(--line);padding-top:16px;margin-bottom:22px}.after h2{border-top:4px solid var(--accent);padding-top:13px}
.before,.before h2{color:var(--quiet)}.compare li{padding:9px 0;font-size:27px;line-height:1.3}.compare li+li{border-top:1px solid var(--line)}.bare li{font-size:32px;padding:14px 0}
figure{display:flex;align-items:flex-start;min-height:0}figure img{display:block;max-width:100%;max-height:100%;object-fit:contain;object-position:left top;border:1px solid var(--line)}.compare figure{height:290px;flex-shrink:0;margin-bottom:20px}.before img{filter:grayscale(1);opacity:.8}
.screen{display:flex;flex-direction:column;padding-top:44px;padding-bottom:72px}.screen figure{height:520px;justify-content:center}.screen figure img{object-position:center}.caption{font:400 34px/1.2 Head,serif;margin-top:22px;max-width:980px}
.full{display:flex;flex-direction:column;justify-content:center}.numbers{display:grid;grid-template-columns:7fr 5fr;column-gap:64px;row-gap:44px;align-content:center;align-items:end}.n1{grid-template-columns:1fr}
.numbers b{display:block;line-height:.95;white-space:nowrap;font-size:var(--size)}.numbers div:first-child b{color:var(--say)}.n3 div:first-child{grid-row:1/3}.numbers div p{border-top:1px solid var(--line);margin-top:22px;padding-top:15px}.numbers div:first-child p{border-top:4px solid var(--accent);padding-top:12px}
.note{position:absolute;left:88px;bottom:28px;max-width:960px;font-size:20px;color:var(--quiet)}
.steps{display:flex;flex-direction:column}.steps h2{font-size:52px;line-height:1.15;margin-bottom:auto}.steps ol{margin-bottom:20px}.steps li{display:grid;grid-template-columns:88px 330px 1fr;align-items:baseline;border-top:1px solid var(--line);padding:17px 0}.steps li:first-child{border-top:4px solid var(--accent)}.steps li span{font:400 32px/1 Head,serif;color:var(--say)}.steps b{font-size:40px;line-height:1.15}
.close h2{font-size:148px;line-height:1.05;margin-top:auto}
@media (prefers-reduced-motion:reduce){.s{transition:none}}
@media screen and (max-width:700px){h1,h2,b,p,li{overflow-wrap:anywhere;hyphens:auto}html{background:var(--paper)}body{overflow:auto;font-size:19px}
.s{position:relative;left:0;top:0;width:auto;height:auto;margin:0;transform:none;visibility:visible;opacity:1;padding:44px 22px 56px;border-bottom:1px solid var(--line)}.nr{right:22px;bottom:16px;font-size:15px}
.cover,.close{min-height:88vh;min-height:88svh}h1{font-size:min(var(--size),13vw)}.sub{font-size:22px}.date,.foot{font-size:18px}.foot{gap:20px;min-height:0}.foot img{max-width:130px;max-height:48px}
.statement,.ask{min-height:62vh}.ask{border-left-width:7px;padding-left:18px}.statement .lead,.ask .lead{font-size:25px;margin-bottom:20px}.statement h2,.ask h2{font-size:min(calc(var(--size) * .5),11.5vw)}em{text-decoration-thickness:3px}
.compare,.numbers{display:block}.compare>div+div{margin-top:44px}.compare h2{font-size:30px}.compare li,.bare li{font-size:19px;padding:9px 0}.compare figure,.screen figure{height:auto}
.screen{padding:30px 0 56px}.screen figure img{border-left:0;border-right:0;width:100%}.caption{font-size:24px;padding:0 22px}
.numbers div+div{margin-top:34px}.numbers b{font-size:min(var(--size),19vw)}.numbers div p{min-height:0;margin-top:12px;padding-top:12px}.note{position:static;font-size:16px;margin-top:30px;padding-right:40px}
.steps h2{font-size:34px;margin-bottom:26px}.steps li{grid-template-columns:44px 1fr;padding:14px 0}.steps li span{font-size:20px}.steps b{font-size:26px}.steps p{grid-column:2}.close h2{font-size:17vw}}
@page{size:1280px 720px;margin:0}
@media print{html,body{background:none;overflow:visible}.s{position:relative;left:0;top:0;margin:0;transform:none;visibility:visible;opacity:1;break-after:page;break-inside:avoid}.s:last-of-type{break-after:auto}}`

const SCRIPT = `const s=[...document.querySelectorAll('.s')],phone=matchMedia('(max-width:700px)');let i=0,x0=null,swiped=false;
const go=n=>{i=Math.max(0,Math.min(s.length-1,n));s.forEach((e,k)=>e.classList.toggle('on',k===i));try{history.replaceState(null,'','#'+(i+1))}catch{}};
const fit=()=>document.documentElement.style.setProperty('--k',Math.min(innerWidth/1280,innerHeight/720));
const here=()=>go((parseInt(location.hash.slice(1))||1)-1);
addEventListener('resize',fit);addEventListener('hashchange',here);
addEventListener('keydown',e=>{if(e.ctrlKey||e.metaKey||e.altKey||phone.matches)return;
if(e.key==='f'||e.key==='F'){if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen?.();return}
const to={ArrowRight:i+1,ArrowDown:i+1,PageDown:i+1,' ':e.shiftKey?i-1:i+1,ArrowLeft:i-1,ArrowUp:i-1,PageUp:i-1,Home:0,End:s.length-1}[e.key];if(to===undefined)return;e.preventDefault();go(to)});
addEventListener('touchstart',e=>{x0=e.touches.length===1?e.touches[0].clientX:null;swiped=false},{passive:true});
addEventListener('touchend',e=>{if(x0===null||phone.matches)return;const d=e.changedTouches[0].clientX-x0;if(Math.abs(d)<50)return;swiped=true;go(i+(d<0?1:-1))});
addEventListener('click',e=>{if(swiped){swiped=false;return}if(phone.matches||String(getSelection()))return;go(i+(e.clientX<innerWidth/4?-1:1))});
fit();here();`
// Says which slide has something that is cut off, over the edge or over its slide number.
const PROBE = `addEventListener('load',()=>document.fonts.ready.then(()=>{const bad=[];
for(const i of document.images)if(!i.naturalWidth){const s=i.closest('.s');bad.push([[...document.querySelectorAll('.s')].indexOf(s)+1,'IMAGE'])}
if([...document.fonts].some(f=>f.status==='error'))bad.push([0,'FONT']);
document.querySelectorAll('.s').forEach((s,n)=>{const f=s.getBoundingClientRect(),k=f.width/1280;
for(const e of s.querySelectorAll('h1,h2,p,li,b,span,img,figure')){const r=e.getBoundingClientRect();if(e.closest('.nr')||!r.width)continue;
const low=s.classList.contains('cover')||e.matches('.note')?6:s.matches('.screen')?24:40;
if(r.right>f.right-40*k||r.left<f.left+40*k-1||r.top<f.top+20*k||r.bottom>f.bottom-low*k||e.scrollWidth>e.clientWidth+2&&e.clientWidth){bad.push([n+1,(e.textContent||e.alt||'').slice(0,40)]);break}}
const kids=[...s.querySelectorAll('.foot,h1,h2,.date,.sub,.lead,ul,ol,figure,.caption,.note,.numbers>div,.note')].map(e=>e.getBoundingClientRect());
for(let a=0;a<kids.length;a++)for(let b=a+1;b<kids.length;b++){const p=kids[a],q=kids[b];if(p.width&&q.width&&Math.min(p.right,q.right)-Math.max(p.left,q.left)>2&&Math.min(p.bottom,q.bottom)-Math.max(p.top,q.top)>3*k)bad.push([n+1,'two parts overlap'])}});
document.title='[['+encodeURIComponent(JSON.stringify(bad))+']]'}))`
const hash = s => `'sha256-${createHash('sha256').update(s).digest('base64')}'`

export const deck = (input, dir) => {
  need(input && typeof input === 'object' && !Array.isArray(input), 'show', 'the input is one JSON object')
  need(/^[a-z]{2,3}(-[A-Za-z0-9]+)*$/.test(input.lang ?? ''), 'show', '"lang" is a language code such as en or nl')
  const slides = array(input.slides, 'show', 'slides', 12, 2), look = theme(input.theme, dir)
  // On the dark slides: the logo made for dark, else none. A dark logo on black would be a smudge.
  const mark = look.logoDark ? `<img src="${look.logoDark}" alt="">` : ''
  const html = slides.map((s, i) => {
    const where = `slide ${i + 1}`
    need(Object.hasOwn(KINDS, s?.kind ?? ''), where, `"kind" is one of ${kinds.join(', ')}`)
    const [cls, body, note = ''] = KINDS[s.kind](s, where, { dir, logo: mark })
    return `<section class="s ${note ? 'noted ' : ''}${cls.split(' ')[0] === 'numbers' ? 'full' : cls}">${cls.startsWith('numbers') ? `<div class="${cls}">${body}</div>${note}` : body}<span class="nr">${i + 1}</span></section>`
  }).join('\n')
  const title = say(input.title ?? slides[0].title ?? slides[0].text ?? 'Slides', 'show', 'title', 110)
  const notes = [...look.notes, ...(look.logo && !look.logoDark ? ['the logo is not used: the first and last slide are dark, give "logoDark"'] : [])]
  const render = ({ probe = false } = {}) => {
    const run = probe ? [SCRIPT, PROBE] : [SCRIPT]
    return `<!doctype html>
<html lang="${esc(input.lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; script-src ${run.map(hash).join(' ')}"><title>${esc(title)}</title>
<style>${look.css}
${STYLE}</style></head><body>
${html}
${run.map(s => `<script>${s}</script>`).join('')}</body></html>`
  }
  return { render, count: slides.length, notes }
}
