// Public sign-in page (no session): skill landing-page-design, layout C (minimal conversion page).
// One audience (Freitty CS team), one action (sign in with Microsoft). Shows counts only: no document text, prices or addresses.
import { STATS } from './_stats.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const plural = (n, one, few, many) => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many; };

const MS = '<span class="ms" aria-hidden="true"><i style="background:#f25022"></i><i style="background:#7fba00"></i><i style="background:#00a4ef"></i><i style="background:#ffb900"></i></span>';

const BENEFITS = [
  ['magnifying-glass', 'Відповідь за хвилину', 'Пошук по всіх документах і навігатор «Що робити, коли…» ведуть одразу до пункту правила, а не до файлу на сорок сторінок.'],
  ['map-trifold', 'Склади і ціни поруч', 'Карта складів з маршрутом від клієнта, калькулятор і матриця цін з Freitty Hub. Мінімальний чек і безкоштовні дні зберігання враховано.'],
  ['check-circle', 'Ознайомлення без паперу', 'Кнопка «Ознайомлений(а)» під документом. Журнал ознайомлень вікі веде сама, а керівник бачить, хто що прочитав.'],
  ['clock-counter-clockwise', 'Завжди чинна версія', 'Нова версія документа приходить з позначкою, що змінилось. Попередні лишаються в архіві з повним текстом.'],
];
const STEPS = [
  ['Увійдіть', 'Робочим акаунтом Microsoft 365. Окремий пароль для вікі не потрібен.'],
  ['Оберіть посаду', 'Вікі покаже документи, з якими вам треба ознайомитись, і строки.'],
  ['Працюйте', 'Шукайте правила, рахуйте ціни, будуйте маршрути. Відмічайте прочитане однією кнопкою.'],
];
const FAQ = [
  ['Хто може увійти?', 'Працівники Freitty, яким адміністратор Microsoft 365 надав доступ до застосунку Freitty CS Wiki.'],
  ['Вхід не пускає. Що робити?', 'Напишіть керівнику CS. Він попросить адміністратора Microsoft 365 додати вас до застосунку, після цього вхід запрацює.'],
  ['Чи бачить вікі мій пароль?', 'Ні. Пароль ви вводите на сторінці Microsoft. Вікі отримує лише ваше ім\'я, робочу пошту і підтвердження входу.'],
  ['Скільки діє вхід?', '12 годин. Потім вікі попросить увійти знову, зазвичай одним кліком.'],
  ['Хто бачить мої ознайомлення?', 'Ви і керівники CS. Поставити, змінити чи видалити відмітку за вас не може ніхто, навіть адміністратор.'],
  ['Звідки ціни і дані складів?', 'Ціни з Freitty Hub, адреси й години з довідника локацій у ClickUp. Якщо цифра розходиться, правильна та, що в Hub.'],
  ['Чи працює з телефона?', 'Так. Вікі відкривається в браузері на комп\'ютері і телефоні, нічого встановлювати не треба.'],
];

