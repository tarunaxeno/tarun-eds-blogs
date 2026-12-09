import { createOptimizedPicture } from '../../scripts/aem.js';

const BLOG_PREFIX = '/blog/';

const SORTS = [
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'title-asc', label: 'Title A–Z' },
  { value: 'title-desc', label: 'Title Z–A' },
];

let instanceCount = 0;

/**
 * Reads the authored source index path from the first block row, if present.
 * @param {Element} block
 * @returns {string}
 */
function readSource(block) {
  const cell = block.querySelector(':scope > div > div');
  if (!cell) return '';
  const link = cell.querySelector('a[href]');
  const raw = (link ? link.getAttribute('href') : cell.textContent).trim();
  if (!raw) return '';
  try {
    const url = new URL(raw, window.location.href);
    if (url.origin !== window.location.origin) return '';
    return `${url.pathname}${url.search}`;
  } catch (e) {
    return '';
  }
}

/**
 * Normalizes a path for comparison (no trailing slash, no .html).
 * @param {string} path
 * @returns {string}
 */
function normalizePath(path) {
  return (path || '').replace(/\.html$/, '').replace(/\/+$/, '') || '/';
}

/**
 * Parses a date from an index value. Supports ISO-like strings,
 * spreadsheet serial day numbers and epoch seconds.
 * @param {string|number} value
 * @returns {Date|null}
 */
function parseDate(value) {
  if (value === undefined || value === null || value === '') return null;
  const str = String(value).trim();
  if (/^\d+(\.\d+)?$/.test(str)) {
    const num = Number(str);
    if (num <= 0) return null;
    // spreadsheet serial date (days since 1899-12-30)
    if (num < 100000) return new Date(Math.round((num - 25569) * 86400 * 1000));
    // epoch seconds vs milliseconds
    return new Date(num < 1e12 ? num * 1000 : num);
  }
  // date-only values are parsed as local dates so they don't shift by timezone
  const ymd = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const date = ymd ? new Date(+ymd[1], +ymd[2] - 1, +ymd[3]) : new Date(str);
  return Number.isNaN(date.getTime()) ? null : date;
}

function splitTags(value) {
  if (!value) return [];
  return String(value)
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
}

/**
 * Converts raw index rows into normalized card entries.
 * @param {Object[]} rows
 * @returns {Object[]}
 */
function toEntries(rows) {
  const current = normalizePath(window.location.pathname);
  const blogRoot = normalizePath(BLOG_PREFIX);
  const seen = new Set();
  return rows
    .filter((row) => {
      const path = normalizePath(row.path);
      if (!row.path || !row.path.startsWith(BLOG_PREFIX)) return false;
      if (path === blogRoot || path === current || seen.has(path)) return false;
      if (/noindex/i.test(row.robots || '')) return false;
      seen.add(path);
      return true;
    })
    .map((row) => {
      const date = parseDate(row.publishDate) || parseDate(row.lastModified);
      const tags = splitTags(row.tags);
      const title = (row.title || '').trim() || row.path.split('/').pop();
      const description = (row.description || '').trim();
      const category = (row.category || '').trim();
      return {
        path: row.path,
        title,
        description,
        category,
        tags,
        image: (row.image || '').trim(),
        imageAlt: (row.imageAlt || '').trim(),
        date,
        search: [title, description, category, ...tags].join(' ').toLowerCase(),
      };
    });
}

/**
 * Builds a picture for the card, optimizing only same-origin non-SVG images.
 * @param {string} src
 * @param {string} alt
 * @returns {Element|null}
 */
function buildPicture(src, alt) {
  if (!src) return null;
  let url;
  try {
    url = new URL(src, window.location.href);
  } catch (e) {
    return null;
  }
  const isSvg = url.pathname.toLowerCase().endsWith('.svg');
  if (url.origin === window.location.origin && !isSvg) {
    return createOptimizedPicture(url.pathname, alt, false, [{ width: '750' }]);
  }
  const img = document.createElement('img');
  img.src = url.href;
  img.alt = alt;
  img.loading = 'lazy';
  return img;
}

function formatDate(date) {
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
}

/**
 * Renders a single card list item.
 * @param {Object} entry
 * @returns {HTMLLIElement}
 */
function buildCard(entry) {
  const li = document.createElement('li');
  li.className = 'blog-list-card';

  const pic = buildPicture(entry.image, entry.imageAlt);
  if (pic) {
    const media = document.createElement('div');
    media.className = 'blog-list-card-image';
    media.append(pic);
    li.append(media);
  }

  const body = document.createElement('div');
  body.className = 'blog-list-card-body';

  if (entry.category) {
    const cat = document.createElement('p');
    cat.className = 'blog-list-card-category';
    cat.textContent = entry.category;
    body.append(cat);
  }

  const heading = document.createElement('h3');
  heading.className = 'blog-list-card-title';
  const link = document.createElement('a');
  link.href = entry.path;
  link.textContent = entry.title;
  heading.append(link);
  body.append(heading);

  if (entry.description) {
    const desc = document.createElement('p');
    desc.className = 'blog-list-card-description';
    desc.textContent = entry.description;
    body.append(desc);
  }

  if (entry.date) {
    const time = document.createElement('time');
    time.className = 'blog-list-card-date';
    time.dateTime = entry.date.toISOString().slice(0, 10);
    time.textContent = formatDate(entry.date);
    body.append(time);
  }

  if (entry.tags.length) {
    const tags = document.createElement('ul');
    tags.className = 'blog-list-card-tags';
    tags.setAttribute('aria-label', 'Tags');
    entry.tags.forEach((tag) => {
      const chip = document.createElement('li');
      chip.textContent = tag;
      tags.append(chip);
    });
    body.append(tags);
  }

  li.append(body);

  // make the whole card navigate, without breaking text selection or modifier clicks
  li.addEventListener('click', (e) => {
    if (e.target.closest('a')) return;
    if (window.getSelection && String(window.getSelection())) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) {
      window.open(entry.path, '_blank', 'noopener');
      return;
    }
    link.click();
  });

  return li;
}

