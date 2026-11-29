import type { YarnColorId, CatSkin, CatHat } from './types';

export interface YarnPaletteEntry {
  id: YarnColorId;
  base: string;
  dark: string;
  light: string;
  catFur: string;
  catStripe: string;
  catBelly: string;
  collar: string;
  emoji: string;
}

export const YARN_PALETTE: Record<YarnColorId, YarnPaletteEntry> = {
  orange: {
    id: 'orange',
    base: '#e87e2c',
    dark: '#b45213',
    light: '#f9b168',
    catFur: '#e78a38',
    catStripe: '#b95a19',
    catBelly: '#fce6cf',
    collar: '#c94c24',
    emoji: '🟠',
  },
  cream: {
    id: 'cream',
    base: '#f6efe4',
    dark: '#c8b8a2',
    light: '#ffffff',
    catFur: '#fbf6ef',
    catStripe: '#ddd1c1',
    catBelly: '#ffffff',
    collar: '#d89b49',
    emoji: '⚪',
  },
  blue: {
    id: 'blue',
    base: '#5c84ab',
    dark: '#37587a',
    light: '#90b6da',
    catFur: '#6c8aa8',
    catStripe: '#476380',
    catBelly: '#e6eef5',
    collar: '#3b648f',
    emoji: '🔵',
  },
  pink: {
    id: 'pink',
    base: '#e78fa0',
    dark: '#b95e72',
    light: '#f8bcc8',
    catFur: '#f0a6b3',
    catStripe: '#cc7486',
    catBelly: '#fff1f4',
    collar: '#c95c78',
    emoji: '🩷',
  },
  gold: {
    id: 'gold',
    base: '#dca951',
    dark: '#a57526',
    light: '#f5d184',
    catFur: '#dbb274',
    catStripe: '#b08344',
    catBelly: '#fbf2e0',
    collar: '#a66e22',
    emoji: '🟡',
  },
  lavender: {
    id: 'lavender',
    base: '#9c86b8',
    dark: '#6d568a',
    light: '#c7b5df',
    catFur: '#a896bf',
    catStripe: '#7c6996',
    catBelly: '#f2edf9',
    collar: '#6d5091',
    emoji: '🟣',
  },
  sage: {
    id: 'sage',
    base: '#75a676',
    dark: '#4a774b',
    light: '#a4cfa5',
    catFur: '#86b087',
    catStripe: '#59825a',
    catBelly: '#edf7ed',
    collar: '#437345',
    emoji: '🟢',
  },
  berry: {
    id: 'berry',
    base: '#cf535d',
    dark: '#992f39',
    light: '#ef8890',
    catFur: '#d96c74',
    catStripe: '#a3414a',
    catBelly: '#fdecee',
    collar: '#942632',
    emoji: '🔴',
  },
};

export const ALL_YARN_COLORS: YarnColorId[] = [
  'orange',
  'cream',
  'blue',
  'pink',
  'gold',
  'lavender',
  'sage',
  'berry',
];

export const CAT_SKINS: CatSkin[] = [
  {
    id: 'classic',
    names: { zh: '经典绒毛', en: 'Classic Plush', ja: 'クラシック' },
    cost: 0,
    pattern: 'classic',
    accentColor: '#e88b3a',
  },
  {
    id: 'calico',
    names: { zh: '三花奶猫', en: 'Calico Patch', ja: '三毛パッチ' },
    cost: 40,
    pattern: 'calico',
    accentColor: '#d97630',
  },
  {
    id: 'tuxedo',
    names: { zh: '燕尾绅士', en: 'Tuxedo Bib', ja: 'タキシード' },
    cost: 60,
    pattern: 'tuxedo',
    accentColor: '#485666',
  },
  {
    id: 'siamese',
    names: { zh: '挖煤暹罗', en: 'Siamese Mask', ja: 'シャムマスク' },
    cost: 80,
    pattern: 'siamese',
    accentColor: '#6d5242',
  },
  {
    id: 'sakura',
    names: { zh: '樱花腮红', en: 'Sakura Blush', ja: 'さくらチーク' },
    cost: 100,
    pattern: 'sakura',
    accentColor: '#f29eb0',
  },
  {
    id: 'tabby_gold',
    names: { zh: '金渐层斑纹', en: 'Golden Tabby', ja: 'ゴールデン虎' },
    cost: 120,
    pattern: 'tabby_gold',
    accentColor: '#d9a441',
  },
  {
    id: 'matcha',
    names: { zh: '抹茶卷耳', en: 'Matcha Swirl', ja: '抹茶マーブル' },
    cost: 140,
    pattern: 'matcha',
    accentColor: '#6f9e71',
  },
  {
    id: 'starry',
    names: { zh: '星夜绒喵', en: 'Starry Velvet', ja: '星夜ベルベット' },
    cost: 180,
    pattern: 'starry',
    accentColor: '#5664a6',
  },
];

export const CAT_HATS: CatHat[] = [
  {
    id: 'none',
    names: { zh: '不戴帽子', en: 'No Hat', ja: '帽子なし' },
    cost: 0,
    style: 'none',
  },
  {
    id: 'ribbon',
    names: { zh: '毛线蝴蝶结', en: 'Yarn Ribbon', ja: '毛糸リボン' },
    cost: 30,
    style: 'ribbon',
  },
  {
    id: 'beret',
    names: { zh: '小画家贝雷帽', en: 'Artist Beret', ja: 'ベレー帽' },
    cost: 55,
    style: 'beret',
  },
  {
    id: 'straw',
    names: { zh: '田园草帽', en: 'Sunny Straw Hat', ja: '麦わら帽子' },
    cost: 75,
    style: 'straw',
  },
  {
    id: 'beanie',
    names: { zh: '绒球毛线帽', en: 'Pom-Pom Beanie', ja: 'ポンポンニット帽' },
    cost: 95,
    style: 'beanie',
  },
  {
    id: 'frog',
    names: { zh: '青蛙针织帽', en: 'Frog Knit Hood', ja: 'カエルニット帽' },
    cost: 120,
    style: 'frog',
  },
  {
    id: 'crown',
    names: { zh: '毛绒小皇冠', en: 'Plush Crown', ja: 'もこもこ王冠' },
    cost: 150,
    style: 'crown',
  },
  {
    id: 'witch',
    names: { zh: '星夜巫师帽', en: 'Starry Witch Hat', ja: '星夜の魔女帽' },
    cost: 180,
    style: 'witch',
  },
];
