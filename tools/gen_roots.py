#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""词根/词缀统计 → static/js/roots.js（dashboard.html「Word Roots」页数据源）

判定依据：英语词形 + 内置拉丁/希腊词根表 + 英语词典（dwyl/english-words）。
只认三种「站得住脚」的构词，避免 stadium=sta 这类误命中：

  bare      词根本体         form / sign / port
  derived   词根+派生后缀链   formation = form+ation，portable = port+able
  compound  词根+已知构词成分 biography = bio+graphy，telescope = tele+scope

刻意排除：mansion、mandate、stamina、stationary 这类「词根字母序列 + 无关字母串」
（词源上 mansion ← mansio 「停留」与 man「手」无关）。

用法:
    python3 tools/gen_roots.py --report
    python3 tools/gen_roots.py --write
"""
import argparse
import json
import os
import sys
from collections import defaultdict

sys.stdout.reconfigure(encoding="utf-8")

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DATA = os.path.join(ROOT, "src/main/resources/static/js/data.js")
OUT = os.path.join(ROOT, "src/main/resources/static/js/roots.js")
DICT_CACHE = "/tmp/en_words.txt"
DICT_URL = "https://gh-proxy.com/https://raw.githubusercontent.com/dwyl/english-words/master/words.txt"

# (form, gloss_zh, type, source)
LEXICON = [
    # ---------------- 前缀 ----------------
    ("anti", "反对；抵抗", "prefix", "GK"), ("auto", "自己；自动", "prefix", "GK"),
    ("circum", "环绕；周围", "prefix", "L"), ("contra", "反对；相反", "prefix", "L"),
    ("counter", "反对；对抗", "prefix", "L"), ("extra", "以外；超出", "prefix", "L"),
    ("hyper", "过度；超", "prefix", "GK"), ("inter", "之间；相互", "prefix", "L"),
    ("intra", "内部", "prefix", "L"), ("meta", "超越；变化", "prefix", "GK"),
    ("micro", "微小", "prefix", "GK"), ("mono", "单一", "prefix", "GK"),
    ("multi", "多", "prefix", "L"), ("over", "过度；在上", "prefix", "OE"),
    ("poly", "多", "prefix", "GK"), ("post", "之后", "prefix", "L"),
    ("pre", "之前；预先", "prefix", "L"), ("pro", "向前；支持", "prefix", "L"),
    ("proto", "最初；原型", "prefix", "GK"), ("pseudo", "假的", "prefix", "GK"),
    ("re", "再；回", "prefix", "L"), ("semi", "一半", "prefix", "L"),
    ("sub", "在下；次于", "prefix", "L"), ("super", "在上；超", "prefix", "L"),
    ("sur", "在上；超过", "prefix", "L"), ("tele", "远", "prefix", "GK"),
    ("trans", "横越；转变", "prefix", "L"), ("ultra", "极端；超", "prefix", "L"),
    ("under", "在下；不足", "prefix", "OE"), ("uni", "单一", "prefix", "L"),
    ("bi", "二；双", "prefix", "L"), ("tri", "三", "prefix", "L"),
    ("dis", "否定；分离", "prefix", "L"), ("mis", "错误；坏", "prefix", "OE"),
    ("non", "非", "prefix", "L"), ("de", "向下；去除", "prefix", "L"),
    ("ex", "向外；出", "prefix", "L"), ("epi", "在上；附加", "prefix", "GK"),
    ("para", "旁边；辅助", "prefix", "GK"), ("peri", "周围", "prefix", "GK"),
    ("syn", "共同；一起", "prefix", "GK"), ("sym", "共同；一起", "prefix", "GK"),
    ("dia", "穿过；横跨", "prefix", "GK"), ("ana", "向上；再", "prefix", "GK"),
    ("cata", "向下；完全", "prefix", "GK"),
    # ---------------- 后缀 ----------------
    ("tion", "名词后缀：行为/状态", "suffix", "L"), ("sion", "名词后缀：行为/状态", "suffix", "L"),
    ("ment", "名词后缀：结果/手段", "suffix", "L"), ("ness", "名词后缀：性质/状态", "suffix", "OE"),
    ("ity", "名词后缀：性质", "suffix", "L"), ("ance", "名词后缀：状态/行为", "suffix", "L"),
    ("ence", "名词后缀：状态/行为", "suffix", "L"), ("ism", "名词后缀：主义/学说", "suffix", "GK"),
    ("ist", "名词后缀：从事者", "suffix", "GK"), ("ship", "名词后缀：身份/状态", "suffix", "OE"),
    ("hood", "名词后缀：身份/时期", "suffix", "OE"), ("dom", "名词后缀：领域/状态", "suffix", "OE"),
    ("able", "形容词后缀：能…的", "suffix", "L"), ("ible", "形容词后缀：能…的", "suffix", "L"),
    ("ous", "形容词后缀：充满…的", "suffix", "L"), ("ious", "形容词后缀：充满…的", "suffix", "L"),
    ("ive", "形容词后缀：有…性质的", "suffix", "L"), ("ful", "形容词后缀：充满…的", "suffix", "OE"),
    ("less", "形容词后缀：无…的", "suffix", "OE"), ("ish", "形容词后缀：有…倾向的", "suffix", "OE"),
    ("ary", "形容词/名词后缀", "suffix", "L"), ("ory", "形容词/名词后缀", "suffix", "L"),
    ("ical", "形容词后缀：…的", "suffix", "GK"), ("ify", "动词后缀：使…化", "suffix", "L"),
    ("ize", "动词后缀：使…化", "suffix", "GK"), ("ise", "动词后缀：使…化", "suffix", "GK"),
    ("age", "名词后缀：行为/集合", "suffix", "L"), ("ure", "名词后缀：行为/结果", "suffix", "L"),
    ("tude", "名词后缀：性质", "suffix", "L"),
    # ---------------- 词根 ----------------
    ("aqua", "水", "root", "L"), ("aud", "听", "root", "L"), ("bene", "好；善", "root", "L"),
    ("bio", "生命", "root", "GK"), ("capit", "头；首要", "root", "L"), ("ced", "走；让", "root", "L"),
    ("chron", "时间", "root", "GK"), ("civ", "公民；城市", "root", "L"), ("cogn", "知道", "root", "L"),
    ("corp", "身体", "root", "L"), ("cred", "相信", "root", "L"), ("dic", "说", "root", "L"),
    ("duc", "引导", "root", "L"), ("fact", "做；制造", "root", "L"), ("fer", "带来；承载", "root", "L"),
    ("fid", "信任", "root", "L"), ("form", "形状", "root", "L"), ("fort", "强；力量", "root", "L"),
    ("gen", "产生；种族", "root", "L"), ("geo", "地；土", "root", "GK"), ("grad", "步；走", "root", "L"),
    ("graph", "写；画", "root", "GK"), ("gress", "走；行", "root", "L"), ("ject", "投；扔", "root", "L"),
    ("jud", "判断", "root", "L"), ("jur", "法律；发誓", "root", "L"), ("labor", "劳动", "root", "L"),
    ("loc", "地方", "root", "L"), ("log", "言语；学问", "root", "GK"), ("lum", "光", "root", "L"),
    ("man", "手", "root", "L"), ("mar", "海", "root", "L"), ("mem", "记忆", "root", "L"),
    ("mit", "送；放", "root", "L"), ("miss", "送；放", "root", "L"), ("mort", "死", "root", "L"),
    ("mot", "动", "root", "L"), ("mut", "改变", "root", "L"), ("nom", "名字；法则", "root", "GK"),
    ("norm", "标准", "root", "L"), ("nov", "新", "root", "L"), ("oper", "工作", "root", "L"),
    ("path", "感觉；疾病", "root", "GK"), ("ped", "脚", "root", "L"), ("phil", "爱", "root", "GK"),
    ("photo", "光", "root", "GK"), ("plic", "折叠", "root", "L"), ("port", "搬运；港口", "root", "L"),
    ("prim", "第一", "root", "L"), ("psych", "心灵；心智", "root", "GK"), ("rupt", "破裂", "root", "L"),
    ("sci", "知道", "root", "L"), ("scrib", "写", "root", "L"), ("script", "写", "root", "L"),
    ("sect", "切割", "root", "L"), ("sens", "感觉", "root", "L"), ("sent", "感觉", "root", "L"),
    ("sequ", "跟随", "root", "L"), ("serv", "服务；保存", "root", "L"), ("sign", "标记", "root", "L"),
    ("simil", "相似", "root", "L"), ("soci", "社会；同伴", "root", "L"), ("sol", "太阳；单独", "root", "L"),
    ("spect", "看", "root", "L"), ("spir", "呼吸；精神", "root", "L"), ("sta", "站立", "root", "L"),
    ("struct", "建造", "root", "L"), ("tact", "接触", "root", "L"), ("tempor", "时间", "root", "L"),
    ("ten", "持有；握", "root", "L"), ("terr", "土地", "root", "L"), ("therm", "热", "root", "GK"),
    ("tract", "拉；拖", "root", "L"), ("vac", "空", "root", "L"), ("ven", "来", "root", "L"),
    ("ver", "真实", "root", "L"), ("vers", "转", "root", "L"), ("vert", "转", "root", "L"),
    ("vid", "看", "root", "L"), ("vis", "看", "root", "L"), ("viv", "活", "root", "L"),
    ("voc", "声音；叫", "root", "L"), ("volv", "卷；转", "root", "L"), ("morph", "形状", "root", "GK"),
    ("anthrop", "人类", "root", "GK"), ("astro", "星辰", "root", "GK"), ("hydro", "水", "root", "GK"),
    ("bibl", "书", "root", "GK"), ("crac", "统治；权力", "root", "GK"), ("demo", "人民", "root", "GK"),
    ("derm", "皮肤", "root", "GK"), ("gyn", "女性", "root", "GK"), ("kilo", "千", "root", "GK"),
    ("macro", "大；长", "root", "GK"), ("mega", "大", "root", "GK"), ("meter", "测量", "root", "GK"),
    ("naut", "船；航行", "root", "GK"), ("neur", "神经", "root", "GK"), ("onym", "名字", "root", "GK"),
    ("ortho", "正；直", "root", "GK"), ("pod", "足；脚", "root", "GK"), ("techn", "技艺", "root", "GK"),
    ("theo", "神", "root", "GK"), ("zoo", "动物", "root", "GK"),
]

# 词形变体 → 归到主词根
ALIASES = {"hydr": "hydro", "therm": "thermo", "zo": "zoo"}

SUFFIXES = [f for f, _, t, _ in LEXICON if t == "suffix"]
SUFFIXES += ["al", "ic", "ant", "ent", "en", "er", "or", "ly", "s", "ed", "ing", "y",
             "ial", "ous", "ive", "ate", "ance", "ence", "ary", "ory", "ure",
             "ation", "ition", "ment", "ness", "ize", "ise", "ify", "ful", "less",
             "ability", "ibility", "istic", "ician", "ology", "ular", "uous", "ferous"]

# 复合构词里可作为「另一条真实词干」的成分
FREE_STEMS = set("""
scope scopy graph graphy logy logist ology ologist nomy phony phobia philia philic metre metry meter
naut nautics nautic cracy crat demo derm dermic morph morphic morphous anthrop anthropy
phere phore phyte gamy genic genesis gon gonic kinesis theism theist nym onym ops
ortho pod podous sclero thermo psycho type typical grad gress pulse port form struct
scrib script spect spic vid vis voc fer cred fact fid fort jud jur duc duct ject tract rupt
vent veni viv vit volv simil soci tempor terr vac cult culture sound glot logue loqui loquy
techn geo graphic pter sophy sophist dynam dyn mic
""".split())

# 语法后缀统计表：(form, gloss_zh, 典型词性)
SUFFIX_LEXICON = [
    ("tion", "名词：行为/状态", "n"), ("sion", "名词：行为/状态", "n"),
    ("ation", "名词：行为/过程", "n"), ("ition", "名词：行为/过程", "n"),
    ("ment", "名词：结果/手段", "n"), ("ness", "名词：性质/状态", "n"),
    ("ity", "名词：性质", "n"), ("ance", "名词：状态/行为", "n"),
    ("ence", "名词：状态/行为", "n"), ("ism", "名词：主义/学说", "n"),
    ("ist", "名词：从事者", "n"), ("ship", "名词：身份/状态", "n"),
    ("hood", "名词：身份/时期", "n"), ("dom", "名词：领域/状态", "n"),
    ("ency", "名词：性质/状态", "n"), ("ancy", "名词：性质/状态", "n"),
    ("ure", "名词：行为/结果", "n"), ("age", "名词：行为/集合", "n"),
    ("er", "名词：人/物（施动者）", "n"), ("or", "名词：人/物（施动者）", "n"),
    ("ant", "名词：人/物", "n"), ("ary", "名词/形容词", "n"),
    ("ous", "形容词：充满…的", "adj"), ("ious", "形容词：充满…的", "adj"),
    ("ive", "形容词：有…性质的", "adj"), ("ful", "形容词：充满…的", "adj"),
    ("less", "形容词：无…的", "adj"), ("able", "形容词：能…的", "adj"),
    ("ible", "形容词：能…的", "adj"), ("al", "形容词：…的", "adj"),
    ("ial", "形容词：…的", "adj"), ("ic", "形容词：…的", "adj"),
    ("ical", "形容词：…的", "adj"), ("ish", "形容词：有…倾向的", "adj"),
    ("ent", "形容词：…的", "adj"), ("ate", "动词/形容词", "v"),
    ("ize", "动词：使…化", "v"), ("ise", "动词：使…化", "v"),
    ("ify", "动词：使…化", "v"), ("ly", "副词", "adv"),
]

# 误报清单：以这些后缀结尾但不是对应词性的常见词（避免 ridiculous->ous 这类乱入）
SUFFIX_BLOCK = {
    "ous": {"famous", "various", "previous", "obvious", "serious", "curious", "nervous",
            "dangerous", "generous", "jealous", "cautious", "anxious", "religious", "numerous"},
}

# 拼写陷阱表：(词, 陷阱类型, 说明)
SPELLING_TRAPS = [
    # 双字母
    ("accommodate", "双字母", "cc + mm"), ("accommodation", "双字母", "cc + mm"),
    ("balloon", "双字母", "ll + oo"), ("committee", "双字母", "mm + tt + ee"),
    ("embarrass", "双字母", "rr + ss"), ("embarrassment", "双字母", "rr + ss"),
    ("necessary", "双字母", "c + ss"), ("necessarily", "双字母", "c + ss"),
    ("occurrence", "双字母", "cc + rr"), ("occurred", "双字母", "cc + rr"),
    ("parallel", "双字母", "ll"), ("successful", "双字母", "cc + ss"),
    ("success", "双字母", "cc + ss"), ("tomorrow", "双字母", "rr"),
    ("address", "双字母", "dd + ss"), ("aggressive", "双字母", "gg + ss"),
    ("apparent", "双字母", "pp"), ("apparently", "双字母", "pp"),
    ("beginning", "双字母", "nn"), ("brilliant", "双字母", "ll"),
    ("colleague", "双字母", "ll + ea"), ("command", "双字母", "mm"),
    ("commercial", "双字母", "mm"), ("commission", "双字母", "mm + ss"),
    ("commitment", "双字母", "mm + tt"), ("communist", "双字母", "mm"),
    ("correspond", "双字母", "rr"), ("corridor", "双字母", "rr"),
    ("current", "双字母", "rr"), ("dilemma", "双字母", "mm"),
    ("effect", "双字母", "ff"), ("effective", "双字母", "ff"),
    ("efficient", "双字母", "ff"), ("occupy", "双字母", "cc"),
    ("opportunity", "双字母", "pp"), ("opposite", "双字母", "pp"),
    ("possess", "双字母", "ss + ss"), ("possible", "双字母", "ss"),
    ("pressure", "双字母", "ss"), ("professional", "双字母", "ss"),
    ("programme", "双字母", "mm"), ("recommend", "双字母", "mm"),
    ("referred", "双字母", "rr"), ("succeed", "双字母", "cc + ee"),
    ("suggestion", "双字母", "gg"), ("supply", "双字母", "pp"),
    ("suppose", "双字母", "pp"), ("surround", "双字母", "rr"),
    ("terrible", "双字母", "rr"), ("traffic", "双字母", "ff"),
    ("written", "双字母", "tt"),
    # 不发音字母
    ("subtle", "不发音", "b 不发音"), ("debt", "不发音", "b 不发音"),
    ("doubt", "不发音", "b 不发音"), ("island", "不发音", "s 不发音"),
    ("castle", "不发音", "t 不发音"), ("listen", "不发音", "t 不发音"),
    ("whistle", "不发音", "t 不发音"), ("knight", "不发音", "k + gh 不发音"),
    ("knee", "不发音", "k 不发音"), ("knife", "不发音", "k 不发音"),
    ("knock", "不发音", "k 不发音"), ("knowledge", "不发音", "k 不发音"),
    ("knuckle", "不发音", "k 不发音"), ("limb", "不发音", "b 不发音"),
    ("climb", "不发音", "b 不发音"), ("thumb", "不发音", "b 不发音"),
    ("comb", "不发音", "b 不发音"), ("talk", "不发音", "l 不发音"),
    ("walk", "不发音", "l 不发音"), ("chalk", "不发音", "l 不发音"),
    ("half", "不发音", "l 不发音"), ("calm", "不发音", "l 不发音"),
    ("palm", "不发音", "l 不发音"), ("salmon", "不发音", "l 不发音"),
    ("schedule", "不发音", "h 不发音（英音）"), ("ghost", "不发音", "h 不发音"),
    ("rhythm", "不发音", "h 不发音"), ("guess", "不发音", "u 不发音"),
    ("guest", "不发音", "u 不发音"), ("guard", "不发音", "u 不发音"),
    ("foreign", "不发音", "g 不发音"), ("sign", "不发音", "g 不发音"),
    ("design", "不发音", "g 不发音"), ("campaign", "不发音", "g 不发音"),
    ("autumn", "不发音", "n 不发音"), ("column", "不发音", "n 不发音"),
    ("solemn", "不发音", "n 不发音"), ("sword", "不发音", "w 不发音"),
    ("answer", "不发音", "w 不发音"), ("wrap", "不发音", "w 不发音"),
    ("wrist", "不发音", "w 不发音"), ("write", "不发音", "w 不发音"),
    ("wrong", "不发音", "w 不发音"), ("deer", "不发音", "ee /ɪə/ 变形"),
    ("receive", "易错组合", "ei 而非 ie"), ("receipt", "易错组合", "ei + p 不发音"),
    ("believe", "易错组合", "ie 而非 ei"), ("achieve", "易错组合", "ie 而非 ei"),
    ("piece", "易错组合", "ie 而非 ei"), ("field", "易错组合", "ie 而非 ei"),
    ("chief", "易错组合", "ie 而非 ei"), ("brief", "易错组合", "ie 而非 ei"),
    ("ceiling", "易错组合", "ei 而非 ie"), ("deceive", "易错组合", "ei 而非 ie"),
    ("perceive", "易错组合", "ei 而非 ie"), ("neighbour", "易错组合", "ei + ou"),
    ("separate", "易错组合", "par 非 per"), ("definite", "易错组合", "-ite 非 -ate"),
    ("definitely", "易错组合", "-ite 非 -ate"), ("environment", "易错组合", "n 非 m"),
    ("government", "易错组合", "n 常被吞掉"), ("restaurant", "易错组合", "au + ant"),
    ("rhyme", "易错组合", "rh 开头"), ("vacuum", "易错组合", "uu"),
    ("millennium", "易错组合", "ll + nn"), ("questionnaire", "易错组合", "nn"),
    ("pronunciation", "易错组合", "nun 非 noun"), ("category", "易错组合", "-ory 非 -ary"),
    ("cemetery", "易错组合", "三个 e"), ("separately", "易错组合", "par 非 per"),
    ("maintenance", "易错组合", "main + ten"), ("conscience", "易错组合", "sci"),
    ("conscious", "易错组合", "sci"), ("existence", "易错组合", "ence 非 ance"),
    ("persistent", "易错组合", "ent 非 ant"), ("occurrence", "易错组合", "ence 非 ance"),
    ("pronounce", "易错组合", "ou 发 /aʊ/"), ("approximately", "易错组合", "pp + xi"),
    ("appreciate", "易错组合", "pp + ci"), ("appropriate", "易错组合", "pp + pri"),
    ("assess", "易错组合", "ss + ss"), ("assessment", "易错组合", "ss + ss"),
    ("assume", "易错组合", "ss"), ("association", "易错组合", "ss + ci"),
    ("attribute", "易错组合", "tt"), ("attitude", "易错组合", "tt"),
    ("attract", "易错组合", "tt"), ("available", "易错组合", "ai + able"),
    ("beautiful", "易错组合", "eau"), ("beauty", "易错组合", "eau"),
    ("business", "易错组合", "si 非 sy"), ("career", "易错组合", "eer"),
    ("certain", "易错组合", "ai"), ("challenge", "易错组合", "ll + enge"),
    ("character", "易错组合", "ch 发 /k/"), ("circumstance", "易错组合", "circum"),
    ("comfortable", "易错组合", "-able"), ("competition", "易错组合", "pet"),
    ("completely", "易错组合", "ete"), ("concentrate", "易错组合", "con + cent"),
    ("considerable", "易错组合", "-able"), ("convenient", "易错组合", "ie + ent"),
    ("convenience", "易错组合", "ie + ence"), ("correspondence", "易错组合", "rr + ence"),
    ("criticism", "易错组合", "cism"), ("curiosity", "易错组合", "os 非 ous"),
    ("decision", "易错组合", "cis"), ("describe", "易错组合", "scri"),
    ("description", "易错组合", "scri"), ("develop", "易错组合", "无 e 结尾"),
    ("development", "易错组合", "无 e"), ("difference", "易错组合", "ffer + ence"),
    ("different", "易错组合", "ffer"), ("disappear", "易错组合", "pp + ear"),
    ("disappoint", "易错组合", "pp + oint"), ("discuss", "易错组合", "sc + ss"),
    ("discussion", "易错组合", "sc + ss"), ("disease", "易错组合", "seas"),
    ("easily", "易错组合", "si"), ("eighth", "易错组合", "ght"),
    ("equipment", "易错组合", "ip"), ("especially", "易错组合", "cial"),
    ("exaggerate", "易错组合", "gg + er"), ("excellent", "易错组合", "cc + ll"),
    ("exercise", "易错组合", "erc + ise"), ("experience", "易错组合", "peri + ence"),
    ("explanation", "易错组合", "plan"), ("familiar", "易错组合", "mil"),
    ("fascinate", "易错组合", "sc"), ("february", "易错组合", "bru"),
    ("finally", "易错组合", "ll"), ("forty", "易错组合", "无 u"),
    ("friend", "易错组合", "ie"), ("friendly", "易错组合", "ie"),
    ("grammar", "易错组合", "mmar"), ("guarantee", "易错组合", "ua"),
    ("happen", "易错组合", "pp"), ("humorous", "易错组合", "-ous"),
    ("imagine", "易错组合", "gine"), ("immediately", "易错组合", "mm + iate"),
    ("importance", "易错组合", "ance"), ("independent", "易错组合", "-ent"),
    ("influence", "易错组合", "flu"), ("intelligence", "易错组合", "ll + ig"),
    ("intelligent", "易错组合", "ll + ig"), ("interesting", "易错组合", "rest"),
    ("interrupt", "易错组合", "rr + upt"), ("knowledge", "易错组合", "k + dge"),
    ("leisure", "易错组合", "eisu"), ("library", "易错组合", "bra"),
    ("literature", "易错组合", "lit"), ("lonely", "易错组合", "-ly"),
    ("marriage", "易错组合", "rr + iage"), ("mathematics", "易错组合", "the"),
    ("medicine", "易错组合", "di"), ("memory", "易错组合", "-ory"),
    ("millionaire", "易错组合", "ll + aire"), ("mischievous", "易错组合", "chie"),
    ("narrative", "易错组合", "rr"), ("natural", "易错组合", "ture"),
]


# （puny/dwarf/dwarfed 只是碰上了 pu-/dw-，跟 ped「脚」、duc「引导」无关）
SEMANTIC_BLOCK = {
    "ped": ["小", "矮", "微"],
    "duc": ["矮", "小"],
    "sta": ["静止"],
    "ten": ["紧张"],
}

SIZE_WORDS = set("""
puny dwarf dwarfs dwarfed dwarfish midget wee weeny teensy bitsy itsy mini
small tiny little tiny slight slender meagre scant scarce negligible punier
""".split())


def ensure_dict():
    if os.path.exists(DICT_CACHE) and os.path.getsize(DICT_CACHE) > 1_000_000:
        return DICT_CACHE
    import shutil
    import urllib.request
    print("下载英语词典…")
    with urllib.request.urlopen(DICT_URL, timeout=240) as r, open(DICT_CACHE, "wb") as f:
        shutil.copyfileobj(r, f)
    return DICT_CACHE


def load_dict(path):
    out = set()
    for line in open(path, encoding="utf-8", errors="ignore"):
        w = line.strip().lower()
        if w and "-" not in w and "'" not in w:
            out.add(w)
    return out


def load_vocab():
    dec = json.JSONDecoder()
    src = open(DATA, encoding="utf-8").read()
    i = src.index("window.VOCAB")
    vocab = dec.raw_decode(src[src.index("[", i):])[0]
    return [v for v in vocab if v.get("word")]


def blocked_by_meaning(lw, meaning):
    """尺寸/体型类词不得算作词根命中（避免 ped/duc 误拿 puny/dwarf）。"""
    if lw in SIZE_WORDS:
        return True
    m = (meaning or "")
    if not m:
        return lw in SIZE_WORDS
    if lw.rstrip("s") in SIZE_WORDS:
        return True
    return False


def length_dist(words):
    """词长分布：3-5 / 6-8 / 9-11 / 12+，比首字母分布有用得多。"""
    buckets = {"3-5": 0, "6-8": 0, "9-11": 0, "12+": 0}
    for w in words:
        n = len(w)
        k = "3-5" if n <= 5 else "6-8" if n <= 8 else "9-11" if n <= 11 else "12+"
        buckets[k] += 1
    return buckets


def strip_once(w, suffixes):
    for s in sorted(suffixes, key=len, reverse=True):
        if w.endswith(s):
            yield w[:-len(s)], s


def chain_to_empty(rest, suffixes, max_steps=3):
    cur = rest
    steps = 0
    while cur and steps < max_steps:
        for stem, s in strip_once(cur, suffixes):
            cur = stem
            steps += 1
            break
        else:
            break
    return cur == "" and steps >= 1


def match_root(word, roots, dictionary, vocab_set):
    if word not in dictionary and word not in vocab_set:
        return None
    for r in roots:  # roots 已按长度降序排好
        if not word.startswith(r):
            continue
        rest = word[len(r):]
        if not rest:
            if len(word) >= 3:
                return r, "bare"
            continue
        if chain_to_empty(rest, SUFFIXES):
            return r, "derived"
        if len(rest) >= max(4, len(r)) or rest in FREE_STEMS:
            if rest in FREE_STEMS or rest in vocab_set or rest in dictionary and rest in FREE_STEMS:
                return r, "compound"
            for stem, _s in strip_once(rest, SUFFIXES):
                if stem in FREE_STEMS:
                    return r, "compound"
    return None


def build_suffix_groups(entries, vocab_set, dictionary):
    """按语法后缀分组（与词根互补：词根管语义，后缀管词性线索）。"""
    forms = sorted([f for f, g, p in SUFFIX_LEXICON], key=len, reverse=True)
    meta = {f: (g, p) for f, g, p in SUFFIX_LEXICON}
    groups = defaultdict(lambda: {"words": [], "pos": set()})

    for e in entries:
        w = e["word"]
        lw = w.lower()
        if " " in lw or len(lw) < 5:
            continue
        blocked = SUFFIX_BLOCK.get("ous", set())
        if lw in blocked:
            continue
        for f in forms:
            if not lw.endswith(f) or len(lw) - len(f) < 3:
                continue
            stem = lw[:-len(f)]
            # 词干必须是个真词（或词干+常见连接元音），否则可能是碰巧结尾
            if stem in dictionary or stem + "e" in dictionary or stem[:-1] + "e" in dictionary and len(stem) > 3:
                groups[f]["words"].append(w)
                groups[f]["pos"].add(meta[f][1])
                break

    out = []
    for f, d in groups.items():
        ws = sorted(set(d["words"]))
        if len(ws) < 4:
            continue
        gloss, pos = meta[f]
        out.append({
            "form": "-" + f, "type": "suffix", "gloss": gloss, "source": pos,
            "count": len(ws), "words": ws,
            "evidence": {w: "suffix" for w in ws},
            "lengthDist": length_dist(ws),
            "pos": pos,
        })
    out.sort(key=lambda x: (-x["count"], x["form"]))
    return out


def build_spelling_traps(entries):
    """拼写陷阱：双字母 / 不发音字母 / 易错组合。只保留词表里真实存在的词。"""
    by_lower = {e["word"].lower(): e for e in entries}
    groups = defaultdict(lambda: {"words": [], "notes": []})
    for w, typ, note in SPELLING_TRAPS:
        e = by_lower.get(w.lower())
        if not e:
            continue
        if e["word"] not in groups[typ]["words"]:
            groups[typ]["words"].append(e["word"])
            groups[typ]["notes"].append(note)

    out = []
    for typ, d in groups.items():
        ws = d["words"]
        if not ws:
            continue
        out.append({
            "form": typ, "type": "trap", "gloss": "", "source": "",
            "count": len(ws), "words": sorted(ws),
            "notes": dict(zip(sorted(ws), [d["notes"][d["words"].index(x)] for x in sorted(ws)])),
            "evidence": {w: "trap" for w in ws},
            "lengthDist": length_dist(ws),
        })
    out.sort(key=lambda x: -x["count"])
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--write", action="store_true")
    ap.add_argument("--dict", default=None)
    args = ap.parse_args()

    entries = load_vocab()
    words = [e["word"] for e in entries]
    vocab_set = set(w.lower() for w in words)
    dictionary = load_dict(args.dict or ensure_dict())
    print("词典 %d 词 / 词表 %d 词" % (len(dictionary), len(words)))

    roots = sorted([f for f, g, t, s in LEXICON if t == "root"], key=len, reverse=True)
    prefixes = sorted([f for f, g, t, s in LEXICON if t == "prefix"], key=len, reverse=True)
    meta = {(ALIASES.get(f, f), t): (g, s) for f, g, t, s in LEXICON}
    root_forms = {ALIASES.get(f, f) for f in roots}

    hits = defaultdict(lambda: {"words": [], "ev": {}})
    root_covered = set()

    for e in entries:
        w = e["word"]
        lw = w.lower()
        m = None if blocked_by_meaning(lw, e.get("meaning")) else match_root(lw, roots, dictionary, vocab_set)
        if m:
            form = ALIASES.get(m[0], m[0])
            hits[form]["words"].append(w)
            hits[form]["ev"][w] = m[1]
            root_covered.add(lw)
            continue
        for p in prefixes:
            if lw.startswith(p) and len(lw) - len(p) >= 3:
                rest = lw[len(p):]
                if rest in dictionary or rest in vocab_set:
                    hits[p]["words"].append(w)
                    hits[p]["ev"][w] = "prefix"
                    break

    total = len(words)
    groups = []
    for form, d in hits.items():
        ws = sorted(set(d["words"]))
        if len(ws) < 3:
            continue
        typ = "root" if form in root_forms else "prefix"
        gloss, source = meta.get((form, typ), ("", ""))
        groups.append({
            "form": form, "type": typ, "gloss": gloss, "source": source,
            "count": len(ws), "words": ws,
            "evidence": d["ev"],
            "lengthDist": length_dist(ws),
        })
    groups.sort(key=lambda x: (-x["count"], x["form"]))

    suffix_groups = build_suffix_groups(entries, vocab_set, dictionary)
    trap_groups = build_spelling_traps(entries)

    n_root = sum(1 for g in groups if g["type"] == "root")
    print("词根覆盖 %d/%d 词（%.1f%%）；分组 %d（词根 %d / 前缀 %d）；后缀 %d 组 / 拼写陷阱 %d 组" % (
        len(root_covered), total, len(root_covered) * 100.0 / total,
        len(groups), n_root, len(groups) - n_root, len(suffix_groups), len(trap_groups)))
    for g in groups[:30]:
        print("  %-9s %-6s %4d  %-10s %s" % (g["form"], g["type"], g["count"], g["gloss"], " ".join(g["words"][:6])))

    if args.write:
        payload = {
            "total": total,
            "rootCovered": len(root_covered),
            "dictSize": len(dictionary),
            "groups": groups,
            "suffixGroups": suffix_groups,
            "trapGroups": trap_groups,
        }
        js = "// 由 tools/gen_roots.py 生成，勿手改\nwindow.VOCAB_ROOTS=" + json.dumps(
            payload, ensure_ascii=False, separators=(",", ":")) + ";\n"
        open(OUT, "w", encoding="utf-8").write(js)
        print("已写入", OUT, len(js), "bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
