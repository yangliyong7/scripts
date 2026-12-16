// build_ency_runtime.js — convert encyclopedia.html to render entries from data.js at runtime
const fs = require('fs');
const path = require('path');
const DIR = path.resolve(__dirname, '../src/main/resources/static');
const DO = 'C:/Users/ICN00069/.qoderwork/workspace/mx6xms4ngwsdm717';

const RENDER = [
  '<script src="js/data.js"></script>',
  '<script>',
  '(function(){',
  "  'use strict';",
  '  var V = window.VOCAB || [], CATS = window.VOCAB_CATS || [];',
  "  var lib = document.getElementById('library');",
  '  if (!lib || !V.length) return;',
  "  function esc(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}",
  "  function att(s){return String(s).replace(/&/g,'&amp;').replace(/\"/g,'&quot;');}",
  '  var byCat = {};',
  '  for (var i=0;i<V.length;i++){ var v=V[i]; if(!v.catLabel) continue; (byCat[v.catLabel]=byCat[v.catLabel]||[]).push(v); }',
  "  var html = '';",
  '  for (var c=0;c<CATS.length;c++){',
  '    var cat = CATS[c], items = byCat[cat.label] || [];',
  '    html += \'<section class="category" data-category="\' + att(cat.label) + \'" id="cat-\' + att(cat.label) + \'" style="--c:\' + att(cat.color) + \'">\' ;',
  '    html += \'<header class="category-head"><span class="category-icon">\' + cat.icon + \'</span><h2 class="category-title">\' + esc(cat.label) + \'</h2><span class="category-count">\' + items.length + \' 词</span></header><div class="entry-list">\' ;',
  '    for (var j=0;j<items.length;j++){',
  '      var e = items[j];',
  '      html += \'<article class="entry" data-subcategory="\' + att(e.sub) + \'"\' + (e.c ? \' style="--c:\' + att(e.c) + \'"\' : \'\') + \'><div class="entry-main"><h3 class="entry-word">\' + esc(e.word) + \'</h3><p class="entry-sentence">\' + esc(e.sentence) + \'</p><span class="entry-sub">\' + esc(e.catLabel) + \' / \' + esc(e.subLabel) + \'</span></div><img class="entry-image" src="images/\' + att(e.word) + \'.webp" alt="\' + att(e.word) + \'" loading="lazy" decoding="async" width="112" height="112"></article>\';',
  '    }',
  "    html += '</div></section>';",
  '  }',
  "  lib.insertAdjacentHTML('beforeend', html);",
  '})();',
  '</script>',
  ''
].join('\n');

const S = fs.readFileSync(path.join(DIR, 'encyclopedia.html'), 'utf8');
const firstIdx = S.indexOf('<section class="category"');
const mainIdx = S.indexOf('</main>');
const lastSecEnd = S.lastIndexOf('</section>', mainIdx) + '</section>'.length;
if (firstIdx < 0 || mainIdx < 0 || lastSecEnd < firstIdx) throw new Error('section region not found');

// 1) remove static section region -> placeholder
let out = S.slice(0, firstIdx) + '<!-- 词条内容由下方 data.js 运行时渲染 -->' + S.slice(lastSecEnd);

// 2) idempotency guard: strip any previously injected block (from the src tag to its closing script + newline)
out = out.replace(/<script src="data\.js"><\/script>\s*<script>[\s\S]*?lib\.insertAdjacentHTML\('beforeend', html\);\s*\}\)\(\);\s*<\/script>\n?/g, '');

// 3) inject renderer right before the chrome script (the one with getElementById('q'))
const anchor = out.indexOf("var input = document.getElementById('q');");
if (anchor < 0) throw new Error('chrome script anchor not found');
const scriptOpen = out.lastIndexOf('<script>', anchor);
if (scriptOpen < 0) throw new Error('chrome <script> open not found');
out = out.slice(0, scriptOpen) + RENDER + out.slice(scriptOpen);

const write = process.argv[2] === '--write';
if (write) {
  fs.writeFileSync(path.join(DIR, 'encyclopedia.html'), out, 'utf8');
  console.log('WROTE encyclopedia.html', S.length, '->', out.length, 'bytes');
} else {
  fs.writeFileSync(path.join(DO, 'encyclopedia.runtime.html'), out, 'utf8');
  console.log('DRY RUN ->', path.join(DO, 'encyclopedia.runtime.html'));
}
console.log('static sections now:', (out.match(/<section class="category"/g) || []).length);
console.log('static articles now:', (out.match(/<article class="entry"/g) || []).length);
console.log('data.js script tag present:', /<script src="js\/data\.js"><\/script>/.test(out));
console.log('renderer fn present:', out.includes("lib.insertAdjacentHTML('beforeend', html);"));
