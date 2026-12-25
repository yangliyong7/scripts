/* 词库运行时加载器 —— 取代旧的 js/data.js 整包。
 * 词表与分类元数据均由 Java/MySQL 后端提供：
 *   window.VOCAB         <- GET /api/vocab/all-active （后端已 WHERE disabled=0，按 id 升序）
 *   window.VOCAB_CATS    <- GET /api/vocab/cats （code/label/color/icon/order/count）
 *   window.VOCAB_SENTENCES <- 由 VOCAB 现算（兼容 spelling-trainer 旧字段）
 *
 * 使用范围：本加载器仅供【百科 / 拼写练习】页使用，二者均不参与 vectors.js 的下标对齐，
 * 因此可安全地取"仅启用"版；停用词已在后端过滤，前端无需重复判 disabled。
 * dashboard 的语义检索依赖 vectors.js 按 /all 全量下标对齐，必须走 js/dashboard.vocab.js
 * → GET /api/vocab/all（含停用行），切勿切到此接口，否则停用一行、其后所有词向量集体错位。
 *
 * 用同步 XHR，确保本脚本执行完 window.VOCAB 立即可用，和原来 <script src=data.js> 的时序一致，
 * 页面后续脚本无需改动。后端不可用时词库为空（空页面），与 dashboard 行为一致。 */
(function () {
  'use strict';
  function getJson(url) {
    try {
      var x = new XMLHttpRequest();
      x.open('GET', url, false); // sync
      x.send();
      if (x.status === 200) return JSON.parse(x.responseText);
      console.warn('[vocab] ' + url + ' HTTP ' + x.status);
    } catch (e) {
      console.warn('[vocab] 加载失败 ' + url, e);
    }
    return null;
  }

  var vocab = getJson('/api/vocab/all-active');
  window.VOCAB = Array.isArray(vocab) ? vocab : [];
  if (window.VOCAB.length) window.__VOCAB_SRC = 'db';

  var cats = getJson('/api/vocab/cats');
  window.VOCAB_CATS = Array.isArray(cats) ? cats : [];

  // backward-compat for spelling-trainer.html
  window.VOCAB_SENTENCES = window.VOCAB.filter(function (v) {
    return v && v.word && v.sentence;
  }).map(function (v) {
    return { word: v.word, sentence: v.sentence };
  });
})();