function buildField(labelText, control, id) {
  const field = document.createElement('div');
  field.className = 'blog-list-field';
  const label = document.createElement('label');
  label.htmlFor = id;
  label.textContent = labelText;
  control.id = id;
  field.append(label, control);
  return field;
}

function buildSelect(options) {
  const select = document.createElement('select');
  options.forEach(({ value, label }) => {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = label;
    select.append(opt);
  });
  return select;
}

function debounce(fn, wait) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

function compareEntries(sort) {
  const byTitle = (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
  const time = (e) => (e.date ? e.date.getTime() : 0);
  switch (sort) {
    case 'oldest':
      return (a, b) => (time(a) - time(b)) || byTitle(a, b);
    case 'title-asc':
      return byTitle;
    case 'title-desc':
      return (a, b) => byTitle(b, a);
    case 'newest':
    default:
      return (a, b) => (time(b) - time(a)) || byTitle(a, b);
  }
}

function showMessage(block, text) {
  const msg = document.createElement('p');
  msg.className = 'blog-list-message';
  msg.textContent = text;
  block.replaceChildren(msg);
}

/**
 * loads and decorates the block
 * @param {Element} block The block element
 */
export default async function decorate(block) {
  instanceCount += 1;
  const uid = `blog-list-${instanceCount}`;
  const source = readSource(block);

  block.replaceChildren();

  if (!source) {
    showMessage(block, 'Please add a source index path for this blog list.');
    return;
  }

  block.setAttribute('aria-busy', 'true');

  let rows = [];
  try {
    const resp = await fetch(source);
    if (!resp.ok) throw new Error(`${resp.status}`);
    const json = await resp.json();
    rows = Array.isArray(json.data) ? json.data : [];
  } catch (e) {
    block.removeAttribute('aria-busy');
    showMessage(block, 'Sorry, the blog posts could not be loaded. Please try again later.');
    return;
  }
  block.removeAttribute('aria-busy');

  const entries = toEntries(rows);
  if (!entries.length) {
    showMessage(block, 'There are no blog posts yet.');
    return;
  }

  // toolbar
  const toolbar = document.createElement('form');
  toolbar.className = 'blog-list-toolbar';
  toolbar.setAttribute('role', 'search');
  toolbar.addEventListener('submit', (e) => e.preventDefault());

  const search = document.createElement('input');
  search.type = 'search';
  search.placeholder = 'Search posts';
  search.autocomplete = 'off';
  toolbar.append(buildField('Search', search, `${uid}-search`));

  const allTags = [...new Set(entries.flatMap((e) => e.tags))]
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  let tagSelect = null;
  if (allTags.length) {
    tagSelect = buildSelect([
      { value: '', label: 'All tags' },
      ...allTags.map((tag) => ({ value: tag, label: tag })),
    ]);
    toolbar.append(buildField('Filter by tag', tagSelect, `${uid}-tag`));
  }

  const sortSelect = buildSelect(SORTS);
  toolbar.append(buildField('Sort by', sortSelect, `${uid}-sort`));

  const status = document.createElement('p');
  status.className = 'blog-list-count';
  status.setAttribute('aria-live', 'polite');
  status.setAttribute('role', 'status');

  const list = document.createElement('ul');
  list.className = 'blog-list-cards';

  const empty = document.createElement('p');
  empty.className = 'blog-list-empty';
  empty.textContent = 'No posts match your search. Try different keywords or clear the filters.';
  empty.hidden = true;

  const cards = new Map(entries.map((entry) => [entry, buildCard(entry)]));

  const render = () => {
    const query = search.value.trim().toLowerCase();
    const terms = query.split(/\s+/).filter(Boolean);
    const tag = tagSelect ? tagSelect.value : '';
    const results = entries
      .filter((e) => terms.every((term) => e.search.includes(term)))
      .filter((e) => !tag || e.tags.includes(tag))
      .sort(compareEntries(sortSelect.value));

    list.replaceChildren(...results.map((e) => cards.get(e)));
    empty.hidden = results.length > 0;
    list.hidden = results.length === 0;
    status.textContent = `${results.length} ${results.length === 1 ? 'post' : 'posts'}`;
  };

  search.addEventListener('input', debounce(render, 200));
  sortSelect.addEventListener('change', render);
  if (tagSelect) tagSelect.addEventListener('change', render);

  block.append(toolbar, status, list, empty);
  render();
}
