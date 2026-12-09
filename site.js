const get = (id) => document.getElementById(id);
const characterData = globalThis.etraCharacters;
const tabs = [...document.querySelectorAll('.tabs a')];
const pages = new Map([
  ['world', get('world')],
  ['population-plan', get('population-plan')],
  ['characters', get('catalog')],
]);
const search = get('search');
const group = get('group');
const entries = get('entries');
const detail = get('detail');
let currentPage;
let noticeTimer;

function node(tag, text, className) {
  const result = document.createElement(tag);
  if (text !== undefined) result.textContent = text;
  if (className) result.className = className;
  return result;
}

function lengthLabel(value) {
  return [...value].length.toLocaleString('ko-KR') + '자';
}

function copyFallback(value) {
  const active = document.activeElement;
  const textarea = node('textarea');
  textarea.value = value;
  textarea.readOnly = true;
  textarea.style.cssText = 'position:fixed;inset:0 auto auto 0;opacity:0';
  document.body.append(textarea);
  textarea.select();
  let copied;
  try {
    copied = document.execCommand('copy');
  } finally {
    textarea.remove();
    active?.focus({ preventScroll: true });
  }
  if (!copied) throw new Error('Clipboard unavailable');
}

async function copy(value) {
  let message = '클립보드에 복사했습니다.';
  try {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(value);
      } catch {
        copyFallback(value);
      }
    } else {
      copyFallback(value);
    }
  } catch {
    message = '복사 권한을 확인하거나 화면의 본문을 선택해 주세요.';
  }
  const notice = get('notice');
  clearTimeout(noticeTimer);
  notice.textContent = message;
  notice.hidden = false;
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 3000);
}

function copyButton(text, value) {
  const button = node('button', text, 'button primary');
  button.type = 'button';
  button.addEventListener('click', () => copy(value));
  return button;
}

function getRoute() {
  const [rawPage, rawName] = location.hash.slice(1).split('/');
  const page = pages.has(rawPage) ? rawPage : 'world';
  const legacy = rawPage === 'lore' || rawPage === 'lorebook';
  try {
    return { page, name: rawName ? decodeURIComponent(rawName) : '', legacy };
  } catch {
    return { page, name: '', legacy };
  }
}

function normalize(value) {
  return value.normalize('NFKC').toLocaleLowerCase('ko').replace(/\s+/g, '');
}

function searchRank(item, query) {
  if (!query) return 0;
  const name = normalize(item.name);
  if (name === query) return 0;
  if (name.includes(query)) return 1;
  if (item.keywords.some((key) => normalize(key).includes(query)) || normalize(item.roman || '').includes(query)) return 2;
  const content = [item.short, ...item.sections.map(([, value]) => value)].join('\n');
  return normalize(content).includes(query) ? 3 : -1;
}

function matchingItems() {
  const query = normalize(search.value);
  return characterData
    .filter((item) => !group.value || item.group === group.value)
    .map((item) => ({ item, rank: searchRank(item, query) }))
    .filter(({ rank }) => rank >= 0)
    .sort((first, second) => first.rank - second.rank)
    .map(({ item }) => item);
}

function configureFilters() {
  const groups = [...new Set(characterData.map((item) => item.group))];
  group.replaceChildren(new Option('전체', ''), ...groups.map((value) => new Option(value, value)));
}

function portrait(item, thumbnail = false) {
  if (thumbnail && !item.portrait) return node('span', undefined, 'thumbnail');
  const frame = thumbnail ? null : node('figure', undefined, 'portrait');
  if (!item.portrait) {
    frame.setAttribute('aria-hidden', 'true');
    return frame;
  }
  const picture = node('img', undefined, thumbnail ? 'thumbnail' : undefined);
  picture.src = item.portrait;
  picture.alt = thumbnail ? '' : item.name + ' 프로필 이미지';
  if (thumbnail) {
    picture.loading = 'lazy';
    return picture;
  }
  frame.append(picture);
  return frame;
}

function parseAgePeriods(title, value) {
  if (title !== '외모') return null;
  const lines = value.split('\n');
  const periods = lines.map((line) => /^(아동|청소년|성년|장년|노년) · (.+)$/.exec(line));
  if (!periods.every(Boolean)) return null;
  return periods.map(([, age, description]) => [age + '기', description]);
}

function formatPromptBlock({ title, value, ages }) {
  if (!ages) return title + ': ' + value;
  return title + ':\n\n' + ages.map(([age, description]) => age + '\n' + description).join('\n\n');
}

function renderAges(ages) {
  const list = node('dl', undefined, 'age-appearances');
  for (const [age, description] of ages) {
    const row = node('div');
    row.append(node('dt', age), node('dd', description));
    list.append(row);
  }
  return list;
}

function renderBlock({ title, value, ages }) {
  const section = node('section', undefined, 'prompt-block');
  if (ages) {
    section.append(node('h4', title + ':'), renderAges(ages));
  } else {
    const paragraph = node('p');
    paragraph.append(node('strong', title + ':', 'prompt-label'), document.createTextNode(' ' + value));
    section.append(paragraph);
  }
  return section;
}

function renderOutfits(item) {
  const section = node('section', undefined, 'prompt-block outfits');
  const grid = node('div', undefined, 'outfit-grid');
  for (const [label, src] of item.outfits) {
    const figure = node('figure');
    const link = node('a');
    const picture = node('img');
    link.href = src;
    link.setAttribute('aria-label', `${item.name} ${label} 의상 원본 보기`);
    picture.src = src;
    picture.alt = `${item.name} ${label} 의상`;
    picture.loading = 'lazy';
    picture.width = 1254;
    picture.height = 1254;
    link.append(picture);
    figure.append(link, node('figcaption', label));
    grid.append(figure);
  }
  section.append(node('h4', '의상'), grid);
  return section;
}

