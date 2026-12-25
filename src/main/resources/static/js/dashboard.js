(function(){
'use strict';

/* ============ Sidebar collapse (bound EARLY + delegated, so a later error can't kill it) ============ */
function dashToggleSide(){
  document.body.classList.toggle('dash-collapsed');
  var collapsed = document.body.classList.contains('dash-collapsed');
  var b = document.getElementById('cardMenuToggle');
  if(b) b.innerHTML = '<span style="margin-right:4px">☰</span>' + (collapsed ? '展开菜单' : '收起菜单');
}
document.addEventListener('click', function(e){
  var t = e.target && e.target.closest ? e.target.closest('#dashLogo,#sideExpand,#toggleSide,#cardMenuToggle') : null;
  if(t){ e.preventDefault(); dashToggleSide(); }
});
document.addEventListener('keydown', function(e){
  if(e.key!=='Enter' && e.key!==' ') return;
  var t = e.target && e.target.closest ? e.target.closest('#dashLogo') : null;
  if(t){ e.preventDefault(); dashToggleSide(); }
});

var RAW_DATA = (window.VOCAB || []).filter(function(v){ return v && v.word && !v.disabled && v.sentence && String(v.sentence).trim(); }).map(function(v){ return [v.word, v.sentence]; });

var PREPS = new Set([
  'about','above','across','after','against','along','among','around','as',
  'at','before','behind','below','beneath','beside','besides','between','beyond',
  'by','despite','down','during','except','for','from','in','inside','into',
  'like','near','of','off','on','onto','out','over','past','per','round',
  'since','than','through','throughout','to','toward','towards','under','underneath',
  'until','till','unto','up','upon','via','with','within','without'
]);

var CATEGORIES = [
  { id:'verb_prep',    label:'动词 + 介词',  color:'#3b82f6', icon:'V' },
  { id:'adj_prep',     label:'形容词 + 介词', color:'#10b981', icon:'A' },
  { id:'noun_prep',    label:'名词 + 介词',  color:'#f59e0b', icon:'N' },
  { id:'phrasal_verb', label:'短语动词',      color:'#8b5cf6', icon:'P' },
  { id:'fixed_expr',   label:'固定表达',      color:'#ec4899', icon:'F' }
];
var CAT_MAP = {}; CATEGORIES.forEach(function(c){ CAT_MAP[c.id] = c; });

var PHRASAL_PARTICLES = new Set(['up','down','in','out','on','off','away','back','over','about','through','along','around','aside','forth']);
var FIXED_EXPRS = ['state of the art','lo and behold','doom and gloom','warp and woof','bon voyage','adieu to','pitch in','take to','play possum','walk the plank','tighten their belt','drift apart','egg on','batten down','belly ache','belly button','fire drill','pocket money','blind alley','brain drain','badge of honour','beast of burden','deep dive','dummy run','king of fruits'];

function posHint(w){ w=w.toLowerCase(); if(/ly$/.test(w))return 'adv'; if(/(ed|en)$/.test(w)&&w.length>4)return 'adj_likely'; if(/(ing|ful|ous|ive|able|ible|ish|al|ical|less|ary|ent|ant)$/.test(w)&&w.length>5)return 'adj_likely'; if(/(tion|sion|ment|ness|ity|ance|ence|ism|ist|er|or|dom|ship)$/.test(w)&&w.length>5)return 'noun_likely'; return 'unknown'; }
function extractCollocation(entry){
  var words=entry.wordLower.split(/\s+/);
  for(var fi=0;fi<FIXED_EXPRS.length;fi++){ var expr=FIXED_EXPRS[fi]; if(entry.sentLower.indexOf(expr)!==-1){ var parts=expr.split(/\s+/); var lw=parts[parts.length-1]; if(PREPS.has(lw)||PHRASAL_PARTICLES.has(lw))return {collocation:lw,category:'fixed_expr'}; return {collocation:expr,category:'fixed_expr'}; } }
  if(words.length>1){ var l=words[words.length-1]; if(PREPS.has(l)||PHRASAL_PARTICLES.has(l))return {collocation:l,category:'phrasal_verb'}; return {collocation:entry.wordLower,category:'fixed_expr'}; }
  var st=entry.sentLower.replace(/[^a-z'\u2019\s-]/g,' ').split(/\s+/).filter(Boolean); var kw=words[0]; var ki=st.indexOf(kw);
  if(ki===-1){ var pi=-1; for(var ti=0;ti<st.length;ti++){ if(st[ti].indexOf(kw)!==-1||kw.indexOf(st[ti])!==-1){pi=ti;break;} } if(pi===-1)return null; return checkNext(st,pi,kw); }
  return checkNext(st,ki,kw);
}
function checkNext(tokens,ki,kw){ var SKIP=new Set(['a','an','the','his','her','their','its','our','my','your','this','that','some','any','no','very','quite','rather','so','too','more','most']); var j=ki+1; var skipped=0; while(j<tokens.length&&skipped<2){ var n=tokens[j].replace(/[^a-z']/g,''); if(!n||SKIP.has(n)){j++;skipped++;continue;} if(PREPS.has(n))return {collocation:n,category:categorize(kw,n)}; break; } var ra=tokens[ki+1]; if(ra&&PHRASAL_PARTICLES.has(ra.replace(/[^a-z']/g,'')))return {collocation:ra.replace(/[^a-z']/g,''),category:'phrasal_verb'}; return null; }
function categorize(kw,prep){ var h=posHint(kw); if(h==='adj_likely')return 'adj_prep'; if(/ed$/.test(kw)&&kw.length>3)return 'adj_prep'; if(h==='noun_likely')return 'noun_prep'; return 'verb_prep'; }
function buildGroups(entries){ var g={}; var tm=0; for(var i=0;i<entries.length;i++){ var e=entries[i]; var r=extractCollocation(e); if(!r)continue; tm++; var k=r.collocation; if(!g[k])g[k]={collocation:k,category:r.category,words:[],count:0}; g[k].words.push({word:e.word,sentence:e.sentence,category:r.category}); g[k].count++; } for(var kk in g){ var bd={}; g[kk].words.forEach(function(w){ bd[w.category]=(bd[w.category]||0)+1; }); g[kk].catBreakdown=bd; } return {groups:g, totalMatches:tm}; }
function highlight(sentence,word){ if(!sentence)return ''; var w=word||''; if(!w)return String(sentence); var re=new RegExp('('+w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+')','gi'); return String(sentence).replace(re,'<span class="highlight">$1</span>'); }

if (!RAW_DATA.length) {
  document.body.innerHTML = '<div style="max-width:520px;margin:100px auto;padding:24px;font-family:system-ui,sans-serif;line-height:1.7;color:#333;text-align:center"><h2 style="color:#dc2626">内容加载失败</h2><p>暂时无法加载词库数据，请稍后刷新页面重试。</p><p style="color:#7a8699;font-size:14px">如问题持续，请联系客服。</p></div>';
  throw new Error('VOCAB data not loaded');
}

var parsed = RAW_DATA.map(function(p){ return { word:p[0], sentence:p[1], wordLower:p[0].toLowerCase(), sentLower:p[1].toLowerCase() }; });
var built = buildGroups(parsed);
var groupsObj = built.groups;
var totalMatches = built.totalMatches;
var allGroups = Object.keys(groupsObj).map(function(k){ return groupsObj[k]; });
var uniqueWords = new Set();
allGroups.forEach(function(g){ g.words.forEach(function(w){ uniqueWords.add(w.word.toLowerCase()); }); });

var currentSort='count', tableLimit=50, activePrepFilter='';

function renderStats(){
  var cards=[
    { label:'匹配总数', value: totalMatches, sub:'来自 8,000 条词条' },
    { label:'介词分组', value: allGroups.length, sub:'去重后的介词/小品词' },
    { label:'语法分类', value: CATEGORIES.length, sub:'语法搭配类型' },
    { label:'词汇量', value: uniqueWords.size, sub:'含搭配的去重单词' }
  ];
  document.getElementById('statsGrid').innerHTML = cards.map(function(s){
    return '<div class="layui-col-md3"><div class="layui-card"><div class="layui-card-body stat-card"><div class="lbl">'+s.label+'</div><div class="val">'+Number(s.value).toLocaleString()+'</div><div class="sub">'+s.sub+'</div></div></div></div>';
  }).join('');
  document.getElementById('sidebarStats').innerHTML =
    [['匹配',totalMatches],['分组',allGroups.length],['单词',uniqueWords.size]].map(function(p){ return '<div class="row"><span>'+p[0]+'</span><b>'+p[1]+'</b></div>'; }).join('');
  document.getElementById('topStats').innerHTML = '<span style="font-size:12px;color:#a6b4c9">匹配总数 <b style="color:#fff">'+totalMatches.toLocaleString()+'</b> &nbsp;·&nbsp; 分组 <b style="color:#fff">'+allGroups.length+'</b> &nbsp;·&nbsp; 单词 <b style="color:#fff">'+uniqueWords.size+'</b></span>';
}

function renderCatChart(){
  var hier=(extrasData()||{}).hierarchy||[];
  var pillsEl=document.getElementById('catPills');
  if(!window.echarts){ if(pillsEl) pillsEl.innerHTML='<span style="color:#b91c1c">图表加载失败（请检查网络）。</span>'; return; }
  if(!hier.length){ if(pillsEl) pillsEl.innerHTML='<span style="color:#b91c1c">分类层级数据暂不可用。</span>'; return; }
  var chart=mkChart('catSunburst'); if(!chart) return;
  chart.setOption({
    tooltip:{ formatter:function(p){
      var path=(p.treePathInfo||[]).slice().reverse().map(function(x){return x.name;}).filter(function(n,i){return n&&i>0;});
      return (path.join(' / ')||p.name)+'<br/><b>'+((p.value!=null?p.value:0))+'</b> 词';
    } },
    series:[{ type:'sunburst', radius:['13%','95%'], data:hier, nodeClick:'rootToNode',
      itemStyle:{ borderColor:'#fff', borderWidth:1 }, emphasis:{ focus:'ancestor' },
      levels:[ {},
        { r0:'13%', r:'48%', label:{ rotate:'tangential', fontSize:11, fontWeight:600, color:'#1e293b' } },
        { r0:'48%', r:'95%', label:{ rotate:'tangential', fontSize:10, color:'#475569' }, itemStyle:{ opacity:0.82 } } ] }]
  });
  var pal=['#3b82f6','#10b981','#f59e0b','#8b5cf6','#ec4899','#06b6d4','#f97316','#14b8a6','#a855f7','#e11d48','#84cc16','#6366f1'];
  if(pillsEl) pillsEl.innerHTML=hier.slice(0,12).map(function(c,i){ return '<button class="pill"><span class="dot" style="background:'+pal[i%pal.length]+'"></span>'+esc(c.name)+' ('+c.total+')</button>'; }).join('');
}

/* ============ Radio-hit collector (today's live-transcript vocab hits) ============ */
var VOCAB_SET=(function(){
  var s={};
  (window.VOCAB||[]).forEach(function(v){
    if(!v||!v.word||v.disabled) return; var w=String(v.word).trim().toLowerCase();
    if(/^[a-z]+$/.test(w)) s[w]=1;
  });
  return s;
})();
/* word cloud now counts hits within the CURRENT playback session (reset on each ▶ play);
   the all-time ranking still uses radioHitsTotal in localStorage */
var SESSION_HITS={};
var SESSION_CTX={}; // word -> 命中时所在的那一句原文（取最完整的一次）
function radioSessionReset(){ SESSION_HITS={}; SESSION_CTX={}; }
function radioLemma(tok){
  if(VOCAB_SET[tok]) return tok;
  if(tok.length>=5 && VOCAB_SET[tok.replace(/ies$/,'y')]) return tok.replace(/ies$/,'y');
  if(VOCAB_SET[tok.replace(/es$/,'')]) return tok.replace(/es$/,'');
  if(VOCAB_SET[tok.replace(/s$/,'')]) return tok.replace(/s$/,'');
  if(VOCAB_SET[tok.replace(/ed$/,'')]) return tok.replace(/ed$/,'');
  if(VOCAB_SET[tok.replace(/ed$/,'e')]) return tok.replace(/ed$/,'e');
  if(VOCAB_SET[tok.replace(/ing$/,'')]) return tok.replace(/ing$/,'');
  if(VOCAB_SET[tok.replace(/ing$/,'e')]) return tok.replace(/ing$/,'e');
  return null;
}
function radioHitsIngest(text){
  var raw=String(text||'').trim();
  text=raw.toLowerCase(); if(!text) return;
  var toks=text.match(/[a-z']+/g); if(!toks) return;
  var tot=radioTotalLoad(), changed=false;
  var day=radioDayLoad(), dk=radioDayKey(), db=day[dk]||(day[dk]={}), dchanged=false;
  toks.forEach(function(tk){
    var t=tk.replace(/^'+|'+$/g,''); if(t.length<2) return;
    var h=radioLemma(t); if(!h) return;
    SESSION_HITS[h]=(SESSION_HITS[h]||0)+1; tot[h]=(tot[h]||0)+1; db[h]=(db[h]||0)+1; changed=true; dchanged=true;
    if(raw && raw.length>((SESSION_CTX[h]||'').length)) SESSION_CTX[h]=raw; // 保留最完整的一句
  });
  if(changed) radioTotalSave(tot);
  if(dchanged) radioDaySave(day);
}
function radioHitsList(){
  return Object.keys(SESSION_HITS).map(function(w){ return {name:w, value:SESSION_HITS[w], ctx:SESSION_CTX[w]||''}; }).sort(function(a,b){ return b.value-a.value; });
}
/* cumulative all-time hit counts per word (kept across days, not purged) */
var RADIO_TOTAL_KEY='radioHitsTotal';
function radioTotalLoad(){ try{ var r=localStorage.getItem(RADIO_TOTAL_KEY); var o=r?JSON.parse(r):null; return (o&&typeof o==='object')?o:{}; }catch(e){ return {}; } }
function radioTotalSave(o){ try{ localStorage.setItem(RADIO_TOTAL_KEY, JSON.stringify(o)); }catch(e){} }
function radioHitsTotalList(){
  var o=radioTotalLoad();
  return Object.keys(o).map(function(w){ return {name:w, value:o[w]}; })
    .sort(function(a,b){ return (b.value-a.value) || String(a.name).localeCompare(String(b.name)); });
}
/* per-day hit counts: { 'YYYY-MM-DD': { word: count } } — feeds the daily heatmap */
var RADIO_DAY_KEY='radioHitsByDay';
function radioDayLoad(){ try{ var r=localStorage.getItem(RADIO_DAY_KEY); var o=r?JSON.parse(r):null; return (o&&typeof o==='object')?o:{}; }catch(e){ return {}; } }
function radioDaySave(o){ try{ localStorage.setItem(RADIO_DAY_KEY, JSON.stringify(o)); }catch(e){} }
function radioDayKey(d){ d=d||new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }

/* ============ Radio listening-time tracker (per calendar day, localStorage) ============ */
var LISTEN={ last:0, timer:0 };
function listenTodayKey(){
  var d=new Date();
  return 'listenSec:'+d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
}
function listenPrune(){
  try{
    var now=Date.now(), DAY=86400000, KEEP=90;
    for(var i=0;i<localStorage.length;i++){
      var k=localStorage.key(i);
      if(k && k.indexOf('listenSec:')===0 && k!==listenTodayKey()){
        var t=Date.parse(k.slice(10).replace(/-/g,'/'));
        if(!isNaN(t) && now-t>KEEP*DAY){ try{ localStorage.removeItem(k); }catch(e){} i--; }
      }
    }
  }catch(e){}
}
function listenAdd(sec){
  if(!(sec>0)) return;
  var k=listenTodayKey(), cur=0;
  try{ cur=parseFloat(localStorage.getItem(k))||0; }catch(e){}
  try{ localStorage.setItem(k, String(cur+sec)); }catch(e){}
  listenPrune();
}
function listenSecOf(ds){ try{ return parseFloat(localStorage.getItem('listenSec:'+ds))||0; }catch(e){ return 0; } }
function listenLastDays(n){
  var out=[], d=new Date();
  for(var i=n-1;i>=0;i--){
    var dd=new Date(d.getFullYear(), d.getMonth(), d.getDate()-i);
    var ds=dd.getFullYear()+'-'+String(dd.getMonth()+1).padStart(2,'0')+'-'+String(dd.getDate()).padStart(2,'0');
    out.push({ ds:ds, label:(dd.getMonth()+1)+'/'+dd.getDate(), sec:listenSecOf(ds) });
  }
  return out;
}
function listenTotalSec(){
  try{
    var sum=0;
    for(var i=0;i<localStorage.length;i++){
      var k=localStorage.key(i);
      if(k && k.indexOf('listenSec:')===0) sum+=parseFloat(localStorage.getItem(k))||0;
    }
    return Math.round(sum);
  }catch(e){ return 0; }
}
function fmtDur(sec){
  sec=Math.round(sec||0);
  if(sec<=0) return '0分';
  var h=Math.floor(sec/3600), m=Math.floor((sec%3600)/60);
  if(h>0) return h+'小时'+(m?m+'分':'');
  return m+'分';
}
// Timestamp-delta accumulation: survives background-tab interval throttling, but caps each tick
// so a long tab suspension (audio actually paused) is not falsely credited as listening time.
function listenTick(){
  var now=Date.now(), dt=(now-(LISTEN.last||now))/1000;
  LISTEN.last=now;
  if(dt>0 && dt<120) listenAdd(dt);
}
function listenTickStart(){
  if(LISTEN.timer) return;
  LISTEN.last=Date.now();
  LISTEN.timer=setInterval(listenTick, 5000);
}
function listenTickStop(){
  if(LISTEN.timer){ clearInterval(LISTEN.timer); LISTEN.timer=0; }
  if(LISTEN.last){ listenTick(); LISTEN.last=0; }
}
window.addEventListener('pagehide', listenTickStop);

/* ============ Floating word cloud (DOM drift + edge bounce + click) ============ */
var wcFloat={ raf:0, words:[], running:false, container:null, hover:false, byWord:{} };
var wcPlayed=false; // 本次页面会话是否点过 ▶ 播放（刷新即重置）：首次加载显示引导语，点过后不再显示
var WC_FLOW={ vx:0.22, vy:0.14 }; // 整体匀速流动：所有词共用同一速度向量，出界从对侧回绕
var WC_PAL=['#6366f1','#3b82f6','#10b981','#f59e0b','#8b5cf6','#ec4899','#06b6d4','#f97316','#14b8a6','#e11d48'];
function wcColorFor(name){ var s=0; for(var i=0;i<name.length;i++){ s=(s*31+name.charCodeAt(i))>>>0; } return WC_PAL[s%WC_PAL.length]; }

function wcPageVisible(){
  // 词云在「词汇探听」(page-soundlab) 页上；之前误判成 page-overview，导致停在该页时动画不跑
  var sl=document.getElementById('page-soundlab') || document.getElementById('page-overview');
  return !!sl && sl.classList.contains('active') && !document.hidden;
}

var wcTipEl=null;
function wcTip(){ if(!wcTipEl){ wcTipEl=document.createElement('div'); wcTipEl.className='wc-tip'; document.body.appendChild(wcTipEl); } return wcTipEl; }
function wcTipShow(sp, d){
  var e=(typeof lookupEntry==='function' && lookupEntry(d.name)) ? lookupEntry(d.name) : {};
  var t=wcTip();
  var html='<div><span class="wt-word">'+esc(d.name)+'</span><span class="wt-cnt">本次命中 '+(d.value||0)+' 次</span></div>';
  if(e.phonetic) html+='<div class="wt-phon">/'+esc(e.phonetic)+'/</div>';
  if(e.meaning) html+='<div class="wt-row"><span class="wt-k">释义</span>'+esc(e.meaning)+'</div>';
  if(e.memo) html+='<div class="wt-row wt-memo"><span class="wt-k">记忆</span>'+esc(e.memo)+'</div>';
  var ctx=String(d.ctx||'').trim();
  if(ctx){ if(ctx.length>200) ctx=ctx.slice(0,199).replace(/\s+\S*$/,'')+'…'; html+='<div class="wt-ctx"><span class="wt-k">原句</span>'+esc(ctx)+'</div>'; }
  t.innerHTML=html; t.classList.add('show');
  var r=sp.getBoundingClientRect();
  var tw=t.offsetWidth, th=t.offsetHeight;
  var left=r.left+r.width/2-tw/2;
  var top=r.top-th-8;
  if(top<6) top=r.bottom+8;
  if(left<6) left=6; else if(left+tw>window.innerWidth-6) left=window.innerWidth-tw-6;
  t.style.left=left+'px'; t.style.top=top+'px';
}
function wcTipHide(){ if(wcTipEl) wcTipEl.classList.remove('show'); }

// 为新词找一个尽量不与已挂载词重叠的位置：多次随机采样取首个空位，全被占则取重叠面积最小处
function wcPlaceFree(by, W, H, w0, h0){
  var occ=[], PAD=5;
  Object.keys(by).forEach(function(k){ var o=by[k]; if(o && o.el && o.el.parentNode && typeof o.x==='number') occ.push({x:o.x,y:o.y,w:o.w||0,h:o.h||0}); });
  function overlap(px,py){ var sum=0; for(var i=0;i<occ.length;i++){ var o=occ[i]; var ox=Math.min(px+w0+PAD,o.x+o.w+PAD)-Math.max(px-PAD,o.x-PAD); var oy=Math.min(py+h0+PAD,o.y+o.h+PAD)-Math.max(py-PAD,o.y-PAD); if(ox>0&&oy>0) sum+=ox*oy; } return sum; }
  var maxX=Math.max(1,(W-w0)), maxY=Math.max(1,(H-h0));
  var best={x:Math.random()*maxX, y:Math.random()*maxY}, bestOv=Infinity;
  for(var t=0;t<120;t++){
    var x=Math.random()*maxX, y=Math.random()*maxY, ov=overlap(x,y);
    if(ov<=0) return {x:x, y:y};
    if(ov<bestOv){ bestOv=ov; best={x:x, y:y}; }
  }
  return best;
}

function wcBuildFloat(){
  var box=document.getElementById('wordCloudFloat'); if(!box) return false;
  var wc=radioHitsList().slice(0,50);
  if(!wc.length){ if(wcPlayed) box.innerHTML=''; wcFloat.byWord={}; wcFloat.words=[]; return false; }
  var _em=box.querySelector('.wc-empty'); if(_em && _em.parentNode) _em.parentNode.removeChild(_em); // 词云出现后清掉提示语
  wcFloat.container=box;
  if(!wcFloat.byWord) wcFloat.byWord={};
  var by=wcFloat.byWord;
  var maxV=wc.reduce(function(m,d){ return Math.max(m, d.value||0); },0)||1;
  var W=box.clientWidth||600, H=box.clientHeight||360;
  var seen={}, list=[];
  wc.forEach(function(d){
    var key=d.name; seen[key]=1;
    var ratio=(d.value||0)/maxV;
    var fs=Math.round(13+ratio*29);   // 13..42px
    var fw=Math.round(400+ratio*500); // 命中越多越粗
    var color=wcColorFor(key);        // 稳定配色，刷新不跳色
    var o=by[key];
    if(!o){
      // 新词：建元素 + 随机落位；已存在的词保留原位置，绝不推倒重来
      var sp=document.createElement('span');
      sp.className='wc-word'; sp.innerHTML=esc(d.name)+'<span class="wc-spk" title="朗读">🔊</span>';
      sp.addEventListener('mouseenter', function(){ wcFloat.hover=true; wcTipShow(sp, sp._d); wcStopFloat(); });
      sp.addEventListener('mouseleave', function(){ wcFloat.hover=false; wcTipHide(); if(wcPageVisible()) wcStartFloat(); });
      sp.addEventListener('click', function(){ var dd=sp._d; try{ openWordDetail(dd.name,'本次电台命中 '+(dd.value||0)+' 次',[dd.name]); }catch(e){ console.error('wc click failed', e); } });
      var badge=sp.querySelector('.wc-spk');
      if(badge) badge.addEventListener('click', function(ev){ ev.stopPropagation(); speak(sp._d.name); });
      box.appendChild(sp);
      var w0=sp.offsetWidth||fs*String(d.name).length*0.6, h0=sp.offsetHeight||fs;
      var pos=wcPlaceFree(by, W, H, w0, h0); // 尽量落在不与现有词重叠的位置
      sp.style.transform='translate('+pos.x.toFixed(1)+'px,'+pos.y.toFixed(1)+'px)';
      o={ el:sp, x:pos.x, y:pos.y, w:w0, h:h0 };
      by[key]=o;
    } else if(!o.el.parentNode){
      box.appendChild(o.el); // 之前被空态 innerHTML 清掉，重新挂回（位置不变）
    }
    o.el.style.fontSize=fs+'px'; o.el.style.fontWeight=String(fw); o.el.style.color=color;
    o.el._d=d;
    o.w=o.el.offsetWidth||o.w; o.h=o.el.offsetHeight||o.h;
    list.push(o);
  });
  // 消失的词：移除 DOM，清出映射
  Object.keys(by).forEach(function(k){
    if(!seen[k]){ var o=by[k]; if(o && o.el && o.el.parentNode) o.el.parentNode.removeChild(o.el); delete by[k]; }
  });
  wcFloat.words=list;
  return true;
}

function wcStep(){
  var box=wcFloat.container;
  if(!box || !wcFloat.running){ wcFloat.running=false; return; }
  var W=box.clientWidth, H=box.clientHeight;
  if(W>0 && H>0){
    for(var i=0;i<wcFloat.words.length;i++){
      var o=wcFloat.words[i];
      o.x+=WC_FLOW.vx; o.y+=WC_FLOW.vy;
      if(o.x>W) o.x=-o.w; else if(o.x<-o.w) o.x=W;
      if(o.y>H) o.y=-o.h; else if(o.y<-o.h) o.y=H;
      o.el.style.transform='translate('+o.x.toFixed(1)+'px,'+o.y.toFixed(1)+'px)';
    }
  }
  wcFloat.raf=requestAnimationFrame(wcStep);
}

function wcStartFloat(){
  if(wcFloat.running) return;
  if(wcFloat.hover) return; // 悬停阅读时保持静止，不被刷新/重进唤醒
  if(!wcFloat.words.length){ if(!wcBuildFloat()) return; }
  wcFloat.running=true;
  wcFloat.raf=requestAnimationFrame(wcStep);
}

function wcStopFloat(){
  wcFloat.running=false;
  if(wcFloat.raf){ cancelAnimationFrame(wcFloat.raf); wcFloat.raf=0; }
}

function renderWordCloud(){
  var floatBox=document.getElementById('wordCloudFloat');
  var wc=radioHitsList();
  var sb=document.getElementById('wcSpeakBtn');
  if(sb && !sb._bound){
    sb._bound=true;
    sb.addEventListener('click', function(){
      if(ttsIsSpeaking()){ ttsStop(); sb.classList.remove('layui-btn-normal'); sb.classList.add('layui-btn-primary'); return; }
      var words=radioHitsList().slice(0,15).map(function(d){ return d.name; });
      if(!words.length){ toast('本次播放还没有命中词'); return; }
      speakSeq(words, 0.9);
    });
  }
  var rb=document.getElementById('wcResetBtn');
  if(rb && !rb._bound){
    rb._bound=true;
    rb.addEventListener('click', function(){
      radioSessionReset();          // 只清本次会话命中，累计排名 radioHitsTotal 保留
      _wcSig='';                    // 让节流刷新不会立刻把旧词画回来
      wcStopFloat(); wcFloat.byWord={}; wcFloat.words=[]; wcFloat.hover=false;
      renderWordCloud();
      toast('已重置本次命中词云');
    });
  }
  if(!wc.length){
    wcStopFloat(); wcFloat.byWord={}; wcFloat.words=[]; wcFloat.hover=false;
    if(floatBox) floatBox.innerHTML=wcPlayed ? '' : '<div class="wc-empty" style="padding:24px;color:#7a8699;font-size:13px;text-align:center;line-height:1.8">本次播放还没有电台命中词。<br>去「实时收听」点 ▶ 播放、再开 📝 实时字幕，识别到的词库里单词会自动汇总到这里。</div>';
    return;
  }
  wcStopFloat();
  if(floatBox){ floatBox.style.display=''; wcBuildFloat(); }
  if(wcPageVisible()) wcStartFloat();
}
function renderHitRank(){
  var el=document.getElementById('hitRankChart'); if(!el) return;
  if(!window.echarts){ el.innerHTML='<div class="hr-empty">图表加载失败（请检查网络）。</div>'; return; }
  var list=radioHitsTotalList().slice(0,15);
  if(!list.length){
    // 空态时不能把 echarts 实例留在已清空的容器上，否则下次进来会重复 init
    if(window.echarts && echarts.getInstanceByDom){ try{ var dead=echarts.getInstanceByDom(el); if(dead) dead.dispose(); }catch(e){} }
    el.innerHTML='<div class="hr-empty">还没有电台命中记录。<br>去「实时收听」点 ▶ 播放、开 📝 实时字幕，命中词会自动累计排名。</div>'; return;
  }
  // 只在容器里还是「空态提示」时才清空；echarts 自己渲染的 div/canvas 绝不能清（
  // 清一次 echarts 的 canvas 就没了，且 getInstanceByDom 仍然能拿到实例，
  // 后面 setOption 也不会再建画布 → 看起来就是“柱状图不显示了”）。
  if(el.children.length===1 && el.firstChild.className==='hr-empty') el.innerHTML='';
  var ch=mkChart('hitRankChart'); if(!ch) return;
  // 容器此前隐藏（切页/首屏）时 init 出来的是 0x0，先补一次正确尺寸再画
  try{ if(ch.getWidth&&(!ch.getWidth()||!ch.getHeight())) ch.resize(); }catch(e){}
  var medal=['#f59e0b','#94a3b8','#c2884f'];
  ch.setOption({
    tooltip:{show:false},
    grid:{left:44,right:16,top:24,bottom:60},
    xAxis:{type:'category',data:list.map(function(d){return d.name;}),
      axisLabel:{interval:0,rotate:35,fontSize:10,color:'#475569'},axisTick:{alignWithLabel:true}},
    yAxis:{type:'value',name:'次数',minInterval:1,axisLabel:{fontSize:11}},
    series:[{ type:'bar', data:list.map(function(d){return d.value;}), barMaxWidth:34,
      itemStyle:{borderRadius:[4,4,0,0],color:function(p){ return p.dataIndex<3?medal[p.dataIndex]:'#6366f1'; }},
      label:{show:true,position:'top',fontSize:10,color:'#64748b'} }]
  }, true);
  try{ ch.resize(); }catch(e){}
  ch.off('click');
  ch.on('click', function(p){ try{ if(ch.dispatchAction) ch.dispatchAction({type:'hideTip'}); }catch(e){} try{ speak(p.name); openWordDetail(p.name,'电台命中累计 '+(p.value||0)+' 次',[p.name]); }catch(e){ console.error('hitRank click failed', e); } });
}
function renderHitHeat(){
  var el=document.getElementById('hitHeatChart'); if(!el) return;
  var V=(window.VOCAB||[]).filter(function(x){ return x && !x.disabled; });
  if(!V.length){ el.innerHTML='<div class="hr-empty">词库尚未加载。</div>'; return; }
  var sel=document.getElementById('heatRange'); var rv=sel?String(sel.value):'all'; var winDays=(rv==='all')?null:(parseInt(rv,10)||0);
  var counts={};
  if(winDays===null){ counts=radioTotalLoad(); }
  else {
    var day=radioDayLoad(), now=new Date();
    for(var di=0;di<winDays;di++){ var d=new Date(now.getTime()); d.setDate(d.getDate()-di); var b=day[radioDayKey(d)]; if(!b) continue; for(var w in b){ var c=b[w]||0; if(c>0) counts[w]=(counts[w]||0)+c; } }
  }
  var winLabel = winDays===null ? '累计' : ('最近 '+winDays+' 天');
  var hitWords=0, maxHits=0, totalHits=0;
  for(var i=0;i<V.length;i++){ var h=counts[V[i].word]||0; if(h>0){ hitWords++; totalHits+=h; if(h>maxHits) maxHits=h; } }
  if(!hitWords){ el.innerHTML='<div class="hr-empty">'+winLabel+'还没有电台命中记录。<br>去「实时收听」点 ▶ 播放、开 📝 实时字幕，命中词会在全量词库上按分类点亮。</div>'; return; }

  // 按一级分类分组
  var byCat={};
  for(var i=0;i<V.length;i++){
    var w=V[i]; var key=w.catLabel||w.cat||'其他';
    (byCat[key]||(byCat[key]=[])).push(w);
  }
  var bands=Object.keys(byCat).map(function(k){
    var arr=byCat[k], sum=0;
    for(var j=0;j<arr.length;j++){ sum+=(counts[arr[j].word]||0); }
    return { label:k, words:arr, sum:sum };
  });
  bands.sort(function(a,b){ return (b.sum-a.sum) || (b.words.length-a.words.length); });

  // 配色：GitHub 贡献图 5 级绿色，0=未命中浅灰；命中按对数分档
  var GH_COLORS=['#ebedf0','#9be9a8','#40c463','#30a14e','#216e39'];
  var LOGMAX=Math.log(maxHits+1);
  function level(hits){ if(hits<=0) return 0; var t=Math.log(hits+1)/LOGMAX; if(t<=0.25)return 1; if(t<=0.5)return 2; if(t<=0.75)return 3; return 4; }

  // 布局
  var W=el.clientWidth||el.parentNode&&el.parentNode.clientWidth||900;
  if(W<200) W=900;
  var cs=11, gap=4, step=cs+gap, padL=10, padR=10, padT=8, labelH=22, rowGap=8;
  var cols=Math.max(8, Math.floor((W-padL-padR)/step));
  var cells=[], bandsLayout=[], y=padT;
  bands.forEach(function(bd){
    bandsLayout.push({ label:bd.label, count:bd.words.length, sum:bd.sum, y:y });
    y+=labelH;
    var rows=Math.ceil(bd.words.length/cols);
    bd.words.forEach(function(w,idx){
      var r=Math.floor(idx/cols), c=idx%cols;
      var x=padL+c*step, cy=y+r*step;
      var hits=counts[w.word]||0;
      cells.push({ x:x, y:cy, word:w.word, hits:hits, level:level(hits), meaning:w.meaning||'' });
    });
    y+=rows*step+rowGap;
  });
  var totalH=y+padT;

  // DOM：图例 + 滚动容器 + canvas
  el.innerHTML='';
  var legend=document.createElement('div');
  legend.style.cssText='display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:12px;color:#475569;margin-bottom:8px';
  legend.innerHTML='<span style="color:#94a3b8">共 '+V.length.toLocaleString()+' 词 · 已命中 '+hitWords.toLocaleString()+' 词 · '+winLabel+' '+totalHits.toLocaleString()+' 次 · 鼠标移到格子上看单词</span>'
    +'<span style="margin-left:auto;display:inline-flex;align-items:center;gap:4px;color:#7a8699">Less'
    +GH_COLORS.map(function(c){ return '<i style="width:11px;height:11px;background:'+c+';border-radius:2px;display:inline-block"></i>'; }).join('')
    +'More</span>';
  el.appendChild(legend);

  var scroll=document.createElement('div');
  scroll.style.cssText='max-height:560px;overflow-y:auto;overflow-x:hidden;position:relative';
  var canvas=document.createElement('canvas'); canvas.style.cssText='display:block;cursor:pointer';
  scroll.appendChild(canvas); el.appendChild(scroll);

  var dpr=window.devicePixelRatio||1;
  canvas.width=Math.round(W*dpr); canvas.height=Math.round(totalH*dpr);
  canvas.style.width=W+'px'; canvas.style.height=totalH+'px';
  var ctx=canvas.getContext('2d'); ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.clearRect(0,0,W,totalH);
  ctx.font='12px system-ui,"Microsoft YaHei",sans-serif'; ctx.textBaseline='middle';
  bandsLayout.forEach(function(b){ ctx.fillStyle='#334155'; ctx.fillText(b.label+'（'+b.count+' 词'+(b.sum>0?' · 命中 '+b.sum:'')+'）', padL, b.y+labelH/2); });
  function rr(c,x,y,w,h,r){ c.beginPath(); if(c.roundRect){ c.roundRect(x,y,w,h,r); } else { c.moveTo(x+r,y); c.arcTo(x+w,y,x+w,y+h,r); c.arcTo(x+w,y+h,x,y+h,r); c.arcTo(x,y+h,x,y,r); c.arcTo(x,y,x+w,y,r); c.closePath(); } }
  function drawCell(c){ ctx.fillStyle=GH_COLORS[c.level]; rr(ctx,c.x,c.y,cs,cs,2); ctx.fill(); }
  function drawRing(c){ ctx.strokeStyle='#216e39'; ctx.lineWidth=2; rr(ctx,c.x-1,c.y-1,cs+2,cs+2,3); ctx.stroke(); }
  for(var i=0;i<cells.length;i++){ drawCell(cells[i]); }
  var _hoverCell=null;

  // 悬停 tooltip + 点击
  var tip=document.getElementById('hrTip');
  if(!tip){ tip=document.createElement('div'); tip.id='hrTip'; tip.style.cssText='position:fixed;z-index:99999;pointer-events:none;background:#0f172a;color:#fff;padding:6px 9px;border-radius:6px;font-size:12px;line-height:1.5;box-shadow:0 4px 14px rgba(0,0,0,.25);max-width:260px;display:none'; document.body.appendChild(tip); }
  function cellAt(mx,my){ for(var i=0;i<cells.length;i++){ var c=cells[i]; if(mx>=c.x && mx<=c.x+cs && my>=c.y && my<=c.y+cs) return c; } return null; }
  canvas.addEventListener('mousemove', function(ev){
    var r=canvas.getBoundingClientRect(); var c=cellAt(ev.clientX-r.left, ev.clientY-r.top);
    if(c!==_hoverCell){ if(_hoverCell) drawCell(_hoverCell); _hoverCell=c; if(c) drawRing(c); }
    if(!c){ tip.style.display='none'; return; }
    tip.innerHTML='<b>'+esc(c.word)+'</b> <span style="color:#7ee787">'+(c.hits>0?('命中 '+c.hits+' 次'):'未命中')+'</span>'+(c.meaning?('<div style="color:#cbd5e1;margin-top:2px">'+esc(c.meaning)+'</div>'):'');
    tip.style.display='block';
    var lx=ev.clientX+14, ly=ev.clientY+14;
    if(lx+tip.offsetWidth>window.innerWidth-8) lx=ev.clientX-tip.offsetWidth-14;
    if(ly+tip.offsetHeight>window.innerHeight-8) ly=ev.clientY-tip.offsetHeight-14;
    tip.style.left=lx+'px'; tip.style.top=ly+'px';
  });
  canvas.addEventListener('mouseleave', function(){ if(_hoverCell){ drawCell(_hoverCell); _hoverCell=null; } tip.style.display='none'; });
  canvas.addEventListener('click', function(ev){
    var r=canvas.getBoundingClientRect(); var c=cellAt(ev.clientX-r.left, ev.clientY-r.top);
    if(!c) return; tip.style.display='none';
    try{ speak(c.word); openWordDetail(c.word,'电台命中 '+(c.hits||0)+' 次',[c.word]); }catch(e){ console.error('hitHeat click failed', e); }
  });
}
function renderBarChart(sort){
  var list=allGroups.slice();
  if(sort==='count')list.sort(function(a,b){return b.count-a.count;}); else list.sort(function(a,b){return a.collocation.localeCompare(b.collocation);});
  var top=list.slice(0,30); var max=top.length?top[0].count:1;
  var pal=['#3b82f6','#10b981','#f59e0b','#8b5cf6','#ec4899','#06b6d4','#f97316','#14b8a6','#a855f7','#e11d48','#84cc16','#6366f1'];
  document.getElementById('barList').innerHTML = top.map(function(g,i){ return '<div class="bar-row" data-k="'+g.collocation+'"><div class="bar-label" title="'+g.collocation+' ('+g.count+')">'+g.collocation+'</div><div class="bar-track"><div class="bar-fill" style="width:'+(g.count/max*100).toFixed(1)+'%;background:'+pal[i%pal.length]+'"></div></div><div class="bar-count">'+g.count+'</div></div>'; }).join('');
  document.querySelectorAll('#barList .bar-row').forEach(function(row,idx){ row.onclick=function(){ openModal(top[idx]); }; });
}

function renderTable(){
  var list=allGroups.slice();
  if(activePrepFilter) list=list.filter(function(g){ return g.collocation===activePrepFilter; });
  var search=document.getElementById('searchInput').value.toLowerCase();
  if(search) list=list.filter(function(g){ return g.collocation.indexOf(search)!==-1 || g.words.some(function(w){ return w.word.toLowerCase().indexOf(search)!==-1||w.sentence.toLowerCase().indexOf(search)!==-1; }); });
  list.sort(function(a,b){return b.count-a.count;});
  var showing=list.slice(0,tableLimit);
  document.getElementById('tableBody').innerHTML = showing.map(function(g){
    var prev=g.words.slice(0,4).map(function(w){return w.word;}).join(', '); if(g.words.length>4)prev+=' +'+(g.words.length-4);
    var bd=g.catBreakdown||{};
    var badges=CATEGORIES.filter(function(c){return bd[c.id];}).map(function(c){ return '<span class="cat-badge" style="background:'+c.color+'20;color:'+c.color+'" title="'+c.label+'">'+c.icon+' '+bd[c.id]+'</span>'; }).join(' ');
    return '<tr data-c="'+g.collocation+'"><td class="colloc-cell">'+g.collocation+'</td><td><b>'+g.count+'</b></td><td class="comp-cell">'+badges+'</td><td class="example-cell">'+prev+'</td><td class="example-cell">'+highlight(g.words[0].sentence, g.words[0].word.split(/\s+/)[0])+'</td></tr>';
  }).join('');
  document.querySelectorAll('#tableBody tr').forEach(function(tr,i){ tr.onclick=function(){ openModal(showing[i]); }; });
  document.getElementById('tableCount').textContent='显示 '+showing.length+' / 共 '+list.length+' 组';
  document.getElementById('loadMore').style.display = tableLimit<list.length?'':'none';
}

function populateFilter(){
  var sel=document.getElementById('catFilter'); sel.innerHTML='<option value="">全部介词</option>';
  allGroups.slice().sort(function(a,b){return b.count-a.count;}).forEach(function(g){ var o=document.createElement('option'); o.value=g.collocation; o.textContent=g.collocation+' ('+g.count+')'; sel.appendChild(o); });
}

/* ============ Layui Modal (via layer.open) ============ */
function openModal(group){
  if(!window.layer){ alert('详情组件加载失败，请稍后重试'); return; }
  var cat=CAT_MAP[group.category]||{label:group.category,color:'#7a8699'};
  var wordSet=new Set(); group.words.forEach(function(w){ wordSet.add(w.word.toLowerCase()); });
  var subCats=Object.keys(group.catBreakdown||{});
  var order=CATEGORIES.map(function(c){return c.id;});
  var byCat={};
  group.words.forEach(function(w){ var cid=w.category||'other'; (byCat[cid]=byCat[cid]||[]).push(w); });
  var catIds=order.filter(function(id){return byCat[id];});
  Object.keys(byCat).forEach(function(id){ if(catIds.indexOf(id)===-1)catIds.push(id); });
  var html='<div class="layer-body"><div class="layer-stats">'+
    '<div class="layer-stat"><div class="l">数量</div><div class="v">'+group.count+'</div></div>'+
    '<div class="layer-stat"><div class="l">细分类型</div><div class="v">'+subCats.length+'</div></div>'+
    '<div class="layer-stat"><div class="l">单词</div><div class="v">'+wordSet.size+'</div></div></div>';
  catIds.forEach(function(cid){
    var c=CAT_MAP[cid]||{label:'其他',color:'#7a8699'}; var items=byCat[cid];
    html+='<div class="subcat-header"><span class="subcat-dot" style="background:'+c.color+'"></span><span class="subcat-label">'+c.label+'</span><span class="subcat-count" style="color:'+c.color+'">'+items.length+'</span></div>';
    items.forEach(function(w){ html+='<div class="example-item" style="border-left-color:'+c.color+'"><div class="example-word" style="color:'+c.color+'">'+w.word+'</div><div class="example-sentence">'+highlight(w.sentence, w.word.split(/\s+/)[0])+'</div></div>'; });
  });
  html+='</div>';
  layer.open({ type:1, title:'<b>'+group.collocation+'</b>', area:['720px','78%'], content:html, shadeClose:true });
}

/* ============ Init calls (each guarded so no cascade crash) ============ */
try{ renderStats(); }catch(e){ console.error('renderStats failed', e); }
try{ renderCatChart(); }catch(e){ console.error('renderCatChart failed', e); }
try{ renderWordCloud(); }catch(e){ console.error('renderWordCloud failed', e); }
try{ renderBarChart('count'); }catch(e){ console.error('renderBarChart failed', e); }
try{ populateFilter(); }catch(e){ console.error('populateFilter failed', e); }
try{ renderTable(); }catch(e){ console.error('renderTable failed', e); }

/* ============ Event bindings (guarded — a missing element won't abort the script) ============ */
function _on(id, evt, fn){ var el=document.getElementById(id); if(el) el.addEventListener(evt, fn); }
_on('searchInput','input', function(){ tableLimit=50; renderTable(); });
_on('catFilter','change', function(e){ activePrepFilter=e.target.value; tableLimit=50; renderTable(); });
_on('loadMore','click', function(){ tableLimit+=50; renderTable(); });
_on('barSort','click', function(e){
  var btn=e.target.closest('button'); if(!btn)return;
  document.querySelectorAll('#barSort button').forEach(function(b){ b.classList.remove('layui-btn'); b.classList.add('layui-btn-primary'); });
  btn.classList.remove('layui-btn-primary'); btn.classList.add('layui-btn');
  currentSort=btn.dataset.sort; renderBarChart(currentSort);
});
/* sidebar collapse is handled by the delegated listener bound near the top of this IIFE */

/* ============ Entry lookup + word detail (used by roots/traps/extras) ============ */
var ENTRY_FULL={};
(window.VOCAB||[]).forEach(function(v){ if(v&&v.word&&!v.disabled) ENTRY_FULL[String(v.word).toLowerCase()]={ word:v.word, sentence:v.sentence, meaning:v.meaning||'', memo:v.memo||'', phonetic:v.phonetic||'' }; });
function lookupEntry(w){ var k=String(w).toLowerCase(); if(ENTRY_FULL[k])return ENTRY_FULL[k]; var cands=[k.replace(/ies$/,'y'),k.replace(/es$/,''),k.replace(/s$/,''),k.replace(/ed$/,''),k.replace(/d$/,'')]; for(var i=0;i<cands.length;i++){ if(cands[i]&&ENTRY_FULL[cands[i]])return ENTRY_FULL[cands[i]]; } return null; }
/* ---- per-word profile + radar (for word detail modal) ---- */
function syllEst(v){
  if(v&&v.phonetic){ var g=String(v.phonetic).replace(/[ˈˌ]/g,'').match(/[aeiouəɛæɒɔʊɪuːɜ]/g); if(g&&g.length) return g.length; }
  var w=String((v&&v.word)||'').toLowerCase(); var m=w.match(/[aeiouy]+/g); var n=m?m.length:0; if(/[^aeiou]e$/.test(w)&&n>1)n--; return Math.max(1,n);
}
function famSizeOf(wl){
  var d=rootsData(); if(!d) return 0; var n=0;
  allAffixGroups(d).forEach(function(g){ if((g.words||[]).some(function(x){ return String(x).toLowerCase()===wl; })) n+=(g.count||0); });
  return n;
}
function confCount(wl){
  var cs=(extrasData()||{}).confusables||[]; var n=0;
  cs.forEach(function(p){ if(String(p.a).toLowerCase()===wl||String(p.b).toLowerCase()===wl) n++; });
  return n;
}
function proxyScore(word, fam){
  var w=String(word).toLowerCase(); var COMMON='etaoinshrdlucmfwypvbgkjqxz'; var lp=Math.pow(w.length,1.6); var ls=0;
  for(var i=0;i<w.length;i++){ ls+=(COMMON.indexOf(w.charAt(i))>=0?2:1); }
  return (ls*3+Math.min(60,fam||0))/lp*100;
}
function wordProfile(word){
  var e=lookupEntry(word)||{word:word}; var wl=String(word).toLowerCase();
  var len=String(e.word||word).replace(/\s/g,'').length;
  var syl=syllEst(e); var fam=famSizeOf(wl); var conf=confCount(wl);
  var commonN=Math.min(100, Math.round(proxyScore(e.word||word, fam)));
  var norm=[ Math.min(100,Math.round(len/16*100)), Math.min(100,Math.round(syl/6*100)),
             Math.min(100,Math.round(fam/40*100)), commonN, Math.min(100,Math.round(conf/4*100)) ];
  var tip='<b>'+(e.word||word)+'</b><br/>词长 '+len+' 字母 · 音节 '+syl+'<br/>词族规模 '+fam+' 词 · 常用度 '+commonN+'<br/>易混词 '+conf+' 对';
  return { word:e.word||word, norm:norm, tip:tip };
}
function renderWordRadar(word, el){
  if(!window.echarts || !el) return;
  var chart=(echarts.getInstanceByDom&&echarts.getInstanceByDom(el))||echarts.init(el);
  if(!Array.isArray(EC))EC=[]; if(EC.indexOf(chart)===-1)EC.push(chart);
  var p=wordProfile(word);
  chart.setOption({
    tooltip:{ formatter:function(){ return p.tip; } },
    radar:{ triggerEvent:false, indicator:[{name:'词长',max:100},{name:'音节',max:100},{name:'家族规模',max:100},{name:'常用度',max:100},{name:'易混词',max:100}],
      radius:'64%', center:['50%','55%'], splitNumber:4,
      axisName:{ color:'#475569', fontSize:11 }, splitArea:{ areaStyle:{ color:['rgba(248,250,252,0.5)','rgba(238,242,255,0.5)'] } },
      axisLine:{ lineStyle:{ color:'#e2e8f0' } }, splitLine:{ lineStyle:{ color:'#e2e8f0' } } },
    series:[{ type:'radar', symbolSize:4, lineStyle:{ color:'#6366f1', width:2 }, itemStyle:{ color:'#6366f1' },
      areaStyle:{ color:'rgba(99,102,241,.25)' }, data:[{ value:p.norm, name:p.word }] }]
  });
}
function synPos(m){ m=String(m||''); var h=m.match(/^\s*(n|v|vt|vi|a|adj|adv|prep|conj|pron|num|int|aux|art)\./i); return h?h[1].toLowerCase():''; }
function synPosNorm(p){ return ({vt:'v',vi:'v',adj:'a'})[p]||p; }
function synIndexOf(word){ var V=window.VOCAB||[], wl=String(word).toLowerCase(); for(var i=0;i<V.length;i++){ if(String(V[i].word).toLowerCase()===wl) return i; } return -1; }
function ensureVectors(){ return freqEnsureVecs(); }
/* Get same-POS semantic neighbours for a word that already exists in VOCAB (fully offline via vectors.js).
   排序加权：同分类(subLabel) 的强烈优先，其次同词根/词干，避免 centrifuge/relapse 这种纯向量噪声。 */
function synNeighbors(word, limit){
  limit = limit || 8;
  var V=window.VOCAB||[]; var qi=synIndexOf(word);
  if(qi<0) return Promise.resolve({found:false});
  return ensureVectors().then(function(){
    var dim=SEM.dim, i8=SEM.vecs, n=SEM.n||V.length;
    var qpos=synPosNorm(synPos(V[qi].meaning));
    var qsub=V[qi].subLabel||'';
    var qw=String(V[qi].word||'').toLowerCase();
    var qb=qi*dim, scored=[];
    for(var k=0;k<n;k++){
      if(k===qi) continue;
      if(qpos && synPosNorm(synPos(V[k].meaning))!==qpos) continue;
      var kb=k*dim, dot=0;
      for(var d=0;d<dim;d++){ dot+=i8[qb+d]*i8[kb+d]; }
      var sim=dot/127/127;
      if(sim<0.55) continue;
      var sub=String(V[k].subLabel||'');
      var w2=String(V[k].word||'').toLowerCase();
      var sameSub = qsub && sub===qsub;
      // 同子类大幅加分（同义词大多同组）；同词干/同前缀少量加分 → 把 centrifuge 这类噪声排到后面
      var score = sim;
      if(sameSub) score += 0.25;
      var pre=0; while(pre<qw.length&&pre<w2.length&&qw[pre]===w2[pre]) pre++;
      if(pre>=4) score += 0.05;
      // 同组优先入选，其次按 sim
      scored.push({ word:V[k].word, meaning:V[k].meaning||'', sim:sim, sameSub:sameSub, score:score });
    }
    // 先同子类（按 sim），再其余（按 sim），避免同组被噪声挤掉
    scored.sort(function(a,b){
      if(a.sameSub!==b.sameSub) return a.sameSub?-1:1;
      return b.sim-a.sim;
    });
    var sameSubList=scored.filter(function(x){return x.sameSub;});
    var rest=scored.filter(function(x){return !x.sameSub;});
    var out=sameSubList.slice(0,Math.min(limit,sameSubList.length)).concat(rest.slice(0,Math.max(0,limit-sameSubList.length)));
    return { found:true, qpos:qpos, list:out };
  });
}
/* ---- curated IELTS paraphrase clusters (window.IELTS_PARA) ---- */
var PARA_IDX=null;
function paraIndex(){ if(PARA_IDX) return PARA_IDX; PARA_IDX={}; var P=window.IELTS_PARA; if(!P||!P.clusters) return PARA_IDX;
  P.clusters.forEach(function(c,ci){ c.en.forEach(function(w){ String(w).split('↔').forEach(function(s){ var k=s.trim().toLowerCase(); if(k) (PARA_IDX[k]||(PARA_IDX[k]=[])).push(ci); }); }); });
  return PARA_IDX; }
function paraClusters(word){ var P=window.IELTS_PARA; if(!P||!P.clusters) return []; var cs=paraIndex()[String(word).toLowerCase()]||[]; var out=[],seen={}; cs.forEach(function(i){ if(!seen[i]){seen[i]=1;out.push(P.clusters[i]);} }); return out; }
/* Robustly extract a short Chinese gloss for a synonym chip. Handles definitions
   that begin with a bracketed qualifier (（法律）/（多含贬义）/ <正式> …), which previously
   made the split return an empty string. */
function synGloss(gloss){
  if(!gloss) return '';
  var s=String(gloss).replace(/^\s*[a-z]+\.\s*/i,'');
  var m;
  while((m=s.match(/^\s*[（(【\[<][^）)】\]>]*[）)】\]>]\s*/))){ s=s.slice(m[0].length); }
  var parts=s.split(/[；;（(]/), seg='';
  for(var i=0;i<parts.length;i++){ if(parts[i].trim()){ seg=parts[i].trim(); break; } }
  return seg.slice(0,14);
}
function synChip(w,sim,gloss){
  var g=gloss?('<span class="syn-g">'+esc(synGloss(gloss))+'</span>'):'';
  return '<span class="syn-chip syn-syn" data-word="'+esc(w)+'" title="'+esc(w)+'"><span class="syn-w">'+esc(w)+'</span>'+
    '<button type="button" class="spk" data-say="'+esc(w)+'" title="朗读">🔊</button>'+g+(sim?'<span class="syn-sim">'+esc(sim)+'</span>':'')+'</span>';
}
function bindSynChips(box, fromWord){
  box.querySelectorAll('.syn-chip[data-word]').forEach(function(c){
    c.addEventListener('click', function(e){ if(e.target.classList.contains('spk')) return; var w=c.dataset.word; try{ openWordDetail(w,'同义替换 · 来自「'+fromWord+'」',[w]); }catch(err){ console.error(err); } });
  });
}
function synSemanticInto(word, mount, done, exclude){
  mount.innerHTML='<div class="syn-loading">智能匹配中…</div>';
  synNeighbors(word, 8).then(function(r){
    if(!r.found || !r.list.length){ mount.innerHTML='<div class="syn-empty">没有足够相近的同词性语义近邻。</div>'; if(done)done(); return; }
    var list=r.list;
    if(exclude && exclude.length){
      var ex={}; exclude.forEach(function(w){ ex[String(w).toLowerCase()]=1; });
      var f=list.filter(function(x){ return !ex[String(x.word).toLowerCase()]; });
      if(f.length) list=f;
    }
    mount.innerHTML='<div class="syn-list">'+list.map(function(x){ return synChip(x.word, Math.round(x.sim*100)+'%', x.meaning); }).join('')+'</div>';
    bindSynChips(mount, word); if(done)done();
  }).catch(function(e){ mount.innerHTML='<div class="syn-empty">语义近邻加载失败：'+esc(e.message||e)+'</div>'; if(done)done(); });
}
function renderSynBlock(word, box){
  if(!box) return;
  var wl=String(word).toLowerCase();
  var clusters=paraClusters(word);
  var curatedWords={};
  var curatedHtml='';
  clusters.forEach(function(c){
    var tags=(c.tag&&c.tag.length)?'<span class="syn-tag">'+esc(c.tag.join(' · '))+'</span>':'';
    if(c.pos==='form'){
      var rows=c.en.map(function(s){ return '<span class="syn-chip syn-form">'+esc(s)+'</span>'; }).join('');
      curatedHtml+='<div class="syn-grp"><div class="syn-grp-h">🔀 词形转换 · '+esc(c.zh)+' '+tags+'</div><div class="syn-list">'+rows+'</div></div>';
      return;
    }
    var others=c.en.filter(function(w){ return String(w).toLowerCase()!==wl; });
    others.forEach(function(w){ curatedWords[w.toLowerCase()]=1; });
    var chips=others.map(function(w){
      var gi=synIndexOf(w), gl=(gi>=0&&window.VOCAB[gi])?(window.VOCAB[gi].meaning||''):(c.zh||'');
      return synChip(w,'',gl);
    }).join('');
    curatedHtml+='<div class="syn-grp"><div class="syn-grp-h">📘 替换簇「'+esc(c.zh)+'」 '+tags+'</div><div class="syn-list">'+chips+'</div></div>';
  });

  // Case A: no curated cluster → try semantic automatically
  if(!curatedHtml){
    if(synIndexOf(word)<0){ box.innerHTML='<div class="syn-empty">这个词暂无同义替换。</div>'; return; }
    box.innerHTML='<div class="syn-grp"><div class="syn-grp-h">🧩 语义近义（同词性·仅供参考）</div><div class="synSem"><div class="syn-loading">智能匹配准备中…</div></div></div>';
    synSemanticInto(word, box.querySelector('.synSem'), null, Object.keys(curatedWords)); return;
  }

  // Case B: curated exists → render it, plus optional lazy "展开语义近义"
  var extra='';
  if(synIndexOf(word)>=0){
    extra='<div style="margin-top:8px"><button type="button" class="syn-more">🧠 展开更多语义近义</button><div class="synSem" style="margin-top:8px"></div></div>';
  }
  box.innerHTML=curatedHtml+extra+'<div class="syn-note">替换簇来自人工整理的雅思改写库，请按语境取舍。</div>';
  bindSynChips(box, word);
  var mb=box.querySelector('.syn-more');
  if(mb){ mb.addEventListener('click', function(){ mb.remove(); synSemanticInto(word, box.querySelector('.synSem'), null, Object.keys(curatedWords)); }); }
}
function openWordDetail(title,subtitle,words,notes){
  if(!window.layer){ alert('详情组件加载失败'); return; }
  var uniq=[], seen={}; words.forEach(function(w){ var k=String(w).toLowerCase(); if(!seen[k]){seen[k]=1;uniq.push(w);} });
  var html='<div class="layer-body"><div class="layer-stats">'+
    '<div class="layer-stat"><div class="l">单词</div><div class="v">'+uniq.length+'</div></div>'+
    (subtitle?'<div class="layer-stat"><div class="l">备注</div><div class="v" style="font-size:14px">'+subtitle+'</div></div>':'')+'</div>';
  var primary=uniq.length?uniq[0]:null;
  var hasRadar=primary && window.echarts;
  if(hasRadar){ var bgWord=String(primary).replace(/["\\]/g,''); var imgUrl='images/'+bgWord+'.webp'; html+='<div style="position:relative;overflow:hidden;border:1px solid #e8edf5;border-radius:8px;padding:6px 8px 2px;margin-bottom:12px;background:#fff"><div style="position:absolute;top:0;left:0;right:0;bottom:0;background:url(\"'+imgUrl+'\") center/cover no-repeat;opacity:.5"></div><div style="position:relative;display:flex;justify-content:space-between;align-items:flex-start;gap:8px;padding:4px 2px 0"><div style="font-size:12px;color:#64748b;font-weight:600">词形画像 · '+esc(primary)+' <button type="button" class="spk spk-lg" data-say="'+esc(primary)+'" title="朗读单词">🔊</button></div><img src="'+imgUrl+'" alt="'+esc(primary)+'" onerror="this.style.display=\'none\'" style="width:96px;height:96px;object-fit:cover;border-radius:10px;border:1px solid rgba(0,0,0,.08);background:#fff;flex:0 0 auto"></div><div class="wordRadar" style="position:relative;width:100%;height:270px"></div></div>'; }
  uniq.forEach(function(w){
    var e=lookupEntry(w); var note=(notes&&notes[w])?'<span style="font-size:11px;color:#94a3b8;margin-left:8px">'+notes[w]+'</span>':'';
    var sentHtml='', meanHtml='';
    if(e&&e.sentence){ try{ sentHtml=highlight(String(e.sentence), String(e.word).split(/\s+/)[0]); }catch(err){ sentHtml=String(e.sentence); } }
    if(e&&e.meaning) meanHtml='<div class="example-meaning">'+e.meaning+'</div>';
    var memoHtml='';
    if(e&&e.memo){ memoHtml='<div class="example-memo"><span class="memo-tag">🧠 记忆技巧</span><span class="memo-txt">'+esc(e.memo)+'</span></div>'; }
    var wSpk='<button type="button" class="spk" data-say="'+esc(w)+'" title="朗读">🔊</button>';
    var sSpk=(e&&e.sentence)?'<button type="button" class="spk" data-say="'+esc(e.sentence)+'" title="朗读例句">🔊</button>':'';
    html+='<div class="example-item" style="border-left-color:#1e9fff"><div class="example-word" style="color:#1e293b">'+w+wSpk+note+'</div>'+(sentHtml?'<div class="example-sentence">'+sentHtml+' '+sSpk+'</div>'+meanHtml:'<div class="example-sentence" style="color:#94a3b8">（词库中未找到例句）</div>')+memoHtml+'</div>';
  });
  html+='</div>';
  layer.open({ type:1, title:'<b>'+title+'</b>', area:['680px','78%'], content:html, shadeClose:true,
    success:function(layero){ var root=(layero&&layero[0])?layero[0]:document;
      if(hasRadar){ var rel=root.querySelector('.wordRadar'); try{ renderWordRadar(primary, rel); }catch(err){ console.error('radar failed', err); } } } });
}

/* ============ Page switcher (nav) ============ */
function switchPage(page){
  ['overview','roots','traps','wordweb','soundlab','errorlab','practice','review','freq','admin'].forEach(function(p){
    var el=document.getElementById('page-'+p); if(el) el.classList.toggle('active', p===page);
  });
  document.querySelectorAll('.layui-nav-tree .layui-nav-item').forEach(function(li){
    li.classList.toggle('layui-this', li.dataset.page===page);
  });
  if(page!=='soundlab'){ try{ liveStop(); podStop(); }catch(e){} }
  if(page==='roots') renderRootsPage(true);
  if(page==='traps') renderTrapsPage(true);
  if(page==='wordweb') renderWordWeb();
  if(page==='soundlab') renderSoundLab();
  if(page==='errorlab') renderErrorLab();
  if(page==='practice') renderPractice();
  if(page==='review') renderReview();
  if(page==='freq') renderFreqPage();
  if(page==='admin') renderAdminPage();
  if(page!=='soundlab'){ wcStopFloat(); }
  else { try{ renderWordCloud(); }catch(e){ console.error(e); } wcStartFloat(); }
  try{ history.replaceState(null,'','#'+page); }catch(err){}
  var body=document.querySelector('.layui-body'); if(body) body.scrollTop=0;
}
document.querySelectorAll('.layui-nav-tree .layui-nav-item').forEach(function(li){
  var a=li.querySelector('a'); if(a) a.addEventListener('click', function(e){ e.preventDefault(); switchPage(li.dataset.page); });
});
var hl=document.getElementById('homeLink'); if(hl) hl.addEventListener('click', function(){ switchPage('overview'); });

/* ============ Roots page logic (unchanged from before) ============ */
var ROOT_COLORS={root:'#6366f1',prefix:'#f59e0b',suffix:'#10b981'};
var ROOT_TYPE_LABEL={root:'词根',prefix:'前缀',suffix:'后缀'};
var rootTypeChart=null, rootTypeFilter='all', rootSearch='', rootLimit=50, rootsRendered=false;
function rootsData(){ return window.VOCAB_ROOTS||null; }
function allAffixGroups(d){ return [].concat(d.groups||[],d.suffixGroups||[]); }
function renderRootsPage(force){
  var d=rootsData();
  if(!d){ document.getElementById('rootStatsGrid').innerHTML=''; document.getElementById('rootTableBody').innerHTML='<tr><td colspan="6" style="padding:20px;color:#b91c1c">词根数据暂不可用，请稍后重试。</td></tr>'; return; }
  if(rootsRendered&&!force)return; rootsRendered=true;
  renderRootStats(d); renderRootTypeChart(d); renderSankey(); renderRootBars(d); renderRootTable(d);
}
function renderRootStats(d){
  var all=allAffixGroups(d);
  var roots=all.filter(function(g){return g.type==='root';}), prefixes=all.filter(function(g){return g.type==='prefix';}), suffixes=all.filter(function(g){return g.type==='suffix';});
  function cov(l){ var s={}; l.forEach(function(g){ g.words.forEach(function(w){ s[w.toLowerCase()]=1; }); }); return Object.keys(s).length; }
  var cards=[
    {label:'词汇总量',value:d.total,sub:'词库收录的单词总数'},
    {label:'词根分组',value:roots.length,sub:'覆盖 '+cov(roots)+' 个单词'},
    {label:'前缀分组',value:prefixes.length,sub:'覆盖 '+cov(prefixes)+' 个单词'},
    {label:'后缀分组',value:suffixes.length,sub:'覆盖 '+cov(suffixes)+' 个单词'}
  ];
  document.getElementById('rootStatsGrid').innerHTML=cards.map(function(s){ return '<div class="layui-col-md3"><div class="layui-card"><div class="layui-card-body stat-card"><div class="lbl">'+s.label+'</div><div class="val">'+Number(s.value).toLocaleString()+'</div><div class="sub">'+s.sub+'</div></div></div></div>'; }).join('');
}
function renderRootTypeChart(d){
  var all=allAffixGroups(d); var sets={root:{},prefix:{},suffix:{}};
  all.forEach(function(g){ (g.words||[]).forEach(function(w){ sets[g.type]&&(sets[g.type][w.toLowerCase()]=1); }); });
  var r=Object.keys(sets.root).filter(function(w){return !sets.prefix[w]&&!sets.suffix[w];});
  var p=Object.keys(sets.prefix).filter(function(w){return !sets.root[w]&&!sets.suffix[w];});
  var s=Object.keys(sets.suffix).filter(function(w){return !sets.root[w]&&!sets.prefix[w];});
  var labels=['仅词根','仅前缀','仅后缀']; var data=[r.length,p.length,s.length]; var colors=[ROOT_COLORS.root,ROOT_COLORS.prefix,ROOT_COLORS.suffix];
  if(!window.Chart){ document.getElementById('rootTypePills').innerHTML='<span style="color:#b91c1c">图表加载失败</span>'; return; }
  if(rootTypeChart)rootTypeChart.destroy();
  rootTypeChart=new Chart(document.getElementById('rootTypeChart'),{ type:'doughnut', data:{labels:labels,datasets:[{data:data,backgroundColor:colors,borderWidth:2,borderColor:'#fff',hoverOffset:6}]}, options:{ responsive:true, maintainAspectRatio:false, cutout:'60%', onClick:function(evt,els){ if(!els||!els.length)return; var t=['root','prefix','suffix'][els[0].index]; openTypeGroupDetail(t,d); }, plugins:{legend:{position:'bottom',labels:{padding:12,font:{size:11}}}} } });
  document.getElementById('rootTypePills').innerHTML=labels.map(function(l,i){ return '<button class="pill" data-type="'+['root','prefix','suffix'][i]+'"><span class="dot" style="background:'+colors[i]+'"></span>'+l+' '+data[i]+'</button>'; }).join('');
  document.querySelectorAll('#rootTypePills .pill').forEach(function(pl){ pl.onclick=function(){ openTypeGroupDetail(pl.dataset.type,d); }; });
}
function openTypeGroupDetail(type,d){ var list=allAffixGroups(d).filter(function(g){return g.type===type;}); var words=[]; list.forEach(function(g){ words=words.concat(g.words||[]); }); openWordDetail(ROOT_TYPE_LABEL[type]+' 覆盖的全部单词',list.length+' 组',words,null); }
function renderSankey(){
  var el=document.getElementById('rootSankey'); if(!el) return;
  var sk=(extrasData()||{}).sankey||{nodes:[],links:[]};
  if(!window.echarts){ notReady('rootSankey','图表加载失败（请检查网络）。'); return; }
  if(!sk.links||!sk.links.length){ notReady('rootSankey','构词流向数据暂不可用。'); return; }
  var chart=mkChart('rootSankey'); if(!chart) return;
  chart.setOption({
    tooltip:{ trigger:'item', triggerOn:'mousemove', formatter:function(p){ return p.dataType==='edge'?(p.data.source+' → '+p.data.target+'（'+p.data.value+'）'):('<b>'+p.name+'</b>'); } },
    series:[{ type:'sankey', left:16, right:140, top:16, bottom:16, nodeWidth:16, nodeGap:10,
      draggable:true, emphasis:{ focus:'adjacency' },
      lineStyle:{ color:'gradient', curveness:0.5, opacity:0.42 },
      label:{ fontSize:11, color:'#334155' },
      levels:[{ depth:0, itemStyle:{color:'#6366f1'} },{ depth:1, itemStyle:{color:'#f59e0b'} },{ depth:2, itemStyle:{color:'#10b981'} }],
      data:sk.nodes, links:sk.links }]
  });
}
function rootList(d){ var list=allAffixGroups(d).slice(); if(rootTypeFilter!=='all')list=list.filter(function(g){return g.type===rootTypeFilter;}); if(rootSearch){ var s=rootSearch.toLowerCase(); list=list.filter(function(g){ return g.form.indexOf(s)!==-1||(g.gloss||'').indexOf(s)!==-1||g.words.some(function(w){return w.toLowerCase().indexOf(s)!==-1;}); }); } list.sort(function(a,b){return b.count-a.count;}); return list; }
function posLabel(g){ if(g.type!=='suffix')return g.source||''; var m={n:'名词',v:'动词',adj:'形容词',adv:'副词'}; return m[g.source]||g.source||''; }
function lengthBars(ld){ if(!ld)return '—'; var keys=['3-5','6-8','9-11','12+']; var max=Math.max.apply(null,keys.map(function(k){return ld[k]||0;}))||1; return keys.map(function(k){ var v=ld[k]||0; if(!v)return ''; var w=Math.max(3,Math.round(v/max*34)); return '<span title="'+k+' 字母：'+v+' 词" style="display:inline-block;background:#6366f1;opacity:.75;height:9px;width:'+w+'px;border-radius:2px;margin-right:3px;vertical-align:middle"></span>'; }).join('')+'<span style="margin-left:4px">'+g_total(ld)+'</span>'; }
function g_total(ld){ return (ld['3-5']||0)+(ld['6-8']||0)+(ld['9-11']||0)+(ld['12+']||0); }
function renderRootBars(d){
  var top=rootList(d).slice(0,20); var max=top.length?top[0].count:1;
  document.getElementById('rootBarList').innerHTML = top.map(function(g){
    return '<div class="bar-row" data-f="'+g.form+'"><div class="bar-label" title="'+g.form+' — '+g.gloss+'">'+g.form+'<span style="font-size:11px;color:#94a3b8;margin-left:6px">'+(g.gloss||'')+'</span></div><div class="bar-track"><div class="bar-fill" style="width:'+(g.count/max*100).toFixed(1)+'%;background:'+(ROOT_COLORS[g.type]||'#7a8699')+'"></div></div><div class="bar-count">'+g.count+'</div></div>';
  }).join('');
  document.querySelectorAll('#rootBarList .bar-row').forEach(function(row,i){ row.onclick=function(){ var g=top[i]; openWordDetail(g.form+'  ·  '+(g.gloss||ROOT_TYPE_LABEL[g.type]), g.count+' 个词', g.words||[], null); }; });
}
function renderRootTable(d){
  var list=rootList(d); var showing=list.slice(0,rootLimit);
  document.getElementById('rootTableBody').innerHTML = showing.map(function(g){
    var color=ROOT_COLORS[g.type]||'#7a8699';
    return '<tr data-f="'+g.form+'"><td class="colloc-cell">'+g.form+'</td><td><span class="cat-badge" style="background:'+color+'20;color:'+color+'">'+(ROOT_TYPE_LABEL[g.type]||g.type)+'</span></td><td>'+(g.gloss||'—')+' <span style="color:#94a3b8;font-size:11px">'+posLabel(g)+'</span></td><td><b>'+g.count+'</b></td><td style="white-space:nowrap;font-size:12px;color:#5c6a80">'+lengthBars(g.lengthDist)+'</td><td class="example-cell">'+(g.words||[]).slice(0,10).join(', ')+((g.words||[]).length>10?' +'+(g.words.length-10):'')+'</td></tr>';
  }).join('');
  document.querySelectorAll('#rootTableBody tr').forEach(function(tr,i){ tr.onclick=function(){ var g=showing[i]; openWordDetail(g.form+'  ·  '+(g.gloss||ROOT_TYPE_LABEL[g.type]), g.count+' 个词', g.words||[], null); }; });
  document.getElementById('rootTableCount').textContent='显示 '+showing.length+' / 共 '+list.length+' 组';
  document.getElementById('rootLoadMore').style.display=rootLimit<list.length?'':'none';
}
document.getElementById('rootTypeFilter').addEventListener('click', function(e){
  var btn=e.target.closest('button'); if(!btn)return;
  document.querySelectorAll('#rootTypeFilter button').forEach(function(b){ b.classList.remove('layui-btn'); b.classList.add('layui-btn-primary'); });
  btn.classList.remove('layui-btn-primary'); btn.classList.add('layui-btn');
  rootTypeFilter=btn.dataset.type; var d=rootsData(); if(d){ renderRootBars(d); renderRootTable(d); }
});
document.getElementById('rootTypeSelect').addEventListener('change', function(e){ rootTypeFilter=e.target.value||'all'; rootLimit=50; var d=rootsData(); if(d){ renderRootBars(d); renderRootTable(d); } });
document.getElementById('rootSearchInput').addEventListener('input', function(e){ rootSearch=e.target.value.trim(); rootLimit=50; var d=rootsData(); if(d){ renderRootBars(d); renderRootTable(d); } });
document.getElementById('rootLoadMore').addEventListener('click', function(){ rootLimit+=50; var d=rootsData(); if(d) renderRootTable(d); });

/* ============ Traps page logic ============ */
var TRAP_COLORS={'双字母':'#ef4444','不发音':'#8b5cf6','易错组合':'#f59e0b'};
var trapTypeChart=null, trapFilter='', trapSearch='', trapsRendered=false;
function trapsData(){ return (rootsData()||{}).trapGroups||[]; }
function renderTrapsPage(force){
  var gs=trapsData();
  if(trapsRendered&&!force)return; trapsRendered=true;
  renderTrapStats(gs); renderTrapChart(gs); renderTrapBars(gs); populateTrapFilter(gs); renderTrapTable(gs);
}
function renderTrapStats(gs){
  var all={}; gs.forEach(function(g){ (g.words||[]).forEach(function(w){ all[w.toLowerCase()]=1; }); });
  var cards=[
    {label:'陷阱分组',value:gs.length,sub:'双字母 / 不发音 / 易错组合'},
    {label:'陷阱单词',value:Object.keys(all).length,sub:'被标记的单词'},
    {label:'覆盖率',value:((Object.keys(all).length/8000)*100).toFixed(1)+'%',sub:'占整个词库'}
  ];
  document.getElementById('trapStatsGrid').innerHTML=cards.map(function(s){ return '<div class="layui-col-md4"><div class="layui-card"><div class="layui-card-body stat-card"><div class="lbl">'+s.label+'</div><div class="val">'+s.value+'</div><div class="sub">'+s.sub+'</div></div></div></div>'; }).join('');
}
function renderTrapChart(gs){
  if(!window.Chart){ document.getElementById('trapTypePills').innerHTML='<span style="color:#b91c1c">图表加载失败</span>'; return; }
  var labels=gs.map(function(g){return g.form;}); var data=gs.map(function(g){return g.count;}); var colors=gs.map(function(g){return TRAP_COLORS[g.form]||'#7a8699';});
  if(trapTypeChart)trapTypeChart.destroy();
  trapTypeChart=new Chart(document.getElementById('trapTypeChart'),{ type:'doughnut', data:{labels:labels,datasets:[{data:data,backgroundColor:colors,borderWidth:2,borderColor:'#fff',hoverOffset:6}]}, options:{ responsive:true, maintainAspectRatio:false, cutout:'60%', onClick:function(evt,els){ if(!els||!els.length)return; var g=gs[els[0].index]; openWordDetail(g.form+' 拼写陷阱',g.count+' 个词',g.words||[],g.notes||null); }, plugins:{legend:{position:'bottom',labels:{padding:12,font:{size:11}}}} } });
  document.getElementById('trapTypePills').innerHTML=gs.map(function(g){ return '<button class="pill" data-form="'+g.form+'"><span class="dot" style="background:'+(TRAP_COLORS[g.form]||'#7a8699')+'"></span>'+g.form+' '+g.count+'</button>'; }).join('');
  document.querySelectorAll('#trapTypePills .pill').forEach(function(pl){ pl.onclick=function(){ var g=gs.filter(function(x){return x.form===pl.dataset.form;})[0]; if(g)openWordDetail(g.form+' 拼写陷阱',g.count+' 个词',g.words||[],g.notes||null); }; });
}
function renderTrapBars(gs){
  var rows=[]; gs.forEach(function(g){ (g.words||[]).forEach(function(w){ rows.push({word:w,t:g.form,note:(g.notes||{})[w]||''}); }); });
  if(trapFilter) rows=rows.filter(function(r){return r.t===trapFilter;});
  rows=rows.slice(0,20);
  document.getElementById('trapBarList').innerHTML = rows.length? rows.map(function(r){ return '<div class="bar-row"><div class="bar-label">'+r.word+'<span style="font-size:11px;color:#94a3b8;margin-left:8px">'+r.note+'</span></div><div class="bar-track"><div class="bar-fill" style="width:100%;background:'+(TRAP_COLORS[r.t]||'#7a8699')+'"></div></div><div class="bar-count" style="font-size:11px">'+r.t+'</div></div>'; }).join('') : '<div style="padding:16px;color:#94a3b8">无数据</div>';
  document.querySelectorAll('#trapBarList .bar-row').forEach(function(row,i){ row.onclick=function(){ var r=rows[i]; openWordDetail(r.word, r.t+' · '+r.note, [r.word], null); }; });
}
function populateTrapFilter(gs){ document.getElementById('trapTypeSelect').innerHTML='<option value="">全部陷阱</option>'+gs.map(function(g){ return '<option value="'+g.form+'">'+g.form+' ('+g.count+')</option>'; }).join(''); }
function renderTrapTable(gs){
  var rows=[]; gs.forEach(function(g){ if(trapFilter&&g.form!==trapFilter)return; (g.words||[]).forEach(function(w){ rows.push({word:w,t:g.form,note:(g.notes||{})[w]||''}); }); });
  if(trapSearch){ var s=trapSearch.toLowerCase(); rows=rows.filter(function(r){ return r.word.toLowerCase().indexOf(s)!==-1||r.note.toLowerCase().indexOf(s)!==-1; }); }
  var rowsShow=rows.slice(0,200);
  document.getElementById('trapTableBody').innerHTML=rowsShow.map(function(r){
    var e=lookupEntry(r.word); var sentCell='—';
    if(e&&e.sentence){ try{ sentCell=highlight(String(e.sentence),String(e.word).split(/\s+/)[0]); }catch(err){ sentCell=String(e.sentence); } }
    return '<tr><td class="colloc-cell">'+r.word+'</td><td><span class="cat-badge" style="background:'+(TRAP_COLORS[r.t]||'#7a8699')+'20;color:'+(TRAP_COLORS[r.t]||'#7a8699')+'">'+r.t+'</span></td><td>'+r.note+'</td><td class="example-cell">'+(e&&e.meaning?String(e.meaning).slice(0,60):'—')+'</td><td class="example-cell">'+sentCell+'</td></tr>';
  }).join('');
  document.querySelectorAll('#trapTableBody tr').forEach(function(tr,i){ tr.onclick=function(){ var r=rowsShow[i]; openWordDetail(r.word,r.t+' · '+r.note,[r.word],null); }; });
  document.getElementById('trapTableCount').textContent='显示 '+Math.min(rows.length,200)+' / 共 '+rows.length+' 个陷阱词';
}
document.getElementById('trapTypeSelect').addEventListener('change', function(e){ trapFilter=e.target.value||''; renderTrapBars(trapsData()); renderTrapTable(trapsData()); });
document.getElementById('trapSearchInput').addEventListener('input', function(e){ trapSearch=e.target.value.trim(); renderTrapTable(trapsData()); });

/* ============ Extras: Word Web / Sound Lab / Error Lab ============ */
function extrasData(){ return window.VOCAB_EXTRAS||null; }
var EC = (typeof EC==='object' && EC) ? EC : [];
function mkChart(domId){ if(!window.echarts)return null; var el=document.getElementById(domId); if(!el)return null; var inst=(echarts.getInstanceByDom&&echarts.getInstanceByDom(el))||echarts.init(el); if(!Array.isArray(EC))EC=[]; if(EC.indexOf(inst)===-1)EC.push(inst); return inst; }
function notReady(id,msg){ var el=document.getElementById(id); if(el)el.innerHTML='<div style="padding:24px;color:#b91c1c;font-size:13px">'+msg+'</div>'; }
function esc(s){ return String(s==null?'':s).replace(/[&<>"]/g,function(c){return({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c];}); }

function renderWordWeb(){
  var d=extrasData();
  if(!d){ notReady('wordWebChart','扩展数据暂不可用，请稍后重试。'); notReady('confuseGrid','扩展数据暂不可用'); return; }
  var wf=d.wordFamilies||{nodes:[],links:[]};
  var nWords=wf.nodes.filter(function(n){return n.category===3;}).length;
  var nRoots=wf.nodes.filter(function(n){return n.category!==3;}).length;
  document.getElementById('webStats').innerHTML=[
    {val:nRoots,lbl:'同族中心'},{val:nWords,lbl:'关联单词'},{val:wf.links.length,lbl:'连接数'},{val:d.confusables.length,lbl:'易混词对'}
  ].map(function(s){ return '<div class="layui-col-md3"><div class="layui-card"><div class="layui-card-body stat-card"><div class="val">'+s.val+'</div><div class="lbl">'+s.lbl+'</div></div></div></div>'; }).join('');

  if(!window.echarts) notReady('wordWebChart','图表加载失败（请检查网络）。下方易混词对仍可用。');
  else {
    var chart=mkChart('wordWebChart');
    if(chart)chart.setOption({
      tooltip:{ formatter:function(p){ if(p.dataType==='edge')return ''; if(p.data.gloss)return '<b>'+esc(p.data.name)+'</b><br/>'+esc(p.data.gloss); return '<b>'+esc(p.data.name)+'</b>'+(p.data.cat?'<br/>'+esc(p.data.cat):''); } },
      legend:{ show:false },
      series:[{ type:'graph', layout:'force', roam:true, draggable:true,
        label:{ show:true, position:'right', fontSize:11, formatter:function(p){ return p.data.category===3?'':p.data.name; } },
        force:{ repulsion:120, edgeLength:[40,90], gravity:0.06 },
        categories:[{name:'词根',itemStyle:{color:'#6366f1'}},{name:'前缀',itemStyle:{color:'#f59e0b'}},{name:'后缀',itemStyle:{color:'#10b981'}},{name:'单词',itemStyle:{color:'#94a3b8'}}],
        lineStyle:{ color:'source', curveness:0.15, opacity:0.45 },
        emphasis:{ focus:'adjacency', lineStyle:{width:2} },
        data:wf.nodes, links:wf.links }]
    });
  }
  document.getElementById('confuseGrid').innerHTML=(d.confusables||[]).map(function(p){
    return '<div class="pair-card"><div class="pair-head"><span class="pair-word">'+esc(p.a)+'</span><span class="pair-vs">vs</span><span class="pair-word">'+esc(p.b)+'</span></div><div class="pair-meanings"><span>'+esc(p.aMean)+'</span><span>'+esc(p.bMean)+'</span></div><div class="pair-tip">'+esc(p.tip)+'</div></div>';
  }).join('');
}

document.addEventListener('visibilitychange', function(){
  if(document.hidden) wcStopFloat();
  else if(wcPageVisible()) wcStartFloat();
});

/* ============ TTS (有道真人发音 /api/pronounce，浏览器 TTS 兜底) ============ */
var TTS={ voice:null, ready:false, audio:null, token:0, session:0, playing:null,
  accent:(function(){
    /* 优先级：地址栏 ?lang=en/?lang=uk/?lang=en-gb 或 ?accent=uk  >  localStorage > 默认 us */
    try{
      var m=String(location.search||'').match(/[?&](?:lang|accent)=([^&]*)/i);
      if(m){
        var v=decodeURIComponent(m[1]).trim().toLowerCase();
        if(v==='en'||v==='uk'||v==='en-gb'||v==='en_gb'||v==='gb') return 'uk';
        if(v==='us'||v==='en-us'||v==='en_us') return 'us';
      }
    }catch(e){}
    try{var lv=localStorage.getItem('mx_accent');return lv==='uk'?'uk':'us';}catch(e){return 'us';}
  })() };
function ttsAccent(){ return TTS.accent==='uk' ? 'uk' : 'us'; }
function ttsPronounType(){ return TTS.accent==='uk' ? 1 : 2; }
function ttsSupported(){ return (typeof window!=='undefined') && ('speechSynthesis' in window) && ('SpeechSynthesisUtterance' in window); }
function ttsInit(){
  if(!ttsSupported()) return;
  var load=function(){
    try{
      var vs=window.speechSynthesis.getVoices(); if(!vs||!vs.length) return;
      var en=vs.filter(function(v){ return /^en/i.test(v.lang||''); });
      TTS.voice = en.filter(function(v){return v.lang==='en-US'&&v.localService;})[0] ||
                  en.filter(function(v){return v.lang==='en-US';})[0] ||
                  en.filter(function(v){return v.localService;})[0] || en[0] || null;
      TTS.ready=true;
    }catch(e){}
  };
  load();
  try{ window.speechSynthesis.addEventListener('voiceschanged', load); }catch(e){}
}
function ttsAudio(){
  if(!TTS.audio){
    TTS.audio=new Audio();
    TTS.audio.preload='auto';
  }
  return TTS.audio;
}
/* 浏览器 TTS 兜底（有道接口拿不到时的最后手段） */
function ttsSpeakWeird(text, rate){
  if(!ttsSupported()) return false;
  try{
    var s=window.speechSynthesis; s.cancel();
    var u=new SpeechSynthesisUtterance(String(text));
    u.lang='en-US'; if(TTS.voice) u.voice=TTS.voice;
    u.rate=rate||0.95; u.pitch=1; u.volume=1;
    s.speak(u);
    return true;
  }catch(e){ console.error('speak failed', e); return false; }
}
/* 播放一段有道发音（/api/pronounce/...），结束/失败回调 */
function ttsPlayOne(url, onEnd, onFail){
  var a=ttsAudio();
  var fin=false;
  function done(ok){
    if(fin) return; fin=true;
    try{ a.onended=null; a.onerror=null; }catch(e){}
    if(ok){ if(onEnd) onEnd(); } else { if(onFail) onFail(); }
  }
  a.onended=function(){ done(true); };
  a.onerror=function(){ done(false); };
  a.src=url;
  TTS.playing='api';
  var p=a.play();
  if(p && p.catch) p.catch(function(){ done(false); });
}
/* 整句朗读：/api/tts（本地 Kokoro，一次合成整句） */
function ttsSpeakText(text, onDone, onFail){
  var w=String(text||'').trim();
  if(!w){ if(onDone) onDone(); return; }
  var sess=++TTS.session;
  ttsPlayOne('/api/tts?text='+encodeURIComponent(w)+'&accent='+ttsAccent(), function(){ if(sess===TTS.session && onDone) onDone(); },
    function(){ if(sess===TTS.session && onFail) onFail(); });
}
function speak(text, rate){
  var w=String(text==null?'':text).trim();
  if(!w) return;
  if(TTS.playing){ ttsStop(); }
  TTS.playing='api';
  var isWord=/^[A-Za-z][A-Za-z' -]*$/.test(w) && w.length<=40;
  if(isWord){
    ttsPlayOne('/api/pronounce/'+encodeURIComponent(w)+'?type='+ttsPronounType(),
      function(){ TTS.playing=null; },
      function(){ TTS.playing='tts'; ttsSpeakWeird(w, rate); });
  } else {
    ttsSpeakText(w, function(){ TTS.playing=null; }, function(){ TTS.playing='tts'; ttsSpeakWeird(w, rate); });
  }
}
function speakSeq(texts, rate){
  var list=(texts||[]).map(function(t){ return String(t==null?'':t).trim(); }).filter(Boolean);
  if(!list.length) return;
  ttsStop();
  var my=++TTS.session;
  var idx=0;
  function next(){
    if(my!==TTS.session) return;      /* 被新播放/停止打断 */
    if(idx>=list.length){ TTS.playing=null; return; }
    var w=list[idx++];
    TTS.playing='api';
    var isWord=/^[A-Za-z][A-Za-z' -]*$/.test(w) && w.length<=40;
    var ok=function(){ if(my!==TTS.session) return; setTimeout(next, 120); };
    var bad=function(){ if(my!==TTS.session) return;
      TTS.playing='tts';
      if(ttsSpeakWeird(w, rate)) setTimeout(next, Math.min(4000, 500+w.length*70));
      else next();
    };
    if(isWord) ttsPlayOne('/api/pronounce/'+encodeURIComponent(w)+'?type='+ttsPronounType(), ok, bad);
    else ttsSpeakText(w, ok, bad);
  }
  next();
}
function ttsStop(){
  ++TTS.token; ++TTS.session;   /* 打断 speak / speakSeq 的后续回调 */
  TTS.playing=null;
  try{ if(TTS.audio){ TTS.audio.onended=null; TTS.audio.onerror=null; TTS.audio.pause(); } }catch(e){}
  try{ if(ttsSupported()) window.speechSynthesis.cancel(); }catch(e){}
}
function ttsIsSpeaking(){
  if(TTS.playing) return true;
  try{ return ttsSupported() && window.speechSynthesis.speaking; }catch(e){ return false; }
}
var _toastT=0;
function toast(msg){
  var el=document.getElementById('dashToast');
  if(!el){ el=document.createElement('div'); el.id='dashToast'; el.className='toast'; document.body.appendChild(el); }
  el.textContent=msg; el.classList.add('show');
  clearTimeout(_toastT); _toastT=setTimeout(function(){ el.classList.remove('show'); },1800);
}
// delegated speaker buttons (works for dynamically injected .spk)
document.addEventListener('click', function(e){
  var btn=e.target.closest && e.target.closest('.spk'); if(!btn) return;
  e.preventDefault(); e.stopPropagation();
  var txt=btn.getAttribute('data-say')||btn.textContent;
  if(ttsIsSpeaking()){ ttsStop(); document.querySelectorAll('.spk.speaking').forEach(function(b){b.classList.remove('speaking');}); return; }
  speak(txt);
  btn.classList.add('speaking');
  setTimeout(function(){ btn.classList.remove('speaking'); }, Math.min(4000, 400+String(txt).length*70));
});
ttsInit();
/* 发音口音切换：写入 localStorage + 刷新顶栏文案 */
(function(){
  function sync(){
    var el=document.getElementById('accentLabel');
    if(el) el.textContent = ttsAccent()==='uk' ? '英音' : '美音';
    var nav=document.getElementById('accentNav');
    if(nav){ var ds=nav.querySelectorAll('[data-accent]'); for(var i=0;i<ds.length;i++) ds[i].style.fontWeight = ds[i].dataset.accent===ttsAccent() ? '700' : '400'; }
  }
  document.addEventListener('click', function(e){
    var a=e.target.closest && e.target.closest('#accentNav [data-accent]');
    if(!a) return;
    e.preventDefault();
    TTS.accent = a.dataset.accent==='uk' ? 'uk' : 'us';
    try{ localStorage.setItem('mx_accent', TTS.accent); }catch(err){}
    sync();
    if(typeof ttsStop==='function') ttsStop();
  });
  sync();
})();

/* ============ Practice: example-sentence cloze ============ */
var PZ={ pool:[], collocPool:[], cur:null, mode:'type', target:'colloc', locked:false, bound:false, answered:false,
  stats:{ correct:0, total:0, streak:0, best:0 } };

function pzEscRe(s){ return String(s).replace(/[.*+?^${}()|[\]\\]/g,'\\$&'); }

function pzLoadStats(){
  try{ var raw=localStorage.getItem('collocAtlasPz'); if(raw){ var o=JSON.parse(raw); if(o&&typeof o.correct==='number') PZ.stats=o; } }catch(e){}
}
function pzSaveStats(){ try{ localStorage.setItem('collocAtlasPz', JSON.stringify(PZ.stats)); }catch(e){} }

var COMMON_PREPS=['about','at','by','for','from','in','into','of','off','on','onto','out','over','to','up','with','within','without','down','away','back','through','against','between','among','after','before','during','beyond','upon','under','near','like','as','toward','past','along','beyond'];

function pzBuildPool(){
  if(PZ.pool.length) return;
  var seen={};
  (window.VOCAB||[]).forEach(function(v){
    if(!v||!v.word||v.disabled||!v.sentence) return;
    var w=String(v.word).trim();
    if(!w || w.split(/\s+/).length>3) return;
    var s=String(v.sentence).trim();
    if(s.split(/\s+/).length<4) return;
    var re=new RegExp('\\b'+pzEscRe(w)+'\\b','i');
    if(!re.test(s)) return;
    var key=w.toLowerCase(); if(seen[key]) return; seen[key]=1;
    PZ.pool.push({ word:w, sentence:s, meaning:v.meaning||'' });
  });
}

function pzBuildCollocPool(){
  if(PZ.collocPool.length) return;
  allGroups.forEach(function(g){
    var prep=g.collocation;
    if(!prep || prep.split(/\s+/).length>1) return;
    if(!(PREPS.has(prep)||PHRASAL_PARTICLES.has(prep))) return;
    var re=new RegExp('\\b'+pzEscRe(prep)+'\\b','i');
    g.words.forEach(function(w){
      if(!w.sentence || !re.test(w.sentence)) return;
      var e=lookupEntry(w.word);
      PZ.collocPool.push({ word:prep, sentence:String(w.sentence).trim(), head:w.word, meaning:(e&&e.meaning)||'' });
    });
  });
}

function pzNewQuestion(){
  if(PZ.target==='colloc'){
    pzBuildCollocPool();
    if(PZ.collocPool.length<5) return null;
    var q=PZ.collocPool[Math.floor(Math.random()*PZ.collocPool.length)];
    var re=new RegExp('\\b'+pzEscRe(q.word)+'\\b','i');
    var opts=[q.word]; var guard=0;
    while(opts.length<4 && guard<120){
      guard++;
      var p=COMMON_PREPS[Math.floor(Math.random()*COMMON_PREPS.length)];
      if(p.toLowerCase()===q.word.toLowerCase()) continue;
      if(new RegExp('\\b'+pzEscRe(p)+'\\b','i').test(q.sentence)) continue; // avoid multiple valid blanks
      if(opts.map(function(x){return x.toLowerCase();}).indexOf(p.toLowerCase())!==-1) continue;
      opts.push(p);
    }
    for(var i=opts.length-1;i>0;i--){ var j=Math.floor(Math.random()*(i+1)); var t=opts[i]; opts[i]=opts[j]; opts[j]=t; }
    return { word:q.word, sentence:q.sentence, meaning:q.meaning, head:q.head, choices:opts };
  }
  if(PZ.pool.length<5) return null;
  var wq=PZ.pool[Math.floor(Math.random()*PZ.pool.length)];
  var opts2=[wq.word]; var guard2=0;
  while(opts2.length<4 && guard2<80){
    guard2++;
    var c=PZ.pool[Math.floor(Math.random()*PZ.pool.length)];
    if(c.word.toLowerCase()===wq.word.toLowerCase()) continue;
    if(new RegExp('\\b'+pzEscRe(c.word)+'\\b','i').test(wq.sentence)) continue;
    if(opts2.map(function(x){return x.toLowerCase();}).indexOf(c.word.toLowerCase())!==-1) continue;
    opts2.push(c.word);
  }
  for(var k=opts2.length-1;k>0;k--){ var m=Math.floor(Math.random()*(k+1)); var tmp=opts2[k]; opts2[k]=opts2[m]; opts2[m]=tmp; }
  return { word:wq.word, sentence:wq.sentence, meaning:wq.meaning, head:null, choices:opts2 };
}

function pzRenderStats(){
  var el=document.getElementById('pzStats'); if(!el) return;
  var acc=PZ.stats.total? Math.round(PZ.stats.correct/PZ.stats.total*100):0;
  var cards=[
    {val:PZ.stats.correct, lbl:'答对'},
    {val:PZ.stats.total, lbl:'已答'},
    {val:acc+'%', lbl:'正确率'},
    {val:PZ.stats.streak+' / '+PZ.stats.best, lbl:'连对 / 最佳'}
  ];
  el.innerHTML=cards.map(function(c){ return '<div class="layui-col-md3 layui-col-xs6"><div class="layui-card"><div class="layui-card-body stat-card"><div class="val">'+c.val+'</div><div class="lbl">'+c.lbl+'</div></div></div></div>'; }).join('');
}

function pzRenderQuestion(){
  var q=PZ.cur;
  var sentEl=document.getElementById('pzSentence');
  var fb=document.getElementById('pzFeedback');
  var hint=document.getElementById('pzHint');
  if(!q){ sentEl.innerHTML='<span style="color:#b91c1c">词库例句不足，暂时无法出题。</span>'; return; }
  PZ.answered=false; PZ.locked=false;
  if(fb) fb.innerHTML='';
  if(hint){ hint.style.display='none'; hint.innerHTML=''; }
  var re=new RegExp('\\b'+pzEscRe(q.word)+'\\b','i');
  var label=(PZ.target==='colloc' && q.head)?('<div style="font-size:12px;color:#94a3b8;margin-bottom:6px">搭配动词 / 词头：<b style="color:#6366f1">'+esc(q.head)+'</b> ＋ ___</div>'):'';
  sentEl.innerHTML=label+q.sentence.replace(re, '<span class="pz-blank" id="pzBlank">＿＿</span>');
  var sb=document.getElementById('pzSpeakBtn'); if(sb) sb.setAttribute('data-say', q.sentence);
  var input=document.getElementById('pzInput'); if(input){ input.value=''; input.disabled=false; input.placeholder=(PZ.target==='colloc')?'填入介词/小品词后回车检查':'输入答案后回车检查'; }
  var choices=document.getElementById('pzChoices');
  if(PZ.mode==='type'){
    if(input) input.style.display='';
    if(choices) choices.style.display='none';
  } else {
    if(input) input.style.display='none';
    if(choices){
      choices.style.display='';
      choices.innerHTML=q.choices.map(function(c){ return '<button type="button" class="pz-choice" data-a="'+esc(c)+'">'+esc(c)+'</button>'; }).join('');
    }
  }
}

function pzFillBlank(text, cls){
  var b=document.getElementById('pzBlank');
  if(b){ b.textContent=text; b.className='pz-blank'+(cls?(' '+cls):''); }
}

function pzCheck(ans){
  if(PZ.locked || !PZ.cur) return;
  var given=String(ans||'').trim();
  if(!given) return;
  PZ.locked=true; PZ.answered=true;
  var q=PZ.cur;
  var correct = given.toLowerCase()===q.word.toLowerCase();
  var fb=document.getElementById('pzFeedback');
  var headTag=(PZ.target==='colloc'&&q.head)?('<div class="mean">'+esc(q.head)+' <b style="color:#6366f1">'+esc(q.word)+'</b>'+(q.meaning?' · '+esc(q.meaning):'')+'</div>'):'';
  if(correct){
    PZ.stats.correct++; PZ.stats.streak++; if(PZ.stats.streak>PZ.stats.best) PZ.stats.best=PZ.stats.streak;
    pzFillBlank(q.word,'');
    var b=document.getElementById('pzBlank'); if(b){ b.style.borderBottomColor='#10b981'; b.style.color='#047857'; }
    if(fb) fb.innerHTML='<div class="ok">✓ 正确！</div><div class="ans">'+highlight(q.sentence, q.word)+'</div>'+headTag+((PZ.target==='word'&&q.meaning)?'<div class="mean">'+esc(q.meaning)+'</div>':'');
  } else {
    PZ.stats.streak=0;
    pzFillBlank(q.word,'filled');
    var b2=document.getElementById('pzBlank'); if(b2){ b2.style.borderBottomColor='#ef4444'; b2.style.color='#b91c1c'; }
    if(fb) fb.innerHTML='<div class="no">✗ 正确答案：<b>'+esc(q.word)+'</b>（你填：'+esc(given)+'）</div><div class="ans">'+highlight(q.sentence, q.word)+'</div>'+headTag+((PZ.target==='word'&&q.meaning)?'<div class="mean">'+esc(q.meaning)+'</div>':'');
  }
  PZ.stats.total++; pzSaveStats(); pzRenderStats();
  // lock choices
  var input=document.getElementById('pzInput'); if(input) input.disabled=true;
  if(PZ.mode==='choice'){
    var choices=document.getElementById('pzChoices');
    if(choices) choices.querySelectorAll('.pz-choice').forEach(function(btn){
      btn.disabled=true;
      if(btn.dataset.a.toLowerCase()===q.word.toLowerCase()) btn.classList.add('correct');
      else if(!correct && btn.dataset.a.toLowerCase()===given.toLowerCase()) btn.classList.add('wrong');
    });
  }
}

function pzShowHint(){
  if(!PZ.cur) return;
  var hint=document.getElementById('pzHint'); if(!hint) return;
  var w=PZ.cur.word;
  var masked=w.charAt(0)+' '+w.slice(1).replace(/[^\s]/g,'·');
  var parts=[];
  if(PZ.target==='colloc'){ parts.push('填一个<b>介词 / 小品词</b>'); parts.push('答案 '+w.length+' 个字母，首字母 <b>'+esc(w.charAt(0).toUpperCase())+'</b>'); if(PZ.cur.meaning) parts.push('词头释义：'+esc(PZ.cur.meaning)); }
  else { parts.push('首字母 <b>'+esc(w.charAt(0).toUpperCase())+'</b>'); parts.push('长度 '+w.length+' 字母'); parts.push('词组含 '+w.split(/\s+/).length+' 个词'); if(PZ.cur.meaning) parts.push('释义：'+esc(PZ.cur.meaning)); }
  hint.innerHTML='提示 · '+esc(masked)+'　·　'+parts.join('　·　');
  hint.style.display='';
}

function renderPractice(){
  pzLoadStats(); pzBuildPool(); pzBuildCollocPool();
  if(!PZ.bound){
    PZ.bound=true;
    var pm=document.getElementById('pzMode');
    if(pm) pm.addEventListener('click', function(e){
      var btn=e.target.closest('button'); if(!btn) return;
      pm.querySelectorAll('button').forEach(function(b){ b.classList.remove('layui-btn'); b.classList.add('layui-btn-primary'); });
      btn.classList.remove('layui-btn-primary'); btn.classList.add('layui-btn');
      PZ.mode=btn.dataset.m; pzRenderQuestion();
    });
    var pt=document.getElementById('pzTarget');
    if(pt) pt.addEventListener('click', function(e){
      var btn=e.target.closest('button'); if(!btn) return;
      pt.querySelectorAll('button').forEach(function(b){ b.classList.remove('layui-btn'); b.classList.add('layui-btn-primary'); });
      btn.classList.remove('layui-btn-primary'); btn.classList.add('layui-btn');
      PZ.target=btn.dataset.t; PZ.cur=pzNewQuestion(); pzRenderQuestion();
    });
    var input=document.getElementById('pzInput');
    if(input) input.addEventListener('keydown', function(e){ if(e.key==='Enter'){ e.preventDefault(); pzCheck(input.value); } });
    var hb=document.getElementById('pzHintBtn'); if(hb) hb.addEventListener('click', pzShowHint);
    var cb=document.getElementById('pzCheckBtn'); if(cb) cb.addEventListener('click', function(){ if(PZ.mode==='type') pzCheck((document.getElementById('pzInput')||{}).value); });
    var nb=document.getElementById('pzNextBtn'); if(nb) nb.addEventListener('click', function(){ PZ.cur=pzNewQuestion(); pzRenderQuestion(); });
    var choices=document.getElementById('pzChoices');
    if(choices) choices.addEventListener('click', function(e){ var btn=e.target.closest('.pz-choice'); if(!btn) return; pzCheck(btn.dataset.a); });
    document.addEventListener('keydown', function(e){
      var pg=document.getElementById('page-practice');
      if(!pg || !pg.classList.contains('active')) return;
      if(e.key>='1' && e.key<='4'){
        if(PZ.mode!=='choice' || PZ.locked) return;
        var btns=document.querySelectorAll('#pzChoices .pz-choice');
        if(btns[parseInt(e.key,10)-1]){ e.preventDefault(); pzCheck(btns[parseInt(e.key,10)-1].dataset.a); }
        return;
      }
      if(e.key==='Enter'){
        var inInput=document.activeElement && document.activeElement.tagName==='INPUT';
        if(inInput) return;
        if(PZ.locked){ e.preventDefault(); PZ.cur=pzNewQuestion(); pzRenderQuestion(); }
        else if(PZ.mode==='type'){ e.preventDefault(); pzCheck((document.getElementById('pzInput')||{}).value); }
      }
    });
  }
  if(!PZ.cur) PZ.cur=pzNewQuestion();
  pzRenderStats(); pzRenderQuestion();
}

/* ============ Review: Leitner flashcards ============ */
var FC={ deck:[], queue:[], idx:0, revealed:false, bound:false };
var FC_KEY='collocAtlasFc';
var FC_INTERVAL={1:1,2:2,3:4,4:7,5:15};
function fcPad(n){ return (n<10?'0':'')+n; }
function fcDate(offset){ var d=new Date(); d.setDate(d.getDate()+(offset||0)); return d.getFullYear()+'-'+fcPad(d.getMonth()+1)+'-'+fcPad(d.getDate()); }
function fcLoadProg(){ try{ var r=localStorage.getItem(FC_KEY); var o=r?JSON.parse(r):null; return (o&&typeof o==='object')?o:{}; }catch(e){ return {}; } }
function fcSaveProg(p){ try{ localStorage.setItem(FC_KEY, JSON.stringify(p)); }catch(e){} }

function fcBuildDeck(){
  if(FC.deck.length) return;
  var seen={};
  (window.VOCAB||[]).forEach(function(v){
    if(!v||!v.word||v.disabled||!v.sentence) return;
    var w=String(v.word).trim(); if(!w||seen[w.toLowerCase()]) return; seen[w.toLowerCase()]=1;
    FC.deck.push({ word:w, meaning:v.meaning||'', sentence:String(v.sentence).trim(), phon:v.phonetic||'' });
  });
}

function fcBuildQueue(){
  fcBuildDeck();
  var prog=fcLoadProg(), today=fcDate(0), due=[], fresh=[];
  FC.deck.forEach(function(c){
    var s=prog[c.word.toLowerCase()];
    if(!s || !s.box) fresh.push(c);
    else if(s.due && s.due<=today) due.push(c);
  });
  var nd=parseInt((document.getElementById('fcNewPerDay')||{}).value||'10',10); if(isNaN(nd)||nd<0)nd=10;
  for(var fi=fresh.length-1;fi>0;fi--){ var fj=Math.floor(Math.random()*(fi+1)); var ft=fresh[fi]; fresh[fi]=fresh[fj]; fresh[fj]=ft; }
  FC.queue=due.concat(fresh.slice(0, nd));
  FC.idx=0; FC.revealed=false;
}

function fcBoxLabel(word){ var s=fcLoadProg()[word.toLowerCase()]; return (s&&s.box)?('第 '+s.box+' 箱 · 下次 '+s.due):'新词'; }

function fcRenderStats(){
  var el=document.getElementById('fcStats'); if(!el) return;
  var prog=fcLoadProg(), today=fcDate(0), learned=0, due=0;
  for(var k in prog){ if(prog[k]&&prog[k].box){ learned++; if(prog[k].due<=today) due++; } }
  var cards=[
    {val:FC.deck.length, lbl:'词库卡片'},
    {val:learned, lbl:'已学'},
    {val:due, lbl:'今日待复习'},
    {val:Math.max(0,FC.queue.length-FC.idx), lbl:'本次剩余'}
  ];
  el.innerHTML=cards.map(function(c){ return '<div class="layui-col-md3 layui-col-xs6"><div class="layui-card"><div class="layui-card-body stat-card"><div class="val">'+c.val+'</div><div class="lbl">'+c.lbl+'</div></div></div></div>'; }).join('');
}

function fcRenderBoxChart(){
  var el=document.getElementById('fcBoxChart'); if(!el) return;
  if(!window.echarts){ notReady('fcBoxChart','图表加载失败（请检查网络）。'); return; }
  var prog=fcLoadProg();
  var boxes=[0,0,0,0,0], fresh=0;
  FC.deck.forEach(function(c){
    var s=prog[c.word.toLowerCase()];
    if(s && s.box>=1 && s.box<=5) boxes[s.box-1]++; else fresh++;
  });
  var labels=['新词','箱1','箱2','箱3','箱4','箱5'];
  var data=[{value:fresh,itemStyle:{color:'#cbd5e1'}}].concat(boxes.map(function(v,i){ return {value:v,itemStyle:{color:['#c7d2fe','#a5b4fc','#818cf8','#6366f1','#4338ca'][i]}}; }));
  var c=mkChart('fcBoxChart'); if(!c) return;
  c.setOption({ tooltip:{trigger:'axis',axisPointer:{type:'shadow'}}, grid:{left:40,right:20,top:20,bottom:30},
    xAxis:{type:'category',data:labels,axisLabel:{fontSize:12}}, yAxis:{type:'value',minInterval:1},
    series:[{ type:'bar', data:data, barMaxWidth:56, label:{show:true,position:'top',fontSize:11,color:'#475569'}, itemStyle:{borderRadius:[4,4,0,0]} }] });
}

function fcBackHtml(c){
  return '<div class="fc-back"><div class="fc-meaning">'+esc(c.meaning||'（无释义）')+'</div>'+
    (c.sentence?'<div class="fc-sent">'+highlight(c.sentence, c.word.split(/\s+/)[0])+' <button type="button" class="spk" data-say="'+esc(c.sentence)+'" title="朗读例句">🔊</button></div>':'')+
    '<div class="fc-actions">'+
      '<button type="button" class="layui-btn layui-btn-danger" data-rate="0">忘了</button>'+
      '<button type="button" class="layui-btn" data-rate="1">记得</button>'+
      '<button type="button" class="layui-btn layui-btn-normal" data-rate="2">很简单</button>'+
    '</div><div class="fc-box">进度：'+esc(fcBoxLabel(c.word))+'</div></div>';
}

function fcRender(){
  var area=document.getElementById('fcArea'); if(!area) return;
  if(!FC.queue.length){ area.innerHTML='<div class="fc-empty">词库暂无可复习的卡片。</div>'; fcRenderStats(); return; }
  if(FC.idx>=FC.queue.length){ area.innerHTML='<div class="fc-empty">🎉 今日复习完成！<br><span style="font-size:13px;color:#94a3b8">明天再来，或调高「每日新词」继续。</span></div>'; fcRenderStats(); return; }
  var c=FC.queue[FC.idx];
  var html='<div class="fc-card"><div class="fc-inner">'+
    '<div><span class="fc-word">'+esc(c.word)+'</span>'+(c.phon?'<span class="fc-phon">'+esc(c.phon)+'</span>':'')+
    ' <button type="button" class="spk spk-lg" data-say="'+esc(c.word)+'" title="朗读">🔊</button></div>'+
    '<div class="fc-front-sub">第 '+(FC.idx+1)+' / '+FC.queue.length+' 张 · 先回想释义，再翻开对照</div>'+
    (FC.revealed? fcBackHtml(c) : '<div style="margin-top:26px"><button type="button" class="layui-btn" data-reveal="1">显示答案</button></div>')+
  '</div></div>';
  area.innerHTML=html;
}

function fcRate(level){
  if(FC.idx>=FC.queue.length) return;
  var c=FC.queue[FC.idx], prog=fcLoadProg(), key=c.word.toLowerCase();
  var cur=prog[key]||{box:0};
  var nb = level===0 ? 1 : Math.min(5,(cur.box||1)+(level===2?2:1));
  prog[key]={ box:nb, due:fcDate(FC_INTERVAL[nb]||1), last:fcDate(0) };
  fcSaveProg(prog);
  FC.idx++; FC.revealed=false;
  fcRender(); fcRenderStats(); fcRenderBoxChart();
}

function renderReview(){
  fcBuildDeck();
  if(!FC.bound){
    FC.bound=true;
    var area=document.getElementById('fcArea');
    if(area) area.addEventListener('click', function(e){
      var r=e.target.closest && e.target.closest('[data-rate]');
      if(r){ fcRate(parseInt(r.dataset.rate,10)); return; }
      var rv=e.target.closest && e.target.closest('[data-reveal]');
      if(rv){ FC.revealed=true; fcRender(); }
    });
    var nd=document.getElementById('fcNewPerDay'); if(nd) nd.addEventListener('change', function(){ fcBuildQueue(); fcRender(); fcRenderStats(); });
    var rb=document.getElementById('fcResetBtn'); if(rb) rb.addEventListener('click', function(){ if(confirm('确定清空所有复习进度？此操作不可撤销。')){ try{localStorage.removeItem(FC_KEY);}catch(e){} fcBuildQueue(); fcRender(); fcRenderStats(); fcRenderBoxChart(); toast('复习进度已重置'); } });
  }
  fcBuildQueue(); fcRender(); fcRenderStats(); fcRenderBoxChart();
}
/* ============ CGTN live radio (HLS) ============ */
var LIVE={ hls:null, bound:false, asr:{ on:false, ws:null, pipe:null, loading:false, loadingP:null, ctx:null, src:null, proc:null, chunks:[], pending:0, busy:false, taken:0, minBatch:16000*0.2, partialEl:null, WIN:16000*4 } };
var A=LIVE.asr;
function liveStatus(t,c){ var el=document.getElementById('liveStatus'); if(el){ el.textContent=t; el.style.color=c||'#7a8699'; } }
function liveDetach(){ if(LIVE.hls){ try{ LIVE.hls.destroy(); }catch(e){} LIVE.hls=null; } }
function liveStop(){ var a=document.getElementById('liveAudio'); liveDetach(); try{ LIVE.asr.on=false; LIVE.asr.chunks=[]; LIVE.asr.pending=0; liveStopBackend(); liveAsrBtn(); }catch(e){} if(a){ try{ a.pause(); }catch(e){} } }
function livePlay(){
  var a=document.getElementById('liveAudio'); if(!a) return;
  var sel=document.getElementById('liveChannel'); var url=sel?sel.value:''; if(!url) return;
  radioSessionReset(); _wcSig=''; _hrSig=''; wcPlayed=true; try{ renderWordCloud(); }catch(e){}
  liveDetach(); try{ a.pause(); }catch(e){}
  try{ a.crossOrigin='anonymous'; }catch(e){}
  var isHls=/\.m3u8(\?|$)/i.test(url);
  if(isHls && window.Hls && Hls.isSupported()){
    var h=new Hls({ maxBufferLength:30, liveSyncDurationCount:3, lowLatencyMode:false });
    LIVE.hls=h;
    h.on(Hls.Events.MANIFEST_PARSED,function(){ liveStatus('缓冲中…'); try{ a.play(); }catch(e){} });
    h.on(Hls.Events.ERROR,function(ev,data){
      if(!data||!data.fatal) return;
      if(data.type===Hls.ErrorTypes.NETWORK_ERROR){ liveStatus('网络中断，重试中…','#f59e0b'); try{ h.startLoad(); }catch(e){} }
      else if(data.type===Hls.ErrorTypes.MEDIA_ERROR){ liveStatus('媒体错误，恢复中…','#f59e0b'); try{ h.recoverMediaError(); }catch(e){} }
      else { liveStatus('连接失败，试试其它频道','#b91c1c'); liveDetach(); }
    });
    h.loadSource(url); h.attachMedia(a);
  } else if(isHls && a.canPlayType && a.canPlayType('application/vnd.apple.mpegurl')){
    a.src=url; try{ a.play(); }catch(e){}
  } else if(!isHls){
    a.src=url; try{ a.play(); }catch(e){}
  } else {
    liveStatus('当前浏览器不支持该音频播放方式','#b91c1c');
  }
}
function liveAsrStatus(t,c){ var el=document.getElementById('liveAsrStatus'); if(el){ el.textContent=t; el.style.color=c||'#7a8699'; } }
// Cache Storage API is only available in secure contexts (https / localhost).
// On plain http `caches` is undefined; disabling it falls back to plain HTTP fetch,
// which works fine for same-origin static assets.
function canUseCache(){ try{ return typeof caches !== 'undefined' && !!caches && typeof caches.open === 'function'; }catch(e){ return false; } }
function liveAsrBtn(){ var b=document.getElementById('liveAsrBtn'); if(!b) return; if(LIVE.asr.on){ b.textContent='📝 字幕开启中'; b.className='layui-btn layui-btn-sm layui-btn-normal'; } else { b.textContent='📝 实时字幕'; b.className='layui-btn layui-btn-sm layui-btn-primary'; } }
function liveDownsample(input,inRate,outRate){
  if(outRate>=inRate) return input.slice();
  var ratio=inRate/outRate, outLen=Math.floor(input.length/ratio), out=new Float32Array(outLen), oi=0;
  for(var i=0;i<outLen;i++){ out[oi++]=input[Math.floor(i*ratio)]; }
  return out;
}
function livePushSamples(f32){ A.chunks.push(f32); A.pending+=f32.length; }
function liveTake(n){
  var out=new Float32Array(n), filled=0;
  while(filled<n && A.chunks.length){
    var head=A.chunks[0], need=n-filled, take=Math.min(need,head.length);
    out.set(head.subarray(0,take),filled); filled+=take;
    if(take>=head.length) A.chunks.shift(); else A.chunks[0]=head.subarray(take);
  }
  A.pending-=filled; if(A.pending<0) A.pending=0;
  return out;
}
function liveEnsureGraph(){
  if(A.ctx) return true;
  var a=document.getElementById('liveAudio'); if(!a) return false;
  var AC=window.AudioContext||window.webkitAudioContext; if(!AC){ liveAsrStatus('当前浏览器不支持音频处理','#b91c1c'); return false; }
  function feed(buffer){                                  // buffer: Float32Array @ ctx.sampleRate
    if(!A.on || !buffer) return;
    var ds=liveDownsample(buffer, A.ctx.sampleRate, 16000);
    livePushSamples(ds); liveMaybe();
  }
  try{
    var ctx=new AC(); var src=ctx.createMediaElementSource(a);
    src.connect(ctx.destination);                          // 正常出声，不经处理器旁路
    A.ctx=ctx; A.src=src;
    // 首选 AudioWorklet：采集在音频线程，主线程跑推理时播放不会卡（localhost/https 可用）
    if(ctx.audioWorklet && ctx.audioWorklet.addModule){
      var code='class LiveTap extends AudioWorkletProcessor{'+
        'constructor(){super({numberOfInputs:1,numberOfOutputs:1,channelCount:1,channelCountMode:"explicit"});this.buf=new Float32Array(4096);this.n=0;}'+
        'process(inputs,outputs){var i=inputs[0];if(!i||!i[0])return true;var ch=i[0];'+
        'try{var o=outputs&&outputs[0]&&outputs[0][0];if(o){var m=Math.min(o.length,ch.length);for(var k=0;k<m;k++)o[k]=ch[k];}}catch(e){}'+
        'var off=0;'+
        'while(off<ch.length){var space=this.buf.length-this.n,take=Math.min(space,ch.length-off);'+
        'this.buf.set(ch.subarray(off,off+take),this.n);this.n+=take;off+=take;'+
        'if(this.n===this.buf.length){try{this.port.postMessage(this.buf.slice(0));}catch(e){}this.n=0;}}return true;}}'+
        'registerProcessor("live-tap",LiveTap);';
      var url=URL.createObjectURL(new Blob([code],{type:'application/javascript'}));
      ctx.audioWorklet.addModule(url).then(function(){
        URL.revokeObjectURL(url);
        var node=new AudioWorkletNode(ctx,'live-tap');
        node.port.onmessage=function(e){ feed(e.data); };
        // 音频链路改成 src -> node -> destination（node passthrough），
        // 不再直接 src->destination：否则会双份声音叠加；Safari/iOS 也要求 node 有下游输出才驱动 process()
        try{ src.disconnect(ctx.destination); }catch(e){}
        src.connect(node);
        node.connect(ctx.destination);
        A.proc=node;
        if(ctx.state==='suspended'){ try{ ctx.resume(); }catch(e){} }
      }).catch(function(err){ console.error('[asr] worklet failed, fallback to ScriptProcessor',err); liveSPFallback(ctx,src,feed); });
    } else {
      liveSPFallback(ctx,src,feed);                        // 普通 http 无 AudioWorklet 时退回
    }
    return true;
  }catch(e){ console.error(e); liveAsrStatus('音频接入失败','#b91c1c'); return false; }
}
function liveSPFallback(ctx,src,feed){
  var proc=ctx.createScriptProcessor(4096,1,1);
  proc.onaudioprocess=function(ev){
    if(!A.on) return;
    var inp=ev.inputBuffer.getChannelData(0);
    if(ev.outputBuffer && ev.outputBuffer.getChannelData){ try{ ev.outputBuffer.getChannelData(0).set(inp); }catch(e){} }
    feed(inp);
  };
  try{ src.disconnect(ctx.destination); }catch(e){}
  src.connect(proc); proc.connect(ctx.destination);
  A.ctx=ctx; A.src=src; A.proc=proc;
  if(ctx.state==='suspended'){ try{ ctx.resume(); }catch(e){} }
}
function liveAsrUrl(){
  var proto = location.protocol==='https:' ? 'wss:' : 'ws:';
  return proto + '//' + location.host + '/asr';
}
function liveEnsureModel(){                 // now = ensure the subtitle service socket is open
  if(A.ws && A.ws.readyState===1) return Promise.resolve(A.ws);
  if(A.loadingP) return A.loadingP;
  A.loading=true;
  liveAsrStatus('正在连接字幕服务…','#f59e0b');
  A.loadingP=new Promise(function(resolve,reject){
    var ws;
    try{ ws=new WebSocket(liveAsrUrl()); }catch(e){ A.loading=false; A.loadingP=null; reject(e); return; }
    ws.binaryType='arraybuffer';
    var to=setTimeout(function(){ try{ ws.close(); }catch(e){} },15000);
    ws.onopen=function(){ clearTimeout(to); A.ws=ws; A.loading=false; liveAsrStatus('字幕服务已连接 ✓','#16a34a'); resolve(ws); };
    ws.onerror=function(){ clearTimeout(to); };
    ws.onclose=function(){ A.ws=null; A.loading=false; A.loadingP=null; if(A.on){ liveAsrStatus('字幕服务已断开','#b91c1c'); } };
    ws.onmessage=function(ev){
      try{
        var d=JSON.parse(ev.data);
        if(d.error){ console.warn('[asr]',d.error); liveAsrStatus('字幕服务异常，请重试','#b91c1c'); return; }
        if(d.done && d.done.length){ for(var i=0;i<d.done.length;i++){ liveCommitLine(d.done[i]); } }
        liveSetPartial(d.partial||'');
      }catch(e){ console.error('[asr] bad message', e); }
    };
  });
  return A.loadingP;
}
// 语音识别对空白/纯音乐片段的常见误识别输出，以及其非语音标注，过滤掉避免刷屏
var LIVE_NOISE=/^\s*(?:\[.*?\]|\(.*?\))?\s*$/;
var LIVE_HALLUC=/^(?:(?:you|oh|ah|uh|um|hmm+|hee+|heh+|yeah|ok(?:ay)?|thank(?:s)?(?: for watching)?|bye|bye\s*bye|music|blank_audio|\(.*?\)|\[.*?\])\s*[.,!?]*\s*)+$/i;
function liveIsNoise(t){
  if(/[?&]debug=1/.test(location.search)) return false;      // ?debug=1: 显示原始识别输出，跳过所有噪声/误识别过滤
  var s=(t||'').trim();
  if(!s) return true;
  if(/^\[.*\]$/.test(s) || /^\(.*\)$/.test(s) || /^\*.*\*$/.test(s)) return true;  // [Music] / (music) / *Singing*
  if(LIVE_HALLUC.test(s)) return true;                          // you / oh / hee hee / thank you 等
  if(s.replace(/[\s.,!?]/g,'').length < 2) return true;          // 单字符
  // 连续重复词（如 "what what what what"）：去重后只剩一个词 -> 视为幻觉
  var words=s.toLowerCase().replace(/[.,!?;:]/g,'').split(/\s+/).filter(Boolean);
  if(words.length>=3){
    var uniq={}, distinct=0;
    for(var i=0;i<words.length;i++){ if(!uniq[words[i]]){ uniq[words[i]]=1; distinct++; } }
    if(distinct<=2 && words.length>=4) return true;            // 4+ 词但只有 1-2 个不同词
  }
  return false;
}
function liveFmtTs(ms){ var secs=Math.floor((ms||0)/1000); var mm=String(Math.floor(secs/60)).padStart(2,'0'), ss=String(secs%60).padStart(2,'0'); return mm+':'+ss; }
function liveBox(){ var box=document.getElementById('liveTranscript'); if(box && box.getAttribute('data-empty')==='1'){ box.removeAttribute('data-empty'); box.innerHTML=''; A.partialEl=null; } return box; }
function livePartialEl(box){
  if(A.partialEl && A.partialEl.parentNode===box) return A.partialEl;
  var el=document.createElement('div'); el.className='lt-line lt-partial'; box.appendChild(el); A.partialEl=el; return el;
}
function liveClearPartial(){ if(A.partialEl && A.partialEl.parentNode){ A.partialEl.parentNode.removeChild(A.partialEl); } A.partialEl=null; A.partialSeen=''; }
function liveCommitLine(seg){
  var t=((seg&&seg.text)||'').trim(); if(!t || liveIsNoise(t)) return;      // 静音幻觉过滤
  var box=liveBox(); if(!box) return;
  var line=document.createElement('div'); line.className='lt-line';
  line.innerHTML='<span class="lt-ts">'+liveFmtTs(seg.startMs)+'</span>'+esc(t);
  if(A.partialEl && A.partialEl.parentNode===box) box.insertBefore(line, A.partialEl); else box.appendChild(line);
  var committed=box.querySelectorAll('.lt-line:not(.lt-partial)');
  while(committed.length>120){ box.removeChild(committed[0]); committed=box.querySelectorAll('.lt-line:not(.lt-partial)'); }
  box.scrollTop=box.scrollHeight;
  try{ radioHitsIngest(t); }catch(e){ console.error('radioHitsIngest', e); }
  wcScheduleRefresh();
}
/* Throttled word-cloud refresh: captions commit every few seconds, so repaint the cloud at most
   once a second while live subtitles are running (otherwise the cloud only updated when the user
   switched pages away and back). */
var _wcRefreshT=0, _wcSig='', _hrSig='', _heatSig='';
function wcScheduleRefresh(){
  if(_wcRefreshT) return;
  _wcRefreshT=setTimeout(function(){
    _wcRefreshT=0;
    try{
      if(!wcPageVisible()) return;
      var list=radioHitsList().slice(0,50);
      var sig=list.map(function(d){ return d.name+':'+d.value; }).join(',');
      if(sig!==_wcSig){ _wcSig=sig; renderWordCloud(); }
      // 柱状图：累计全时 Top15，签名取 top15 列表
      var hl=radioHitsTotalList().slice(0,15);
      var hsig=hl.map(function(d){ return d.name+':'+d.value; }).join(',');
      if(hsig!==_hrSig){ _hrSig=hsig; renderHitRank(); }
      // 热力图：全量 8000 词，签名取命中词数+总命中数，任一变化即重画
      var _tot=radioTotalLoad(), _n=0, _sum=0;
      for(var _k in _tot){ if(Object.prototype.hasOwnProperty.call(_tot,_k)){ _n++; _sum+=(_tot[_k]||0); } }
      var heatSig=_n+':'+_sum;
      if(heatSig!==_heatSig){ _heatSig=heatSig; renderHitHeat(); }
    }catch(e){ console.error('wc refresh failed', e); }
  }, 1000);
}
function liveSetPartial(text){
  var box=document.getElementById('liveTranscript'); if(!box) return;
  var t=(text||'').trim();
  if(!t || liveIsNoise(t)){ liveClearPartial(); return; }
  var el=livePartialEl(box); el.textContent=t; box.scrollTop=box.scrollHeight;
  // Count the *new* words in this partial tail: the recognizer only emits a final "done" at a pause, so on
  // uninterrupted speech the word cloud would stay empty for minutes. The partial grows word
  // by word ("the" → "the law" → "the law where…"), so ingest just the delta.
  try{
    var prev=A.partialSeen||'';
    if(t.length>prev.length && t.indexOf(prev)===0){
      var delta=t.slice(prev.length);
      if(delta.trim()){ radioHitsIngest(delta); wcScheduleRefresh(); }
    } else if(t.length>prev.length){
      radioHitsIngest(t);           // recognizer rewrote the tail: count the whole line once
      wcScheduleRefresh();
    }
    A.partialSeen=t;
  }catch(e){ console.error('partial ingest failed', e); }
}
function liveMaybe(){
  if(!A.on) return;
  if(!A.ws || A.ws.readyState!==1){ liveEnsureModel().then(function(){ liveMaybe(); },function(){ liveAsrStatus('字幕服务连接失败，试试其它网络','#b91c1c'); }); return; }
  if(A.pending<A.minBatch) return;                 // 攒够 ~200ms 再发，减少帧数
  var w=liveTake(A.pending); if(!w || !w.length) return;   // 持续小帧上送，窗口/提交交给识别服务
  if(A.taken===undefined) A.taken=0; A.taken+=w.length;
  try{ A.ws.send(w.buffer); }
  catch(e){ console.error('[asr] send failed', e); liveAsrStatus('字幕发送失败','#b91c1c'); }
}
/* ---- Server-decoded live subtitles (works on iOS Safari too) ----
   The browser does NOT capture audio: it posts the stream URL to the subtitle service, which
   decodes the audio server-side and pushes results over a live event stream. Safari/iOS cannot
   pipe an <audio> element into Web Audio (createMediaElementSource yields silence), so this is
   the only path that produces captions on iPad. */
var LS={ es:null, id:null, url:null };
function liveStopBackend(){
  if(LS.es){ try{ LS.es.close(); }catch(e){} LS.es=null; }
  LS.id=null; LS.url=null;
}
function liveStartBackend(){
  var sel=document.getElementById('liveChannel');
  var url=sel?sel.value:'';
  if(!url){ liveAsrStatus('请选择电台频道','#f59e0b'); return Promise.reject(new Error('no channel')); }
  liveStopBackend();
  liveAsrStatus('正在启动实时字幕…','#f59e0b');
  return fetch('/asr/live',{
    method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({url:url})
  }).then(function(r){ return r.json().then(function(j){ if(!r.ok) throw new Error(j&&j.error?j.error:('http '+r.status)); return j; }); })
  .then(function(j){
    LS.id=j.streamId; LS.url=url;
    var es=new EventSource('/asr/live/'+encodeURIComponent(j.streamId));
    LS.es=es;
    es.onopen=function(){ liveAsrStatus('字幕已开启 ✓','#16a34a'); };
    es.onmessage=function(ev){
      try{
        var d=JSON.parse(ev.data);
        if(d.error){ console.warn('[asr]',d.error); liveAsrStatus('字幕服务异常，请重试','#b91c1c'); liveStopBackend(); return; }
        if(d.done && d.done.length){ for(var i=0;i<d.done.length;i++){ liveCommitLine(d.done[i]); } }
        liveSetPartial(d.partial||'');
      }catch(e){ console.error('[live-asr] bad message', e); }
    };
    es.onerror=function(){ liveAsrStatus('字幕连接断开','#b91c1c'); liveStopBackend(); A.on=false; liveAsrBtn(); };
    return j;
  }).catch(function(e){ if(e&&e.message==='no channel') throw e; console.warn('[live-asr] start failed',e); liveAsrStatus('字幕服务启动失败，请稍后重试或换台','#b91c1c'); throw e; });
}
function liveToggleASR(){
  if(!A.on){
    A.on=true; A.busy=false; liveClearPartial(); liveAsrBtn();
    var box=document.getElementById('liveTranscript'); if(box){ box.setAttribute('data-empty','1'); box.textContent='实时字幕识别中…'; }
    liveStartBackend().catch(function(){ A.on=false; liveAsrBtn(); });
  } else {
    A.on=false; liveClearPartial(); liveAsrBtn(); liveAsrStatus('字幕关闭');
    liveStopBackend();
  }
}
function liveBind(){
  if(LIVE.bound) return; LIVE.bound=true;
  var a=document.getElementById('liveAudio'); if(!a) return;
  var sel=document.getElementById('liveChannel');
  var pb=document.getElementById('livePlayBtn');
  var sb=document.getElementById('liveStopBtn');
  var ab=document.getElementById('liveAsrBtn');
  var vol=document.getElementById('liveVol');
  if(vol){ a.volume=(vol.value||80)/100; vol.addEventListener('input',function(){ a.volume=(vol.value||0)/100; }); }
  if(pb) pb.addEventListener('click', function(){ livePlay(); liveStatus('连接中…'); });
  if(sb) sb.addEventListener('click', function(){ liveStop(); a.removeAttribute('src'); try{ a.load(); }catch(e){} liveStatus('已停止'); });
  if(ab) ab.addEventListener('click', function(){ liveToggleASR(); });
  if(sel) sel.addEventListener('change', function(){ livePlay(); liveStatus('切换频道…'); if(A.on){ liveStartBackend().catch(function(){}); } });
  a.addEventListener('playing', function(){ liveStatus('● 直播中','#16a34a'); try{ renderWordCloud(); }catch(e){} });
  a.addEventListener('waiting', function(){ liveStatus('缓冲中…','#f59e0b'); });
  a.addEventListener('ended', function(){ });
  a.addEventListener('error', function(){ if(a.error) liveStatus('连接失败，试试其它频道','#b91c1c'); });
  a.addEventListener('pause', function(){ if(A.on){ A.on=false; liveStopBackend(); liveAsrBtn(); liveAsrStatus('字幕暂停'); } var el=document.getElementById('liveStatus'); if(el && el.textContent!=='已停止' && el.textContent!=='未连接') liveStatus('已暂停'); });
}
/* ============ IELTS on-demand: BBC 6 Minute English ============ */
var POD={ curShow:0, items:[], cur:null, busy:false, loading:false, cache:{}, lines:[], track:null,
  shows:[
    {name:'6 Minute English', feed:'https://podcasts.files.bbci.co.uk/p02pc9tn.rss'},
    {name:'BBC News Review', feed:'https://podcasts.files.bbci.co.uk/p05hw4bq.rss'},
    {name:'The English We Speak', feed:'https://podcasts.files.bbci.co.uk/p02pc9zn.rss'},
    {name:'In Our Time · 学术讲座', feed:'https://podcasts.files.bbci.co.uk/b006qykl.rss'},
    {name:'All Ears English · 美音', feed:'https://feeds.megaphone.fm/allearsenglish'},
    {name:'ESL Pod · 美音', feed:'https://www.eslpod.com/feed.xml'},
    {name:'NPR Up First · 美音新闻', feed:'https://feeds.npr.org/510318/podcast.xml', proxy:true},
    {name:'Planet Money · 美音', feed:'https://feeds.npr.org/510289/podcast.xml', proxy:true},
    {name:'This American Life · 美音对话', feed:'https://feeds.thisamericanlife.org/talpodcast.xml', proxy:true},
    {name:'Aussie English · 澳音', feed:'https://rss.buzzsprout.com/2011718.rss', proxy:true},
    {name:'Australians Teach English · 澳音', feed:'https://anchor.fm/s/88b806a4/podcast/rss', proxy:true},
    {name:'Australian English 101 · 澳音', feed:'https://anchor.fm/s/393530c/podcast/rss', proxy:true},
    {name:'TED Talks Daily · 演讲', feed:'https://feeds.acast.com/public/shows/67587e77c705e441797aff96', proxy:true},
    {name:'VOA Learning English', feed:'https://learningenglish.voanews.com/podcast/?zoneId=959', proxy:true}
  ] };
var PROXY_BASE = location.origin.replace(/\/+$/,'') + '/proxy';
function podUrls(show){
  var prox = PROXY_BASE + '?url=' + encodeURIComponent(show.feed);
  return show.proxy ? [prox, show.feed] : [show.feed, prox];
}
function podStatus(t,c){ var el=document.getElementById('podStatus'); if(el){ el.textContent=t; el.style.color=c||'#7a8699'; } }
function podFmtDur(s){ s=(s||'').trim(); if(!s) return '';
  if(s.indexOf(':')>=0){ var p=s.split(':').map(function(x){return parseInt(x,10)||0;}); var sec=0; for(var i=0;i<p.length;i++) sec=sec*60+p[i]; var mm=Math.floor(sec/60); return mm+'分'+(sec%60)+'秒'; }
  var n=parseInt(s,10); if(isNaN(n)) return s; return Math.floor(n/60)+'分'+(n%60)+'秒';
}
function podParse(xml){
  var doc=new DOMParser().parseFromString(xml,'text/xml');
  var items=[].slice.call(doc.getElementsByTagName('item'));
  return items.map(function(it){
    function txt(tag){ var e=it.getElementsByTagName(tag)[0]; return e?(e.textContent||'').trim():''; }
    var encl=it.getElementsByTagName('enclosure')[0]; var url=encl?(encl.getAttribute('url')||''):'';
    var sec=it.getElementsByTagName('ppg:enclosureSecure')[0]; var surl=sec?(sec.getAttribute('url')||''):'';
    var u=(surl||url).replace(/^http:/,'https:');
    var desc=txt('description'); var lm=desc.match(/learningenglish\/english\/features\/[\w\-\/]+ep-\d+/);
    var link=txt('link');
    var doc= lm?('https://www.bbc.co.uk/'+lm[0]):(link||'');
    return { title:txt('title'), url:u, dur:txt('itunes:duration'), date:txt('pubDate'), doc:doc };
  }).filter(function(e){ return e.url && /\.(mp3|m4a|aac)/i.test(e.url); });
}
function podTry(urls, i, done, fail){
  if(i>=urls.length){ fail(); return; }
  fetch(urls[i],{mode:'cors'}).then(function(r){ if(!r.ok) throw new Error('http '+r.status); return r.text(); })
    .then(function(t){ if(t.indexOf('<item')<0 && t.indexOf('<rss')<0) throw new Error('not feed'); done(t); })
    .catch(function(){ podTry(urls, i+1, done, fail); });
}
function podLoad(idx){
  POD.curShow = idx || 0;
  var show = POD.shows[POD.curShow];
  if(POD.cache[POD.curShow]){ POD.items=POD.cache[POD.curShow]; podFill(); return; }
  if(typeof fetch!=='function'){ podStatus('此环境不支持在线拉取节目','#7a8699'); return; }
  POD.loading=true; podStatus('加载节目…');
  podTry(podUrls(show), 0, function(xml){
    var arr=podParse(xml); POD.cache[POD.curShow]=arr; POD.items=arr; POD.loading=false;
    if(!arr.length){ podStatus('该节目暂无可播放音频','#f59e0b'); podFill(); return; }
    podFill();
    podStatus('已加载 '+arr.length+' 期','#16a34a');
  }, function(){
    POD.loading=false; POD.items=[]; podFill();
    podStatus(show.proxy?'加载失败：暂时无法获取该音频源，请稍后重试或换个节目':'加载失败，检查网络','#b91c1c');
  });
}
function podShowFill(){
  var sel=document.getElementById('podShow'); if(!sel) return;
  sel.innerHTML=POD.shows.map(function(s,i){ return '<option value="'+i+'">'+esc(s.name)+'</option>'; }).join('');
  sel.value=String(POD.curShow);
  sel.addEventListener('change', function(){ podLoad(parseInt(sel.value,10)||0); });
}
function podFill(){
  var sel=document.getElementById('podEp'); if(!sel) return;
  sel.innerHTML=POD.items.map(function(e,i){
    var d=(e.date||'').replace(/ \+?\d{4}$/,'').slice(5,16);
    return '<option value="'+i+'">'+esc(e.title||('第'+(i+1)+'期'))+' · '+esc(d)+'</option>';
  }).join('');
  if(!sel._b){ sel._b=1; sel.addEventListener('change', function(){ podSelect(parseInt(sel.value,10)); }); }
  if(POD.items.length) podSelect(0); else { POD.cur=null; }
}
function podDurSec(s){ s=(s||'').trim(); if(!s) return 0; if(s.indexOf(':')>=0){ var p=s.split(':').map(function(x){return parseInt(x,10)||0;}); var sec=0; for(var i=0;i<p.length;i++) sec=sec*60+p[i]; return sec; } var n=parseInt(s,10); return isNaN(n)?0:n; }
function podSelect(i){
  POD.cur=POD.items[i]; if(!POD.cur) return;
  var a=document.getElementById('podAudio');
  if(a){ a.src=POD.cur.url; }
  POD.track=podTrackNew(POD.cur);
  if(!POD.track.dur) POD.track.dur=podDurSec(POD.cur.dur);
  var dl=document.getElementById('podDocLink');
  if(dl){ if(POD.cur.doc){ dl.href=POD.cur.doc; dl.style.display='inline-block'; } else dl.style.display='none'; }
  var tb=document.getElementById('podTranscript'); if(tb){ tb.setAttribute('data-empty','1'); tb.textContent='选一期 → ▶ 精听；点 📝 转写全文，AI 逐句实时上屏，点时间戳可跳转。'; }
  podStatus(POD.cur.dur?('就绪 · 时长约 '+podFmtDur(POD.cur.dur)):'就绪');
  try{ podAnalysisRender(); }catch(e){ console.error('[pod-analysis] render', e); }
}
function podTogglePlay(){
  var a=document.getElementById('podAudio'); if(!a || !POD.cur){ podStatus('先选一期','#f59e0b'); return; }
  if(a.paused){ try{ a.play(); }catch(e){} } else { try{ a.pause(); }catch(e){} }
}
function podTo16k(ab){
  var ch=ab.numberOfChannels, len=ab.length, sr=ab.sampleRate, i, c;
  var mix=new Float32Array(len);
  for(c=0;c<ch;c++){ var d=ab.getChannelData(c); for(i=0;i<len;i++) mix[i]+=d[i]; }
  for(i=0;i<len;i++) mix[i]/=ch;
  if(sr===16000) return mix;
  var ratio=sr/16000, outLen=Math.floor(len/ratio), out=new Float32Array(outLen);
  for(i=0;i<outLen;i++){ out[i]=mix[Math.min(len-1, Math.floor(i*ratio))]; }
  return out;
}
function podAudioUrls(url, show){
  var prox = PROXY_BASE + '?url=' + encodeURIComponent(url);
  return (show && show.proxy) ? [prox, url] : [url, prox];
}
function podFetchAudio(urls, i){
  i = i || 0;
  if(i >= urls.length) return Promise.reject(new Error('音频下载失败（跨域/网络）'));
  return fetch(urls[i], {mode:'cors'}).then(function(r){ if(!r.ok) throw new Error('http '+r.status); return r.arrayBuffer(); })
    .catch(function(){ return podFetchAudio(urls, i+1); });
}
function podFinish(msg,color){ POD.busy=false; POD.streaming=false; POD.ws=null;
  var b=document.getElementById('podAsrBtn'); if(b) b.textContent='📝 转写全文'; podStatus(msg,color||'#7a8699'); }
function podStopStream(){ POD.streaming=false; if(POD.ws){ try{ POD.ws.close(); }catch(e){} POD.ws=null; } }
// Stream a decoded podcast file through the SAME /asr WebSocket the live subtitles use, so the
// transcript appears progressively (timestamped lines + live tail) instead of one big text dump.
// The streaming recognizer is fed as fast as the socket allows (with a backpressure guard),
// so a long episode transcribes well faster than its playing time.
function podStream(f32){
  var tb=document.getElementById('podTranscript');
  if(!tb){ podFinish('缺少字幕容器','#b91c1c'); return; }
  tb.removeAttribute('data-empty'); tb.innerHTML=''; POD.lines=[];
  var ws;
  try{ ws=new WebSocket(liveAsrUrl()); }catch(e){ podFinish('连接字幕服务失败','#b91c1c'); return; }
  ws.binaryType='arraybuffer'; POD.ws=ws; POD.streaming=true;
  var total=f32.length, pos=0, CH=Math.round(16000*0.3);
  var sentEof=false, partialEl=null, lastPct=-1, started=false;
  function setPartial(t){
    var tx=(t||'').trim();
    if(!tx || liveIsNoise(tx)){ if(partialEl&&partialEl.parentNode) partialEl.parentNode.removeChild(partialEl); partialEl=null; return; }
    if(!partialEl||!partialEl.parentNode){ partialEl=document.createElement('div'); partialEl.className='lt-line lt-partial'; tb.appendChild(partialEl); }
    partialEl.textContent=tx; tb.scrollTop=tb.scrollHeight;
  }
  function commit(seg){
    var t=((seg&&seg.text)||'').trim(); if(!t||liveIsNoise(t)) return;
    if(partialEl&&partialEl.parentNode){ partialEl.parentNode.removeChild(partialEl); partialEl=null; }
    var line=document.createElement('div'); line.className='lt-line pod-line'; line.style.cursor='pointer';
    line.title='点击跳到 '+liveFmtTs(seg.startMs);
    line.innerHTML='<span class="lt-ts">'+liveFmtTs(seg.startMs)+'</span>'+esc(t);
    line.setAttribute('data-ms', (seg.startMs||0));
    line.addEventListener('click', function(){ var a=document.getElementById('podAudio'); if(a){ try{ a.currentTime=(parseInt(line.getAttribute('data-ms'),10)||0)/1000; a.play(); }catch(e){} } });
    tb.appendChild(line); tb.scrollTop=tb.scrollHeight;
    POD.lines.push({ ms:(seg.startMs||0), text:t });
  }
  ws.onopen=function(){ podStatus('识别中…（准备中）','#f59e0b'); };
  ws.onclose=function(){ if(POD.streaming){ podFinish( (started?'转写完成':'字幕服务未就绪'),'#16a34a'); if(started){ podAnalysisFinalize(); } } };
  ws.onerror=function(){ };
  ws.onmessage=function(ev){
    try{ var d=JSON.parse(ev.data);
      if(d.error){ console.warn('[asr]',d.error); podFinish('识别服务异常，请重试','#b91c1c'); try{ws.close();}catch(e){} return; }
      if(d.ready){ if(!started){ started=true; pump(); } return; }   // recognizer is up — start streaming
      if(d.done && d.done.length){ for(var i=0;i<d.done.length;i++) commit(d.done[i]); }
      setPartial(d.partial||'');
    }catch(e){ console.error('[pod-asr] bad msg', e); }
  };
  function pump(){
    if(!POD.streaming){ try{ ws.close(); }catch(e){} return; }
    if(pos<total){
      if(ws.bufferedAmount>8*1024*1024){ setTimeout(pump,60); return; }   // backpressure: don't flood the socket
      var end=Math.min(pos+CH,total), chunk=f32.slice(pos,end); pos=end;
      try{ ws.send(chunk.buffer); }
      catch(e){ console.error('[pod-asr] send',e); podFinish('音频发送失败','#b91c1c'); return; }
      var pct=Math.floor(pos/total*100); if(pct>=lastPct+5){ lastPct=pct; podStatus('识别中… '+pct+'%','#f59e0b'); }
      setTimeout(pump,5); return;
    }
    if(!sentEof){ sentEof=true; podStatus('收尾中…（等待最后一句）','#f59e0b');
      try{ ws.send('eof'); }catch(e){}   // server flushes the tail, sends final done, then closes
      setTimeout(function(){ if(POD.streaming){ podFinish('转写完成','#16a34a'); podAnalysisFinalize(); } }, 10000);   // fallback if close lost
    }
  }
}
function podTranscribe(){
  var b=document.getElementById('podAsrBtn');
  if(!POD.cur){ podStatus('先选一期','#f59e0b'); return; }
  if(POD.busy){ podStopStream(); podFinish('已停止转写'); podAnalysisFinalize(); return; }   // second click = stop
  POD.busy=true; if(b) b.textContent='⏹ 停止转写'; try{ podAnalysisRender(); }catch(e){}
  var show=POD.shows[POD.curShow];
  podStatus('下载音频…','#f59e0b');
  podFetchAudio(podAudioUrls(POD.cur.url, show), 0).then(function(buf){
    podStatus('解码中…','#f59e0b');
    var AC=window.AudioContext||window.webkitAudioContext; var ctx=new AC();
    return ctx.decodeAudioData(buf).then(function(ab){ var f=podTo16k(ab); try{ ctx.close(); }catch(e){} return f; });
  }).then(function(f32){
    var CAP=16000*60*60; if(f32.length>CAP) f32=f32.subarray(0,CAP);   // safety cap ~60 min
    podStream(f32);
  }).catch(function(e){ POD.busy=false; if(b) b.textContent='📝 转写全文'; console.error(e); podStatus('转写失败：'+(e&&e.message?String(e.message).slice(0,40):'未知'),'#b91c1c'); });
}
function podStop(){ var a=document.getElementById('podAudio'); if(a){ try{ a.pause(); }catch(e){} } if(POD.streaming){ podStopStream(); podFinish('已停止转写'); } }
/* ============ Podcast per-episode analysis (本集精听分析) ============ */
var PODAN_KEY='podEpStats';
var PODAN_VER=2; // bump when the recognition/metric model changes so old records get recomputed
var PODAN_BANDS=[
  {min:0.975, label:'偏简单', color:'#10b981', hint:'大部分词你都认识，可以试着挑战语速更快、内容更长的原速材料。'},
  {min:0.90,  label:'正合适', color:'#6366f1', hint:'生词量适中（约 5%–10%），是很适合精听的一集，重点抓没听出的连读和短语。'},
  {min:0.82,  label:'略有挑战', color:'#f59e0b', hint:'有一定生词密度，建议先对照文稿听一遍，再盲听巩固。'},
  {min:0.70,  label:'偏难',     color:'#fb923c', hint:'生词较多，直接盲听容易跟不上；可先读官方文稿或换更简单的节目。'},
  {min:0.0,   label:'太难',     color:'#ef4444', hint:'超出当前词汇量较多，先积累高频词再回来精听会更高效。'}
];
// high-frequency everyday English words treated as "already known" (base forms; podIsCommon de-inflects)
var PODAN_COMMON=(function(){
  var s=('a about above across after again against all almost alone along already also although always among an and another any anybody anyone anything anywhere are around as ask at away back bad be because become been before begin behind being believe best better between big both bring but by call came can cannot car catch change child city clear close come could country did different do does doing done down draw during each early easy eat edge even everyone everything exactly eye face fact family far feel felt few find first five for form found four free from front full function game general get girl give go good got great group grow had hand hard has have he head hear heard help her here high him himself history home hope hour house how however human hundred idea if important in increase inside instead interest into is it its itself keep kept kind knew know known last late later laugh learn leave let life light like line list little live long look lot love low made main make man many may me mean meet might mind minute miss money month more morning most mother move much must my myself name need never new next night no none nor north not nothing now number of off often oh old on once one only open or order other our out over own page paper part past people perhaps person picture piece place plan please point possible power present problem provide public put question quite rather reach read ready real really reason recent record remain remember report rest result return right river road room round said same saw say school season second see seem seen self send sense sent serve set seven several shall she short should show side simple since six small so some someone something sometimes son soon sort sound south space special speak spoke staff stand start state stay step still stop story street strong student study such sudden summer sun sure system table take talk teach team tell ten than thank that the their them then there these they thing think third this those though thought thousand three through thus time to today together told too took top toward town tree true try turn two under understand until up upon us use usually very voice wait walk want war watch water way we week well went were what when where whether which while who whole whom whose why wide wife will wind window wish with within without woman women word work world would write year yes yet you young your yourself '
  +'ability accept access account active actual add address admit adopt advance advantage adventure advertising advice affect afford agency agree air airport allow alone ambitious amount analyse analysis ancient anger announce annual answer anxious appeal appear apple apply appointment approach approve argue army arrange art article artist aspect assess assign assist assume athlete attack attempt attend attitude attract audience author authority automatic available average avoid award aware awful baby background bake balance ball ban band bank bar bargain base basic basket bath battle beach bear beat beautiful beauty because bedroom begin belief bell belong below belt bench bend benefit bet bicycle bid bill bin bird birth biscuit bite black blade blank blanket blind block blood blow blue board boat boil bone book boot border born borrow boss bottom bound bowl box boy brain branch brave bread break breast breath bridge brief bright broad brush build burn bus business busy butter button buy cafe cake calendar calm camera camp cancel cancer candidate candle candy cap capital captain carbon card care career careful careless cargo carry case cash cat category cause cave ceiling celebrate centre central century certain certainly chain chair chalk challenge chance change channel chapter character charge chat cheap cheat check cheek cheer cheese chef chemistry chest chicken chief childhood chill chin chip chocolate choice choose chop chronic chunk church cigarette cinema circle circumstance cite claim clap classic classroom clean clear clerk click client climate climb clinic clock cloth clothes cloud club clue coast coat coffee cold collapse colleague college colour comb comfort common communicate community company compare competition complete complex computer concentrate concept concern concert conclude condition confidence confirm conflict confuse connect conscious consequence conservative consider constant construct consult consumer contact contain content context continue contract control convert cook cool copy core corner corporation correct cost cotton couch count country county couple courage course court cousin cover cow crack craft crazy cream create creative credit crew crime crisis critic crop cross crowd cry culture cup cure curious current custom customer cut cycle daily damage dance danger dark daughter dawn dead deal dear death decade decide decision deep degree demand department depend deposit describe desert design desire desk destroy detail detect determine develop device dialogue diet difference difficult digit dinner direct direction director dirty discover discussion disease dish dismiss display distance distant divide doctor document dog dollar door double doubt dozen draft drag drama dream dress drink drive driver drop drug dry due dust duty dwarf dynamic eager ear earn earth east easy echo ecology economy edge edition editor educate effect effort egg eight either elder electric element elephant email emergency emotion emperor employ empty enable enemy energy engine engineer enjoy enormous enter entire entrance entry envelope equal equipment erase error escape essay essential establish estimate evening event eventually ever every everybody everything everywhere evidence exam examine example excellent except exchange exciting excuse exercise exit expect expense expensive experience experiment expert explain explode explore export expose extend extension extra extreme eyes fabric facility fact factor factory fail fair faith fall false familiar famous fan fantasy fare farm fashion fast fat fate father fault favour fear feat feature fee feed fellow female fence festival fever fiction field fifteen fifty fight figure file fill film final finance find fine finger finish fire firm fish fit fix flag flame flash flat flavour flesh flight float flood floor flour flow flower fly focus fog fold folk follow food fool foot force forecast foreign forest forget forgive fork formal former fortune forward freeze frequent fresh Friday fridge friend friendly frog front fruit fuel fun funding furniture further future gallery gap garage garden garlic gas gate gather gear gender gene generate generous genre gentleman genuinely ghost giant gift gift ginger girl given glad glass global glove glow goal goat gold golden golf goodbye goods govern government gown grab grace grade gradually grain grammar grand grandfather grandmother grant grape graph grass grateful green greet grey grind grip grocery ground group growth guarantee guard guess guest guide guitar gun gym habit hair half hall hammer handle handsome hang happy harm harsh hat hate hazard healthy heart heat heavy height hello helmet herb heritage hero hide highlight hill hint hire hole holiday holy homework honey honour hook hope horrible hospital host hotel hour hug huge human humorous hungry hunt hurry hurt husband ice idea identical identify identity idle ignorance ignore ill illegal illness image imagine imaginary immediate impact impatient imply import important impose impossible impress improve inch include income increase indeed independent index indicate individual indoor industry inevitable infect infer inform initial inject injured innocent input inquiry insane insect insert insist inspect inspire install instance instant instead instinct institute instruct insult insurance intelligence intend intention interact interfere internet interpret interrupt interview interval intervene interview intimate intricate intrinsic introduce invade invent invest investigate invite involve inward iron irregular island issue item ivory jacket jail jam January jeans jet jewel job join joke journey joy judge juice July jump June junk just justice justify keen keep kettle key keyboard kick kid kill kilogram kilometre kind king kiss kit kitchen kite knee knife knight knock knot knowledge lab label labor laboratory lack ladder lady lag lake lamb lamp land language laptop large laser last latch late latitude laugh launch law lawn layer layout lazy lead league lean leap learn lease least leather leave lecture leg legend leisure lemon lend length lens less lesson lest letter level lever liability liable liberal library licence lid lie life lifetime lift light like likely limb lime limit linen link lion liquid list listen literal litter little live livestock load loan lobby local lock lodge log lonely long look loop lord lose loss lot loud love low luck luggage lunch machine mad magazine magic mail main maintain major make male man manage manner manual many map march mark market marriage marry mask master match mate material math matter may maybe me meal mean measure meat mechanic medal media medical meet meeting melon member memory mend mental mention menu mess message metal method middle midnight might mile milk mind mine minute miracle mirror miss mistake mix mixture mobile model modern modify moment monkey month mood moon moral more morning most mother motion motor mount mouse mouth move movie much mud multiple murder muscle museum mushroom music must mutual myself nail name narrow national native natural navy near neat necessary neck need negative neighbour neither nerve nervous net network never new news next nice night nine no noble node noise none noon normal north nose not note nothing notice notify now nuclear number nurse nut object observe obtain obvious occur ocean october odd off offer office often oil old on once one only onto open operate opinion opportunity opposite option orange orbit order ordinary organ other ought out outside over own oxygen pack page pain paint pair palace pale pan paper parade paragraph parent park part particular party pass past path patient pattern pay peace peak pen penny people per percent perfect perform perhaps period permit person pet photo physics pick picture pie piece pig pile pilot pin pink pint pipe pit pitch place plain plan plane plant plastic plate play please plenty plot plug pocket poem point poison pole police policy polish polite poll pond pool poor pop popular population port position positive possible post potential pound powerful practice praise pray predict prefer prepare present press pressure pretend pretty prevent previous price pride primary prime prince principal principle print prior prison private prize probably problem procedure process produce product profession profit program progress project promise promote prompt proof proper property proportion proposal protect proud prove provide public publish pull punch purpose push put qualification quality quantity quarter question quick quiet quit quite quiz race radio rail rain raise range rank rapid rare rate rather ratio read ready real reality realize reason receive recent recipe recognition recognize record recover red reduce refer reflect reform refresh refuse regard region register regret regular reject relate release relevant relief religion remain remark remedy remind remote remove repeat replace reply report represent reproduce request require rescue research resent present reservation resign resolve resort resource respect respond rest restore result retire return reveal revenge reverse review revise reward rib ribbon rice rid ride ridge ridiculous right rim ring rinse ripe rise risk river road rob rock rocket role roll romantic roof room root rope rose round route routine row royal rub rubber rubbish rude rug ruin rule rumor run rush sack sad safe sail salary sale salt same sample sand satellite satisfaction satisfy sauce save saw say scale scan scare scene schedule scheme school science scissors score scratch scream screen sea search season seat second secret section secure see seed seek seem segment select self sell send senior sense sensitive sentence separate series serious serve service session set settle seven several severe shade shadow shake shall shame shape share sharp shed sheep sheet shelf shell shelter shift shine ship shirt shock shoe shoot shop short should shout show shower shrink shrug shut shy sick side sight sign signal silence silly similar simple since sing single sink sir sister sit site situation six size skate ski skill skin skirt skull sky slab slam sleep slice slide slight slim slip slow smell smile smoke smooth snake snap snow soak soar sob soft soil solar soldier solve some son song soon sort soul sound soup source south souvenir sow soy space spare speak special species specific speech speed spell spend sphere spice spider spill spin spine spirit split spoil spoke sponsor spot spray spread spring square squeeze stable stadium staff stage stair stamp stand standard star stare start state station status stay steady steak steal steam steel steep steer stem step stick stiff still sting stir stock stomach stone stool stop store storm story straight strain strange straw stream street strength stress stretch strict strike string strip stripe strong structure struggle stud stuff stumble stupid subject submit substance substitute subtle suburb succeed success such sudden suffer sugar suggest suit summer summit sun sunny super supply support suppose sure surface surge surprise surround survey survive suspect sustain swallow swim swing switch sword symbol sympathy system tail tale talent talk tall tank tap target task taste tax tea teach team tear tease technical technique telephone television tell temper temple ten tension tent term terrible test text than thank that that the theatre their them theme then theory there these they thick thin thing think third thirsty this thorn those though thought threat thrive throat throb throne through throw thumb thunder tick ticket tide tidy tie tiger tight tile till timber timbre tiny tip tire title today toe together toilet token tomato tomorrow tone tongue tonight too tool tooth top topic total touch tough tour toward towel tower town toy track trade tragedy trail train transfer translate transport trap travel tray treat tree trek tremble trend trial tribe trick trim trip trophy trouble truck true trunk trust truth tube tug tumble tune tunnel turn tutor twinkle twice twig twilight twin twist type ugly umbrella unable uncle under underline understanding undo unusual up upgrade upon upper upset urge useful usual utility vacant vague valid valley value van variable variation variety various vast vehicle venture verification verse very vessel vet via vicious victim view village violence violet violin virually virus visa visit visual vital vivid vocabulary voice volume volunteer vote vowel wage wagon wait wake walk wall wallet wander war ward warehouse warm warn warp warranty wary wash waste watch water wave way weak wealth weapon wear weasel weather web wedge week weigh welcome well wet whale what wheel when where whether which while whim whine whip whisper whistle white who whole whom whose why wide width wife wild will win wind window wine wing wink winner winter wire wise wish wit witch with withdraw within without witness woke wolf woman wonder wood wool word work world worry worth wound wrap wrist write wrong yard year yellow yes yesterday yet yogurt yield you young your yourself').split(/\s+/);
  var m={}; for(var i=0;i<s.length;i++){ if(s[i]) m[s[i]]=1; } return m;
})();
function podIsCommon(w){
  if(!w) return false;
  if(PODAN_COMMON[w]) return true;
  var c=[w.replace(/ies$/,'y'),w.replace(/es$/,''),w.replace(/s$/,''),w.replace(/ed$/,''),w.replace(/ed$/,'e'),w.replace(/ing$/,''),w.replace(/ing$/,'e')];
  for(var i=0;i<c.length;i++){ if(c[i] && PODAN_COMMON[c[i]]) return true; }
  return false;
}
var PODAN_CONTR=/\b(?:i'm|i've|i'll|i'd|we're|we've|we'll|we'd|you're|you've|you'll|you'd|he's|he'll|he'd|she's|she'll|she'd|it's|it'd|they're|they've|they'll|they'd|that's|there's|here's|what's|who's|let's|isn't|aren't|wasn't|weren't|don't|doesn't|didn't|can't|cannot|couldn't|shouldn't|wouldn't|won't|mustn't|haven't|hasn't|hadn't|ain't|gonna|gotta|wanna)\b/gi;
var PODAN_PHRASAL=/\b(?:get|gets|got|getting|look|looks|looked|turn|turns|turned|put|puts|putting|give|gives|gave|given|take|takes|took|taken|run|runs|ran|come|comes|came|go|goes|went|gone|show|shows|showed|shown|bring|brings|brought|pick|picks|picked|check|checks|checked|figure|figures|figured|find|finds|found|work|works|worked|settle|settles|settled|carry|carries|carried|end|ends|ended|grow|grows|grew|grown|call|calls|called|hold|holds|held|keep|keeps|kept|drop|drops|dropped|wind|winds|wound|sort|break|breaks|broke)\s+(?:up|on|off|out|in|away|back|down|over|along|across|through|into|by|together|forth|around)\b/gi;
var PODAN_FILLER=/\b(?:you know|i mean|sort of|kind of|you see|well|actually|basically|literally|honestly|like|stuff|things like that)\b/gi;
function podCount(re,str){ re.lastIndex=0; var n=0; while(re.exec(str)!==null) n++; return n; }
function podStatsLoad(){ try{ var r=localStorage.getItem(PODAN_KEY); var o=r?JSON.parse(r):null; return (o&&typeof o==='object')?o:{}; }catch(e){ return {}; } }
function podStatsSave(o){ try{ localStorage.setItem(PODAN_KEY, JSON.stringify(o)); }catch(e){} }
function podStatKey(ep){ return ep? String(ep.url||ep.title||'') : ''; }
function podStatGet(key){ var o=podStatsLoad(); return (key&&o[key])?o[key]:null; }
function podStatPut(rec){ if(!rec||!rec.key) return; var o=podStatsLoad(); o[rec.key]=rec;
  var keys=Object.keys(o); if(keys.length>60){ keys.sort(function(a,b){ return (o[a].upd||0)-(o[b].upd||0); }); for(var i=0;i<keys.length-60;i++){ delete o[keys[i]]; } }
  podStatsSave(o); }
// map a recognition ratio to a 0–100 fit score + difficulty band (peaks near 95% known)
function podFit(recog){
  var score=Math.round(100 - 330*Math.abs(recog-0.95)); if(score<0) score=0; if(score>100) score=100;
  var band=PODAN_BANDS[PODAN_BANDS.length-1];
  for(var i=0;i<PODAN_BANDS.length;i++){ if(recog>=PODAN_BANDS[i].min){ band=PODAN_BANDS[i]; break; } }
  return { score:score, label:band.label, color:band.color, hint:band.hint };
}
// compute text-based metrics from captured transcript lines
function podTextMetrics(lines, durSec){
  var hist=radioTotalLoad();
  var tokens=0, known=0, seen={}, distinct=0, distinctKnown=0;
  for(var li=0; li<lines.length; li++){
    var raw=String(lines[li].text||''); if(!raw) continue;
    var re=/([A-Za-z][A-Za-z']*)([.,;:!?)\]\s]*)/g, m;
    while((m=re.exec(raw))!==null){
      var tok=m[1], trail=m[2]||'';
      var lower=tok.toLowerCase().replace(/^'+|'+$/g,''); if(lower.length<1) continue;
      // proper-noun skip: capitalized mid-sentence word not in any known set
      var capFirst = tok.charAt(0)===tok.charAt(0).toUpperCase() && /[A-Za-z]/.test(tok.charAt(0));
      var lem=radioLemma(lower);
      var inSet = podIsCommon(lower) || !!lem || !!hist[lower];
      if(capFirst && !inSet && trail.indexOf('.')<0 && trail.indexOf('!')<0 && trail.indexOf('?')<0){
        // could be a name; only skip if not sentence-initial-looking (heuristic: skip if not known)
        var isAllCaps = tok===tok.toUpperCase() && tok.length<=5;
        if(!isAllCaps) continue; // drop likely proper nouns from both numerator & denominator
      }
      tokens++;
      var isKnown = (podIsCommon(lower) || !!lem || !!hist[lower]) ? true : false;
      if(isKnown) known++;
      var key=lem||lower; if(!seen[key]){ seen[key]=1; distinct++; if(isKnown) distinctKnown++; }
    }
  }
  var joined=lines.map(function(l){ return String(l.text||''); }).join(' ').toLowerCase();
  var fullOrig=lines.map(function(l){ return String(l.text||''); }).join(' ');
  var wc=(fullOrig.match(/[A-Za-z][A-Za-z']*/g)||[]).length;
  var recog = tokens? known/tokens : 0;
  var dur = durSec && durSec>0 ? durSec : (lines.length? (lines[lines.length-1].ms/1000 + 5) : 0);
  var wpm = dur>0 ? Math.round(wc/(dur/60)) : 0;
  var fit=podFit(recog);
  return { wc:wc, tokens:tokens, distinct:distinct, newWords:distinct-distinctKnown, recog:recog,
    contr:podCount(PODAN_CONTR, fullOrig), phrasal:podCount(PODAN_PHRASAL, fullOrig), filler:podCount(PODAN_FILLER, joined),
    wpm:wpm, d:Math.round(dur), score:fit.score, band:fit.label };
}
// merge computed text metrics into the stored record
function podCaptureTranscript(){
  if(!POD.cur || !POD.lines || !POD.lines.length) return;
  try{
    var key=podStatKey(POD.cur); if(!key) return;
    var a=document.getElementById('podAudio');
    var durSec = POD.track&&POD.track.dur ? POD.track.dur : (a&&isFinite(a.duration)&&a.duration>0 ? a.duration : 0);
    var met=podTextMetrics(POD.lines, durSec);
    var rec=podStatGet(key)||{}; rec.key=key; rec.title=POD.cur.title||rec.title||'';
    rec.wc=met.wc; rec.tokens=met.tokens; rec.distinct=met.distinct; rec.newWords=met.newWords; rec.recog=met.recog;
    rec.contr=met.contr; rec.phrasal=met.phrasal; rec.filler=met.filler; rec.wpm=met.wpm;
    rec.d=rec.d||met.d; rec.score=met.score; rec.band=met.band; rec.transcribedAt=Date.now(); rec.upd=Date.now(); rec.ver=PODAN_VER;
    podStatPut(rec);
  }catch(e){ console.error('[pod-analysis] capture', e); }
}
// Called once the full transcript is in: recompute metrics from the final POD.lines and refresh the
// panel, plus a short-delayed second pass so tail segments committed right before ws.close() are counted.
function podAnalysisFinalize(){
  try{ podCaptureTranscript(); podAnalysisRender(); }catch(e){ console.error('[pod-analysis] finalize', e); }
  setTimeout(function(){ try{ podCaptureTranscript(); podAnalysisRender(); }catch(e){} }, 700);
}
// live playback tracking state for the current episode
function podTrackNew(ep){
  var stored=podStatGet(podStatKey(ep))||{};
  return { key:podStatKey(ep), dur:stored.d||0, max:stored.max||0, lastT:0, diff:(stored.diff||[]).slice(), done:!!stored.done, drop:(stored.drop!=null?stored.drop:null) };
}
function podTrackFlush(){
  var t=POD.track; if(!t||!t.key) return;
  try{
    var rec=podStatGet(t.key)||{}; rec.key=t.key; if(POD.cur) rec.title=POD.cur.title||rec.title||'';
    if(t.dur>0) rec.d=Math.round(t.dur);
    rec.max=Math.round(Math.max(rec.max||0, t.max||0));
    if(t.done) rec.done=true;
    if(t.drop!=null) rec.drop=Math.round(t.drop);
    if(t.diff && t.diff.length) rec.diff=t.diff.slice(-80);
    rec.upd=Date.now(); podStatPut(rec);
  }catch(e){ console.error('[pod-analysis] flush', e); }
}
function podTrackDiff(t){ if(!POD.track) return; var d=POD.track.dur; if(d>0 && t>=0){ POD.track.diff.push(Math.round(t)); if(POD.track.diff.length>80) POD.track.diff=POD.track.diff.slice(-80); } }
// bucketize difficulty events into N segments across the episode duration
function podBuckets(rec){
  var N=30, b=new Array(N), i; for(i=0;i<N;i++) b[i]=0;
  if(!rec || !rec.d || !rec.diff || !rec.diff.length) return b;
  for(i=0;i<rec.diff.length;i++){ var t=rec.diff[i]; var idx=Math.floor(t/rec.d*N); if(idx<0) idx=0; if(idx>=N) idx=N-1; b[idx]++; }
  return b;
}
function podAnalysisRender(){
  var el=document.getElementById('podAnalysis'); if(!el) return;
  if(!POD.cur){ el.innerHTML='<div class="pa-empty">先选择一期节目，播放或转写后即可看到本集分析。</div>'; return; }
  var rec=podStatGet(podStatKey(POD.cur))||{};
  // if the transcript is still in memory but metrics are stale/absent (older model), recompute without re-transcribing
  if(POD.lines && POD.lines.length && (!rec.tokens || rec.ver!==PODAN_VER)){ try{ podCaptureTranscript(); rec=podStatGet(podStatKey(POD.cur))||rec; }catch(e){} }
  // overlay live in-session tracking that hasn't been flushed yet
  if(POD.track && POD.track.key===podStatKey(POD.cur)){ if(POD.track.max>rec.max) rec.max=POD.track.max; if(POD.track.done) rec.done=true; if(POD.track.drop!=null) rec.drop=POD.track.drop; if(POD.track.diff&&POD.track.diff.length) rec.diff=POD.track.diff; if(POD.track.dur&&!rec.d) rec.d=Math.round(POD.track.dur); }
  var hasText = rec.tokens!=null && rec.tokens>0;
  var hasPlay = rec.max>0 || rec.done || (rec.diff&&rec.diff.length);
  var fit = hasText ? podFit(rec.recog) : null;
  var html='';
  // header: score ring + band + title + hint
  if(fit){
    var deg=Math.round(fit.score*3.6);
    html+='<div class="pa-top"><div class="pa-score" style="background:conic-gradient('+fit.color+' '+deg+'deg,#eef1f7 0)"><span class="disc"></span><b>'+fit.score+'</b><span>匹配度</span></div>';
    html+='<div style="flex:1;min-width:180px"><div class="pa-title">'+esc(rec.title||POD.cur.title||'')+'</div>';
    html+='<span class="pa-band" style="background:'+fit.color+'22;color:'+fit.color+'">'+fit.label+'</span>';
    html+='<div class="pa-hint">'+esc(fit.hint)+'</div></div></div>';
  } else {
    html+='<div class="pa-top"><div class="pa-score" style="background:conic-gradient(#dbe1ea 0deg,#eef1f7 0)"><span class="disc"></span><b style="color:#94a3b8">—</b><span>匹配度</span></div>';
    html+='<div style="flex:1;min-width:180px"><div class="pa-title">'+esc(rec.title||POD.cur.title||'')+'</div>';
    html+='<span class="pa-band" style="background:#eef1f7;color:#64748b">'+(POD.busy?'转写中':'待精听')+'</span>';
    html+='<div class="pa-hint">'+(POD.busy?'🎧 正在转写本集，完成即自动给出难度匹配度 · 口语特征 · 语速 WPM。':'点 📝 转写全文或先 ▶ 播放本集，这里会自动补全难度匹配、口语特征、语速与完播分析。')+'</div></div></div>';
  }
  // stat tiles (always shown; text metrics use "—" placeholders until a transcript exists)
  var tiles=[];
  if(hasText){
    tiles.push({v:Math.round(rec.recog*100),u:'%',l:'词汇识别率',s:rec.tokens+' 实词 · 词库外生词约 '+rec.newWords});
    tiles.push({v:rec.wpm,u:'',l:'语速 WPM',s:'约 '+podFmtDur(String(rec.d||''))});
    tiles.push({v:rec.contr,u:'处',l:'缩写连读',s:"don't / it's 等"});
    tiles.push({v:rec.phrasal,u:'处',l:'短语动词',s:'get up / look for 等'});
    tiles.push({v:rec.filler,u:'处',l:'口语填充',s:'you know / like 等'});
  } else {
    tiles.push({v:'—',u:'',l:'词汇识别率',s:'转写后统计'});
    tiles.push({v:'—',u:'',l:'语速 WPM',s:'转写后统计'});
    tiles.push({v:'—',u:'',l:'缩写连读',s:"don't / it's 等"});
    tiles.push({v:'—',u:'',l:'短语动词',s:'get up / look for 等'});
    tiles.push({v:'—',u:'',l:'口语填充',s:'you know / like 等'});
  }
  var _pct = rec.d? Math.min(100, Math.round((rec.max||0)/rec.d*100)) : (rec.done?100:0);
  tiles.push({v:_pct,u:'%',l:'最远收听',s:rec.done?'已完播':('停在 '+podFmtDur(String(Math.round(rec.max||0))))});
  if(tiles.length){
    html+='<div class="pa-tiles">'+tiles.map(function(t){ return '<div class="pa-tile"><div class="v">'+t.v+'<small>'+t.u+'</small></div><div class="l">'+t.l+'</div><div class="s">'+esc(t.s)+'</div></div>'; }).join('')+'</div>';
  }
  // difficulty timeline
  if(rec.d && rec.diff && rec.diff.length){
    var buckets=podBuckets(rec), mx=1; for(var bi=0;bi<buckets.length;bi++){ if(buckets[bi]>mx) mx=buckets[bi]; }
    html+='<div class="pa-sec"><div class="pa-lbl"><span>难点区间热力条（回听 / 暂停点）</span><em>点击跳到该段</em></div><div class="pa-tl" id="paTl">';
    for(var i=0;i<buckets.length;i++){
      var inten=buckets[i]/mx, h=6+inten*28, col=buckets[i]? ('rgba(239,68,68,'+(0.28+inten*0.7).toFixed(2)+')') : '#e8edf5';
      var segStart=Math.round(i/30*rec.d);
      html+='<div class="seg'+(buckets[i]?'':' zero')+'" data-t="'+segStart+'" title="'+(buckets[i]?('第 '+(i+1)+' 段 · 卡点 '+buckets[i]+' 次'):'较顺')+'" style="height:'+h.toFixed(0)+'px;background:'+col+'"></div>';
    }
    html+='</div></div>';
  }
  // completion / drop-off bar (only once there is real playback)
  if(hasPlay && rec.d){
    var wpct=rec.d? Math.min(100,(rec.max||0)/rec.d*100):0;
    var dpct=(rec.drop!=null && rec.drop>2 && rec.d)? Math.min(100,rec.drop/rec.d*100):null;
    html+='<div class="pa-sec"><div class="pa-lbl"><span>完播进度</span><em>'+(rec.done?'✔ 已听完':('听到 '+Math.round(wpct)+'%'))+'</em></div>';
    html+='<div class="pa-prog"><i style="width:'+wpct.toFixed(1)+'%"></i>'+(dpct!=null&&!rec.done?'<div class="drop" style="left:'+dpct.toFixed(1)+'%"></div>':'')+'</div></div>';
  }
  el.innerHTML=html;
  // timeline click → jump
  var tl=document.getElementById('paTl');
  if(tl) tl.addEventListener('click', function(ev){ var s=ev.target.closest?ev.target.closest('.seg'):null; if(!s||!s.getAttribute('data-t')) return; var a=document.getElementById('podAudio'); if(a&&POD.cur){ try{ a.currentTime=parseFloat(s.getAttribute('data-t'))||0; a.play(); }catch(e){} } });
  podAnalysisRenderCompare(el, podStatKey(POD.cur));
}
function podAnalysisRenderCompare(el, curKey){
  var o=podStatsLoad(), arr=[];
  for(var k in o){ if(o[k] && o[k].wpm) arr.push(o[k]); }
  if(arr.length<2) return;
  arr.sort(function(a,b){ return (b.upd||0)-(a.upd||0); }); arr=arr.slice(0,8);
  var html='<div class="pa-sec"><div class="pa-lbl"><span>跨集语速 / 难度对比</span><em>WPM 越高语流越快</em></div><div class="pa-cmp">';
  for(var i=0;i<arr.length;i++){ var r=arr[i]; var col=r.band? (function(){ for(var j=0;j<PODAN_BANDS.length;j++){ if(PODAN_BANDS[j].label===r.band) return PODAN_BANDS[j].color; } return '#64748b'; })() : '#64748b';
    html+='<div class="r'+((r.key===curKey)?' cur':'')+'"><span class="nm">'+esc(r.title||'未命名')+'</span><span class="wpm">'+r.wpm+' wpm</span><span class="sc" style="color:'+col+'">'+(r.score!=null?r.score:'–')+'</span></div>';
  }
  html+='</div>';
  el.insertAdjacentHTML('beforeend', html);
}
function podBind(){
  if(POD._b) return; POD._b=1;
  var a=document.getElementById('podAudio');
  var pb=document.getElementById('podPlayBtn'); var ab=document.getElementById('podAsrBtn');
  if(pb) pb.addEventListener('click', podTogglePlay);
  if(ab) ab.addEventListener('click', podTranscribe);
  if(a){
    a.addEventListener('playing', function(){ podStatus('播放中','#16a34a'); listenTickStart(); if(POD.track&&isFinite(a.duration)&&a.duration>0) POD.track.dur=a.duration; try{ podAnalysisRender(); }catch(e){} });
    a.addEventListener('timeupdate', function(){ if(!POD.track) return; if(isFinite(a.duration)&&a.duration>0) POD.track.dur=a.duration; var ct=a.currentTime||0; if(ct>POD.track.max) POD.track.max=ct; POD.track.lastT=ct; var now=Date.now(); if(!POD.track._rt || now-POD.track._rt>3000){ POD.track._rt=now; try{ podAnalysisRender(); }catch(e){} } });
    a.addEventListener('seeked', function(){ if(!POD.track) return; var ct=a.currentTime||0; if(POD.track.lastT-ct>1.0) podTrackDiff(ct); POD.track.lastT=ct; });
    a.addEventListener('pause', function(){ listenTickStop(); if(!a.ended){ podStatus('已暂停'); if(POD.track){ POD.track.drop=a.currentTime||0; podTrackFlush(); podAnalysisRender(); } } });
    a.addEventListener('ended', function(){ listenTickStop(); podStatus('播放结束'); if(POD.track){ POD.track.done=true; POD.track.drop=null; podTrackFlush(); podAnalysisRender(); } });
    a.addEventListener('error', function(){ listenTickStop(); if(a.error) podStatus('音频加载失败，换一期试试','#b91c1c'); });
  }
  podShowFill();
  podLoad(POD.curShow);
}
function renderSoundLab(){
  try{ liveBind(); }catch(e){ console.error('liveBind failed', e); }
  try{ podBind(); }catch(e){ console.error('podBind failed', e); }
  try{ renderHitRank(); }catch(e){ console.error('renderHitRank failed', e); }
  try{ renderHitHeat(); }catch(e){ console.error('renderHitHeat failed', e); }
  var hr=document.getElementById('heatRange'); if(hr && !hr._bound){ hr._bound=true; hr.addEventListener('change', function(){ _heatSig=''; try{ renderHitHeat(); }catch(e){ console.error('renderHitHeat failed', e); } }); }
  var _rt=radioTotalLoad(), _rd=radioDayLoad()[radioDayKey()]||{};
  var _ps=podStatsLoad(), _trans=0, _sum=0, _sc=0;
  for(var _k in _ps){ if(_ps[_k] && _ps[_k].tokens>0){ _trans++; if(_ps[_k].score!=null){ _sum+=_ps[_k].score; _sc++; } } }
  var _avg=_sc? Math.round(_sum/_sc):0;
  document.getElementById('soundStats').innerHTML=[
    {val:fmtDur(listenTotalSec()),lbl:'播客总收听时长'},
    {val:Object.keys(_rt).length,lbl:'电台累计命中词'},
    {val:Object.keys(_rd).length,lbl:'今日命中词'},
    {val:_trans,lbl:'已精听集数'},
    {val:(_avg?_avg:'—'),lbl:'平均匹配度'}
  ].map(function(s){ return '<div class="layui-col-md2 layui-col-xs4"><div class="layui-card"><div class="layui-card-body stat-card"><div class="val">'+s.val+'</div><div class="lbl">'+s.lbl+'</div></div></div></div>'; }).join('');
  if(!window.echarts){ notReady('syllableChart','图表加载失败（请检查网络）。'); return; }
  // 近五天累计收听时长（分钟）——数据来自本机播客收听记录
  var ld=listenLastDays(5);
  var bc=mkChart('syllableChart');
  if(bc)bc.setOption({ tooltip:{trigger:'axis',formatter:function(ps){var p=ps[0];return p.name+'<br/>收听 '+fmtDur((p.value||0)*60);}}, grid:{left:50,right:20,top:20,bottom:40},
    xAxis:{type:'category',data:ld.map(function(x){return x.label;}),axisLabel:{fontSize:11}}, yAxis:{type:'value',name:'分钟',nameTextStyle:{fontSize:11}},
    series:[{ type:'bar', data:ld.map(function(x){return Math.round(x.sec/60*10)/10;}), itemStyle:{color:'#6366f1',borderRadius:[4,4,0,0]}, barMaxWidth:48 }] });
}

function renderErrorLab(){
  var d=extrasData();
  if(!d){ notReady('chinglishList','扩展数据暂不可用'); notReady('heatmapChart',''); return; }
  var cl=d.chinglish||[];
  var hm=d.heatmap||{cats:[],preps:[],data:[]};
  document.getElementById('errStats').innerHTML=[
    {val:cl.length,lbl:'中式英语纠正'},{val:hm.cats.length,lbl:'分类数'},{val:hm.preps.length,lbl:'高频介词'},{val:hm.total,lbl:'搭配数'}
  ].map(function(s){ return '<div class="layui-col-md3"><div class="layui-card"><div class="layui-card-body stat-card"><div class="val">'+s.val+'</div><div class="lbl">'+s.lbl+'</div></div></div></div>'; }).join('');
  document.getElementById('chinglishList').innerHTML=cl.map(function(r){
    return '<div class="err-card"><div class="err-row"><span class="err-wrong">✗ '+esc(r.wrong)+'</span><span class="err-arrow">→</span><span class="err-right">✓ '+esc(r.right)+'</span></div><div class="err-note">'+esc(r.note)+'</div>'+(r.zh&&r.zh!=='—'?'<div class="err-zh">中文：'+esc(r.zh)+'</div>':'')+'</div>';
  }).join('');
  if(!window.echarts){ notReady('heatmapChart','图表加载失败（请检查网络）。上方错误纠正仍可用。'); return; }
  var hc=mkChart('heatmapChart');
  if(hc){
    var maxV=hm.data.reduce(function(m,x){return Math.max(m,x[2]);},0);
    hc.setOption({ tooltip:{position:'top',formatter:function(p){return hm.cats[p.value[1]]+' · '+hm.preps[p.value[0]]+': '+p.value[2];}},
      grid:{left:110,right:40,top:20,bottom:60},
      xAxis:{type:'category',data:hm.preps,splitArea:{show:true},axisLabel:{fontSize:12,fontWeight:600}},
      yAxis:{type:'category',data:hm.cats,splitArea:{show:true},axisLabel:{fontSize:12}},
      visualMap:{min:0,max:maxV,calculable:true,orient:'horizontal',left:'center',bottom:8,inRange:{color:['#eef2ff','#c7d2fe','#818cf8','#6366f1','#4338ca']}},
      series:[{ name:'collocations', type:'heatmap', data:hm.data, label:{show:true,fontSize:10,formatter:function(p){return p.value[2]>=2?p.value[2]:'';}}, emphasis:{itemStyle:{shadowBlur:8,shadowColor:'rgba(0,0,0,0.4)'}} }] });
  }
}
/* ============ Frequency Rank page ============ */
var freqSorted=null, freqSearch='', freqPage=1, freqPerPage=100, freqRows=[], freqBound=false;
function freqData(){
  if(freqSorted) return freqSorted;
  var V=(window.VOCAB||[]).filter(function(x){ return x && !x.disabled; }).slice();
  V.sort(function(a,b){ return (b.freq||0)-(a.freq||0) || String(a.word).localeCompare(String(b.word)); });
  freqSorted=V; return V;
}
function renderFreqPage(){
  var arr=freqData();
  if(!arr.length){ notReady('freqStats','词库数据暂不可用'); return; }
  var covered=0,sum=0; for(var i=0;i<arr.length;i++){ if(arr[i].freq>0)covered++; sum+=arr[i].freq||0; }
  var distinct=new Set(arr.map(function(x){return x.freq;})).size;
  var top=arr[0]||{word:'—',freq:0};
  document.getElementById('freqStats').innerHTML=[
    {val:arr.length.toLocaleString(),lbl:'已排名单词'},
    {val:covered.toLocaleString(),lbl:'有真实词频'},
    {val:esc(top.word),lbl:'最高频 · '+top.freq.toLocaleString()},
    {val:distinct.toLocaleString(),lbl:'不同取值'},
    {val:(sum/1e6).toFixed(1)+'M',lbl:'语料总命中'}
  ].map(function(s){ return '<div class="layui-col-md2 layui-col-xs4"><div class="layui-card"><div class="layui-card-body stat-card"><div class="val">'+s.val+'</div><div class="lbl">'+s.lbl+'</div></div></div></div>'; }).join('');
  renderFreqTop(arr); renderFreqCurve(arr); renderFreqTable(arr);
  if(!freqBound){
    freqBound=true;
    var si=document.getElementById('freqSearchInput');
    if(si) si.addEventListener('input', function(){ freqOnInput(si.value); });
    var sb=document.getElementById('freqSemanticBtn');
    if(sb) sb.addEventListener('click', function(){ freqToggleSemantic(); });
    var pg=document.getElementById('freqPager');
    if(pg) pg.addEventListener('click', function(e){
      var b=e.target.closest && e.target.closest('button[data-go]');
      if(b){ freqGoPage(parseInt(b.dataset.go,10)); return; }
      var g=e.target.closest && e.target.closest('button[data-jump]');
      if(g){ var inp=document.getElementById('freqJumpInput'); if(inp) freqGoPage(parseInt(inp.value,10)); return; }
    });
    if(pg) pg.addEventListener('keydown', function(e){
      if(e.key==='Enter' && e.target && e.target.id==='freqJumpInput'){ e.preventDefault(); freqGoPage(parseInt(e.target.value,10)); }
    });
    var tb=document.getElementById('freqTableBody');
    if(tb) tb.addEventListener('click', function(e){
      var tr=e.target.closest && e.target.closest('tr[data-w]');
      if(!tr) return;
      var w=tr.dataset.w, rank=tr.dataset.rank;
      if(window.layer) openWordDetail(w,'词频排名 #'+rank,[w]); else if(window.speak) speak(w);
    });
  }
}
function renderFreqTop(arr){
  if(!window.echarts){ notReady('freqTopChart','图表加载失败（请检查网络）。'); return; }
  var top=arr.slice(0,30);
  var c=mkChart('freqTopChart'); if(!c) return;
  c.setOption({
    tooltip:{trigger:'axis',axisPointer:{type:'shadow'},formatter:function(ps){var p=ps[0];return p.name+': '+p.value.toLocaleString();}},
    grid:{left:110,right:70,top:10,bottom:20},
    xAxis:{type:'value',axisLabel:{fontSize:10,formatter:function(v){return v>=1000?(v/1000)+'k':v;}},splitLine:{lineStyle:{color:'#eef2f7'}}},
    yAxis:{type:'category',inverse:true,data:top.map(function(x){return x.word;}),axisLabel:{fontSize:11}},
    series:[{type:'bar',data:top.map(function(x){return x.freq;}),barMaxWidth:16,
      itemStyle:{borderRadius:[0,4,4,0],color:new echarts.graphic.LinearGradient(0,0,1,0,[{offset:0,color:'#818cf8'},{offset:1,color:'#4338ca'}])},
      label:{show:true,position:'right',fontSize:10,color:'#64748b',formatter:function(p){return p.value.toLocaleString();}}}]
  });
}
function renderFreqCurve(arr){
  if(!window.echarts){ notReady('freqCurveChart','图表加载失败（请检查网络）。'); return; }
  var nz=arr.filter(function(x){return x.freq>0;});
  var pts=[], step=Math.max(1,Math.floor(nz.length/300));
  for(var i=0;i<nz.length;i+=step){ pts.push([i+1, nz[i].freq, nz[i].word]); }
  var c=mkChart('freqCurveChart'); if(!c) return;
  c.setOption({
    tooltip:{trigger:'axis',formatter:function(ps){var p=ps[0];return '排名 '+p.value[0]+'<br/>'+p.value[2]+'<br/>词频 '+p.value[1].toLocaleString();}},
    grid:{left:66,right:30,top:30,bottom:52},
    xAxis:{type:'log',name:'排名（对数）',nameLocation:'middle',nameGap:32,min:1,axisLabel:{fontSize:10}},
    yAxis:{type:'log',name:'词频（对数）',nameTextStyle:{fontSize:10},min:1,axisLabel:{fontSize:10,formatter:function(v){return v>=1000?(v/1000)+'k':v;}}},
    series:[{type:'scatter',symbolSize:6,data:pts.map(function(p){return [p[0],Math.max(1,p[1]),p[2]];}),
      itemStyle:{color:'#6366f1',opacity:0.55}}]
  });
}
function renderFreqTable(arr){
  var thead=document.querySelector('#page-freq thead tr');
  if(thead && thead.children.length>4){ thead.removeChild(thead.lastChild); }
  var q=(freqSearch||'').trim().toLowerCase();
  var rows=[];
  for(var i=0;i<arr.length;i++){
    var x=arr[i], rank=i+1;
    if(q){ var w=(x.word||'').toLowerCase(), m=(x.meaning||'').toLowerCase(); if(w.indexOf(q)<0 && m.indexOf(q)<0) continue; }
    rows.push({rank:rank,w:x.word,f:x.freq||0,m:x.meaning||''});
  }
  freqRows=rows; freqPage=1;
  renderFreqSlice();
}
/* ============ Semantic search (browser embeddings over meanings) ============ */
var SEM={ on:false, vecReady:false, modelReady:false, extractor:null, vecs:null, dim:384, n:0, busy:false, deb:null };
function semStatus(msg,color){ var el=document.getElementById('freqSemanticStatus'); if(el){ el.textContent=msg||''; el.style.color=color||'#7a8699'; } }
function freqToggleSemantic(){
  SEM.on=!SEM.on;
  var sb=document.getElementById('freqSemanticBtn');
  if(sb){ sb.classList.toggle('layui-btn-primary',!SEM.on); sb.classList.toggle('layui-btn-normal',SEM.on); }
  var si=document.getElementById('freqSearchInput');
  if(si){ si.placeholder = SEM.on ? '中文释义 / 英文单词' : '搜索单词或释义…'; }
  if(SEM.on){ semStatus('准备中…'); freqEnsureVecs().then(function(){ if(si&&si.value.trim()) freqSemanticSearch(si.value.trim()); }).catch(function(e){ semStatus('智能搜索加载失败，请重试','#b91c1c'); }); }
  else { semStatus(''); freqPage=1; renderFreqTable(freqData()); }
}
function freqOnInput(val){
  freqSearch=val; freqPage=1;
  if(SEM.on){ clearTimeout(SEM.deb); var q=(val||'').trim(); if(!q){ renderFreqTable(freqData()); semStatus(''); return; } semStatus('思考中…'); SEM.deb=setTimeout(function(){ freqSemanticSearch(q); },350); return; }
  renderFreqTable(freqData());
}
function freqEnsureVecs(){
  if(SEM.vecReady) return Promise.resolve();
  if(window.VOCAB_VEC && window.VOCAB_VEC.data){ return semDecodeVecs(); }
  return new Promise(function(res,rej){
    var s=document.createElement('script'); s.src='js/vectors.js';
    s.onload=function(){ semDecodeVecs().then(res,rej); };
    s.onerror=function(){ rej(new Error('js/vectors.js 无法加载')); };
    document.head.appendChild(s);
  });
}
function semDecodeVecs(){
  return new Promise(function(res,rej){
    try{
      var meta=window.VOCAB_VEC; if(!meta||!meta.data) return rej(new Error('VOCAB_VEC 缺失'));
      var bin=atob(meta.data); var i8=new Int8Array(bin.length);
      for(var i=0;i<bin.length;i++) i8[i]=bin.charCodeAt(i);
      SEM.vecs=i8; SEM.dim=meta.dim||384; SEM.n=meta.n||0; SEM.vecReady=true;
      res();
    }catch(e){ rej(e); }
  });
}
function embedServer(text){
  // Request a normalized query vector from the embedding service, then rank locally.
  // The browser does not download any model; only the cosine ranking against the
  // precomputed word vectors stays here in js/vectors.js.
  var url=(location.protocol==='file:'? 'http://127.0.0.1:8081' : '')+'/embed';
  return fetch(url,{ method:'POST', headers:{'Content-Type':'application/json'},
                     body:JSON.stringify({ text:text }) })
    .then(function(r){ if(!r.ok) throw new Error('/embed '+r.status); return r.json(); })
    .then(function(d){ if(!d || !d.vector) throw new Error((d&&d.error)||'embed failed'); return d.vector; });
}
function freqSemanticSearch(q){
  if(!q){ return; }
  if(SEM.busy) return;
  var V=window.VOCAB||[];
  var qi=synIndexOf(String(q).trim().toLowerCase());

  // Fast offline path: query is an exact dictionary word → reuse its precomputed vector, no model.
  if(qi>=0){
    SEM.busy=true;
    freqEnsureVecs().then(function(){
      var dim=SEM.dim, i8=SEM.vecs, n=SEM.n||V.length, qb=qi*dim, scores=new Array(n);
      // 同义词优先：把人工同义簇(paraphrase.js)里的词往前推，避免 centrifuge/relapse 这种纯向量噪声排在前面
      var synSet={}, qc=paraClusters(V[qi].word);
      (function(){ for(var ci=0;ci<qc.length;ci++){ qc[ci].en.forEach(function(x){ String(x).split('↔').forEach(function(s){ var k=s.trim().toLowerCase(); if(k && k!==String(V[qi].word).toLowerCase()) synSet[k]=1; }); }); } })();
      var sameSub=(V[qi].subLabel||'');
      for(var i=0;i<n;i++){
        // 本单词永远置顶：给一个远高于任何加成（同时簇词最多 4000）的分数
        if(i===qi){ scores[i]=127*127 + 100000; continue; }
        var base=i*dim, dot=0; for(var d=0;d<dim;d++){ dot+=i8[qb+d]*i8[base+d]; }
        var bonus=0;
        // dot 量级是 127*127*sim（~16000 满值），12 分太不够 → 同义簇 +4000（≈0.25 sim）才推得动
        if(synSet[String(V[i].word||'').toLowerCase()]) bonus=4000;
        else if(sameSub && V[i].subLabel===sameSub) bonus=900;
        scores[i]=dot + bonus;
      }
      var idx=[]; for(var i=0;i<n;i++) idx.push(i);
      idx.sort(function(a,b){ return scores[b]-scores[a]; });
      var top=idx.filter(function(i){ return V[i] && !V[i].disabled; }).slice(0,600).map(function(i,rank){ var s=scores[i]/127/127; if(s>1) s=1; return { rank:rank+1, w:V[i].word, f:V[i].freq||0, m:V[i].meaning||'', sim:s }; });
      semStatus('智能搜索已就绪 ✓','#16a34a');
      renderFreqSemantic(q,top); SEM.busy=false;
    }).catch(function(e){ semStatus('智能搜索加载失败，请重试','#b91c1c'); SEM.busy=false; });
    return;
  }

  // Out-of-dictionary / free-text query → the embedding service provides the query vector; ranking stays here.
  SEM.busy=true;
  semStatus('智能搜索准备中…');
  freqEnsureVecs().then(function(){ return embedServer(String(q).trim()); }).then(function(qv){
    var dim=SEM.dim, i8=SEM.vecs, n=SEM.n||V.length;
    var scores=new Array(n);
    for(var i=0;i<n;i++){ var base=i*dim, dot=0; for(var d=0;d<dim;d++){ dot+=qv[d]*i8[base+d]; } scores[i]=dot; }
    var idx=[]; for(var i=0;i<n;i++) idx.push(i);
    idx.sort(function(a,b){ return scores[b]-scores[a]; });
    var top=idx.filter(function(i){ return V[i] && !V[i].disabled; }).slice(0,600).map(function(i,rank){ return { rank:rank+1, w:V[i].word, f:V[i].freq||0, m:V[i].meaning||'', sim:(scores[i]/127) }; });
    renderFreqSemantic(q,top); semStatus('智能搜索已就绪 ✓','#16a34a'); SEM.busy=false;
  }).catch(function(e){ console.error('freqSemanticSearch failed:', e); semStatus('搜索失败：'+(e&&e.message||e),'#b91c1c'); SEM.busy=false; });
}
function renderFreqSemantic(q,rows){
  freqRows=rows; freqPage=1;
  renderFreqSlice();
}
/* shared paginated renderer for the freq table (substring + semantic) */
function renderFreqSlice(){
  var hasSim = freqRows.length>0 && freqRows[0].sim!=null;
  var thead=document.querySelector('#page-freq thead tr');
  if(thead){
    if(hasSim && thead.children.length<5){ thead.insertAdjacentHTML('beforeend','<th style="width:80px">相似度</th>'); }
    else if(!hasSim && thead.children.length>4){ thead.removeChild(thead.lastChild); }
  }
  var total=freqRows.length, pages=Math.max(1,Math.ceil(total/freqPerPage));
  if(freqPage<1)freqPage=1; if(freqPage>pages)freqPage=pages;
  var start=(freqPage-1)*freqPerPage, slice=freqRows.slice(start,start+freqPerPage);
  var html=slice.map(function(r){
    var mm=(r.m||'').length>64?r.m.slice(0,64)+'…':(r.m||'');
    var simCell=hasSim?(function(){ var pct=Math.max(0,Math.round(r.sim*100)); return '<td style="width:80px"><span style="display:inline-block;min-width:52px;text-align:center;padding:1px 6px;border-radius:10px;font-size:11px;background:'+(pct>=50?'#e0e7ff':'#f1f5f9')+';color:'+(pct>=50?'#4338ca':'#94a3b8')+'">'+pct+'%</span></td>'; })():'';
    return '<tr data-w="'+esc(r.w)+'" data-rank="'+r.rank+'" style="cursor:pointer"><td style="color:#94a3b8">'+r.rank+'</td><td><b>'+esc(r.w)+'</b></td><td style="font-variant-numeric:tabular-nums;color:#4338ca">'+r.f.toLocaleString()+'</td><td style="color:#64748b;font-size:12px">'+esc(mm)+'</td>'+simCell+'</tr>';
  }).join('');
  document.getElementById('freqTableBody').innerHTML = html || '<tr><td colspan="5" style="padding:16px;color:#b91c1c">无匹配结果</td></tr>';
  var cnt=document.getElementById('freqTableCount');
  if(cnt) cnt.textContent = (hasSim?'语义匹配':'') + ' 第 '+freqPage+' / '+pages+' 页 · 共 '+total.toLocaleString()+' 条 · 本页 '+(slice.length)+' 条';
  renderFreqPager(pages);
}
function renderFreqPager(pages){
  var el=document.getElementById('freqPager'); if(!el) return;
  if(pages<=1){ el.innerHTML=''; return; }
  function btn(p,label,dis,act){ return '<button type="button" '+(dis?'disabled ':'')+'data-go="'+p+'"'+(act?' class="fp-active"':'')+'>'+label+'</button>'; }
  var h='';
  h+=btn(1,'«',freqPage===1,false);
  h+=btn(freqPage-1,'‹',freqPage===1,false);
  var win=2, lo=Math.max(1,freqPage-win), hi=Math.min(pages,freqPage+win);
  if(lo>1){ h+=btn(1,'1',false,freqPage===1); if(lo>2) h+='<span class="fp-ellipsis">…</span>'; }
  for(var p=lo;p<=hi;p++){ h+=btn(p,String(p),false,freqPage===p); }
  if(hi<pages){ if(hi<pages-1) h+='<span class="fp-ellipsis">…</span>'; h+=btn(pages,String(pages),false,freqPage===pages); }
  h+=btn(freqPage+1,'›',freqPage===pages,false);
  h+=btn(pages,'»',freqPage===pages,false);
  h+='<span class="fp-jump">跳至 <input type="number" id="freqJumpInput" min="1" max="'+pages+'" value="'+freqPage+'"> 页 <button type="button" data-jump="1">跳转</button></span>';
  el.innerHTML=h;
}
function freqGoPage(p){
  if(isNaN(p)) return;
  var pages=Math.max(1,Math.ceil(freqRows.length/freqPerPage));
  if(p<1)p=1; if(p>pages)p=pages;
  freqPage=p; renderFreqSlice();
  var body=document.querySelector('.layui-body'); if(body) body.scrollTop=0;
}
var _rzT; window.addEventListener('resize', function(){ clearTimeout(_rzT); _rzT=setTimeout(function(){ EC.forEach(function(c){ try{c.resize();}catch(e){} }); },200); });

/* ============ 词库管理 (admin CRUD) ============ */
var ADMIN={ q:'', state:'all', page:1, per:50, bound:false, token:'', total:0, rows:[] };
function adminTokenGet(){
  if(ADMIN.token) return ADMIN.token;
  try{ ADMIN.token=window.sessionStorage.getItem('vocabAdminToken')||''; }catch(e){ ADMIN.token=''; }
  return ADMIN.token;
}
function adminTokenSet(t){
  ADMIN.token=t||'';
  try{ if(ADMIN.token) window.sessionStorage.setItem('vocabAdminToken',ADMIN.token); else window.sessionStorage.removeItem('vocabAdminToken'); }catch(e){}
}
function adminPromptToken(cb){
  if(!window.layer){ var t0=prompt('请输入词库管理口令：', ADMIN.token||''); if(t0!==null) adminTokenSet(t0.trim()); if(cb) cb(); return; }
  layer.open({ type:1, title:'词库管理口令', area:['360px','auto'],'btn':['确定','取消'], shadeClose:false,
    content:'<div style="padding:16px"><input type="password" id="adminTokenInput" class="layui-input" autocomplete="off"></div>',
    success:function(){ var i=document.getElementById('adminTokenInput'); if(i){ i.focus(); } },
    yes:function(idx){ var v=document.getElementById('adminTokenInput'); adminTokenSet(v?v.value.trim():''); layer.close(idx); if(cb) cb(); } });
}
function adminApi(path, opts){
  opts=opts||{}; var h=opts.headers||{}; h['X-Admin-Token']=adminTokenGet();
  return fetch(path, { method:opts.method||'GET', headers:h, body:opts.body||null })
    .then(function(r){ return r.text().then(function(txt){ var d=null; try{ d=txt?JSON.parse(txt):null; }catch(e){ d={error:txt}; } return { status:r.status, ok:r.ok, data:d }; }); });
}
function renderAdminPage(){
  if(!ADMIN.bound){ adminBind(); ADMIN.bound=true; }
  if(!adminTokenGet()){ adminPromptToken(function(){ adminLoad(); }); return; }
  adminLoad();
}
function adminBind(){
  var sb=document.getElementById('adminSearchBtn');
  var si=document.getElementById('adminSearchInput');
  var st=document.getElementById('adminState');
  function doSearch(){ ADMIN.q=si?si.value.trim():''; ADMIN.state=st?st.value:'all'; ADMIN.page=1; adminLoad(); }
  if(sb) sb.addEventListener('click', doSearch);
  if(si) si.addEventListener('keydown', function(e){ if(e.key==='Enter') doSearch(); });
  if(st) st.addEventListener('change', doSearch);
  var ab=document.getElementById('adminAddBtn'); if(ab) ab.addEventListener('click', function(){ adminOpenForm(null); });
}
function adminLoad(){
  var body=document.getElementById('adminTableBody');
  if(body) body.innerHTML='<tr><td colspan="7" style="padding:16px;color:#7a8699">加载中…</td></tr>';
  var off=(ADMIN.page-1)*ADMIN.per;
  var url='/api/vocab/admin/list?state='+encodeURIComponent(ADMIN.state)+'&q='+encodeURIComponent(ADMIN.q)+'&offset='+off+'&limit='+ADMIN.per;
  adminApi(url).then(function(res){
    if(res.status===401){ adminTokenSet(''); adminPromptToken(function(){ adminLoad(); }); return; }
    if(res.status===403){ if(body) body.innerHTML='<tr><td colspan="7" style="padding:16px;color:#b91c1c">'+esc((res.data&&res.data.error)||'后台未启用')+'</td></tr>'; return; }
    if(!res.ok){ if(body) body.innerHTML='<tr><td colspan="7" style="padding:16px;color:#b91c1c">加载失败：'+esc((res.data&&res.data.error)||res.status)+'</td></tr>'; return; }
    var d=res.data||{}; ADMIN.rows=d.items||[]; ADMIN.total=d.total||0;
    adminRenderTable();
  }).catch(function(e){ if(body) body.innerHTML='<tr><td colspan="7" style="padding:16px;color:#b91c1c">网络错误：'+esc(e&&e.message||e)+'</td></tr>'; });
}
function adminRenderTable(){
  var body=document.getElementById('adminTableBody'); if(!body) return;
  if(!ADMIN.rows.length){ body.innerHTML='<tr><td colspan="7" style="padding:16px;color:#7a8699">无匹配词条</td></tr>'; }
  else {
    body.innerHTML=ADMIN.rows.map(function(r){
      var dis=(r.disabled===1||r.disabled===true);
      var cat=r.catLabel||r.cat||'—';
      var mm=(r.meaning||''); if(mm.length>48) mm=mm.slice(0,48)+'…';
      var st=dis?'<span style="color:#b91c1c">已停用</span>':'<span style="color:#16a34a">启用</span>';
      var op='<button class="layui-btn layui-btn-xs" data-edit="'+r.id+'">编辑</button> '
           + (dis ? '<button class="layui-btn layui-btn-xs layui-btn-normal" data-restore="'+r.id+'">恢复</button>'
                  : '<button class="layui-btn layui-btn-xs layui-btn-danger" data-disable="'+r.id+'">停用</button>');
      return '<tr'+(dis?' style="opacity:.6"':'')+'><td style="color:#94a3b8;font-variant-numeric:tabular-nums">'+r.id+'</td>'
           + '<td><b>'+esc(r.word)+'</b></td><td style="color:#64748b;font-size:12px">'+esc(r.phonetic||'')+'</td>'
           + '<td style="color:#475569;font-size:12px">'+esc(mm)+'</td><td style="font-size:12px;color:#64748b">'+esc(cat)+'</td>'
           + '<td style="font-size:12px">'+st+'</td><td>'+op+'</td></tr>';
    }).join('');
    body.querySelectorAll('[data-edit]').forEach(function(b){ b.onclick=function(){ adminOpenForm(adminById(+b.getAttribute('data-edit'))); }; });
    body.querySelectorAll('[data-disable]').forEach(function(b){ b.onclick=function(){ adminSetDisabled(+b.getAttribute('data-disable'), true); }; });
    body.querySelectorAll('[data-restore]').forEach(function(b){ b.onclick=function(){ adminSetDisabled(+b.getAttribute('data-restore'), false); }; });
  }
  var cnt=document.getElementById('adminCount');
  if(cnt){ var pages=Math.max(1,Math.ceil(ADMIN.total/ADMIN.per)); cnt.textContent='第 '+ADMIN.page+' / '+pages+' 页 · 共 '+ADMIN.total.toLocaleString()+' 条'; }
  adminRenderPager();
}
function adminById(id){ for(var i=0;i<ADMIN.rows.length;i++){ if(ADMIN.rows[i].id===id) return ADMIN.rows[i]; } return null; }
function adminRenderPager(){
  var el=document.getElementById('adminPager'); if(!el) return;
  var pages=Math.max(1,Math.ceil(ADMIN.total/ADMIN.per));
  if(pages<=1){ el.innerHTML=''; return; }
  function btn(p,label,dis,act){ return '<button type="button" '+(dis?'disabled ':'')+'data-ago="'+p+'"'+(act?' class="fp-active"':'')+'>'+label+'</button>'; }
  var h=btn(1,'«',ADMIN.page===1,false)+btn(ADMIN.page-1,'‹',ADMIN.page===1,false);
  var lo=Math.max(1,ADMIN.page-2), hi=Math.min(pages,ADMIN.page+2);
  if(lo>1){ h+=btn(1,'1',false,ADMIN.page===1); if(lo>2) h+='<span class="fp-ellipsis">…</span>'; }
  for(var p=lo;p<=hi;p++){ h+=btn(p,String(p),false,ADMIN.page===p); }
  if(hi<pages){ if(hi<pages-1) h+='<span class="fp-ellipsis">…</span>'; h+=btn(pages,String(pages),false,ADMIN.page===pages); }
  h+=btn(ADMIN.page+1,'›',ADMIN.page===pages,false)+btn(pages,'»',ADMIN.page===pages,false);
  el.innerHTML=h;
  el.querySelectorAll('[data-ago]').forEach(function(b){ b.onclick=function(){ var p=+b.getAttribute('data-ago'); if(p<1)p=1; if(p>pages)p=pages; ADMIN.page=p; adminLoad(); }; });
}
function adminOpenForm(row){
  if(!window.layer){ return; }
  var isNew=!row;
  var r=row||{ word:'', phonetic:'', meaning:'', sentence:'' };
  var html='<div style="padding:18px 22px">'
    +'<div class="layui-form-item"><label style="display:block;font-size:13px;color:#475569;margin:0 0 4px">单词 *</label><input id="af_word" class="layui-input" value="'+esc(r.word||'')+'" maxlength="21" placeholder="英文单词"></div>'
    +'<div class="layui-form-item"><label style="display:block;font-size:13px;color:#475569;margin:0 0 4px">音标</label><input id="af_phonetic" class="layui-input" value="'+esc(r.phonetic||'')+'" maxlength="46" placeholder="如 /ˈsentrɪfjuːdʒ/"></div>'
    +'<div class="layui-form-item"><label style="display:block;font-size:13px;color:#475569;margin:0 0 4px">中文释义</label><textarea id="af_meaning" class="layui-textarea" maxlength="512" placeholder="释义">'+esc(r.meaning||'')+'</textarea></div>'
    +'<div class="layui-form-item"><label style="display:block;font-size:13px;color:#475569;margin:0 0 4px">例句</label><textarea id="af_sentence" class="layui-textarea" maxlength="512" placeholder="例句">'+esc(r.sentence||'')+'</textarea></div>'
    +'</div>';
  layer.open({ type:1, title:(isNew?'新增单词':'编辑：'+(r.word||'')), area:['560px','auto'],'btn':['保存','取消'], shadeClose:false,
    content:html,
    success:function(){ var f=document.getElementById('af_word'); if(f) f.focus(); },
    yes:function(idx){
      var g=function(id){ var el=document.getElementById(id); return el?el.value:''; };
      var form={ word:g('af_word').trim(), phonetic:g('af_phonetic').trim(), meaning:g('af_meaning').trim(), sentence:g('af_sentence').trim() };
      if(!form.word){ layer.msg('单词不能为空',{icon:2}); return; }
      adminSave(isNew?null:r.id, form, r.word, function(){ layer.close(idx); });
    }
  });
}
function adminSave(id, form, oldWord, done){
  var method = id==null ? 'POST' : 'PUT';
  var path = id==null ? '/api/vocab/admin' : '/api/vocab/admin/'+id;
  adminApi(path, { method:method, headers:{'Content-Type':'application/json'}, body:JSON.stringify(form) }).then(function(res){
    if(res.status===401){ adminTokenSet(''); adminPromptToken(function(){ adminSave(id,form,oldWord,done); }); return; }
    if(!res.ok){ layer.msg((res.data&&res.data.error)||'保存失败', {icon:2}); return; }
    var saved=res.data||{};
    adminSyncLocal(oldWord, saved);
    layer.msg('已保存', {icon:1});
    if(done) done();
    adminLoad();
  }).catch(function(e){ layer.msg('网络错误：'+(e&&e.message||e), {icon:2}); });
}
function adminSetDisabled(id, dis){
  adminApi('/api/vocab/admin/'+id+'/disabled?disabled='+(dis?'true':'false'), { method:'POST' }).then(function(res){
    if(res.status===401){ adminTokenSet(''); adminPromptToken(function(){ adminSetDisabled(id,dis); }); return; }
    if(!res.ok){ layer.msg((res.data&&res.data.error)||'操作失败', {icon:2}); return; }
    var saved=res.data||{};
    adminSyncLocal(saved.word, saved);
    layer.msg(dis?'已停用（可在「仅停用」中恢复）':'已恢复', {icon:1});
    adminLoad();
  }).catch(function(e){ layer.msg('网络错误：'+(e&&e.message||e), {icon:2}); });
}
// 把一次写操作反映到内存里的 window.VOCAB，并失效依赖它的派生缓存，使各学习页无需整页刷新即可体现增/改/停用。
// vectors.js 的下标对齐依赖 /all 全量按 id 升序返回；停用只改 disabled 标记（不删行），新增追加到数组末尾，
// 因此既有词的下标不变，仅新词暂时不参与向量检索（重跑 gen_vectors.js 后补齐）。
function adminSyncLocal(oldWord, saved){
  var V=window.VOCAB; if(!Array.isArray(V)) return;
  var lw=String((oldWord||saved.word||'')).toLowerCase();
  var at=-1; for(var i=0;i<V.length;i++){ if(V[i]&&String(V[i].word).toLowerCase()===lw){ at=i; break; } }
  function pack(){ return { word:saved.word, freq:saved.freq||0, phonetic:saved.phonetic||'', meaning:saved.meaning||'', sentence:saved.sentence||'', memo:saved.memo||'', cat:saved.cat||'', catLabel:saved.catLabel||'', sub:saved.sub||'', subLabel:saved.subLabel||'', c:saved.c||'', disabled:(saved.disabled===1||saved.disabled===true)?1:0 }; }
  if(at>=0){ V[at]=pack(); }
  else if(saved.id){ V.push(pack()); }
  freqSorted=null; freqPage=1;
  if(typeof PZ!=='undefined'&&PZ&&PZ.pool){ PZ.pool.length=0; }
  if(typeof FC!=='undefined'&&FC&&FC.deck){ FC.deck.length=0; }
}

/* ============ Layui init (nav, escape close) ============ */
if(window.layui && layui.element){ layui.element.render('nav'); }
document.addEventListener('keydown', function(e){ if(e.key==='Escape'){ if(window.layer) layer.closeAll('page'); } });

/* ============ Deep-link support ============ */
var initialHash=location.hash.replace('#','');
if(['roots','traps','wordweb','soundlab','errorlab','practice','review','freq','admin'].indexOf(initialHash)!==-1){
  switchPage(initialHash);
}
})();
