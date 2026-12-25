/* 词库仅从后端 MySQL 全量加载（/api/vocab/all，按 id 升序=与 vectors.js 下标对齐）。
   用同步 XHR 确保主脚本解析期即可读到 window.VOCAB；后端不可用则词库为空（空页面）。 */
(function(){
  window.VOCAB=[];
  try{
    var x=new XMLHttpRequest();
    x.open('GET','/api/vocab/all',false);
    x.send();
    if(x.status===200){
      var arr=JSON.parse(x.responseText);
      if(arr && arr.length){ window.VOCAB=arr; window.__VOCAB_SRC='db'; }
    }else{
      console.warn('[vocab] /api/vocab/all HTTP '+x.status);
    }
  }catch(e){ console.warn('[vocab] 词库加载失败，页面数据为空', e); }
})();
