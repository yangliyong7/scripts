(function(){
  'use strict';
  var V = window.VOCAB || [], CATS = window.VOCAB_CATS || [];
  var lib = document.getElementById('library');
  if (!lib || !V.length) return;
  function esc(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
  function att(s){return String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;');}
  var byCat = {};
  for (var i=0;i<V.length;i++){ var v=V[i]; if(!v.catLabel) continue; if(v.disabled===1 || v.disabled===true) continue; (byCat[v.catLabel]=byCat[v.catLabel]||[]).push(v); }
  var html = '';
  for (var c=0;c<CATS.length;c++){
    var cat = CATS[c], items = byCat[cat.label] || [];
    html += '<section class="category" data-category="' + att(cat.label) + '" id="cat-' + att(cat.label) + '" style="--c:' + att(cat.color) + '">' ;
    html += '<header class="category-head"><span class="category-icon">' + cat.icon + '</span><h2 class="category-title">' + esc(cat.label) + '</h2><span class="category-count">' + items.length + ' 词</span></header><div class="entry-list">' ;
    for (var j=0;j<items.length;j++){
      var e = items[j];
      html += '<article class="entry" data-subcategory="' + att(e.sub) + '"' + (e.c ? ' style="--c:' + att(e.c) + '"' : '') + '><div class="entry-main"><h3 class="entry-word">' + esc(e.word) + '</h3><p class="entry-sentence">' + esc(e.sentence) + '</p><span class="entry-sub">' + esc(e.catLabel) + ' / ' + esc(e.subLabel) + '</span></div><img class="entry-image" src="images/' + att(e.word) + '.webp" alt="' + att(e.word) + '" loading="lazy" decoding="async" width="112" height="112"></article>';
    }
    html += '</div></section>';
  }
  lib.insertAdjacentHTML('beforeend', html);

  /* 顶部统计与文案改为运行时按「启用词」计算（停用/删除后不会再显示死数） */
  try{
    var on = V.filter(function(v){ return v && v.word && v.disabled!==1 && v.disabled!==true; });
    var n = on.length, withImg = 0, withSent = 0, catSet = {};
    for (var k=0;k<n;k++){ var e2=on[k]; if (e2.sentence && String(e2.sentence).trim()) withSent++; if (e2.catLabel) catSet[e2.catLabel]=1; }
    var nCat = Object.keys(catSet).length || CATS.length;
    var fmt = function(x){ return String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ','); };
    var setText = function(id, txt){ var el=document.getElementById(id); if(el) el.textContent=txt; };
    var stats = document.querySelectorAll('.hero-stats .stat');
    if (stats.length >= 4){
      stats[0].querySelector('b').textContent = fmt(n);
      stats[1].querySelector('b').textContent = String(nCat);
      stats[2].querySelector('b').textContent = fmt(n);   /* 配图：每词一张 */
      stats[3].querySelector('b').textContent = fmt(withSent);
    }
    var heroP = document.querySelector('.campaign-copy p');
    if (heroP) heroP.textContent = '收录 ' + fmt(n) + ' 个词汇，每个都配有插画和实用例句，按 ' + nCat + ' 个主题分类整理。';
    var hintEl = document.getElementById('pronHint');
    if (hintEl) hintEl.textContent = fmt(n) + ' 个词汇，点击卡片听美式发音';
    var fr = document.getElementById('filter-results'); if (fr) fr.textContent = fmt(n) + ' 个词条';
    var hdr = document.querySelector('.header-tool span'); if (hdr) hdr.textContent = fmt(n) + ' 词';
    var foot = document.querySelector('.footer p');
    if (foot) foot.textContent = '趣味英语词汇百科全书 · 共 ' + fmt(n) + ' 词 · 例句均为自编例句';
    var meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute('content', '趣味英语词汇百科全书 — ' + fmt(n) + ' 个词汇，配插画与自编例句，按 ' + nCat + ' 个主题分类。');
    window.__ENC_STATS = { words:n, cats:nCat, sentences:withSent };
  }catch(err){ try{ console.error('encyclopedia stats failed', err); }catch(e){} }
})();
