(function () {
  'use strict';

  var input = document.getElementById('q');
  if (!input) return;

  var clearButton = document.getElementById('qclear');
  var filterBar = document.getElementById('library-filter');
  var library = document.getElementById('library');
  var collectionHeading = library && library.querySelector('.collection-heading');
  var filterPath = document.getElementById('filter-path');
  var filterResults = document.getElementById('filter-results');
  var resetButton = document.getElementById('filter-reset');
  var emptyMessage = document.getElementById('library-empty');
  var filterHome = null;
  var topbar = document.querySelector('.topbar');
  var quicknav = document.querySelector('.quicknav');
  var scroller = quicknav && quicknav.querySelector('.quicknav-inner');
  var panel = document.getElementById('topic-mega-panel');
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  var hoverMedia = window.matchMedia('(any-hover: hover)');
  var state = { category: '', subcategory: '', query: '' };
  var categories = [];
  var categoryById = new Map();
  var total = 0;
  var searchTimer = null;
  var restoreTimer = null;
  var scrollFrame = null;
  var composing = false;
  var ignoredHash = '';
  var openTimer = null;
  var closeTimer = null;
  var activeTrigger = null;
  var panelKey = '';
  var modality = 'keyboard';
  var lastPointerType = '';
  var suppressFocus = false;

  /* Secondary taxonomy comes exclusively from the backend: window.VOCAB_CATS
     (loaded from /api/vocab/cats) carries a `subs` array per category, seeded
     from the vocab_subcategory table. Keys are 'cat-' + label to match section ids. */
  var taxonomy = {};
  (window.VOCAB_CATS || []).forEach(function (c) {
    if (!c || !c.label) return;
    taxonomy['cat-' + c.label] = (c.subs || []).map(function (s) { return [s.code, s.label]; });
  });

  function list(nodes) { return Array.prototype.slice.call(nodes); }
  function text(node) { return node ? node.textContent.trim() : ''; }
  function setHidden(node, hidden) { if (node && node.hidden !== hidden) node.hidden = hidden; }
  function setText(node, value) { if (node && node.textContent !== value) node.textContent = value; }
  function fragmentId() {
    var raw = window.location.hash.slice(1);
    try { return decodeURIComponent(raw); } catch (error) { return raw; }
  }
  function focusWithoutScroll(node) {
    if (!node) return;
    try { node.focus({ preventScroll: true }); } catch (error) { node.focus(); }
  }
  function parseHash(id) {
    var slash = id.indexOf('/');
    if (slash < 0) return { category: id, subcategory: '' };
    return { category: id.slice(0, slash), subcategory: id.slice(slash + 1) };
  }
  function buildHash(categoryId, slug) {
    return slug ? categoryId + '/' + slug : categoryId;
  }

  /* Index articles and their immutable totals once; rendering never queries cards. */
  list(document.querySelectorAll('section.category')).forEach(function (node) {
    var category = {
      node: node,
      id: node.id,
      label: node.getAttribute('data-category') || text(node.querySelector('.category-title')) || node.id.slice(4),
      groups: [],
      groupBySlug: new Map(),
      entries: [],
      samples: [],
      total: 0,
      shown: 0
    };
    (taxonomy[node.id] || []).forEach(function (item) {
      var group = { slug: item[0], label: item[1], entries: [], samples: [], total: 0 };
      category.groups.push(group);
      category.groupBySlug.set(group.slug, group);
    });
    list(node.querySelectorAll('article.entry, .entry')).forEach(function (entryNode) {
      if (entryNode.closest('section.category') !== node) return;
      var word = text(entryNode.querySelector('.entry-word'));
      var sentence = text(entryNode.querySelector('.entry-sentence'));
      var slug = entryNode.getAttribute('data-subcategory') || '';
      var group = category.groupBySlug.get(slug) || null;
      var entry = {
        node: entryNode,
        group: group,
        slug: slug,
        wordLower: word.toLowerCase(),
        sentenceLower: sentence.toLowerCase()
      };
      category.entries.push(entry);
      if (word && category.samples.length < 3 && category.samples.indexOf(word) < 0) category.samples.push(word);
      if (group) {
        group.entries.push(entry);
        if (word && group.samples.length < 3 && group.samples.indexOf(word) < 0) group.samples.push(word);
      }
    });
    category.total = category.entries.length;
    category.groups.forEach(function (group) { group.total = group.entries.length; });
    categories.push(category);
    categoryById.set(category.id, category);
    total += category.total;
  });

  var triggers = scroller ? list(scroller.querySelectorAll('a[data-nav-category], a[data-nav-all]')) : [];
  var tocLinks = list(document.querySelectorAll('.toc-item[href^="#"]')).map(function (node) {
    var id;
    try { id = decodeURIComponent(node.getAttribute('href').slice(1)); } catch (error) { id = node.getAttribute('href').slice(1); }
    return { node: node, id: parseHash(id).category };
  });
  triggers.forEach(function (trigger) {
    trigger.setAttribute('aria-controls', 'topic-mega-panel');
    trigger.setAttribute('aria-expanded', 'false');
  });
  if (panel) {
    panel.hidden = true;
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-label', '主题与二级分类');
  }
  if (filterResults) {
    filterResults.setAttribute('role', 'status');
    filterResults.setAttribute('aria-live', 'polite');
    filterResults.setAttribute('aria-atomic', 'true');
  }

  function syncClear() {
    if (!clearButton) return;
    var hasValue = input.value.length > 0;
    clearButton.classList.toggle('show', hasValue);
    setHidden(clearButton, !hasValue);
  }

  function writeHash(id, mode) {
    if (!id || fragmentId() === id) return;
    var url = new URL(window.location.href);
    url.hash = id;
    try {
      /* Preserve host-owned history state; no storage APIs or persistent UI state. */
      window.history[mode === 'push' ? 'pushState' : 'replaceState'](window.history.state, '', url.href);
    } catch (error) {
      ignoredHash = id;
      if (mode === 'push') window.location.hash = id;
      else window.location.replace(url.href);
    }
  }

  function selectionTarget() {
    var category = categoryById.get(state.category);
    if (!category || category.node.hidden) return 'library';
    return buildHash(category.id, state.subcategory);
  }

  function repairHiddenHash() {
    var parsed = parseHash(fragmentId());
    var category = categoryById.get(parsed.category);
    if (state.category && (parsed.category === 'library' || category)) {
      writeHash(selectionTarget(), 'replace');
    } else if (category && category.node.hidden) {
      writeHash('library', 'replace');
    }
  }

  function syncSelectionLinks() {
    triggers.forEach(function (trigger) {
      var id = trigger.getAttribute('data-nav-category') || '';
      var selected = id ? state.category === id : !state.category;
      if (selected) trigger.setAttribute('aria-current', 'true');
      else trigger.removeAttribute('aria-current');
    });
    tocLinks.forEach(function (link) {
      if (state.category === link.id) link.node.setAttribute('aria-current', 'true');
      else link.node.removeAttribute('aria-current');
    });
    if (panel && !panel.hidden) {
      list(panel.querySelectorAll('[data-mega-category], [data-mega-all]')).forEach(function (link) {
        var id = link.getAttribute('data-mega-category') || '';
        var slug = link.getAttribute('data-mega-subcategory') || '';
        var selected = id ? (id === state.category && slug === state.subcategory) : !state.category;
        if (selected) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
      });
    }
  }

  /* The breadcrumb/count/reset are not a separate bar: they are relocated into
     the active category's header line and hidden entirely while browsing all. */
  function applyChrome(category) {
    if (!filterBar) return;
    categories.forEach(function (c) { c.node.classList.remove('filtered'); });
    var head = category && !category.node.hidden ? category.node.querySelector('.category-head') : null;
    if (head) {
      if (filterBar.parentNode !== head) head.appendChild(filterBar);
      setHidden(filterBar, false);
      category.node.classList.add('filtered');
      if (emptyMessage && emptyMessage.parentNode !== category.node) category.node.insertBefore(emptyMessage, head.nextSibling);
    } else {
      setHidden(filterBar, true);
      if (filterHome) {
        if (filterBar.parentNode !== filterHome) filterHome.appendChild(filterBar);
        if (emptyMessage && emptyMessage.parentNode !== filterHome) filterHome.appendChild(emptyMessage);
      }
    }
  }

  function render(repairHash) {
    var query = state.query.toLowerCase();
    var visible = 0;
    var cancelSpeech = false;
    var selectedCategory = categoryById.get(state.category);
    var selectedGroup = selectedCategory && selectedCategory.groupBySlug.get(state.subcategory);
    var searching = !!query;
    /* Drive sub-category tags from the root so the rule stays a pure CSS toggle. */
    document.documentElement.classList.toggle('searching', searching);
    var scopeTotal = searching ? total : (selectedGroup && state.subcategory ? selectedGroup.total : (selectedCategory ? selectedCategory.total : total));

    categories.forEach(function (category) {
      category.shown = 0;
      var categoryAllowed = !state.category || category.id === state.category;
      category.entries.forEach(function (entry) {
        var matches = !query || entry.wordLower.indexOf(query) !== -1 || entry.sentenceLower.indexOf(query) !== -1;
        var hit = searching ? matches : (categoryAllowed && (!state.subcategory || entry.slug === state.subcategory) && matches);
        setHidden(entry.node, !hit);
        if (hit) {
          category.shown++;
        } else if (entry.node.classList.contains('speaking')) {
          entry.node.classList.remove('speaking');
          cancelSpeech = true;
        }
      });
      /* Browsing pins to the chosen category (or all by default); an active
         search ignores the current selection and spans every category. */
      setHidden(category.node, searching ? category.shown === 0 : (state.category ? !categoryAllowed : category.shown === 0));
      visible += category.shown;
    });
    if (cancelSpeech) {
      try { window.dispatchEvent(new CustomEvent('vocab:stopspeech')); } catch (error) {}
    }
    var path = searching || !selectedCategory ? '全部主题' : selectedCategory.label;
    if (!searching && selectedGroup && state.subcategory) path += ' / ' + selectedGroup.label;
    if (state.query) path += ' · 搜索“' + state.query + '”';
    setText(filterPath, path);
    setText(filterResults, query ? visible + ' / ' + scopeTotal + ' 个词条' : visible + ' 个词条');
    setHidden(emptyMessage, visible !== 0);
    if (!visible) setText(emptyMessage, '没有匹配的词条。可清除搜索保留当前分类，或点击“查看全部”重新浏览所有主题。');
    applyChrome(searching ? null : selectedCategory);
    syncClear();
    syncSelectionLinks();
    if (repairHash !== false) repairHiddenHash();
  }

  function readQuery() {
    clearTimeout(searchTimer);
    searchTimer = null;
    state.query = input.value.trim();
  }
  function applySearch() { readQuery(); render(); }
  function clearQuery() {
    clearTimeout(searchTimer);
    searchTimer = null;
    input.value = '';
    state.query = '';
    render();
  }
  function resetState() {
    clearTimeout(searchTimer);
    clearTimeout(restoreTimer);
    if (scrollFrame !== null) window.cancelAnimationFrame(scrollFrame);
    scrollFrame = null;
    searchTimer = null;
    restoreTimer = null;
    state.category = '';
    state.subcategory = '';
    state.query = '';
    input.value = '';
    closePanel(false);
    render();
  }

  function measureHeader() {
    var root = document.documentElement;
    var height = topbar ? Math.ceil(topbar.getBoundingClientRect().height) : 0;
    if (topbar) root.style.setProperty('--secondary-header-height', height + 'px');
    if (filterBar) root.style.setProperty('--secondary-filter-height', Math.ceil(filterBar.getBoundingClientRect().height) + 'px');
    return height;
  }

  function scrollToNode(node, focusStatus, alignBottom) {
    if (!node || node.hidden) return;
    if (scrollFrame !== null) window.cancelAnimationFrame(scrollFrame);
    scrollFrame = window.requestAnimationFrame(function () {
      scrollFrame = null;
      if (node.hidden) return;
      var offset = measureHeader() + 12;
      var rect = node.getBoundingClientRect();
      var y = Math.max(0, (alignBottom ? rect.bottom : rect.top) + window.scrollY - offset);
      try { window.scrollTo({ top: y, behavior: reducedMotion.matches ? 'auto' : 'smooth' }); }
      catch (error) { window.scrollTo(0, y); }
      if (focusStatus && filterBar) focusWithoutScroll(filterBar);
    });
  }
  function scrollLibrary(focusStatus) {
    /* A pinned sticky bar's bounding rect is not its natural document position. */
    scrollToNode(collectionHeading || filterBar || library, focusStatus, !!collectionHeading);
  }
  function scrollToCategory(category, focusStatus) {
    var head = category && category.node.querySelector('.category-head');
    scrollToNode(head || (category && category.node), focusStatus, false);
  }
  if (filterBar) {
    filterHome = filterBar.parentNode;
    filterBar.setAttribute('tabindex', '-1');
    filterBar.setAttribute('aria-label', '当前浏览与筛选结果');
  }

  function select(categoryId, slug, keyboard) {
    var category = categoryById.get(categoryId);
    if (!category) return;
    clearTimeout(searchTimer);
    searchTimer = null;
    input.value = '';
    state.query = '';
    state.category = categoryId;
    state.subcategory = slug && category.groupBySlug.has(slug) ? slug : '';
    closePanel(false);
    render(false);
    writeHash(selectionTarget(), 'push');
    scrollToCategory(category, keyboard);
  }

  function navigateAll(id, keyboard) {
    resetState();
    writeHash(id, 'push');
    if (id === 'library' || id === 'library-filter') scrollLibrary(keyboard);
    else scrollToNode(document.getElementById(id), false);
  }

  /* Public reset clears both dimensions; the search clear button clears only query. */
  window.__resetEncyclopediaFilter = function () {
    resetState();
    var parsed = parseHash(fragmentId());
    if (categoryById.has(parsed.category)) writeHash('library', 'replace');
  };

  function makeNode(tag, className, content) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (content !== undefined) node.textContent = content;
    return node;
  }
  function makeCard(category, group) {
    var link = makeNode('a', 'topic-card');
    link.href = '#' + (group ? buildHash(category.id, group.slug) : category.id);
    link.setAttribute('data-mega-category', category.id);
    link.setAttribute('data-mega-subcategory', group ? group.slug : '');
    var heading = makeNode('span', 'topic-card-heading');
    heading.appendChild(makeNode('strong', '', group ? group.label : category.label));
    heading.appendChild(makeNode('span', 'topic-card-count', (group ? group.total : category.total) + ' 词条'));
    link.appendChild(heading);
    var samples = group ? group.samples : category.samples;
    if (samples.length) link.appendChild(makeNode('span', 'topic-card-samples', samples.join(' · ')));
    return link;
  }

  function buildPanel(category) {
    if (!panel) return;
    panel.textContent = '';
    var layout = makeNode('div', 'topic-mega-layout');
    var sidebar = makeNode('div', 'topic-mega-sidebar');
    sidebar.appendChild(makeNode('p', 'topic-mega-kicker', category ? '主题分类' : '探索全部分类'));
    var heading = makeNode('h2', 'topic-mega-heading', category ? category.label : '全部主题');
    heading.id = 'topic-mega-heading';
    sidebar.appendChild(heading);
    sidebar.appendChild(makeNode('p', 'topic-mega-summary', category ? category.total + ' 个词条 · ' + category.groups.length + ' 个二级分类' : categories.length + ' 个主题 · ' + total + ' 个词条'));
    var allLink = makeNode('a', 'topic-mega-all', category ? '查看全部“' + category.label + '”词条 →' : '查看全部词条 →');
    allLink.href = '#' + (category ? category.id : 'library');
    if (category) {
      allLink.setAttribute('data-mega-category', category.id);
      allLink.setAttribute('data-mega-subcategory', '');
    } else allLink.setAttribute('data-mega-all', '');
    sidebar.appendChild(allLink);
    var grid = makeNode('div', 'topic-mega-grid');
    if (category) {
      grid.appendChild(makeCard(category, { slug: '', label: '全部', total: category.total, samples: [] }));
      category.groups.forEach(function (group) { grid.appendChild(makeCard(category, group)); });
    } else categories.forEach(function (item) { grid.appendChild(makeCard(item, null)); });
    layout.appendChild(sidebar);
    layout.appendChild(grid);
    panel.appendChild(layout);
    panel.setAttribute('aria-labelledby', heading.id);
    panel.scrollTop = 0;
  }

  function cancelPanelTimers() {
    clearTimeout(openTimer);
    clearTimeout(closeTimer);
    openTimer = null;
    closeTimer = null;
  }
  function navTrigger(node) {
    if (!node || !node.closest || !scroller) return null;
    var trigger = node.closest('a[data-nav-category], a[data-nav-all]');
    return trigger && scroller.contains(trigger) ? trigger : null;
  }
  function openPanel(trigger, focusFirst) {
    if (!panel || !trigger) return;
    var id = trigger.getAttribute('data-nav-category') || '';
    var category = id ? categoryById.get(id) : null;
    if (id && !category) return;
    cancelPanelTimers();
    var key = id || '__all__';
    if (panelKey !== key) {
      buildPanel(category);
      panelKey = key;
    }
    activeTrigger = trigger;
    setHidden(panel, false);
    triggers.forEach(function (node) { node.setAttribute('aria-expanded', String(node === trigger)); });
    syncSelectionLinks();
    if (focusFirst) focusWithoutScroll(panel.querySelector('a[href]'));
  }
  function closePanel(returnFocus) {
    cancelPanelTimers();
    if (!panel || panel.hidden) return;
    var trigger = activeTrigger;
    var containsFocus = panel.contains(document.activeElement);
    setHidden(panel, true);
    triggers.forEach(function (node) { node.setAttribute('aria-expanded', 'false'); });
    activeTrigger = null;
    if (returnFocus || containsFocus) {
      suppressFocus = true;
      focusWithoutScroll(trigger);
      suppressFocus = false;
    }
  }
  function scheduleClose() {
    clearTimeout(openTimer);
    openTimer = null;
    clearTimeout(closeTimer);
    closeTimer = window.setTimeout(function () {
      closeTimer = null;
      if (panel && panel.contains(document.activeElement) && modality === 'keyboard') return;
      closePanel(false);
    }, 240);
  }
  function canHover(event) { return hoverMedia.matches && event.pointerType !== 'touch'; }
  function togglePanel(trigger) {
    if (panel && !panel.hidden && activeTrigger === trigger) closePanel(false);
    else openPanel(trigger, false);
  }

  if (quicknav && panel && scroller) {
    quicknav.addEventListener('pointerover', function (event) {
      var trigger = navTrigger(event.target);
      if (!trigger || !canHover(event) || (event.relatedTarget && trigger.contains(event.relatedTarget))) return;
      cancelPanelTimers();
      openTimer = window.setTimeout(function () { openPanel(trigger, false); }, 110);
    });
    quicknav.addEventListener('pointerout', function (event) {
      var trigger = navTrigger(event.target);
      if (!trigger || !canHover(event) || (event.relatedTarget && trigger.contains(event.relatedTarget))) return;
      if (event.relatedTarget && panel.contains(event.relatedTarget)) cancelPanelTimers();
      else scheduleClose();
    });
    panel.addEventListener('pointerenter', cancelPanelTimers);
    panel.addEventListener('pointerleave', function (event) {
      if (!canHover(event)) return;
      if (event.relatedTarget && navTrigger(event.relatedTarget)) cancelPanelTimers();
      else scheduleClose();
    });
    if (topbar) {
      topbar.addEventListener('pointerenter', function () { clearTimeout(closeTimer); closeTimer = null; });
      topbar.addEventListener('pointerleave', function (event) { if (canHover(event)) scheduleClose(); });
    }
    quicknav.addEventListener('focusin', function (event) {
      var trigger = navTrigger(event.target);
      if (trigger && modality === 'keyboard' && !suppressFocus) openPanel(trigger, false);
      else if (panel.contains(event.target)) cancelPanelTimers();
    });
    quicknav.addEventListener('focusout', function () {
      window.setTimeout(function () {
        if (!quicknav.contains(document.activeElement)) closePanel(false);
      }, 0);
    });
    quicknav.addEventListener('keydown', function (event) {
      var trigger = navTrigger(event.target);
      if (!trigger) return;
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        openPanel(trigger, true);
      } else if (event.key === ' ' || event.key === 'Spacebar') {
        event.preventDefault();
        togglePanel(trigger);
      }
    });
    scroller.addEventListener('scroll', function () {
      if (modality !== 'keyboard' || !navTrigger(document.activeElement)) closePanel(false);
    }, { passive: true });
  }

  document.addEventListener('pointerdown', function (event) {
    modality = 'pointer';
    lastPointerType = event.pointerType || 'mouse';
    if (panel && !panel.hidden && quicknav && !quicknav.contains(event.target)) closePanel(false);
  }, true);

  /* One delegated click router drives every selection from the top menu. */
  document.addEventListener('click', function (event) {
    var target = event.target;
    if (!target || !target.closest || event.defaultPrevented) return;
    var anchor = target.closest('a[href^="#"]');
    if (!anchor || event.button > 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    var keyboard = event.detail === 0;
    var trigger = navTrigger(anchor);
    if (trigger) {
      event.preventDefault();
      var touchLike = !keyboard && (lastPointerType === 'touch' || !hoverMedia.matches);
      if (touchLike) { togglePanel(trigger); return; }
      if (trigger.hasAttribute('data-nav-all')) navigateAll('topics', keyboard);
      else select(trigger.getAttribute('data-nav-category'), '', keyboard);
      return;
    }
    if (panel && panel.contains(anchor)) {
      if (anchor.hasAttribute('data-mega-all')) {
        event.preventDefault();
        navigateAll('library', keyboard);
        return;
      }
      if (anchor.hasAttribute('data-mega-category')) {
        event.preventDefault();
        select(anchor.getAttribute('data-mega-category'), anchor.getAttribute('data-mega-subcategory') || '', keyboard);
        return;
      }
    }
    var raw;
    try { raw = decodeURIComponent(anchor.getAttribute('href').slice(1)); } catch (error) { return; }
    var parsed = parseHash(raw);
    var category = categoryById.get(parsed.category);
    if (category) {
      event.preventDefault();
      select(category.id, parsed.subcategory && category.groupBySlug.has(parsed.subcategory) ? parsed.subcategory : '', keyboard);
    } else if (parsed.category === 'page-top' || parsed.category === 'topics' || parsed.category === 'library' || parsed.category === 'library-filter') {
      event.preventDefault();
      navigateAll(parsed.category, keyboard);
    }
  });
  document.addEventListener('click', function (event) {
    if (panel && !panel.hidden && quicknav && !quicknav.contains(event.target)) closePanel(false);
  });

  document.addEventListener('keydown', function (event) {
    modality = 'keyboard';
    if (event.key !== 'Escape') return;
    if (panel && !panel.hidden) {
      event.preventDefault();
      event.stopPropagation();
      closePanel(true);
    } else if (event.target === input) {
      event.preventDefault();
      clearQuery();
    }
  }, true);

  input.addEventListener('compositionstart', function () { composing = true; clearTimeout(searchTimer); });
  input.addEventListener('compositionend', function () {
    composing = false;
    clearTimeout(searchTimer);
    searchTimer = window.setTimeout(applySearch, 150);
  });
  input.addEventListener('input', function (event) {
    syncClear();
    clearTimeout(searchTimer);
    if (!composing && !event.isComposing) searchTimer = window.setTimeout(applySearch, 150);
  });
  input.addEventListener('search', applySearch);
  input.addEventListener('keydown', function (event) {
    if (event.key === 'Enter' && !composing && !event.isComposing) { event.preventDefault(); applySearch(); }
  });
  if (clearButton) clearButton.addEventListener('click', function () { clearQuery(); focusWithoutScroll(input); });
  if (resetButton) resetButton.addEventListener('click', function (event) { navigateAll('library', event.detail === 0); });

  function restoreHash(scroll) {
    clearTimeout(searchTimer);
    searchTimer = null;
    closePanel(false);
    input.value = '';
    state.query = '';
    var parsed = parseHash(fragmentId());
    var category = categoryById.get(parsed.category);
    state.category = category ? category.id : '';
    state.subcategory = category && parsed.subcategory && category.groupBySlug.has(parsed.subcategory) ? parsed.subcategory : '';
    render();
    if (!scroll) return;
    if (category) scrollToCategory(category, false);
    else if (parsed.category === 'library' || parsed.category === 'library-filter') scrollLibrary(false);
    else scrollToNode(document.getElementById(parsed.category), false);
  }
  function scheduleRestore() {
    clearTimeout(restoreTimer);
    restoreTimer = window.setTimeout(function () {
      restoreTimer = null;
      if (ignoredHash && fragmentId() === ignoredHash) { ignoredHash = ''; return; }
      ignoredHash = '';
      restoreHash(true);
    }, 0);
  }
  window.addEventListener('hashchange', scheduleRestore);
  window.addEventListener('popstate', scheduleRestore);
  window.addEventListener('pageshow', function (event) {
    if (event.persisted) restoreHash(true);
  });
  window.addEventListener('resize', function () { measureHeader(); closePanel(false); }, { passive: true });
  if ('ResizeObserver' in window) {
    var sizeObserver = new ResizeObserver(measureHeader);
    if (topbar) sizeObserver.observe(topbar);
    if (filterBar) sizeObserver.observe(filterBar);
  }
  measureHeader();
  restoreHash(false);
  var initCategory = categoryById.get(parseHash(fragmentId()).category);
  if (initCategory) scrollToCategory(initCategory, false);
})();

