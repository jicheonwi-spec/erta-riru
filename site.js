const get = (id) => document.getElementById(id);
const characterData = globalThis.etraCharacters;
const world = globalThis.etraWorld;
const loreData = globalThis.etraLore.map((item) => ({ ...item, body: world[item.section][1] }));
const tabs = [...document.querySelectorAll('.tabs a')];
const labels = { world: '세계관', characters: '캐릭터', lore: '세부 설정 로어북' };
const catalogs = { characters: characterData, lore: loreData };
const filters = { characters: { query: '', group: '' }, lore: { query: '', group: '' } };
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

function copyButton(text, value, primary = false) {
  const button = node('button', text, primary ? 'button primary' : 'button');
  button.type = 'button';
  button.addEventListener('click', () => copy(value));
  return button;
}

function getRoute() {
  const [rawPage, rawName] = location.hash.slice(1).split('/');
  const page = rawPage === 'lorebook' ? 'lore' : Object.hasOwn(labels, rawPage) ? rawPage : 'world';
  try {
    return { page, name: rawName ? decodeURIComponent(rawName) : '' };
  } catch {
    return { page, name: '' };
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
  const content = [item.short, item.body || item.sections.map(([, value]) => value).join('\n')].join('\n');
  return normalize(content).includes(query) ? 3 : -1;
}

function matchingItems(page) {
  const state = filters[page];
  const query = normalize(state.query);
  return catalogs[page]
    .filter((item) => !state.group || item.group === state.group)
    .map((item) => ({ item, rank: searchRank(item, query) }))
    .filter(({ rank }) => rank >= 0)
    .sort((first, second) => first.rank - second.rank)
    .map(({ item }) => item);
}

function configureFilters(page) {
  const state = filters[page];
  const groups = [...new Set(catalogs[page].map((item) => item.group))];
  group.replaceChildren(new Option('전체', ''), ...groups.map((value) => new Option(value, value)));
  search.value = state.query;
  group.value = state.group;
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

function renderAges(value) {
  const list = node('dl', undefined, 'age-appearances');
  for (const line of value.split('\n')) {
    const [age, description] = line.split(' · ', 2);
    const row = node('div');
    row.append(node('dt', age), node('dd', description));
    list.append(row);
  }
  return list;
}

function renderBlock(title, value, ageList = false) {
  const section = node('section', undefined, 'prompt-block');
  section.append(node('h4', title), ageList ? renderAges(value) : node('p', value));
  return section;
}

function renderDetail(item, page) {
  const heading = node('h3', item?.name || '일치하는 항목이 없습니다.');
  heading.id = 'detail-title';
  heading.tabIndex = -1;
  detail.replaceChildren(heading);
  if (!item) return;

  const isCharacter = page === 'characters';
  const identity = node('header', undefined, 'identity');
  const intro = node('div');
  intro.append(node('span', item.group, 'chip'), heading, node('p', item.short));
  if (isCharacter) identity.append(portrait(item));
  identity.append(intro);

  const keywords = node('ul', undefined, 'keywords');
  keywords.setAttribute('aria-label', '검색 키워드');
  keywords.append(...item.keywords.map((word) => node('li', word, 'chip')));
  const actions = node('div', undefined, 'actions');
  detail.append(identity, keywords, actions);

  if (isCharacter) {
    const prompt = [item.name, ...item.sections.map((field) => field.join('\n'))].join('\n\n');
    actions.append(copyButton('프로필 프롬프트 복사', prompt, true), node('span', lengthLabel(prompt), 'measure'));
    detail.append(...item.sections.map(([title, value]) => renderBlock(title, value, title === '외모')));
    if (item.pixiv && item.wiki) {
      const sources = node('p', undefined, 'detail-source');
      const pixiv = node('a', '픽시브 인물 문서');
      pixiv.href = item.pixiv;
      const wiki = node('a', '첨부 프로필 이미지 출처');
      wiki.href = item.wiki;
      sources.append(pixiv, document.createTextNode(' · '), wiki);
      detail.append(sources);
    }
    return;
  }

  actions.append(
    copyButton('항목 전체 복사', [item.name, item.keywords.join(', '), item.body].join('\n\n'), true),
    copyButton('본문 복사', item.body),
    node('span', lengthLabel(item.body), 'measure')
  );
  detail.append(renderBlock('상세 설정', item.body));
}

function renderCatalog(page, name) {
  const items = matchingItems(page);
  const selected = items.find((item) => item.name === name) || items[0];
  const previousScroll = entries.scrollTop;
  const fragment = document.createDocumentFragment();
  for (const item of items) {
    const outer = node('li');
    const link = node('a');
    link.href = '#' + page + '/' + encodeURIComponent(item.name);
    if (item === selected) link.setAttribute('aria-current', 'true');
    if (page === 'characters') link.append(portrait(item, true));
    const copy = node('span', undefined, 'entry-copy');
    copy.append(node('strong', item.name), node('small', item.short));
    link.append(copy);
    outer.append(link);
    fragment.append(outer);
  }
  entries.replaceChildren(fragment);
  entries.scrollTop = previousScroll;
  get('results').textContent = items.length + '개 항목';
  renderDetail(selected, page);
}

function renderRoute() {
  const { page, name } = getRoute();
  const changed = currentPage !== page;
  currentPage = page;
  get('world').hidden = page !== 'world';
  get('catalog').hidden = page === 'world';
  for (const tab of tabs) {
    if (tab.dataset.page === page) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  if (page === 'world') return;
  get('catalog-title').textContent = labels[page];
  const target = catalogs[page].find((item) => item.name === name);
  if (target && !matchingItems(page).includes(target)) filters[page] = { query: '', group: '' };
  configureFilters(page);
  if (changed) entries.scrollTop = 0;
  renderCatalog(page, name);
}

function onFilter() {
  if (!catalogs[currentPage]) return;
  filters[currentPage] = { query: search.value, group: group.value };
  entries.scrollTop = 0;
  renderCatalog(currentPage, getRoute().name);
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

const worldPrompt = world.map((section) => section.join('\n')).join('\n\n');
get('world-length').textContent = lengthLabel(worldPrompt);
get('copy-world').addEventListener('click', () => copy(worldPrompt));
get('character-count').textContent = characterData.length;
get('lore-count').textContent = loreData.length;
get('world-body').append(...world.map(([title, body]) => {
  const section = node('section');
  section.append(node('h3', title), ...body.split('\n\n').map((paragraph) => node('p', paragraph)));
  return section;
}));
renderRoute();
