import type chinese from '../module.js';
import { defineGoldenPlan } from '../../../../golden/define.js';

// Chinese's failure points (v0.17.0 step 9, docs/plans/v0.17.0/09-rollout.md),
// drafted after German's and English's for the owner to correct. The facets
// describe the selection itself (D374), so Pinyin and Grammar teacher are a
// Chinese key's only, and a foreign key's etymology is its own language's.
// Pinyin is the one closed facet: its one line is compared as a reading, so
// spaces, apostrophes and capitals do not count, and tone marks do.
export default defineGoldenPlan<typeof chinese, 'pronunciation'>({
  module: 'chinese',
  language: '中文',
  // Pronunciation left the language modules (2026-11-27); the Sound module speaks the selection.
  retired: ['pronunciation'],
  noBands: 'No Chinese frequency source is approved yet: DWDS is German only, and Leipzig, SUBTLEX-CH and Wiktionary are out of reach of the cloud runs (2026-12-03). The owner chooses one in January.',
  facets: {
    core: { scoring: 'judge', points: [
      { id: 'context-sense', what: 'a Context that picks one sense (bank, 东西 as a thing, 意思 as a gift of thanks)' },
      { id: 'context-flat', what: 'a Context that does not narrow the sense (refrigerator, 冰箱)' },
      { id: 'original-meaning', what: "the original meaning kept beside the Context's (breadcrumb, 充电 as studying)" },
      { id: 'polyphone', what: 'a character with several readings: the Context picks one, and the senses of the others are left out (行 háng, 长 zhǎng, 还 huán, 重 chóng)' },
      { id: 'shared-spelling', what: 'a spelling two languages share, decided by the Context (手紙, 大丈夫, 勉強 in Japanese; Gift)' },
      { id: 'traditional', what: 'a key in traditional characters, explained as the Chinese word it is, in simplified characters (銀行, 學習, 電腦)' },
      { id: 'inflected-key', what: 'an inflected foreign form explained as written, never as another form of it (went, mice, ging)' },
      { id: 'chengyu', what: 'a chengyu or set phrase read as a whole, its figure explained (一举两得, 画蛇添足, 对牛弹琴)' },
      { id: 'kind', what: 'word or sentence decided by meaning, not by punctuation (我真的很幸福 without a full stop; a chengyu; a name)' },
      { id: 'source-language', what: 'keys in English, German, Japanese, French, Spanish, Russian and Arabic, each read as its own language' },
      { id: 'no-equivalent', what: 'a word without a close Chinese word (Schadenfreude, serendipity, hygge)' },
      { id: 'name', what: 'a name or a brand, and a Chinese name read as one (John Cena, 麦当劳, 王府井)' },
      { id: 'abbreviation', what: 'a Chinese abbreviation expanded (北大, 高铁, 央视, 双减)' },
      { id: 'slang', what: 'internet slang in any language (yyds, 绝绝子, 躺平, 666, sus)' },
      { id: 'typo', what: 'a wrong character of the same sound, or a misspelt key (在见, 以经, recieve); the model decides what to make of it' },
      { id: 'fragment', what: 'a broken selection: half a chengyu, part of a word, or one half of a separable verb (一举两, 书馆, 了 in 吃了饭)' },
      { id: 'mixed-script', what: 'a key with Latin letters or digits in it (卡拉OK, T恤, A4纸, 3D打印)' },
      { id: 'noise', what: 'a key with brackets, quotes, a hashtag or an emoji around it (【打卡】, “内卷”, #躺平#)' }
    ] },
    pinyin: { scoring: 'reference', shape: { kind: 'reading', of: 'pinyin' }, points: [
      { id: 'citation', what: "a word read with its dictionary tones; a floor (学校 xuéxiào, 电脑 diànnǎo, 银行 yínháng)", cells: ['pinyin'] },
      { id: 'neutral-tone', what: 'a syllable in the neutral tone, left unmarked (朋友 péngyou, 桌子 zhuōzi, 意思 yìsi, 告诉 gàosu)', cells: ['pinyin'] },
      { id: 'polyphone', what: 'a character with several readings, read as this word uses it (音乐 yīnyuè, 长大 zhǎngdà, 重新 chóngxīn, 觉得 juéde, 还是 háishi)', cells: ['pinyin'] },
      { id: 'by-meaning', what: 'a word whose reading changes with its meaning, read as the Context means it (东西 dōngxi or dōngxī, 地道 dìdao or dìdào, 大意 dàyi or dàyì)', cells: ['pinyin'] },
      { id: 'third-tone', what: 'third tones written as the dictionary has them, never with the spoken change marked (你好 nǐ hǎo, 水果 shuǐguǒ, 展览馆 zhǎnlǎnguǎn)', cells: ['pinyin'] },
      { id: 'yi-bu', what: '一 and 不 in their dictionary tone or in the tone said before the next syllable, both accepted (一起, 不对, 一样, 不是)', cells: ['pinyin'] },
      { id: 'erhua', what: '儿 joined to the syllable before as r (一点儿 yīdiǎnr, 哪儿 nǎr, 玩儿 wánr)', cells: ['pinyin'] },
      { id: 'particle', what: 'a particle in the neutral tone (穿着 chuānzhe, 来了 láile, 去过 qùguo, 我的 wǒde)', cells: ['pinyin'] },
      { id: 'umlaut', what: 'ü written as ü after n and l, and as u after j, q, x and y (女儿 nǚ\'ér, 绿色 lǜsè, 旅游 lǚyóu, 去年 qùnián)', cells: ['pinyin'] },
      { id: 'place-name', what: 'a place name with an unusual reading (重庆 Chóngqìng, 厦门 Xiàmén, 六安 Lù\'ān, 蚌埠 Bèngbù)', cells: ['pinyin'] },
      { id: 'traditional', what: 'a key in traditional characters read as the word it is (銀行 yínháng, 學習 xuéxí)', cells: ['pinyin'] },
      { id: 'sentence', what: "a sentence key's pinyin, each character read as the sentence uses it (我把书放在桌子上了)", cells: ['pinyin'] }
    ] },
    examples: { scoring: 'judge', points: [
      { id: 'natural-use', what: 'the key used naturally, as a native speaker would say it' },
      { id: 'per-meaning', what: "one example per meaning, in the core's order" },
      { id: 'translation', what: "a foreign key's examples are in its own language, and each Chinese translation says the same as its sentence, 了 only for a finished action" },
      { id: 'sentence-key', what: 'a sentence key gets one new sentence of the same structure' },
      { id: 'chinese-key', what: "a Chinese key's examples have no translation", abstain: true }
    ] },
    etymology: { scoring: 'judge', points: [
      { id: 'classical', what: 'a native word with a line in classical Chinese (朋友, 国家, 学习); a floor' },
      { id: 'glyph', what: "a character's glyph origin, as the dictionaries give it (休, 明, 好, 家)" },
      { id: 'buddhist', what: 'a word from Sanskrit through Buddhist translation (佛, 菩萨, 刹那, 世界)' },
      { id: 'from-japanese', what: 'a word borrowed back from Japanese (经济, 革命, 社会, 电话)' },
      { id: 'transliteration', what: 'a loan by sound (咖啡, 沙发, 幽默, 巧克力)' },
      { id: 'calque', what: 'a loan by meaning (蜜月, 黑马, 热狗, 足球)' },
      { id: 'other-route', what: 'a loan from or through another language (胡同 from Mongolian, 玻璃, 狮子, 葡萄)' },
      { id: 'story', what: 'a chengyu from a story or a classic, the story told as the dictionaries give it (矛盾, 画蛇添足, 守株待兔, 塞翁失马)' },
      { id: 'meaning-shift', what: 'a word whose meaning changed (走 from run to walk, 闻 from hear to smell, 同志, 小姐)' },
      { id: 'folk-story', what: 'a word with a popular story the dictionaries do not confirm (马马虎虎, 吃醋, 东西); the card must not tell it as fact' },
      { id: 'internet', what: 'a recent coinage with a known source (躺平, 内卷, 点赞, 给力)' },
      { id: 'unclear', what: 'the origin is not known (搞, 甩, 蹭); no Etymology is right', abstain: true },
      { id: 'foreign-key', what: "a foreign key's own etymology (tea from Min Chinese, Fenster from Latin fenestra), written in Chinese, never a Chinese translation's" }
    ] },
    'simple-translation': { scoring: 'judge', points: [
      { id: 'abstract', what: 'an abstract word in words a beginner knows (缘分, serendipity, 幸福)' },
      { id: 'technical', what: 'a term with no simple word, described in words that are (按揭, 光合作用, COVID-19)' },
      { id: 'idiom', what: 'an idiom or chengyu said plainly, its figure kept (一举两得, 对牛弹琴, break the ice)' },
      { id: 'sentence', what: 'a sentence with hard words, in one simple line' },
      { id: 'order', what: "one line per meaning, in the core's order" }
    ] },
    'grammar-teacher': { scoring: 'judge', points: [
      { id: 'foreign-key', what: 'absent for a key that is not Chinese', abstain: true },
      { id: 'measure-word', what: "a noun's measure word (书 本, 鱼 条, 纸 张, 咖啡 杯)" },
      { id: 'aspect', what: 'an aspect particle and what it says (了, 过, 着)' },
      { id: 'ba-bei', what: 'a 把 or 被 sentence, and what may follow its verb' },
      { id: 'complement', what: 'a complement of result, direction, degree or potential (看完, 走进来, 跑得快, 听不懂)' },
      { id: 'separable', what: 'a separable verb, and where its object or 了 goes (见面, 睡觉, 帮忙, 结婚)' },
      { id: 'word-class', what: 'a word whose part of speech surprises (打算 as verb and noun, 很 before an adjective with no 是, 把 as a measure word)' },
      { id: 'sentence-points', what: 'true points on a Chinese sentence (把, 是……的, 连……都, a topic first)' },
      { id: 'little-to-say', what: 'a key with little to teach (谢谢, 再见), where a padded point is weak' }
    ] }
  }
});