/* ---------- 点击词条方块，播放该单词的发音（有道真人发音，后端代理） ---------- */
(function(){
  var audio = null;          /* 单个复用的 <audio>，避免每次点击都新建 */
  var current = null;        /* 正在播放的词条 DOM */
  var token = 0;             /* 竞态保护：每次点击自增，只有最新一次的回调才生效 */

  /* 发音语种：?lang=en_us（默认）| ?lang=en；en -> 有道 type=1（英音），en_us -> type=2（美音） */
  function readLangType(){
    var m = String(location.search || '').match(/[?&]lang=([^&]*)/i);
    var v = m ? decodeURIComponent(m[1]).trim().toLowerCase() : '';
    return (v === 'en' || v === 'en-us' || v === 'en_gb' || v === 'en-gb') ? 1 : 2;
  }
  var PRON_TYPE = readLangType();
  var PRON_LABEL = PRON_TYPE === 1 ? '英式发音' : '美式发音';
  try{
    var hint = document.getElementById('pronHint');
    if(hint) hint.textContent = hint.textContent.replace('美式发音', PRON_LABEL);
    var note = document.getElementById('pronNote');
    if(note) note.textContent = note.textContent.replace('听美音', PRON_TYPE === 1 ? '听英音' : '听美音');
  }catch(e){}

  function stopCurrent(){
    if(current){ current.classList.remove('speaking'); current=null; }
    if(audio){ try{ audio.pause(); audio.currentTime=0; }catch(e){} }
  }

  function setSpeaking(entry, on){
    if(!entry) return;
    if(on){
      entry.classList.add('speaking');
      current = entry;
    } else if(current === entry){
      entry.classList.remove('speaking');
      current = null;
    }
  }

  /* 发音：单词走有道 /api/pronounce；整句走本地 Kokoro /api/tts（一次合成整句）。
     失败的兜底是浏览器 TTS。 */
  function play(entry, word){
    stopCurrent();
    var my = ++token;
    setSpeaking(entry, true);

    function finish(){ if(my === token) setSpeaking(entry, false); }
    function fail(){ if(my !== token) return; setSpeaking(entry, false); fallbackSpeak(word); }

    if(!audio){ audio = new Audio(); audio.preload = 'auto'; }
    audio.onended = function(){ finish(); };
    audio.onerror = function(){ fail(); };
    var w = String(word||'').trim();
    var isWord = /^[A-Za-z][A-Za-z' -]*$/.test(w) && w.length <= 40;
    audio.src = isWord
      ? '/api/pronounce/' + encodeURIComponent(w) + '?type=' + PRON_TYPE
      : '/api/tts?text=' + encodeURIComponent(w) + '&accent=' + (PRON_TYPE === 1 ? 'uk' : 'us');
    var p = audio.play();
    if(p && p.catch){
      p.catch(function(){ fail(); });
    }
  }

  /* 后端不可用时的兜底：浏览器自带 TTS */
  function fallbackSpeak(word){
    if(!('speechSynthesis' in window)) return;
    try{
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(word);
      u.lang = 'en-US';
      u.rate = 0.92;
      window.speechSynthesis.speak(u);
    }catch(e){}
  }

  var memoMap = null, memoTimer = null, memoEntry = null;
  function buildMemoMap(){
    if(memoMap) return memoMap;
    memoMap = {};
    var V = window.VOCAB || [];
    for(var i=0;i<V.length;i++){
      var v = V[i]; if(!v || !v.word) continue;
      memoMap[String(v.word).toLowerCase()] = v.memo || v.meaning || '';
    }
    return memoMap;
  }
  function hideMemo(){
    if(memoTimer){ clearTimeout(memoTimer); memoTimer=null; }
    if(memoEntry){
      var box=memoEntry.querySelector('.entry-memo');
      if(box) box.parentNode.removeChild(box);
      memoEntry.classList.remove('show-memo');
      memoEntry=null;
    }
  }
  function showMemo(entry, word){
    hideMemo();
    var memo = buildMemoMap()[String(word).toLowerCase()] || '';
    if(!memo) return;
    var box=document.createElement('div');
    box.className='entry-memo';
    box.innerHTML=String(memo).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    entry.appendChild(box);
    entry.classList.add('show-memo');
    memoEntry=entry;
    memoTimer=setTimeout(hideMemo, 3000);
  }

  document.addEventListener('click',function(ev){
    var t=ev.target;
    var entry=(t&&t.closest)?t.closest('.entry'):null;
    if(!entry)return;
    var sel=window.getSelection && window.getSelection();
    if(sel && String(sel).trim().length>0) return;
    var w=entry.querySelector('.entry-word');
    if(!w)return;
    var wordText=w.textContent.trim();
    play(entry, wordText);
    showMemo(entry, wordText);
  });
  document.addEventListener('keydown',function(ev){ if(ev.key==='Escape') hideMemo(); });

  document.addEventListener('visibilitychange',function(){
    if(document.hidden) stopCurrent();
  });
  /* 筛选/搜索导致词条被隐藏时，停止当前发音 */
  window.addEventListener('vocab:stopspeech', stopCurrent);
})();

(function(){
  var btn=document.getElementById('totop');
  if(!btn)return;
  var ticking=false;
  function update(){
    var y=window.scrollY||document.documentElement.scrollTop;
    btn.classList.toggle('show', y>600);
    ticking=false;
  }
  window.addEventListener('scroll',function(){
    if(!ticking){ticking=true;requestAnimationFrame(update);}
  },{passive:true});
  btn.addEventListener('click',function(){
    window.scrollTo({top:0,behavior:'smooth'});
  });
  update();
})();
