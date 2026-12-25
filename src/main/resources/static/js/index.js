    (() => {
      'use strict';
      const copy = {
        zh: {
          title:'词画记忆 · 把单词，记成画面',description:'词画记忆：用场景图片、英语发音和拼写练习，把陌生单词变成有画面的记忆。探索主题词汇百科，按自己的节奏学习。',skip:'跳到主要内容',brand:'词画记忆',homeLabel:'词画记忆官网首页',navLabel:'主导航',footerNav:'学习入口',menuLabel:'展开或收起导航',navExplore:'探索词汇',navPractice:'学习方式',navWhy:'产品特点',navFaq:'常见问题',start:'开始学习',heroEyebrow:'从画面开始的英语学习',heroLine1:'把单词，',heroLine2:'记成画面。',heroIntro:'不只记住一串字母。看见它的场景，听见它的发音，再亲手拼出来。让每一个新词，都有一段属于你的记忆。',heroCta:'开始我的练习',heroSecondary:'先逛逛词汇百科',heroNote:'浏览器直接打开 · 按自己的节奏学习',collageLabel:'长颈鹿、宇航员和好奇心单词卡',giraffe:'长颈鹿',astronaut:'宇航员',wordNoteLabel:'今日的一点好奇',curiosity:'好奇心，让学习开始。',giraffeAlt:'草原上的长颈鹿',astronautAlt:'月球表面的宇航员',orchardAlt:'阳光下的苹果果园',campingAlt:'山林间亮着灯的帐篷',factsLabel:'产品特点概览',statTopics:'主题分类',statTopicsSub:'从生活，到更大的世界',statModes:'拼写练习模式',statModesSub:'图像 · 听音 · 释义',statReview:'词汇查找与复习',statReviewSub:'找新词，也重温错词',statPaceValue:'你的节奏',statPace:'自定义练习题量',statPaceSub:'十道题，也是一段进步',exploreTitle:'打开一个词，也打开一个世界。',exploreIntro:'从草原上的动物，到生活中的小事。按主题探索，在图片与例句里认识单词，而不是面对一张没有尽头的词表。',worldAnimals:'动物世界',worldNature:'植物王国',worldScience:'科技与探索',moreTopics:'还有更多值得探索：',topicFood:'食物饮料',topicActions:'行为动作',topicFeelings:'情感心理',topicPeople:'人物职业',allTopics:'浏览全部 25 个主题',practiceLine1:'看见，听见。',practiceLine2:'然后，真的会拼。',practiceIntro:'认得单词只是开始。换一种提示，试着把它拼出来，让“好像见过”变成“我会了”。',step1Title:'用画面建立连接',step1Body:'在词汇百科里看场景、读例句，认识这个词描述什么。',step2Title:'让耳朵也参与',step2Body:'点击听发音，再用听音模式挑战自己的记忆。',step3Title:'亲手拼出，再回头复习',step3Body:'即时知道对错，错过的单词留到下次再练。',demoTitle:'一小段学习体验',demoCounter:'示例 · 01 / 01',modeLabel:'选择体验题提示方式',modeImage:'图像 + 听音',modeAudio:'听音拼写',modeMeaning:'释义拼写',audioCue:'听一听，这是哪个单词？',audioCueSub:'点击下方按钮，播放英语发音。',definition:'在户外搭帐篷过夜的活动。',play:'听英语发音',playing:'正在朗读…',demoHint:'一个 7 个字母的单词',answerLabel:'输入这个单词的英文拼写',answerPlaceholder:'试着拼出来…',check:'检查',feedbackIdle:'先看图或听音，再试着拼出这个单词。',feedbackAudio:'点击听英语发音，再输入你听到的单词。',feedbackMeaning:'读一读释义，再写出它对应的英文单词。',feedbackEmpty:'先输入你想到的单词，再检查答案。',feedbackCorrect:'答对了！camping /ˈkæmpɪŋ/ · 露营。',feedbackWrong:'还差一点。再看一眼或听一遍，也可以查看答案。',feedbackRevealed:'camping /ˈkæmpɪŋ/ · 露营。试着不看答案，再拼一次。',feedbackUnsupported:'当前浏览器不支持语音播放，请使用图像或释义模式。',feedbackSpeechError:'发音没有播放成功，请重试或使用释义模式。',reveal:'看一眼答案',fullPractice:'进入完整练习',demoNote:'这是官网的一道体验题，不记录练习成绩。发音使用浏览器语音功能，声音取决于设备可用的英语语音。',whyTitle:'少一点负担，多一点学会。',whyIntro:'不必一次刷完一整个词库。从你想学的词开始，把练习变成一件容易继续的小事。',benefit1Title:'这一轮，学多少由你定',benefit1Body:'选择全词库、按单词长度练习，或使用预设复习词表。10、20、50 道题，也可以自定义题量。',benefit2Title:'错过的词，值得再见一次',benefit2Body:'拼写后即时显示对错，查看成绩与正确率。错词会加入当前浏览器的错词记录，方便回顾还没记牢的词。',benefit3Title:'停一下，下次接着学',benefit3Body:'完整练习页会在当前浏览器保存设置与未完成练习。回来时可以继续，不需要每次重新开始。',faqTitle:'开始之前，你可能想知道。',faqIntro:'关于学习方式，以及这个小工具的边界。',faq1Q:'应该从词汇百科还是拼写练习开始？',faq1A:'想认识新词，可以先浏览词汇百科，按主题看图、读例句、点击听发音。想检查是否真正记住，就进入拼写练习，在图像、听音和释义三种模式之间切换。',faq2Q:'中英文切换会改变练习内容吗？',faq2A:'切换的是这个官网的介绍与体验题提示。学习目标始终是英语；现有词汇百科和完整练习页保留各自原来的界面语言。',faq3Q:'练习记录会在不同设备间同步吗？',faq3A:'目前不会。完整拼写练习将设置、错词和未完成练习保存在当前浏览器中，不是云端账户。换设备、换浏览器或清除浏览器数据后，记录不会自动跟随。',faq4Q:'为什么有的设备无法播放发音？',faq4A:'发音依赖浏览器内置语音功能和设备上的可用语音，优先选择美式英语。不支持该功能或缺少英语语音时，可以使用释义模式继续练习。',closingTitle:'下一幅画面，会让你记住哪个词？',closingIntro:'从一个词开始。看看它，听听它，再让它成为你会用的英语。',closingCta:'开始今天的练习',closingOr:'或者，先去探索',encyclopedia:'词汇百科',trainer:'拼写练习',backTop:'回到顶部 ↑',imageNote:'场景图来自项目现有素材，部分图片为 AI 生成；原始标识予以保留。'
        },
        en: {
          title:'WordScene · See the word. Keep the story.',description:'Meet English words through scene images, pronunciation and spelling practice. Explore a themed vocabulary encyclopedia and learn at your own pace with WordScene.',skip:'Skip to main content',brand:'WordScene',homeLabel:'WordScene home',navLabel:'Main navigation',footerNav:'Learning resources',menuLabel:'Open or close navigation',navExplore:'Explore',navPractice:'How it works',navWhy:'Why WordScene',navFaq:'FAQs',start:'Start learning',heroEyebrow:'A MORE VIVID WAY TO LEARN ENGLISH',heroLine1:'See the word.',heroLine2:'Keep the story.',heroIntro:'Go beyond a string of letters. See the scene, hear the word, and spell it yourself. Give every new word a little story to remember it by.',heroCta:'Start practicing',heroSecondary:'Explore the wordbook',heroNote:'Open in your browser · Learn at your own pace',collageLabel:'Vocabulary cards featuring a giraffe, an astronaut and curiosity',giraffe:'the wild, up close',astronaut:'beyond the everyday',wordNoteLabel:'A LITTLE CURIOSITY',curiosity:'Where every new word begins.',giraffeAlt:'A giraffe on a sunlit savanna',astronautAlt:'An astronaut on the surface of the Moon',orchardAlt:'A sunlit apple orchard',campingAlt:'An illuminated tent in a forest campsite',factsLabel:'Product highlights',statTopics:'Themed categories',statTopicsSub:'Everyday life and beyond',statModes:'Practice modes',statModesSub:'Images · Audio · Definitions',statReview:'Explore and revisit',statReviewSub:'New words and second tries',statPaceValue:'Your pace',statPace:'Flexible session sizes',statPaceSub:'Ten words is a good start',exploreTitle:'A new word. A wider world.',exploreIntro:'From wildlife to everyday moments. Explore by theme and meet words in images and sentences—not just an endless list.',worldAnimals:'The animal world',worldNature:'Plants & nature',worldScience:'Science & discovery',moreTopics:'Keep your curiosity going:',topicFood:'Food & drink',topicActions:'Actions',topicFeelings:'Feelings',topicPeople:'People & careers',allTopics:'Explore all 25 themes',practiceLine1:'See it. Hear it.',practiceLine2:'Now spell it.',practiceIntro:'Recognizing a word is only the beginning. Try a different clue and spell it from memory. Turn “that looks familiar” into “I know this.”',step1Title:'Make a visual connection',step1Body:'Explore scenes and example sentences in the wordbook. Get to know what the word means.',step2Title:'Bring your ears along',step2Body:'Tap to hear the pronunciation, then challenge yourself with audio-only practice.',step3Title:'Spell, check, and revisit',step3Body:'Get feedback right away. Give the words you miss another chance.',demoTitle:'A LITTLE LEARNING PREVIEW',demoCounter:'Sample · 01 / 01',modeLabel:'Choose a practice clue',modeImage:'Image + audio',modeAudio:'Listen & spell',modeMeaning:'Read & spell',audioCue:'What word can you hear?',audioCueSub:'Tap the button below to hear the pronunciation.',definition:'Staying outdoors overnight, usually in a tent.',play:'Hear the word',playing:'Speaking…',demoHint:'A seven-letter word',answerLabel:'Type the English spelling of this word',answerPlaceholder:'Give it a try…',check:'Check',feedbackIdle:'Look at the picture or listen, then try spelling the word.',feedbackAudio:'Tap “Hear the word”, then type what you hear.',feedbackMeaning:'Read the definition, then type the word it describes.',feedbackEmpty:'Type your answer first, then check your spelling.',feedbackCorrect:'You got it! camping /ˈkæmpɪŋ/ · A night under the stars.',feedbackWrong:'Not quite yet. Look or listen again, or take a peek at the answer.',feedbackRevealed:'camping /ˈkæmpɪŋ/. Try spelling it again without looking.',feedbackUnsupported:'Speech is not supported in this browser. Try the image or definition mode.',feedbackSpeechError:'The audio could not play. Try again or use the definition mode.',reveal:'Peek at the answer',fullPractice:'Open the full trainer',demoNote:'This is a one-word preview; no scores are saved here. Pronunciation uses browser speech and depends on the English voices available on your device.',whyTitle:'A lighter way to keep learning.',whyIntro:'You don’t have to work through a whole word bank at once. Start with what interests you and make practice easy to come back to.',benefit1Title:'Make each session your own',benefit1Body:'Practice the full word bank, choose by word length, or use a preset review list. Pick 10, 20 or 50 words—or set your own session size.',benefit2Title:'Every missed word gets another try',benefit2Body:'Check your spelling instantly and see your score and accuracy. Missed words go into a record in your current browser so you can revisit what needs attention.',benefit3Title:'Take a break. Pick it up later.',benefit3Body:'The full trainer saves settings and unfinished sessions in your current browser. Come back and continue without starting over.',faqTitle:'Before your first word.',faqIntro:'A few helpful details about learning here—and what this tool does.',faq1Q:'Should I start with the wordbook or the trainer?',faq1A:'To discover new vocabulary, browse the wordbook by theme, explore pictures and example sentences, and tap to hear pronunciation. To check what you remember, open the spelling trainer and switch between image, audio and definition modes.',faq2Q:'Does switching languages change the learning pages?',faq2A:'The language switch translates this website and its preview instructions. You still practice English words. The existing wordbook and full trainer keep their original interface languages.',faq3Q:'Do my practice records sync across devices?',faq3A:'Not currently. The full trainer saves settings, missed words and unfinished sessions in your current browser, not in a cloud account. Records do not follow you to another device or browser and can be lost when browser data is cleared.',faq4Q:'Why does pronunciation not play on some devices?',faq4A:'Audio relies on built-in browser speech and the voices available on your device, with US English preferred. If speech is unavailable, you can keep practicing with definition clues.',closingTitle:'What will your next picture teach you?',closingIntro:'Start with one word. See it, hear it, and make it part of your English.',closingCta:'Start today’s practice',closingOr:'Or follow your curiosity to the',encyclopedia:'Wordbook',trainer:'Spelling trainer',backTop:'Back to top ↑',imageNote:'Scene images are reused from the project. Some are AI-generated; original labels have been retained.'
        }
      };
      const $ = id => document.getElementById(id);
      const tabs = [...document.querySelectorAll('.demo-tab')];
      let locale = new URL(window.location.href).searchParams.get('lang') === 'en' ? 'en' : 'zh';
      let mode = 'image';
      let feedbackKey = 'feedbackIdle';
      let speechToken = 0;
      let speaking = false;
      let voices = [];
      const speechAvailable = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
      const text = key => copy[locale][key];
      function updateFeedback(key, state = '') {
        feedbackKey = key;
        $('feedback').textContent = text(key);
        $('feedback').dataset.state = state;
      }
      function stopSpeech() {
        speechToken++;
        speaking = false;
        if (speechAvailable) window.speechSynthesis.cancel();
        $('playText').textContent = text('play');
      }
      function setLanguage(next) {
        stopSpeech();
        locale = next;
        document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
        document.title = text('title');
        document.querySelector('meta[name="description"]').setAttribute('content',text('description'));
        document.querySelectorAll('[data-i18n]').forEach(el => {el.textContent = text(el.dataset.i18n);});
        document.querySelectorAll('[data-i18n-alt]').forEach(el => {el.alt = text(el.dataset.i18nAlt);});
        document.querySelectorAll('[data-i18n-aria]').forEach(el => {el.setAttribute('aria-label',text(el.dataset.i18nAria));});
        document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {el.placeholder = text(el.dataset.i18nPlaceholder);});
        $('languageText').textContent = locale === 'zh' ? 'EN' : '中文';
        $('language').setAttribute('aria-label',locale === 'zh' ? 'Switch to English' : '切换到中文');
        $('feedback').textContent = text(feedbackKey);
        $('playText').textContent = text('play');
      }
      function setMode(next) {
        stopSpeech();
        mode = next;
        tabs.forEach(tab => {
          const selected = tab.dataset.mode === mode;
          tab.setAttribute('aria-selected',String(selected));
          tab.tabIndex = selected ? 0 : -1;
        });
        $('demoStage').setAttribute('aria-labelledby','tab-' + mode);
        ['image','audio','meaning'].forEach(key => {$(key + 'Cue').hidden = key !== mode;});
        $('answer').value = '';
        $('answer').removeAttribute('aria-invalid');
        updateFeedback(mode === 'audio' ? 'feedbackAudio' : mode === 'meaning' ? 'feedbackMeaning' : 'feedbackIdle');
      }
      tabs.forEach((tab,index) => {
        tab.addEventListener('click',() => setMode(tab.dataset.mode));
        tab.addEventListener('keydown',event => {
          let target;
          if (event.key === 'ArrowRight') target = (index+1)%tabs.length;
          else if (event.key === 'ArrowLeft') target = (index+tabs.length-1)%tabs.length;
          else if (event.key === 'Home') target = 0;
          else if (event.key === 'End') target = tabs.length-1;
          else return;
          event.preventDefault();
          setMode(tabs[target].dataset.mode);
          tabs[target].focus();
        });
      });
      $('demoForm').addEventListener('submit',event => {
        event.preventDefault();
        const answer = $('answer').value.trim().toLowerCase();
        if (!answer) {updateFeedback('feedbackEmpty');$('answer').focus();return;}
        const correct = answer === 'camping';
        $('answer').setAttribute('aria-invalid',String(!correct));
        updateFeedback(correct ? 'feedbackCorrect' : 'feedbackWrong',correct ? 'correct' : 'wrong');
      });
      $('answer').addEventListener('input',() => $('answer').removeAttribute('aria-invalid'));
      $('reveal').addEventListener('click',() => {$('answer').removeAttribute('aria-invalid');updateFeedback('feedbackRevealed');$('answer').focus();});
      if (speechAvailable) {
        const loadVoices = () => {voices = window.speechSynthesis.getVoices();};
        loadVoices();
        window.speechSynthesis.addEventListener('voiceschanged',loadVoices);
      }
      $('play').addEventListener('click',() => {
        if (!speechAvailable) {updateFeedback('feedbackUnsupported');return;}
        if (speaking) {stopSpeech();return;}
        stopSpeech();
        const token = speechToken;
        const utterance = new SpeechSynthesisUtterance('camping');
        const voice = voices.find(v => /^en[-_]US$/i.test(v.lang)) || voices.find(v => /^en([-_]|$)/i.test(v.lang));
        if (voice) utterance.voice = voice;
        utterance.lang = 'en-US';
        utterance.rate = .85;
        utterance.pitch = 1;
        utterance.volume = 1;
        utterance.onend = () => {if (token === speechToken) {speaking=false;$('playText').textContent=text('play');}};
        utterance.onerror = event => {
          if (token !== speechToken || event.error === 'canceled' || event.error === 'interrupted') return;
          speaking=false;$('playText').textContent=text('play');updateFeedback('feedbackSpeechError');
        };
        speaking=true;
        $('playText').textContent=text('playing');
        window.speechSynthesis.speak(utterance);
      });
      function closeMenu() {$('navigation').classList.remove('open');$('menu').setAttribute('aria-expanded','false');}
      $('menu').addEventListener('click',() => {
        const open = $('menu').getAttribute('aria-expanded') !== 'true';
        $('navigation').classList.toggle('open',open);
        $('menu').setAttribute('aria-expanded',String(open));
      });
      document.querySelectorAll('.nav-links a').forEach(link => link.addEventListener('click',closeMenu));
      document.addEventListener('keydown',event => {if (event.key === 'Escape') {const wasOpen=$('menu').getAttribute('aria-expanded')==='true';closeMenu();if(wasOpen)$('menu').focus();}});
      document.addEventListener('click',event => {if(!event.target.closest('.topbar')) closeMenu();});
      window.addEventListener('resize',() => {if(window.innerWidth>640)closeMenu();});
      $('language').addEventListener('click',() => setLanguage(locale === 'zh' ? 'en' : 'zh'));
      document.addEventListener('visibilitychange',() => {if(document.hidden)stopSpeech();});
      window.addEventListener('pagehide',stopSpeech);
      $('year').textContent = new Date().getFullYear();
      setLanguage(locale);
    })();
