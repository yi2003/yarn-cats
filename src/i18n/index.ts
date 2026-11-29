import type { Language } from '../core/types';

export interface Translations {
  appTitle: string;
  appSubtitle: string;
  play: string;
  continueLevel: string;
  chapters: string;
  album: string;
  catCafe: string;
  dailyYarn: string;
  levelLabel: string;
  starRuleNote: string;
  chapterNames: Record<1 | 2 | 3, string>;
  chapterDescs: Record<1 | 2 | 3, string>;
  mechanics: {
    knotted: string;
    button: string;
    twins: string;
    dog: string;
    night: string;
  };
  mechanicHints: {
    knotted: string;
    button: string;
    twins: string;
    dog: string;
    night: string;
  };
  props: {
    catnip: string;
    wand: string;
    scissors: string;
    undo: string;
  };
  propHints: {
    catnip: string;
    wand: string;
    scissors: string;
    undo: string;
    wandActive: string;
    scissorsActive: string;
    cancel: string;
    catnipUsed: string;
    emptyProp: string;
  };
  hud: {
    yarn: string;
    stars: string;
    moves: string;
    parMoves: string;
    stitchesLeft: string;
    back: string;
    restart: string;
    soundOn: string;
    soundOff: string;
    guide: string;
  };
  win: {
    title: string;
    subtitle: string;
    yarnEarned: string;
    addedToAlbum: string;
    nextLevel: string;
    replay: string;
    backHome: string;
    shareDaily: string;
    perfectThreeStars: string;
    overParNote: string;
    overAttemptsNote: string;
  };
  lose: {
    title: string;
    subtitle: string;
    lifeLostNote: string;
    noLivesLeft: string;
    refillLivesBtn: string;
    reviveBtn: string;
    reviveSub: string;
    revivingAd: string;
    retry: string;
    backHome: string;
  };
  albumView: {
    title: string;
    collected: string;
    lockedHint: string;
    playAgain: string;
    shareCard: string;
  };
  cafeView: {
    title: string;
    subtitle: string;
    skinsTab: string;
    hatsTab: string;
    propsTab: string;
    equip: string;
    equipped: string;
    buy: string;
    notEnoughYarn: string;
    petCatTip: string;
    propPackDesc: string;
  };
  dailyView: {
    title: string;
    subtitle: string;
    streak: string;
    days: string;
    playToday: string;
    completedToday: string;
    copyShareText: string;
    downloadCard: string;
    copied: string;
    shareTagline: string;
  };
  toast: {
    needTwoCushions: string;
    twinNotReady: string;
    catLocked: string;
    onlyFrontRow: string;
    noFreeCushion: string;
    dogScared: string;
    buttonPopped: string;
    catAngry: string;
    cantUndo: string;
    savedToAlbum: string;
  };
  tutorialTip: string;
}

