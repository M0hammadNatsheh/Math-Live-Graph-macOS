// Timed cues are matched locally. Keep the wider legacy vocabulary as a fallback.
(() => {
  'use strict';
  const dictionary = new Map();
  const japanese = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
  const arabic = /\p{Script=Arabic}/u;
  // Keep Japanese voicing marks and Russian й intact. NFKC also folds half-width kana.
  function clean(raw) {
    return String(raw || '').normalize('NFKC').toLowerCase()
      .replace(/[\u0301\u0640\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u200b-\u200f]/g,'')
      .replace(/ё/g,'е').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه')
      .replace(/['’]s\b/g,'').replace(/[^\p{L}\p{N}ー]+/gu,' ').trim();
  }
  function add(scene, shapes, words, feature=null, accent=null) {
    const entry = Object.freeze({feature, accent, scene, kinds: Object.freeze(shapes.split(' '))});
    for (const key of clean(words).split(' ')) dictionary.set(key,entry);
    return entry;
  }

  // Reserve full scenes for concrete imagery. For example, a street alone can
  // bend the graph, but it shouldn't replace the backdrop with a metropolis.
  const city = add('city','skyline bridge',`
    city cities cityscape cityscapes skyline skylines metropolis megacity megacities metropolises downtown skyscraper skyscrapers
    سيتي مدينة مدن مدينتي مدينتك مدينتنا مدينته مدينتها مدينتهم مدينتكم مدينتينا مدينتان مدينتين مدننا عاصمة مدائن حواضر
    город города городов городу городом городе городам городами городах городок городка городке
    городской городская городские городских городском городскую городского городским городскими городское
    мегаполис мегаполиса мегаполисе мегаполисом мегаполисы мегаполисов
    небоскреб небоскребы небоскреба небоскребам небоскребами небоскребов небоскребах небоскребе небоскребу небоскребом столица столице столицу столицы
    都市 都会 大都会 街 街並み 街なみ 町 街灯り 街明かり 町並み 摩天楼 高層ビル ビル群 シティ シティー とかい まち まちなみ`, 'city');
  const space = add('galaxy','planet comet orbit',`
    space outerspace rocketship rocketships spaceship spaceships spacecraft spaceman astronaut astronauts cosmonaut cosmonauts
    galaxy galaxies galactic intergalactic universe universes cosmos cosmic interstellar nebula nebulae supernova supernovas
    سبيس فضاء فضائي فضائية فضائنا فضاؤنا الكون كوننا كونية مجرة مجرات مجرتنا سديم
    космос космоса космосе космосу космосом космический космическая космическое космические космическом космических космическую межзвездный межзвездное межгалактический
    космонавт космонавты космонавтом астронавт астронавты вселенная вселенной вселенную вселенных
    галактика галактики галактике галактику галактик галактикой галактиках туманность туманности звездолет звездолете
    宇宙 宇宙船 銀河 銀河系 天の川 星雲 超新星 大宇宙 コスモス スペース ギャラクシー うちゅう ぎんが`, 'space');
  const fireworks = add('fireworks','flare star halo',`
    firework fireworks firecracker firecrackers pyrotechnics pyrotechnic sparklers skyrocket skyrockets
    فايرورك فايروركس مفرقعات مفرقعة طراطيع صواريخالعيد ألعابنارية الألعابالنارية
    фейрверк фейерверк фейерверка фейерверке фейерверку фейерверком фейерверки фейерверков фейерверкам фейерверками фейерверках
    салют салюта салюту салютом салюте салюты салютов салютами салютам салютах петарды петарда петард
    花火 打ち上げ花火 打上花火 線香花火 はなび ハナビ 煙火`, 'fireworks');

  const broken = add('brokenheart','heartbreak','失恋 しつれん ハートブレイク');
  add('heart','heart pair pulse',`
    сердце сердца сердцем сердцу сердец сердцах сердечко любовь любви любовью люблю любит любишь любим любимая любимый любимых любить любила любил влюблен влюблена влюбленные
    поцелуй поцелуи целуй целую обними обнять нежность
    愛 恋 恋愛 愛してる 愛して あいしてる 心 こころ 恋人 好き 大好き キス くちづけ 抱きしめ ハート ラブ`);
  add('together','pair bound linked','вместе вдвоем рядом объятия объятиях навстречу 二人 ふたり 一緒 いっしょ 寄り添う');
  add('ecg','pulse heart','пульс пульса пульсом сердцебиение сердцебиения 鼓動 心臓 心拍 ドキドキ ときめき');
  add('moon','eclipse','луна луны луне луну луной лунный лунная лунном полумесяц полнолуние 月 月明かり 月光 満月 三日月 ムーン');
  add('stars','star flare','звезда звезды звезд звезду звезде звездами звездой звездах звездный звездное звездном созвездие созвездия 星 星空 星々 ほし ほしぞら スター constellation constellations كوكبة');
  add('world','planet','планета планеты планету планете планет земля земли земле землю землей мир мира 地球 惑星 世界 せかい');
  add('stars','comet star','комета кометы комету метеор метеоры метеорит звездопад 流れ星 流星 彗星 ほうき星 meteors comets مذنب نيازك');
  add('sun','sunrise halo','солнце солнца солнцем солнцу рассвет рассвете закат закате заря заре утро 太陽 朝日 日の出 夕日 夜明け 朝焼け 夕焼け 日差し たいよう');
  add('sun','flare prism aurora','свет света свету светом свете светит огни огней огнями сияние сияет сияй луч лучи блеск блестит небо небом небес небеса небе 光 光る 輝く 輝き ひかり 空 青空 そら 明かり オーロラ aurora شفق');
  const rainbow = add('rainbow','rainbow','радуга радуги радугу радугой 虹 にじ レインボー rainbow rainbows');
  add('dark','eclipse veil silk','ночь ночи ночью ночами ночей темно темнота тьма тени тень сон сны воображение мечты мечта мечтаю спи полночь тишина 夜 今夜 夜空 真夜中 闇 暗闇 影 夢 ゆめ 眠り 眠る 静寂');
  add('rain','rain falling','дождь дождя дожде дождем дожди дождик капли капля ливень 雨 雨粒 雨音 雨降り しずく 雫 raindrops raindrop قطرات قطرة');
  add('cry','rain falling veil','слеза слезы слез слезами слезах плачу плачь плачет печаль грусть боль грустно одиноко одиночество скучаю тоска тоскую 涙 なみだ 泣く 泣いて 寂しい 悲しい 悲しみ 孤独');
  add('ocean','tide swell ripple','море моря морем океан океане океана воды вода воду реке река волна волны волн волну берег волнами 海 海辺 海岸 海原 波 波音 波浪 潮 水 川 河 うみ なみ');
  add('fire','flame phoenix heat','огонь огня огнем огне огню пламя пламени пожар огонек гори горит горю горят сгораю 火 炎 燃える 燃えて 燃やす 焔 ほのお ファイア');
  add('embers','heat veil','дым дыма дымом пепел пепла угли 煙 灰 けむり');
  add('wings','wings feather drift','крыло крылья крыльями крыльев крыльях птица птицы птицей лети лечу летать летим полет ангел ангелы свобода свободен бабочка 鳥 羽 羽根 翼 飛ぶ 飛んで 飛び立つ 天使 自由 蝶 つばさ');
  add('wind','wind breeze spiral','ветер ветра ветром ветру ветры бриз ураган буря 風 そよ風 かぜ 嵐 台風');
  add('storm','spark','молния молнии гроза гром грома разряд электричество 稲妻 雷 電気 電光 閃光');
  add('embers','flare spark','искры искра искрится 火花 きらきら キラキラ sparks شرارات');
  add('time','time twist','время времени временем час часы минута минуты мгновение миг секунда секунды вчера завтра память помню воспоминания 時間 時 時計 瞬間 一瞬 秒 記憶 思い出 昨日 明日');
  add('forever','bound infinity','вечно вечность вечности навсегда бесконечность бесконечно навеки всегда 永遠 ずっと いつまでも 無限 えいえん');
  add('break','fissure fractured descending','разбить разбито разбились сломано осколки стекло трещины разбитый 砕け 壊れ 割れ ガラス 欠片');
  add('fall','descending falling','падаю падать падает прощай разлука расставание 落ちる 落ちて 別れ さよなら サヨナラ');
  add('music','note rhythm','музыка музыки музыку музыкой песня песни песню песен мелодия мелодии петь пою пой поет голос голоса звук звуки гитара пианино 音楽 歌 歌う 歌って 歌声 声 音 音符 メロディ ピアノ ギター うた');
  add('dance','beat rhythm sync','танец танца танцы танцую танцуй танцевать танцуем ритм ритме бит бас барабан ダンス 踊る 踊ろう 踊って リズム ビート ベース');
  add('flower','lotus iris lily dahlia','цветок цветы цветка цветов цветами роза розы лепестки цветет весна весной сад 花 花びら 薔薇 バラ 桜 さくら 春 咲く 咲いて 花束 blossoms petals بتلات');
  add('tree','rising breeze','дерево деревья листья лес лесу 森 木々 木 葉 自然');
  add('way','horizon hills','дорога дороги дороге дорогой путь пути тропа путешествие машина скорость улица улицы улицам улицах улице улицу мост мосты 道 道路 旅 橋 通り 車 走る 走って ドライブ');
  add('mountains','peak hills','гора горы гор вершина холмы долина 山 山々 峰 頂上 丘');
  add('home','bridge skyline','дом дома домой домом доме крыша 家 故郷 ふるさと');
  add('snow','snow frost crystal','снег снега снегом снегу снежинки снежинка зима зимой зимы холод мороз лед льда морозный снежный 雪 雪の結晶 吹雪 氷 冬 寒い ゆき');
  add('diamond','gem facet','алмаз алмазы бриллиант бриллианты золото золотой золота сокровище кристалл 宝石 ダイヤ ダイヤモンド 宝物 黄金 水晶');
  add('crown','gold','король королева корона короны царь царица принцесса 王冠 王様 女王 王子 姫');
  add('eye','flare lotus sunrise','глаза глаз глазах глазами взгляд улыбка улыбки улыбнись смех радость счастье счастлив 瞳 目 笑顔 笑う 幸せ 喜び 微笑み 笑って');
  add('heaven','star flare rising','надежда надежды верю вера желание судьба чудо чудеса магия 希望 願い 奇跡 運命 魔法 未来 祈り');

  add('way','skyline bridge','town towns townscape village villages urban tower towers building buildings towerblock streetlight streetlights traffic subway district districts квартал кварталы здание здания башня башни поселок деревня 村 ビル タワー 建物 شارع شوارع قرية حارة برج أبراج عمارة بنايات بناية');
  add('way','bridge horizon','avenue avenues boulevard alley bridge bridges tunnel tunnels جسر جسور نفق أنفاق');
  add('shoot','comet rising','rocket rockets ракета ракеты ロケット صاروخ صواريخ');
  add('bass','beat ripple','bang boom kaboom blast explosion explosions explode exploded exploding detonate dynamite grenade взрыв взрывы 爆発 انفجار انفجارات');
  add('embers','flare spark','sparkler glitter glimmer twinkle neon неон ネオン نيون بريق وميض لمعان');
  add('world','planet orbit','orbit orbiting satellite satellites alien aliens ufo орбита орбите спутник 軌道 衛星 مدار');
  add('stars','comet spark','meteorite asteroid asteroids نيزك كويكب كويكبات астероид 小惑星');
  add('forever','infinity bound','infinite endless бессмертие бесконечный 不滅 خلود');
  add('echo','echo ripple','echo echoes reverberation эхо 響き こだま صدى أصداء');
  add('horizon','rising horizon','future horizon horizons будущее горизонт 彼方 地平線 أفق آفاق مستقبل');

  add('wings','butterfly wings','butterfly butterflies فراشة فراشات فراشتي бабочка бабочки бабочек бабочкой мотылек 蝶 蝶々 ちょうちょ バタフライ');
  add('wind','cloud breeze','cloud clouds cloudy cloudscape overcast غيمة غيوم غيم سحاب سحابة سحابات غيمه облако облака облаках облаков облаками облачный туча тучи 雲 雲間 くも 曇り 曇り空');
  add('wings','plane drift','airplane airplanes aeroplane aeroplanes plane planes jet jets runway airport طائرة طائرات طيارة طيارات مطار самолет самолеты самолете самолетом аэропорт авиалайнер 飛行機 ひこうき 空港 ジェット');
  add('tree','leaf breeze','leaf leaves foliage autumn maple خريف ورقة أوراق ورق غصن лист листва листья листьев листок клен осень осенью 葉 葉っぱ 木の葉 紅葉 秋 落ち葉');
  add('ocean','sail tide','sail sails sailing sailor ship ships boat boats sailboat yacht سفينة سفن بحرية شراع أشرعة مركب مراكب قارب قوارب парус паруса парусник корабль корабли корабля лодка лодке яхта 船 帆 帆船 ボート ヨット');

  // These are accents on the current shot, not foreground transitions.
  // Limit literal weather to concrete terms (e.g. 'cold' still bends the wave).
  add('snow','snow frost crystal',`
    winter winters wintertime wintry snow snows snowy snowed snowing snowfall snowflake snowflakes snowstorm blizzard
    شتا شتاء شتوية شتائي شتويه ثلج ثلجة ثلوج ثلجي مثلج تلج تلوج بتثلج بتتلج
    снег снега снегом снегу снежинки снежинка снегопад зима зимой зимы зиму зимний снежный
    雪 雪の結晶 吹雪 冬 ゆき ふゆ`,null,'snow');
  add('rain','rain falling',`
    rain rains rainy raining rainfall rainstorm raindrops raindrop downpour drizzle
    مطر أمطار تمطر بتمطر ممطر مطرة مطرنا مطري مطرية مطرها قطرات
    дождь дождя дожде дождем дожди дождик ливень
    雨 雨粒 雨音 雨降り 大雨 小雨`,null,'rain');
  add('thunder','spark',`
    thunder thunderbolt thunderbolts thunderstorm thunderstorms thundering thunderclap thunderous lightning
    رعد رعود برق بروق صاعقة صواعق رعدية بيرعد بيبرق
    молния молнии молнией гроза грозы грозу гром грома гремит 稲妻 雷 雷鳴 雷雨`,null,'thunder');
  add('moon','eclipse',`
    moon moons moonlight moonlit moonshine lunar moonbeam moonbeams
    قمر قمري قمرنا قمرها اقمار بدر بدرا هلال
    луна луны луне луну луной лунный лунная лунном полумесяц полнолуние 月 月明かり 月光 満月 三日月 ムーン`,null,'moon');
  add('sun','flare prism aurora',`
    light lights sunlight daylight spotlight spotlights starlight headlights streetlights
    نور انوار أنوار أضواء ضوء ضو اضواء ضيا ضياء
    свет света свету светом свете светит огни огней огнями луч лучи
    光 光る ひかり 明かり 灯り ライト`,null,'light');
  const flash=add('sun','flare spark','flash flashes flashing وميض ومضة ومضات вспышки вспышка 閃光 フラッシュ',null,'flash');

  // Match a complete phrase or one of its sung words. Never let an unrelated
  // earlier word consume a cue just because the same line mentions it later.
  const phrases = [
    [flash, /(?:^| )(flashing lights?|lights? (?:are )?flashing|[وف]?(?:ال)?اضواء (?:ال)?وامضه|мигающие огни)(?= |$)/],
    [fireworks, /(?:^| )([وف]?(?:لل|[بكل]?(?:ال)?)(?:العاب|لعبه) (?:ال)?ناريه|[وف]?(?:ال)?صواريخ العيد|fire works?)(?= |$)/],
    [city, /(?:^| )([وف]?(?:لل|[بكل]?(?:ال)?)ناطح(?:ات|ه) (?:ال)?سحاب|sky scrapers?)(?= |$)/],
    [space, /(?:^| )([وف]?(?:لل|[بكل]?(?:ال)?)درب (?:ال)?تبانه|milky way|млечн(?:ый|ого|ом|ому|ым) пут(?:ь|и|ем))(?= |$)/],
    [rainbow, /(?:^| )([وف]?(?:ال)?قوس (?:ال)?قزح)(?= |$)/],
    [broken, /(?:^| )((?:разбито|разбитое|разбил|разбила|разбили|сломано) (?:мое |твое )?сердце|сердце (?:разбито|разбилось|сломано))(?= |$)/]
  ];
  const arabicPrefix = /^(?:[وف])?(?:لل|[بكل]?ال|[بكل])?/;
  const jpKeys = Array.from(dictionary.keys()).filter(k=>japanese.test(k) && k!=='まち' && k!=='とかい').sort((a,b)=>b.length-a.length);
  // Use literal kana/kanji only. Longer words win over fragments (流れ星 vs 星,
  // 夜空 vs 夜). Prioritize the three backdrops in unsegmented Japanese lines.
  const jpPattern = feature => new RegExp(jpKeys.filter(k=>!!dictionary.get(k).feature===feature).join('|'),'u');
  const jpShot = jpPattern(true), jpDrawing = jpPattern(false);
  function japaneseHit(token) {
    // はなびら means petals. Do not parse an incidental street name as a city.
    const text = token.replace(/はなびら/g,'花びら').replace(/街灯(?!り)|商店街|町田|町内|町長|シティズン/g,' ');
    const key = jpShot.exec(text)?.[0] || jpDrawing.exec(text.replace(/(?:[0-9０-９一二三四五六七八九十]+|今|先|来|毎|正)月|月曜/g,' '))?.[0];
    return key ? dictionary.get(key) : null;
  }
  function match(token) {
    const direct=dictionary.get(token);
    if (direct) return direct;
    if (japanese.test(token)) return japaneseHit(token);
    if (arabic.test(token)) {
      const stem = token.replace(arabicPrefix,'');
      const hit = stem==='كون' && token.endsWith('الكون') ? space : dictionary.get(stem);
      if (hit) return hit;
    }
    return null;
  }
  function lookup(word, line='') {
    const text = clean(word);
    if (!text) return null;
    const context = line && line!==word ? clean(line) : text;
    if (context.includes(' ')) {
      for (const [entry,re] of phrases) {
        const phrase = re.exec(context)?.[1];
        if (phrase && text!=='мое' && text!=='твое' && (phrase.split(' ').includes(text) || text.includes(phrase))) return entry;
      }
    }
    let first = null;
    // English hooks are often embedded in Japanese lyrics without spaces.
    const tokens = japanese.test(text) ? text.match(/[a-z]+|[^a-z ]+/g) : text.split(' ');
    for (const token of tokens) {
      const hit = match(token);
      if (hit?.feature) return hit;
      if (!first) first = hit;
    }
    return first;
  }
  window.LyricLexicon = Object.freeze({lookup});
})();