function renderDetail(item) {
  const heading = node('h3', item?.name || '일치하는 항목이 없습니다.');
  heading.id = 'detail-title';
  heading.tabIndex = -1;
  detail.replaceChildren(heading);
  if (!item) return;

  const identity = node('header', undefined, 'identity');
  const intro = node('div');
  intro.append(node('span', item.group, 'chip'), heading, node('p', item.short));
  identity.append(portrait(item), intro);

  const keywords = node('ul', undefined, 'keywords');
  keywords.setAttribute('aria-label', '검색 키워드');
  keywords.append(...item.keywords.map((word) => node('li', word, 'chip')));
  const actions = node('div', undefined, 'actions');
  detail.append(identity, keywords, actions);

  const sections = item.sections.map(([title, value]) => ({ title, value, ages: parseAgePeriods(title, value) }));
  const prompt = sections.map(formatPromptBlock).join('\n\n');
  actions.append(copyButton('프로필 프롬프트 복사', prompt), node('span', lengthLabel(prompt), 'measure'));
  if (item.outfits?.length) detail.append(renderOutfits(item));
  detail.append(...sections.map(renderBlock));
  if (item.pixiv && item.wiki) {
    const sources = node('p', undefined, 'detail-source');
    const pixiv = node('a', '픽시브 인물 문서');
    pixiv.href = item.pixiv;
    const wiki = node('a', '나무위키 인물 문서');
    wiki.href = item.wiki;
    sources.append(pixiv, document.createTextNode(' · '), wiki);
    detail.append(sources);
  }
}

function renderCatalog(name, items = matchingItems()) {
  const selected = items.find((item) => item.name === name) || items[0];
  const previousScroll = entries.scrollTop;
  const fragment = document.createDocumentFragment();
  for (const item of items) {
    const outer = node('li');
    const link = node('a');
    link.href = '#characters/' + encodeURIComponent(item.name);
    if (item === selected) link.setAttribute('aria-current', 'true');
    link.append(portrait(item, true));
    const copy = node('span', undefined, 'entry-copy');
    copy.append(node('strong', item.name), node('small', item.short));
    link.append(copy);
    outer.append(link);
    fragment.append(outer);
  }
  entries.replaceChildren(fragment);
  entries.scrollTop = previousScroll;
  get('results').textContent = items.length + '개 항목';
  renderDetail(selected);
}

function renderRoute() {
  const { page, name, legacy } = getRoute();
  const changed = currentPage !== page;
  currentPage = page;
  for (const [id, panel] of pages) panel.hidden = id !== page;
  for (const tab of tabs) {
    if (tab.dataset.page === page) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  if (page !== 'characters') {
    const section = name && get(page + '/' + name);
    if (legacy) history.replaceState(history.state, '', section ? '#world/' + encodeURIComponent(name) : '#world');
    if (section) section.scrollIntoView({ block: 'start' });
    return;
  }
  const target = characterData.find((item) => item.name === name);
  let items = matchingItems();
  if (target && !items.includes(target)) {
    search.value = '';
    group.value = '';
    items = matchingItems();
  }
  if (changed) entries.scrollTop = 0;
  renderCatalog(name, items);
}

function onFilter() {
  entries.scrollTop = 0;
  renderCatalog(getRoute().name);
}

entries.addEventListener('click', (event) => {
  const link = event.target.closest('a');
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (location.hash !== link.hash) history.pushState(null, '', link.hash);
  renderRoute();
  get('detail-title')?.focus({ preventScroll: true });
  if (matchMedia('(max-width: 760px)').matches) detail.scrollIntoView({ block: 'start' });
});

document.querySelector('.skip').addEventListener('click', (event) => {
  event.preventDefault();
  get('main').focus();
});
search.addEventListener('input', onFilter);
group.addEventListener('change', onFilter);
window.addEventListener('hashchange', renderRoute);

function renderPromptTable([headers, ...rows]) {
  const table = node('table', undefined, 'prompt-table');
  const head = table.createTHead().insertRow();
  for (const header of headers) {
    const cell = node('th', header);
    cell.scope = 'col';
    head.append(cell);
  }
  const body = table.createTBody();
  for (const row of rows) {
    body.insertRow().append(...row.map((cell) => node('td', cell)));
  }
  return table;
}

function renderPromptPage(page, sections) {
  const contents = get(page + '-contents');
  const body = get(page + '-body');
  const prompt = sections.map(([title, ...blocks]) => {
    const section = node('section');
    section.id = page + '/' + title;
    section.append(node('h3', title));
    body.append(section);

    const entry = node('li');
    const link = node('a', title);
    link.href = '#' + page + '/' + encodeURIComponent(title);
    entry.append(link);
    contents.append(entry);

    const text = blocks.map((block) => {
      if (typeof block === 'string') {
        section.append(...block.split('\n\n').map((paragraph) => node('p', paragraph)));
        return block;
      }
      if (block.table) {
        section.append(renderPromptTable(block.table));
        const [headers, ...rows] = block.table;
        return [headers, headers.map(() => '---'), ...rows]
          .map((row) => '| ' + row.join(' | ') + ' |').join('\n');
      }
      section.append(node('pre', block.card, 'prompt-card'));
      return block.card;
    }).join('\n\n');
    return title + '\n' + text;
  }).join('\n\n');
  get(page + '-length').textContent = lengthLabel(prompt);
  get('copy-' + page).addEventListener('click', () => copy(prompt));
}

renderPromptPage('world', globalThis.etraWorld);
renderPromptPage('population-plan', globalThis.etraPopulationPlan);
get('character-count').textContent = characterData.length;
configureFilters();
renderRoute();