export const TRANSLATIONS: Record<Language, Translations> = {
  zh: {
    appTitle: '拆线喵',
    appSubtitle: 'Yarn Cats · 毛线十字绣解谜',
    play: '开始拆毛线',
    continueLevel: '继续第 {n} 关',
    chapters: '选关',
    album: '毛线相册',
    catCafe: '猫咖主页',
    dailyYarn: '今日毛线',
    levelLabel: '第 {n} 关',
    starRuleNote: '★ 规则：0 道具、3 次内过关且步数 ≤ 猫数+2 得 3 星；1–10 与 16–60 关为 3 猫垫，11–15 关 4 猫垫；21 关起睡 2 次生气堵 2 步，31 关起仅显前 2 排。',
    chapterNames: {
      1: '第 1 章 · 阳光手作室',
      2: '第 2 章 · 暖阳阳台',
      3: '第 3 章 · 星夜毛线阁',
    },
    chapterDescs: {
      1: '1–10 关 3 垫、11–15 关 4 垫、16 关起 3 垫，警惕 11 关起的 2 只大胃口陷阱猫',
      2: '21 关起睡 2 步生气堵 2 步、31 关起仅显示前 2 排',
      3: '夜晚照明 2.0+0.5×猫数，对应针脚照亮时前排猫淡淡显色',
    },
    mechanics: {
      knotted: '打结的线',
      button: '毛衣扣子',
      twins: '双胞胎猫',
      dog: '狗狗捣乱',
      night: '夜晚关',
    },
    mechanicHints: {
      knotted: '双层死结毛线需要拉 2 次！第 21 关起要求上场猫剩余容量 ≥ 2 才能拆开，否则会直接睡着。',
      button: '拆光扣子四周的线结，扣子蹦开即可解锁托盘里被锁住的猫！',
      twins: '双胞胎猫用丝带连在一起，需两只都到前排且有 2 个空猫垫时一起跳上去！',
      dog: '小狗压住了几格毛线，戴红领巾的「胆大猫」藏在后排（第 2 排之后被遮住），清开前排或用逗猫棒请它上垫赶走小狗！',
      night: '夜晚关照明半径为 2.0+0.5×场上猫数！当绣绷上对应颜色的针脚被照亮时，前排同色猫会淡淡显色；暗处针脚与后排猫保持隐藏！',
    },
    props: {
      catnip: '猫薄荷',
      wand: '逗猫棒',
      scissors: '毛线剪刀',
      undo: '撤销',
    },
    propHints: {
      catnip: '临时多铺 1 个猫垫（本关限用 1 次）',
      wand: '直接挑选托盘后排的未锁定猫咪',
      scissors: '点绣绷任意露出的线结，咔嚓剪掉最多 3 个结',
      undo: '撤销上一步操作',
      wandActive: '逗猫棒生效中：请点托盘里任意未锁定的猫咪',
      scissorsActive: '毛线剪刀生效中：请点画上任意露出的毛线结',
      cancel: '取消',
      catnipUsed: '本关已用过猫薄荷啦',
      emptyProp: '道具不足，可在猫咖用毛线兑换！',
    },
    hud: {
      yarn: '毛线',
      stars: '星星',
      moves: '步数',
      parMoves: '标准',
      stitchesLeft: '剩余线结',
      back: '返回',
      restart: '重玩',
      soundOn: '音效开',
      soundOff: '静音',
      guide: '玩法说明',
    },
    win: {
      title: '完美卷成毛线球！',
      subtitle: '这幅作品已经织进你的毛线相册啦',
      yarnEarned: '获得毛线 +{n}',
      addedToAlbum: '已收录至毛线相册',
      nextLevel: '下一关',
      replay: '再玩一次',
      backHome: '返回猫咖',
      shareDaily: '生成今日打卡图',
      perfectThreeStars: '零道具、3 次内且在标准步数内通关 · 满星手工大师！',
      overParNote: '步数超过了标准步数（猫数+2），最高获得 2 星哦',
      overAttemptsNote: '超过 3 次尝试通关，最高获得 2 星哦',
    },
    lose: {
      title: '毛线团乱作一团啦…',
      subtitle: '猫垫已占满或前排已无合法可走步',
      lifeLostNote: '消耗 1 颗红心 ❤️（剩余 {n}/5）',
      noLivesLeft: '红心已耗尽！可用 40 毛线在猫咖立即补满 5 颗红心，或等待恢复。',
      refillLivesBtn: '🧶 40 补满 5 颗红心',
      reviveBtn: '看广告「再来一根毛线」复活',
      reviveSub: '唤醒并收回 2 只猫垫上的小猫，继续本关',
      revivingAd: '正在整理毛线团…',
      retry: '重新挑战',
      backHome: '返回选关',
    },
    albumView: {
      title: '毛线相册',
      collected: '已收集 {c} / {t} 幅',
      lockedHint: '通关对应关卡即可织入相册',
      playAgain: '重温此关',
      shareCard: '保存作品卡',
    },
    cafeView: {
      title: '暖绒猫咖',
      subtitle: '戳戳小猫会撒娇哦！用毛线给全员换新毛色和帽子',
      skinsTab: '猫咪毛色',
      hatsTab: '可爱帽子',
      propsTab: '道具补给',
      equip: '穿戴',
      equipped: '已穿戴',
      buy: '兑换',
      notEnoughYarn: '毛线还不够哦，多拆几幅画吧！',
      petCatTip: '轻点猫咖里的小猫，听它们打呼噜~',
      propPackDesc: '用毛线补充手工道具',
    },
    dailyView: {
      title: '今日毛线',
      subtitle: '每日一幅全服同款自动校验谜题，适合发 X 与小红书打卡',
      streak: '连续打卡',
      days: '天',
      playToday: '开始今日挑战',
      completedToday: '今日已完成 · 再刷记录',
      copyShareText: '复制打卡文案',
      downloadCard: '下载小红书/X 打卡图',
      copied: '打卡文案已复制！',
      shareTagline: '今日份治愈拆毛线完成 🧶🐱',
    },
    toast: {
      needTwoCushions: '双胞胎猫需要至少 2 个空猫垫才能一起跳上去！',
      twinNotReady: '双胞胎的另一只还在后排排队哦！',
      catLocked: '这只猫被毛衣扣子锁住了，先拆开扣子周围的线！',
      onlyFrontRow: '只能拿最前排的猫（或使用逗猫棒）',
      noFreeCushion: '猫垫全满啦！',
      dogScared: '汪呜！胆大猫把捣乱小狗吓跑啦！',
      buttonPopped: '啵！毛衣扣子解开了被锁住的猫！',
      catAngry: '💢 小猫睡太久生气啦！额外占垫 1 步且暂不醒来！',
      cantUndo: '没有可撤销的步骤',
      savedToAlbum: '已织入毛线相册！',
    },
    tutorialTip: '点前排猫上垫扯边缘同色线；闲置睡满 3 步会生气多占 1 步！无合法步立即失败。',
  },
  en: {
    appTitle: 'Yarn Cats',
    appSubtitle: 'Cozy Cross-Stitch Unravel Puzzle',
    play: 'Start Unraveling',
    continueLevel: 'Continue Lv.{n}',
    chapters: 'Levels',
    album: 'Yarn Album',
    catCafe: 'Cat Cafe',
    dailyYarn: 'Daily Yarn',
    levelLabel: 'Level {n}',
    starRuleNote: '★ Rules: 0 props, ≤3 tries & Moves ≤ Cats+2 = 3★. Lv1-10 & 16-60: 3 cushions (Lv11-15: 4); Lv21+: 2-nap angry (2-turn lock); Lv31+: top 2 tray rows only.',
    chapterNames: {
      1: 'Ch.1 · Sunny Craft Room',
      2: 'Ch.2 · Cozy Porch',
      3: 'Ch.3 · Starry Yarn Loft',
    },
    chapterDescs: {
      1: '3 cushions (Lv1-10) → 4 (Lv11-15) → 3 (Lv16-20) with 2 trap cats from Lv11',
      2: '2-nap angry (2-turn lock), strict knots, Lv31+ hides rows 3+',
      3: 'Night radius 2.0+0.5×cats; front-row cats faintly reveal when matching yarn is lit',
    },
    mechanics: {
      knotted: 'Knotted Yarn',
      button: 'Sweater Button',
      twins: 'Twin Cats',
      dog: 'Naughty Dog',
      night: 'Night Level',
    },
    mechanicHints: {
      knotted: 'Double knots take 2 pulls! From Lv.21+, cats need remaining capacity ≥ 2 to untie knots or they nap.',
      button: 'Unravel all yarn around the button to unlock chained cats in the tray!',
      twins: 'Twin cats are ribbon-tied and jump together onto 2 free cushions when both reach front!',
      dog: 'A pup pins down yarn! The Brave Cat starts hidden in row 3+ — clear front rows or use Feather Wand!',
      night: 'Light radius is 2.0 + 0.5×cats! Front-row cats faintly reveal color once matching yarn is lit; dark stitches & back rows stay hidden!',
    },
    props: {
      catnip: 'Catnip Leaf',
      wand: 'Feather Wand',
      scissors: 'Yarn Scissors',
      undo: 'Undo',
    },
    propHints: {
      catnip: 'Add 1 extra cushion for this level (1 use/level)',
      wand: 'Pick any unlocked cat from any back row',
      scissors: 'Tap any exposed stitch to snip up to 3 knots',
      undo: 'Undo your last move',
      wandActive: 'Feather Wand active: tap any unlocked cat in the tray',
      scissorsActive: 'Scissors active: tap any exposed stitch on the hoop',
      cancel: 'Cancel',
      catnipUsed: 'Catnip already used on this level',
      emptyProp: 'Out of stock! Exchange yarn in the Cat Cafe.',
    },
    hud: {
      yarn: 'Yarn',
      stars: 'Stars',
      moves: 'Moves',
      parMoves: 'Par',
      stitchesLeft: 'Knots Left',
      back: 'Back',
      restart: 'Retry',
      soundOn: 'SFX On',
      soundOff: 'Muted',
      guide: 'How to Play',
    },
    win: {
      title: 'Purrfect Yarn Ball!',
      subtitle: 'Woven safely into your Yarn Album',
      yarnEarned: 'Yarn Earned +{n}',
      addedToAlbum: 'Saved to Yarn Album',
      nextLevel: 'Next Level',
      replay: 'Replay',
      backHome: 'Cat Cafe',
      shareDaily: 'Share Daily Card',
      perfectThreeStars: '0 Props, ≤3 Tries & Within Par (Cats+2) · 3★ Master!',
      overParNote: 'Exceeded Par Moves (Cats+2) — capped at 2 Stars',
      overAttemptsNote: 'Took over 3 attempts — capped at 2 Stars',
    },
    lose: {
      title: 'Oh no, a Tangled Mess!',
      subtitle: 'Cushions full or no legal front-row moves remain',
      lifeLostNote: '-1 Heart ❤️ ({n}/5 left)',
      noLivesLeft: 'Out of hearts! Refill all 5 hearts for 40 Yarn or wait for recovery.',
      refillLivesBtn: '🧶 40 Refill 5 Hearts',
      reviveBtn: 'Watch Ad · "One More Yarn" Revive',
      reviveSub: 'Return 2 cats from cushions back to the tray',
      revivingAd: 'Untangling yarn ball…',
      retry: 'Try Again',
      backHome: 'Levels',
    },
    albumView: {
      title: 'Yarn Album',
      collected: '{c} / {t} Woven',
      lockedHint: 'Clear the level to weave this piece into your album',
      playAgain: 'Replay Level',
      shareCard: 'Save Art Card',
    },
    cafeView: {
      title: 'Cozy Cat Cafe',
      subtitle: 'Tap cats to pet them! Spend Yarn on fur patterns & hats',
      skinsTab: 'Cat Furs',
      hatsTab: 'Cute Hats',
      propsTab: 'Prop Shop',
      equip: 'Wear',
      equipped: 'Equipped',
      buy: 'Unlock',
      notEnoughYarn: 'Need more Yarn—unravel more art!',
      petCatTip: 'Tap any lounging cat in the cafe to hear them purr!',
      propPackDesc: 'Restock handy crafting props with Yarn',
    },
    dailyView: {
      title: 'Daily Yarn',
      subtitle: 'One solver-verified puzzle every day—made for X & social sharing',
      streak: 'Streak',
      days: 'days',
      playToday: "Play Today's Puzzle",
      completedToday: 'Cleared Today · Replay',
      copyShareText: 'Copy Share Post',
      downloadCard: 'Save Share Image',
      copied: 'Share text copied!',
      shareTagline: 'Cozy daily unravel complete 🧶🐱',
    },
    toast: {
      needTwoCushions: 'Twin cats need at least 2 empty cushions!',
      twinNotReady: 'Wait until both Twin Cats reach the front row!',
      catLocked: 'Locked by a Sweater Button—unravel around the button first!',
      onlyFrontRow: 'Pick a front-row cat (or use Feather Wand)!',
      noFreeCushion: 'All cushions are full!',
      dogScared: 'Woof! Brave Cat shooed the dog away!',
      buttonPopped: 'Pop! Sweater Button unlocked a cat!',
      catAngry: '💢 Sleeping cat got grumpy! Locked for 1 extra turn!',
      cantUndo: 'Nothing to undo yet',
      savedToAlbum: 'Woven into Yarn Album!',
    },
    tutorialTip: 'Sleeping 3 turns makes a cat grumpy (+1 locked turn). No legal moves = instant defeat!',
  },
  ja: {
    appTitle: 'ヤーンキャッツ',
    appSubtitle: '毛糸ほどきクロスステッチパズル',
    play: '毛糸をほどく',
    continueLevel: 'ステージ {n} を続ける',
    chapters: 'ステージ',
    album: '毛糸アルバム',
    catCafe: '猫カフェ',
    dailyYarn: '今日の毛糸',
    levelLabel: 'ステージ {n}',
    starRuleNote: '★条件：アイテム0＆3回以内＆手数≤猫数+2で星3。Lv1-10と16-60は3枠(11-15は4枠)、Lv21以降は2手寝→2手怒り、Lv31以降は前2列のみ表示。',
    chapterNames: {
      1: '第1章・陽だまりの手芸室',
      2: '第2章・ぽかぽか縁側',
      3: '第3章・星夜の毛糸ロフト',
    },
    chapterDescs: {
      1: 'Lv11から大食いトラップ猫2匹、Lv16から3枠クッションで滑らかに難化',
      2: 'Lv21から2手寝→2手怒り！Lv31以降は後列非表示',
      3: 'ナイト半径2.0+0.5×猫、照らされた色の前列猫だけほのかに発色',
    },
    mechanics: {
      knotted: '結び目の糸',
      button: 'セーターボタン',
      twins: 'ふたご猫',
      dog: 'いたずらワンコ',
      night: 'ナイトモード',
    },
    mechanicHints: {
      knotted: '二重結びは2回分必要！Lv21以降は残り容量2以上の猫しかほどけません。',
      button: 'ボタンの周りの糸をすべてほどくと、鍵付き猫が解放されます！',
      twins: 'リボンで繋がったふたご猫は、両方前列＆空きクッション2つで一緒にジャンプ！',
      dog: '勇敢な猫は隠れた3列目以降に待機中！前列を片付けるか猫じゃらしで呼び出そう！',
      night: '明かり半径は2.0+0.5×猫！照らされた糸と同じ色の前列猫はほのかに発色、暗所の糸と後列は隠れます！',
    },
    props: {
      catnip: 'またたび葉',
      wand: '猫じゃらし',
      scissors: '糸切りバサミ',
      undo: '一手戻す',
    },
    propHints: {
      catnip: 'クッションを1つ追加（1ステージ1回まで）',
      wand: '後ろの列にいる猫も直接選べる',
      scissors: '端の結び目をタップして最大3マス一気にカット',
      undo: '直前の手を取り消す',
      wandActive: '猫じゃらし発動中：トレイの鍵なし猫をタップ',
      scissorsActive: 'ハサミ発動中：端に出ている毛糸をタップ',
      cancel: 'キャンセル',
      catnipUsed: 'またたびはすでに使用済みです',
      emptyProp: 'アイテム不足です。猫カフェで交換できます！',
    },
    hud: {
      yarn: '毛糸',
      stars: 'スター',
      moves: '手数',
      parMoves: '基準',
      stitchesLeft: '残り結び目',
      back: '戻る',
      restart: 'やり直し',
      soundOn: '音あり',
      soundOff: 'ミュート',
      guide: '遊び方',
    },
    win: {
      title: 'まんまる毛糸玉が完成！',
      subtitle: '毛糸アルバムに作品が織り込まれました',
      yarnEarned: '獲得毛糸 +{n}',
      addedToAlbum: 'アルバムに収録しました',
      nextLevel: '次のステージ',
      replay: 'もう一回',
      backHome: '猫カフェへ',
      shareDaily: '今日の記録をシェア',
      perfectThreeStars: 'アイテム0・3回以内・猫数+2以内クリア・星3マスター！',
      overParNote: '基準手数（猫数+2）を超えたため最大星2です',
      overAttemptsNote: '4回目以降のクリアのため最大星2です',
    },
    lose: {
      title: '毛糸が絡まっちゃった…',
      subtitle: '枠が埋まったか、出せる猫がいません',
      lifeLostNote: 'ハート -1 ❤️（残り {n}/5）',
      noLivesLeft: 'ハート切れ！毛糸40で全回復するか時間回復をお待ちください。',
      refillLivesBtn: '🧶 40でハート5全回復',
      reviveBtn: '広告を見て「もう1本」復活',
      reviveSub: 'クッションの猫2匹をトレイに戻して続行',
      revivingAd: '絡まった毛糸をほどいています…',
      retry: 'リトライ',
      backHome: 'ステージ一覧',
    },
    albumView: {
      title: '毛糸アルバム',
      collected: '{c} / {t} 作品',
      lockedHint: 'ステージをクリアするとアルバムに織り込まれます',
      playAgain: 'もう一度遊ぶ',
      shareCard: '作品カード保存',
    },
    cafeView: {
      title: 'ほっこり猫カフェ',
      subtitle: '猫をなでてみよう！毛糸で毛柄や帽子を着せ替え',
      skinsTab: '猫の毛柄',
      hatsTab: 'かわいい帽子',
      propsTab: 'アイテム交換',
      equip: '着せ替える',
      equipped: '装備中',
      buy: '交換',
      notEnoughYarn: '毛糸が足りません。ステージをクリアしよう！',
      petCatTip: 'カフェの猫をタップするとゴロゴロ鳴くよ♪',
      propPackDesc: '毛糸で便利アイテムを補充しよう',
    },
    dailyView: {
      title: '今日の毛糸',
      subtitle: '毎日1問、自動検証済みの限定パズル。XやSNSでシェアしよう',
      streak: '連続クリア',
      days: '日',
      playToday: '今日のパズルに挑戦',
      completedToday: 'クリア済み・記録更新',
      copyShareText: 'シェア文をコピー',
      downloadCard: 'シェア画像を保存',
      copied: 'コピーしました！',
      shareTagline: '今日の毛糸ほどき完了 🧶🐱',
    },
    toast: {
      needTwoCushions: 'ふたご猫には空きクッションが2つ必要です！',
      twinNotReady: 'ふたごの相方がまだ後ろの列にいます！',
      catLocked: 'ボタンでロック中！ボタンの周りの糸を先にほどいて！',
      onlyFrontRow: '最前列の猫だけ選べます（猫じゃらしなら後列もOK）',
      noFreeCushion: 'クッションがいっぱいです！',
      dogScared: 'ワン！勇敢な猫がワンコを追い払った！',
      buttonPopped: 'ポン！ボタンが外れて猫のロック解除！',
      catAngry: '💢 3手寝続けてプンプン！さらに1手起きません！',
      cantUndo: '戻せる手がありません',
      savedToAlbum: 'アルバムに収録しました！',
    },
    tutorialTip: '3手連続で寝ると怒って1手延長！出せる手がなくなると即敗北です。',
  },
};

export function fmt(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
}
