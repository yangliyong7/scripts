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
})();
