/* IELTS 同义替换簇 (人工整理，非抓取，不依赖向量) — window.IELTS_PARA
   用法：dashboard 查词弹窗中优先展示命中簇；js/paraphrase.js 由维护者手工编辑。
   结构：clusters = [{ pos, zh, tag[], en[] }]
     pos  : v(动词) n(名词) a(形容词) ad(副词) phr(短语/功能词) form(词形转换)
     zh   : 该簇共同的中文含义
     tag  : 常见考查场景 (写作/阅读/听力/口语)
     en   : 可互相替换的英文词或短语
   说明：这是「改写/paraphrase」近义集合，鼓励按语境替换，不等于任意场景可互换。 */
window.IELTS_PARA = {
  version: "2026-12-11",
  clusters: [
    // ===== 动词 =====
    { pos:'v', zh:'增加，上升', tag:['写作','阅读'], en:['increase','rise','grow','climb','surge','soar','escalate','mount','accelerate','rocket','jump','expand'] },
    { pos:'v', zh:'减少，下降', tag:['写作','阅读'], en:['decrease','decline','fall','drop','reduce','diminish','shrink','dip','plunge','plummet','subside','curtail'] },
    { pos:'v', zh:'导致，引起', tag:['写作','阅读','听力'], en:['cause','lead to','result in','bring about','give rise to','trigger','generate','produce','engender','conduce to'] },
    { pos:'v', zh:'解决，应对', tag:['写作'], en:['solve','resolve','tackle','address','deal with','cope with','handle','remedy','rectify'] },
    { pos:'v', zh:'表明，显示', tag:['写作','阅读'], en:['show','indicate','demonstrate','illustrate','reveal','display','exhibit','signify','evince'] },
    { pos:'v', zh:'认为，主张', tag:['写作'], en:['think','believe','argue','contend','maintain','assert','hold','reckon','submit','claim'] },
    { pos:'v', zh:'说，陈述', tag:['阅读','听力'], en:['say','state','claim','assert','remark','declare','mention','note','point out','put forward'] },
    { pos:'v', zh:'获取，得到', tag:['写作','口语'], en:['get','obtain','acquire','gain','secure','procure','attain'] },
    { pos:'v', zh:'买', tag:['听力','口语'], en:['buy','purchase','acquire','obtain','get','invest in','stock up on'] },
    { pos:'v', zh:'使用', tag:['写作'], en:['use','utilize','employ','make use of','wield','apply','exploit'] },
    { pos:'v', zh:'帮助', tag:['写作','口语'], en:['help','assist','aid','support','benefit','facilitate','lend a hand'] },
    { pos:'v', zh:'阻止，抑制', tag:['阅读','写作'], en:['prevent','stop','hinder','impede','inhibit','obstruct','hamper','curb','restrain','thwart','bar'] },
    { pos:'v', zh:'改善，提高', tag:['写作'], en:['improve','enhance','boost','elevate','upgrade','ameliorate','better','augment','refine'] },
    { pos:'v', zh:'损害，破坏', tag:['阅读','写作'], en:['damage','harm','hurt','impair','undermine','ruin','spoil','wreck','devastate','erode'] },
    { pos:'v', zh:'建立，创立', tag:['写作'], en:['establish','set up','found','create','institute','originate','constitute'] },
    { pos:'v', zh:'改变', tag:['写作','阅读'], en:['change','alter','modify','transform','convert','vary','adjust','revise','shift'] },
    { pos:'v', zh:'决定', tag:['写作','口语'], en:['decide','determine','resolve','opt','make up one’s mind','settle on'] },
    { pos:'v', zh:'影响', tag:['写作','阅读'], en:['affect','influence','impact','alter','bear on','sway','modify'] },
    { pos:'v', zh:'包含', tag:['阅读'], en:['include','contain','comprise','encompass','embrace','involve','consist of'] },
    { pos:'v', zh:'产生（能量/废物）', tag:['阅读','写作'], en:['produce','generate','emit','yield','create','give off','release'] },
    { pos:'v', zh:'依赖，依靠', tag:['写作','口语'], en:['depend on','rely on','count on','be contingent on','lean on','hinge on'] },
    { pos:'v', zh:'强调，突出', tag:['写作'], en:['emphasize','stress','highlight','underscore','accentuate','foreground','point up'] },
    { pos:'v', zh:'建议，提议', tag:['写作','听力'], en:['suggest','recommend','advise','propose','put forward','advocate','urge'] },
    { pos:'v', zh:'需要', tag:['写作'], en:['need','require','necessitate','demand','call for','be in need of'] },
    { pos:'v', zh:'提供', tag:['写作','听力'], en:['provide','offer','supply','furnish','give','deliver','make available'] },
    { pos:'v', zh:'花费（时间/金钱）', tag:['口语','听力'], en:['spend','devote','allocate','use','pour','sink (money) into'] },
    { pos:'v', zh:'造成压力/负担', tag:['阅读'], en:['burden','load','strain','saddle','oppress','weigh on'] },
    { pos:'v', zh:'获得（工作/机会）', tag:['听力'], en:['get','land','secure','obtain','win','snag'] },

    // ===== 名词 =====
    { pos:'n', zh:'问题，难题', tag:['写作','阅读'], en:['problem','issue','challenge','difficulty','dilemma','obstacle','hurdle','trouble','setback'] },
    { pos:'n', zh:'好处，优点', tag:['写作'], en:['advantage','benefit','merit','gain','boon','plus','perk','positive aspect'] },
    { pos:'n', zh:'缺点，坏处', tag:['写作'], en:['disadvantage','drawback','downside','shortcoming','flaw','demerit','handicap','con'] },
    { pos:'n', zh:'方法，途径', tag:['写作'], en:['method','way','approach','means','technique','strategy','tactic','avenue','mode'] },
    { pos:'n', zh:'原因', tag:['阅读','写作'], en:['cause','reason','factor','source','origin','driver','rationale'] },
    { pos:'n', zh:'结果，影响', tag:['写作','阅读'], en:['result','effect','outcome','consequence','impact','upshot','repercussion','ramification','implication','aftermath'] },
    { pos:'n', zh:'人们', tag:['写作','口语'], en:['people','individuals','the public','citizens','the populace','folks','human beings','society'] },
    { pos:'n', zh:'孩子，年轻人', tag:['听力','口语'], en:['children','kids','young people','the young','youth','juveniles','minors','under-18s'] },
    { pos:'n', zh:'学生', tag:['写作','口语'], en:['students','pupils','learners','undergraduates','scholars','schoolchildren','the student body'] },
    { pos:'n', zh:'政府', tag:['写作'], en:['government','the authorities','the state','administration','regulators','the administration'] },
    { pos:'n', zh:'公司，企业', tag:['阅读','写作'], en:['company','firm','business','enterprise','corporation','organisation','outfit','concern'] },
    { pos:'n', zh:'钱，资金', tag:['听力','口语'], en:['money','funds','cash','capital','finances','resources','currency'] },
    { pos:'n', zh:'工作，职业', tag:['口语','写作'], en:['job','work','career','occupation','profession','employment','line of work','post'] },
    { pos:'n', zh:'教育', tag:['写作'], en:['education','schooling','learning','instruction','training','upbringing','tuition'] },
    { pos:'n', zh:'环境', tag:['写作','阅读'], en:['environment','surroundings','ecology','habitat','natural world','ecosystem'] },
    { pos:'n', zh:'犯罪', tag:['阅读'], en:['crime','offence','criminal activity','felony','law-breaking','delinquency'] },
    { pos:'n', zh:'健康', tag:['写作'], en:['health','wellness','well-being','fitness','physical condition'] },
    { pos:'n', zh:'压力', tag:['阅读','口语'], en:['stress','pressure','strain','tension','burden','demand'] },
    { pos:'n', zh:'趋势', tag:['写作','阅读'], en:['trend','tendency','direction','movement','pattern','inclination'] },
    { pos:'n', zh:'比例，份额', tag:['小作文'], en:['proportion','percentage','share','ratio','slice','fraction'] },
    { pos:'n', zh:'数量', tag:['小作文'], en:['amount','quantity','number','volume','figure','total'] },
    { pos:'n', zh:'成本，费用', tag:['阅读'], en:['cost','expense','expenditure','outlay','charge','fee','price'] },
    { pos:'n', zh:'发展，进步', tag:['写作'], en:['development','progress','growth','advancement','improvement','evolution'] },
    { pos:'n', zh:'观点，看法', tag:['写作'], en:['view','opinion','perspective','standpoint','notion','belief','attitude','outlook'] },

    // ===== 形容词 =====
    { pos:'a', zh:'重要的', tag:['写作'], en:['important','significant','crucial','vital','essential','critical','key','paramount','indispensable','major'] },
    { pos:'a', zh:'很多的，大量的', tag:['写作'], en:['many','much','numerous','a large number of','a great deal of','abundant','plentiful','countless','myriad','substantial'] },
    { pos:'a', zh:'大的，巨大的', tag:['写作'], en:['big','large','huge','enormous','vast','substantial','considerable','immense','tremendous','significant'] },
    { pos:'a', zh:'小的，少的', tag:['写作'], en:['small','little','minor','slight','marginal','negligible','insignificant','minimal'] },
    { pos:'a', zh:'好的，有利的', tag:['写作'], en:['good','positive','favourable','beneficial','advantageous','constructive','desirable'] },
    { pos:'a', zh:'极好的，很棒的', tag:['口语','写作'], en:['fantastic','great','excellent','wonderful','amazing','awesome','superb','outstanding','marvellous','remarkable','exceptional','splendid','terrific','impressive','top-notch','first-rate'] },
    { pos:'a', zh:'坏的，不利的', tag:['写作'], en:['bad','negative','harmful','detrimental','adverse','unfavourable','damaging','deleterious'] },
    { pos:'a', zh:'糟糕的，很差的', tag:['口语','写作'], en:['terrible','awful','dreadful','appalling','atrocious','horrible','horrendous','poor','abysmal','disastrous','lousy','deplorable'] },
    { pos:'a', zh:'新的，新型的', tag:['写作'], en:['new','novel','recent','latest','modern','contemporary','fresh','up-to-date'] },
    { pos:'a', zh:'困难的', tag:['口语','写作'], en:['difficult','hard','challenging','tough','demanding','arduous','testing'] },
    { pos:'a', zh:'容易的', tag:['写作'], en:['easy','simple','straightforward','effortless','uncomplicated','accessible'] },
    { pos:'a', zh:'明显的', tag:['写作','小作文'], en:['obvious','clear','evident','apparent','noticeable','striking','manifest','conspicuous'] },
    { pos:'a', zh:'可能的', tag:['写作'], en:['possible','likely','feasible','potential','workable','achievable'] },
    { pos:'a', zh:'必要的', tag:['写作'], en:['necessary','essential','required','indispensable','vital','mandatory','requisite'] },
    { pos:'a', zh:'流行的，普遍的', tag:['阅读','写作'], en:['popular','common','widespread','prevalent','pervasive','mainstream','rife'] },
    { pos:'a', zh:'不同的', tag:['写作'], en:['different','distinct','various','diverse','differing','contrasting','disparate'] },
    { pos:'a', zh:'相似的', tag:['写作'], en:['similar','alike','comparable','akin','resembling','homogeneous'] },
    { pos:'a', zh:'危险的', tag:['阅读'], en:['dangerous','risky','hazardous','perilous','unsafe','threatening'] },
    { pos:'a', zh:'有效的', tag:['写作'], en:['effective','efficient','successful','potent','productive','functional'] },
    { pos:'a', zh:'昂贵的', tag:['口语','听力'], en:['expensive','costly','dear','pricey','high-priced','steep'] },
    { pos:'a', zh:'丰富的（资源）', tag:['写作'], en:['rich','abundant','plentiful','copious','ample','bountiful','well-endowed'] },
    { pos:'a', zh:'负责（的）', tag:['写作'], en:['responsible','accountable','liable','duty-bound','answerable'] },

    // ===== 副词 =====
    { pos:'ad', zh:'显著地', tag:['小作文'], en:['significantly','considerably','substantially','markedly','dramatically','noticeably','appreciably'] },
    { pos:'ad', zh:'略微，稍稍', tag:['小作文'], en:['slightly','somewhat','marginally','a bit','a little','modestly','negligibly'] },
    { pos:'ad', zh:'迅速地', tag:['写作'], en:['quickly','rapidly','swiftly','promptly','speedily','at a fast pace'] },
    { pos:'ad', zh:'稳定地', tag:['小作文'], en:['steadily','consistently','evenly','uniformly','regularly','predictably'] },
    { pos:'ad', zh:'大约', tag:['听力'], en:['about','around','approximately','roughly','nearly','circa','in the region of'] },
    { pos:'ad', zh:'实际上', tag:['写作'], en:['actually','in fact','as a matter of fact','indeed','in reality'] },
    { pos:'ad', zh:'例如', tag:['写作'], en:['for example','for instance','such as','e.g.','to illustrate','namely'] },
    { pos:'ad', zh:'因此', tag:['写作'], en:['therefore','thus','hence','as a result','consequently','accordingly','so'] },
    { pos:'ad', zh:'然而', tag:['写作'], en:['however','nevertheless','nonetheless','yet','but','whereas','on the other hand'] },
    { pos:'ad', zh:'此外', tag:['写作'], en:['moreover','furthermore','in addition','besides','what’s more','also'] },

    // ===== 功能短语 / 改写 =====
    { pos:'phr', zh:'因为，由于', tag:['写作'], en:['because of','due to','owing to','thanks to','on account of','as a result of','by virtue of'] },
    { pos:'phr', zh:'为了', tag:['写作'], en:['in order to','so as to','so that','to','with the aim of','with a view to'] },
    { pos:'phr', zh:'尽管', tag:['写作'], en:['although','though','despite','in spite of','even though','while','much as'] },
    { pos:'phr', zh:'越来越', tag:['写作'], en:['increasingly','more and more','a growing number of','ever more','progressively'] },
    { pos:'phr', zh:'对……有影响', tag:['写作'], en:['have an effect on','influence','impact on','play a role in','contribute to','bear on'] },
    { pos:'phr', zh:'占（比例）', tag:['小作文'], en:['account for','make up','constitute','represent','comprise','amount to'] },
    { pos:'phr', zh:'达到（数量/程度）', tag:['小作文'], en:['reach','amount to','total','come to','stand at','peak at'] },
    { pos:'phr', zh:'取决于', tag:['写作'], en:['depend on','be determined by','be contingent on','hinge on','vary with','rest on'] },
    { pos:'phr', zh:'专注于', tag:['写作','口语'], en:['focus on','concentrate on','pay attention to','devote oneself to','prioritise','zero in on'] },
    { pos:'phr', zh:'参与', tag:['口语','写作'], en:['take part in','participate in','be involved in','engage in','join in','partake in'] },

    // ===== 词形转换（阅读/听力定位答案常考） =====
    { pos:'form', zh:'发展（动↔名）', tag:['阅读'], en:['develop ↔ development','grow ↔ growth','improve ↔ improvement','expand ↔ expansion'] },
    { pos:'form', zh:'采用（动↔名）', tag:['阅读'], en:['adopt ↔ adoption','adapt ↔ adaptation','apply ↔ application','access ↔ accessible'] },
    { pos:'form', zh:'环境（名↔形）', tag:['写作'], en:['environment ↔ environmental','economy ↔ economic','technology ↔ technological','politics ↔ political'] },
    { pos:'form', zh:'成功（形/动/名）', tag:['写作'], en:['succeed ↔ successful ↔ success','fail ↔ failure','achieve ↔ achievement'] }
  ]
};