export function landing(res, { status = 200, title = '', note = '', tone = '', ret = '/' } = {}) {
  const href = '/api/auth/login' + (ret && ret !== '/' ? '?r=' + encodeURIComponent(ret) : '');
  const s = STATS || {};
  const proof = [
    s.documents && `${s.documents} ${plural(s.documents, 'документ', 'документи', 'документів')} у реєстрі`,
    s.warehouses && `${s.warehouses} ${plural(s.warehouses, 'склад', 'склади', 'складів')} на карті`,
    s.hubPrices && `ціни ${s.hubPrices} ${plural(s.hubPrices, 'складу', 'складів', 'складів')} з Freitty Hub`,
  ].filter(Boolean);
  const status_ = title ? `<div class="status ${tone === 'ok' ? 'ok' : ''}" role="status"><i class="ph ph-${tone === 'ok' ? 'check-circle' : 'warning-circle'}" aria-hidden="true"></i><div><b class="title-4">${esc(title)}</b>${note ? `<span class="caption-2">${note}</span>` : ''}</div></div>` : '';
  const cta = (id) => `<a class="btn btn-pri button-md" data-login id="${id}" href="${esc(href)}">${MS}Увійти через Microsoft</a>`;

  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.end(`<!doctype html><html lang="uk"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow">
<title>Freitty CS Wiki · Вхід</title>
<meta name="description" content="База знань Customer Support Freitty. Вхід робочим акаунтом Microsoft 365.">
<meta property="og:title" content="Freitty CS Wiki"><meta property="og:description" content="База знань Customer Support Freitty. Вхід лише для працівників компанії.">
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 32 32%22%3E%3Crect width=%2232%22 height=%2232%22 rx=%228%22 fill=%22%231d55a6%22/%3E%3Ctext x=%2216%22 y=%2221%22 font-family=%22monospace%22 font-size=%2213%22 font-weight=%22600%22 fill=%22white%22 text-anchor=%22middle%22%3ECS%3C/text%3E%3C/svg%3E">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Geist+Mono:wght@500&display=swap">
<link rel="stylesheet" href="https://unpkg.com/@phosphor-icons/web@2.1.1/src/regular/style.css">
<style>
:root{--bg:#ffffff;--surface:#f6f6f7;--surface-2:#efeff1;--fg:#0b0b0c;--muted:#5e6169;--line:#e3e3e7;--accent:#1d55a6;--accent-fg:#ffffff;
  --warn:#a35f00;--warn-soft:#fbefdc;--ok:#1f7a4d;--ok-soft:#e3f3ea;--hero-from:#000000;--hero-to:#666666;--glass:rgba(255,255,255,.72);
  --ease:cubic-bezier(.22,1,.36,1);--font:"Geist",system-ui,-apple-system,"Segoe UI",sans-serif;--mono:"Geist Mono",ui-monospace,Consolas,monospace}
@media (prefers-color-scheme:dark){:root{--bg:#000000;--surface:#181818;--surface-2:#1f1f1f;--fg:#f2f2f2;--muted:#a3a3a3;--line:#313131;--accent:#7aa7f0;--accent-fg:#000000;
  --warn:#f0a94a;--warn-soft:#272727;--ok:#5cc58f;--ok-soft:#1f1f1f;--hero-from:#ffffff;--hero-to:#9b9b9b;--glass:rgba(24,24,24,.72);color-scheme:dark}}
*{box-sizing:border-box}
html{scroll-behavior:smooth;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}
html,body{margin:0;background:var(--bg);color:var(--fg);font-family:var(--font);font-size:16px;line-height:24px}
a{color:inherit;text-decoration:none}
h1,h2,h3{margin:0;text-wrap:balance;letter-spacing:-.02em} p{margin:0;text-wrap:pretty}
:focus-visible{outline:2px solid var(--accent);outline-offset:4px;border-radius:8px}
/* text styles */
.heading-1{font-size:60px;line-height:60px;font-weight:600}.heading-2{font-size:48px;line-height:48px;font-weight:600}.heading-3{font-size:36px;line-height:40px;font-weight:600}
.heading-4{font-size:30px;line-height:36px;font-weight:600}.heading-6{font-size:20px;line-height:28px;font-weight:600}.title-2{font-size:18px;line-height:28px;font-weight:500}
.title-3{font-size:16px;line-height:24px;font-weight:500}.title-4{font-size:14px;line-height:20px;font-weight:500}.body-3{font-size:16px;line-height:24px;font-weight:400}
.body-6{font-size:14px;line-height:20px;font-weight:400}.button-md{font-size:16px;line-height:24px;font-weight:600}.button-sm{font-size:14px;line-height:20px;font-weight:600}
.caption-2{font-size:14px;line-height:20px;font-weight:400}.caption-3{font-size:12px;line-height:16px;font-weight:600}.caption-5{font-size:12px;line-height:16px;font-weight:400}
.muted{color:var(--muted)}
.skip{position:fixed;left:16px;top:16px;z-index:60;transform:translateY(-200%);background:var(--fg);color:var(--bg);padding:8px 12px;border-radius:8px}
.skip:focus-visible{transform:none}
.container{width:100%;max-width:1080px;margin:0 auto;padding:0 24px}
/* nav: compact, floating, translucent */
.nav{position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:40;display:flex;align-items:center;gap:8px;padding:8px;border:1px solid var(--line);border-radius:16px;
  background:var(--glass);backdrop-filter:blur(16px) saturate(1.4);-webkit-backdrop-filter:blur(16px) saturate(1.4);width:max-content;max-width:calc(100vw - 32px)}
.brand{display:flex;align-items:center;gap:8px;padding:0 8px 0 0}
.mk{width:32px;height:32px;border-radius:8px;background:var(--accent);color:var(--accent-fg);display:grid;place-items:center;font-family:var(--mono);font-size:12px;line-height:16px;font-weight:500}
.links{display:flex;gap:4px}
.links a{padding:8px 12px;border-radius:8px;color:var(--muted);transition:color .3s var(--ease),background-color .3s var(--ease)}
.links a:hover{color:var(--fg);background:var(--surface)}
.toggle{display:none;width:40px;height:40px;border:0;border-radius:8px;background:transparent;color:var(--fg);cursor:pointer;place-items:center}
.burger{position:relative;width:18px;height:14px}
.burger i{position:absolute;left:0;right:0;height:2px;border-radius:2px;background:currentColor;transition:transform .5s var(--ease),opacity .3s var(--ease)}
.burger i:nth-child(1){top:0}.burger i:nth-child(2){top:6px}.burger i:nth-child(3){top:12px}
.open .burger i:nth-child(1){transform:translateY(6px) rotate(45deg)}.open .burger i:nth-child(2){opacity:0}.open .burger i:nth-child(3){transform:translateY(-6px) rotate(-45deg)}
.panel{position:fixed;inset:0;z-index:35;background:color-mix(in srgb,var(--bg) 92%,transparent);backdrop-filter:blur(24px);-webkit-backdrop-filter:blur(24px);
  display:flex;flex-direction:column;gap:8px;padding:96px 24px 40px;opacity:0;pointer-events:none;transition:opacity .5s var(--ease)}
.panel.on{opacity:1;pointer-events:auto}
.panel a{font-size:30px;line-height:36px;font-weight:600;padding:8px 0;opacity:0;transform:translateY(24px)}
.panel.on a{opacity:1;transform:none;transition:opacity .5s var(--ease),transform .5s var(--ease)}
.panel.on a:nth-child(2){transition-delay:60ms}.panel.on a:nth-child(3){transition-delay:120ms}.panel.on a:nth-child(4){transition-delay:180ms}
/* buttons */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:12px;padding:8px 12px;border-radius:8px;border:1px solid transparent;cursor:pointer;white-space:nowrap;
  transition:background-color .3s var(--ease),transform .3s var(--ease),box-shadow .3s var(--ease)}
.btn:active{transform:scale(.98)}
.btn-pri{background:var(--fg);color:var(--bg);padding:12px 24px;border-radius:12px}
.btn-pri:hover{background:color-mix(in srgb,var(--fg) 86%,var(--bg));transform:translateY(-1px)}
.btn-sm{background:var(--fg);color:var(--bg)}
.btn-sm:hover{background:color-mix(in srgb,var(--fg) 86%,var(--bg))}
.ms{display:grid;grid-template-columns:8px 8px;gap:2px}.ms i{width:8px;height:8px;display:block}
/* hero */
.hero{padding:160px 0 96px;text-align:center;display:flex;flex-direction:column;align-items:center;gap:24px}
.eyebrow{display:inline-flex;align-items:center;gap:8px;padding:4px 12px;border:1px solid var(--line);border-radius:9999px;color:var(--muted)}
.hero h1{max-width:680px;background:linear-gradient(90deg,var(--hero-from),var(--hero-to));-webkit-background-clip:text;background-clip:text;color:transparent;padding-bottom:4px}
.hero .sub{max-width:680px;color:var(--muted)}
.proof{display:flex;flex-wrap:wrap;justify-content:center;gap:8px 24px;color:var(--muted)}
.proof span{display:inline-flex;align-items:center;gap:8px}
.proof b{font-family:var(--mono);font-weight:500;color:var(--fg)}
.status{display:flex;gap:12px;align-items:flex-start;text-align:left;max-width:520px;padding:12px 16px;border-radius:12px;background:var(--warn-soft);color:var(--warn);border:1px solid color-mix(in srgb,var(--warn) 30%,transparent)}
.status.ok{background:var(--ok-soft);color:var(--ok);border-color:color-mix(in srgb,var(--ok) 30%,transparent)}
.status .ph{font-size:20px;margin-top:2px} .status b{display:block} .status span{display:block;color:var(--fg)}
/* hero visual: the wiki's own building blocks, no data */
.visual{margin:24px auto 0;width:100%;max-width:880px;border:1px solid var(--line);border-radius:24px;background:var(--surface);padding:16px;display:grid;grid-template-columns:200px 1fr;gap:16px;text-align:left}
.v-side{display:flex;flex-direction:column;gap:4px}
.v-side div{display:flex;align-items:center;gap:8px;padding:8px;border-radius:8px;color:var(--muted)}
.v-side div.on{background:var(--bg);color:var(--fg)}
.v-main{background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:24px;display:flex;flex-direction:column;gap:16px}
.v-line{height:12px;border-radius:6px;background:var(--surface-2)}
.v-cards{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
.v-card{border:1px solid var(--line);border-radius:8px;padding:12px;display:flex;flex-direction:column;gap:8px}
.v-card .ph{font-size:20px;color:var(--accent)}
.v-btn{align-self:flex-start;display:inline-flex;gap:8px;align-items:center;padding:8px 12px;border-radius:8px;background:var(--fg);color:var(--bg)}
/* sections */
section{padding:96px 0}
.sec-head{max-width:680px;margin:0 0 48px;display:flex;flex-direction:column;gap:12px}
.tagline{padding:160px 0}
.tagline p{max-width:680px}
.tagline .w{color:color-mix(in srgb,var(--fg) 28%,transparent);transition:color .6s var(--ease)}
.tagline .w.on{color:var(--fg)}
.grid4{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.feat{border:1px solid var(--line);border-radius:16px;padding:24px;display:flex;flex-direction:column;gap:12px;background:var(--surface)}
.feat .ic{width:40px;height:40px;border-radius:8px;display:grid;place-items:center;background:var(--bg);border:1px solid var(--line);font-size:20px}
.steps{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;counter-reset:s}
.step{border:1px solid var(--line);border-radius:16px;padding:24px;display:flex;flex-direction:column;gap:8px}
.step::before{counter-increment:s;content:"0" counter(s);font-family:var(--mono);font-size:14px;line-height:20px;color:var(--muted)}
.faq{display:flex;flex-direction:column;gap:8px;max-width:800px}
.faq details{border:1px solid var(--line);border-radius:12px;background:var(--surface)}
.faq summary{list-style:none;cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:16px;padding:16px 24px}
.faq summary::-webkit-details-marker{display:none}
.faq summary .ph{font-size:20px;color:var(--muted);transition:transform .5s var(--ease)}
.faq details[open] summary .ph{transform:rotate(45deg)}
.faq details p{padding:0 24px 16px;color:var(--muted)}
.final{border:1px solid var(--line);border-radius:24px;background:var(--surface);padding:64px 24px;display:flex;flex-direction:column;align-items:center;gap:24px;text-align:center}
.final h2{max-width:680px}
footer{padding:40px 0 64px;color:var(--muted)}
footer .container{display:flex;flex-wrap:wrap;gap:16px 24px;justify-content:space-between}
footer nav{display:flex;flex-wrap:wrap;gap:16px}
footer a:hover{color:var(--fg)}
/* scroll reveal */
.rv{opacity:0;transform:translateY(32px)}
.rv.in{opacity:1;transform:none;transition:opacity .7s var(--ease),transform .7s var(--ease)}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}.rv{transform:none}.rv.in{transition:opacity .3s linear}.tagline .w{transition:none}
  .panel a,.panel.on a{transform:none}.btn,.btn:hover,.btn:active{transform:none}}
@media (max-width:860px){
  .heading-1{font-size:36px;line-height:40px}.heading-2{font-size:30px;line-height:36px}.heading-3{font-size:30px;line-height:36px}
  .links,.nav .btn-sm{display:none}.toggle{display:grid}
  .nav{left:16px;right:16px;transform:none;width:auto;justify-content:space-between}
  .hero{padding:128px 0 64px}.visual{grid-template-columns:1fr}.v-side{display:none}.v-cards{grid-template-columns:1fr}
  .grid4,.steps{grid-template-columns:1fr} section{padding:64px 0}.tagline{padding:96px 0}
  .container{padding:0 16px}.btn-pri{width:100%}
}
</style></head><body>
<a class="skip button-sm" href="#main">Перейти до змісту</a>
<header class="nav" id="nav">
  <a class="brand title-4" href="#top" aria-label="Freitty CS Wiki, на початок"><span class="mk">CS</span>Freitty CS Wiki</a>
  <nav class="links body-6" aria-label="Розділи"><a href="#features">Можливості</a><a href="#access">Доступ</a><a href="#faq">Питання</a></nav>
  <a class="btn btn-sm button-sm" data-login href="${esc(href)}">Увійти</a>
  <button class="toggle" id="toggle" type="button" aria-label="Меню" aria-expanded="false" aria-controls="panel"><span class="burger" aria-hidden="true"><i></i><i></i><i></i></span></button>
</header>
<div class="panel" id="panel" aria-hidden="true"><a href="#features">Можливості</a><a href="#access">Доступ</a><a href="#faq">Питання</a><a data-login href="${esc(href)}">Увійти</a></div>
<main id="main" tabindex="-1">
  <div class="container hero" id="top">
    ${status_}
    <span class="eyebrow caption-3"><i class="ph ph-headset" aria-hidden="true"></i>Customer Support Freitty</span>
    <h1 class="heading-1">Усе для зміни<br>в одному місці</h1>
    <p class="sub body-3">Політики, процедури і посібник КС, карта складів з цінами з Freitty Hub і журнал ознайомлень. Вхід робочим акаунтом Microsoft&nbsp;365.</p>
    ${cta('ctaTop')}
    ${proof.length ? `<div class="proof caption-2">${proof.map((p) => `<span><i class="ph ph-check" aria-hidden="true"></i>${esc(p).replace(/^(\d+)/, '<b>$1</b>').replace(/ціни (\d+)/, 'ціни <b>$1</b>')}</span>`).join('')}</div>` : ''}
    <div class="visual rv" aria-hidden="true">
      <div class="v-side body-6"><div class="on"><i class="ph ph-house"></i>Що робити, коли…</div><div><i class="ph ph-map-trifold"></i>Карта складів</div><div><i class="ph ph-calculator"></i>Калькулятор цін</div><div><i class="ph ph-shield"></i>Політики</div><div><i class="ph ph-list-checks"></i>Процедури</div><div><i class="ph ph-headset"></i>Посібник КС</div></div>
      <div class="v-main"><div class="v-line" style="width:40%"></div><div class="v-line" style="width:72%;height:24px"></div>
        <div class="v-cards"><div class="v-card"><i class="ph ph-phone-call"></i><div class="v-line"></div><div class="v-line" style="width:60%"></div></div><div class="v-card"><i class="ph ph-warning-circle"></i><div class="v-line"></div><div class="v-line" style="width:60%"></div></div><div class="v-card"><i class="ph ph-truck"></i><div class="v-line"></div><div class="v-line" style="width:60%"></div></div></div>
        <span class="v-btn caption-3"><i class="ph ph-check-circle"></i>Ознайомлений(а)</span></div>
    </div>
  </div>

  <section class="tagline" aria-label="Головне">
    <div class="container"><p class="heading-2" id="tagline">Одна база правил<br>для всієї зміни.<br>Знайшов пункт,<br>відповів клієнту.</p></div>
  </section>

  <section id="features">
    <div class="container">
      <div class="sec-head rv"><span class="caption-3 muted">Можливості</span><h2 class="heading-3">Менше пошуку, більше розмов з клієнтами</h2></div>
      <div class="grid4">${BENEFITS.map(([icon, t, d]) => `<article class="feat rv"><span class="ic"><i class="ph ph-${icon}" aria-hidden="true"></i></span><h3 class="heading-6">${esc(t)}</h3><p class="body-6 muted">${esc(d)}</p></article>`).join('')}</div>
    </div>
  </section>

  <section id="access">
    <div class="container">
      <div class="sec-head rv"><span class="caption-3 muted">Доступ</span><h2 class="heading-3">Три кроки до першої відповіді</h2></div>
      <div class="steps">${STEPS.map(([t, d]) => `<article class="step rv"><h3 class="heading-6">${esc(t)}</h3><p class="body-6 muted">${esc(d)}</p></article>`).join('')}</div>
    </div>
  </section>

  <section id="faq">
    <div class="container">
      <div class="sec-head rv"><span class="caption-3 muted">Питання</span><h2 class="heading-3">Коротко про вхід і дані</h2></div>
      <div class="faq">${FAQ.map(([q, a]) => `<details class="rv"><summary class="title-3">${esc(q)}<i class="ph ph-plus" aria-hidden="true"></i></summary><p class="body-6">${esc(a)}</p></details>`).join('')}</div>
    </div>
  </section>

  <section>
    <div class="container"><div class="final rv">
      <h2 class="heading-3">Відкрийте базу знань<br>і почніть зміну з правил</h2>
      <p class="body-3 muted">Лише для працівників Freitty. Нічого встановлювати не треба: вікі працює в браузері на комп'ютері і телефоні.</p>
      ${cta('ctaBottom')}
    </div></div>
  </section>
</main>
<footer><div class="container caption-2">
  <span>© Freitty · Customer Support</span>
  <nav aria-label="Документи"><a data-login href="${esc(href)}" data-to="/#doc-POL-02">Політика персональних даних</a><a data-login href="${esc(href)}" data-to="/#doc-POL-04">Політика доступів і безпеки</a><a data-login href="${esc(href)}" data-to="/#doc-POL-21">Політика ролей</a></nav>
</div></footer>
<script>
(() => {
  // keep the page the person was going to: /#doc-… survives the Microsoft sign-in
  const base = ${JSON.stringify(href)};
  const withReturn = (to) => to && to !== '/' ? '/api/auth/login?r=' + encodeURIComponent(to) : base;
  document.querySelectorAll('[data-login]').forEach((a) => { const to = a.dataset.to || (location.hash.length > 1 ? '/' + location.hash : ''); if (to) a.href = withReturn(to); });
  // mobile menu
  const t = document.getElementById('toggle'), p = document.getElementById('panel'), nav = document.getElementById('nav');
  const set = (on) => { p.classList.toggle('on', on); nav.classList.toggle('open', on); t.setAttribute('aria-expanded', String(on)); p.setAttribute('aria-hidden', String(!on)); document.body.style.overflow = on ? 'hidden' : ''; };
  t.addEventListener('click', () => set(!p.classList.contains('on')));
  p.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => set(false)));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!('IntersectionObserver' in window)) { document.querySelectorAll('.rv').forEach((e) => e.classList.add('in')); return; }
  // sections rise into place once
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -10% 0px' });
  document.querySelectorAll('.rv').forEach((e) => io.observe(e));
  // tagline: each word lights up as it crosses the line 60% down the screen
  const tag = document.getElementById('tagline');
  tag.innerHTML = tag.innerHTML.split(/(<br>)/).map((part) => part === '<br>' ? part : part.split(/(\\s+)/).map((w) => /^\\s+$/.test(w) || !w ? w : '<span class="w">' + w + '</span>').join('')).join('');
  const words = tag.querySelectorAll('.w');
  if (reduce) { words.forEach((w) => w.classList.add('on')); return; }
  // words of one line cross the trigger together, so they light up one after another in reading order (70ms apart)
  const wo = new IntersectionObserver((es) => es.filter((e) => e.isIntersecting || e.boundingClientRect.top < 0)
    .sort((a, b) => [...words].indexOf(a.target) - [...words].indexOf(b.target))
    .forEach((e, i) => { wo.unobserve(e.target); setTimeout(() => e.target.classList.add('on'), i * 70); }), { rootMargin: '0px 0px -40% 0px' });
  words.forEach((w) => wo.observe(w));
})();
</script>
</body></html>`);
}
