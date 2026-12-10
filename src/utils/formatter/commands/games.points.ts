import { Command, Interaction, Structures } from 'detritus-client';
import { Markup } from 'detritus-client/lib/utils';

import { fetchGamePointsUser } from '../../../api';
import { RestResponsesRaw } from '../../../api/types';
import { GAME_POINTS_DAILY_CAP, GamePointsGames } from '../../../constants';
import CommunitySettingsStore from '../../../stores/communitysettings';
import UserStore from '../../../stores/users';
import { displayDetail, displayDetails, displayDetailsLine, displayReply, formatPremiumBadge, formatPremiumTierLink } from '../../../utils';
import { getTranslator, TranslationKey, Translator } from '../../i18n';


export const COMMAND_ID = 'games.points';

// each game's line under the totals, in this order
export const GAME_NAMES: Record<GamePointsGames, TranslationKey> = {
  [GamePointsGames.FLAG_GUESSER]: 'games_points.game.flag_guesser',
  [GamePointsGames.LETTER_TRAIL]: 'games_points.game.letter_trail',
  [GamePointsGames.DROP_FOUR]: 'games_points.game.drop_four',
  [GamePointsGames.MANCALA]: 'games_points.game.mancala',
  [GamePointsGames.SPILL]: 'games_points.game.spill',
  [GamePointsGames.DURAK]: 'games_points.game.durak',
  [GamePointsGames.WILD_EIGHTS]: 'games_points.game.wild_eights',
  [GamePointsGames.CLEAR_GROUND]: 'games_points.game.clear_ground',
  [GamePointsGames.CHECKERS]: 'games_points.game.checkers',
  [GamePointsGames.CHESS]: 'games_points.game.chess',
  [GamePointsGames.DOMINOES]: 'games_points.game.dominoes',
  [GamePointsGames.OKEY]: 'games_points.game.okey',
  [GamePointsGames.CUP_TOSS]: 'games_points.game.cup_toss',
  [GamePointsGames.DOTS_BOXES]: 'games_points.game.dots_boxes',
  [GamePointsGames.SEA_BATTLE]: 'games_points.game.sea_battle',
  [GamePointsGames.POOL]: 'games_points.game.pool',
  [GamePointsGames.POKER]: 'games_points.game.poker',
  [GamePointsGames.BLACKJACK]: 'games_points.game.blackjack',
  [GamePointsGames.DARTS]: 'games_points.game.darts',
  [GamePointsGames.ARCHERY]: 'games_points.game.archery',
  [GamePointsGames.BACKWATER]: 'games_points.game.backwater',
  [GamePointsGames.MAHJONG_HK]: 'games_points.game.mahjong_hk',
  [GamePointsGames.RIICHI]: 'games_points.game.riichi',
  [GamePointsGames.RUMMAGE]: 'games_points.game.rummage',
  [GamePointsGames.WORD_DUEL]: 'games_points.game.word_duel',
  [GamePointsGames.HANGMAN]: 'games_points.game.hangman',
  [GamePointsGames.TIC_TAC_TOE]: 'games_points.game.tic_tac_toe',
  [GamePointsGames.REVERSI]: 'games_points.game.reversi',
  [GamePointsGames.MARTIAL_GRID]: 'games_points.game.martial_grid',
  [GamePointsGames.WALL_MAZE]: 'games_points.game.wall_maze',
  [GamePointsGames.STAR_CLUSTER_BALL]: 'games_points.game.star_cluster_ball',
  [GamePointsGames.BOWLING]: 'games_points.game.bowling',
  [GamePointsGames.CORNHOLE]: 'games_points.game.cornhole',
  [GamePointsGames.LAWN_DARTS]: 'games_points.game.lawn_darts',
  [GamePointsGames.BOCCE]: 'games_points.game.bocce',
  [GamePointsGames.KUBB]: 'games_points.game.kubb',
  [GamePointsGames.BINGO]: 'games_points.game.bingo',
  [GamePointsGames.PIP_POND]: 'games_points.game.pip_pond',
  [GamePointsGames.REALM_TABLE]: 'games_points.game.realm_table',
  [GamePointsGames.LETTER_HEAP]: 'games_points.game.letter_heap',
  [GamePointsGames.CROSSINGS]: 'games_points.game.crossings',
  [GamePointsGames.IMAGINE]: 'games_points.game.imagine',
  [GamePointsGames.CUE_CARDS]: 'games_points.game.cue_cards',
  [GamePointsGames.KONO]: 'games_points.game.kono',
  [GamePointsGames.GO_FISH]: 'games_points.game.go_fish',
  [GamePointsGames.SUNGKA]: 'games_points.game.sungka',
  [GamePointsGames.PRESIDENT]: 'games_points.game.president',
  [GamePointsGames.BIG_TWO]: 'games_points.game.big_two',
  [GamePointsGames.TIEN_LEN]: 'games_points.game.tien_len',
  [GamePointsGames.WHIST]: 'games_points.game.whist',
  [GamePointsGames.HEARTS]: 'games_points.game.hearts',
  [GamePointsGames.SPADES]: 'games_points.game.spades',
  [GamePointsGames.EUCHRE]: 'games_points.game.euchre',
  [GamePointsGames.TARNEEB]: 'games_points.game.tarneeb',
  [GamePointsGames.TRIX]: 'games_points.game.trix',
  [GamePointsGames.BRISCOLA]: 'games_points.game.briscola',
  [GamePointsGames.SUECA]: 'games_points.game.sueca',
  [GamePointsGames.TUTE]: 'games_points.game.tute',
  [GamePointsGames.TWENTY_NINE]: 'games_points.game.twenty_nine',
  [GamePointsGames.TRUCO]: 'games_points.game.truco',
  [GamePointsGames.BELOTE]: 'games_points.game.belote',
  [GamePointsGames.SKAT]: 'games_points.game.skat',
  [GamePointsGames.RUMMY]: 'games_points.game.rummy',
  [GamePointsGames.CHINCHON]: 'games_points.game.chinchon',
  [GamePointsGames.CANASTA]: 'games_points.game.canasta',
  [GamePointsGames.BURACO]: 'games_points.game.buraco',
  [GamePointsGames.SCOPA]: 'games_points.game.scopa',
  [GamePointsGames.CRIBBAGE]: 'games_points.game.cribbage',
  [GamePointsGames.STAR_HOP]: 'games_points.game.star_hop',
  [GamePointsGames.XIANGQI]: 'games_points.game.xiangqi',
  [GamePointsGames.PRESS_RUN]: 'games_points.game.press_run',
  [GamePointsGames.PAI_GOW]: 'games_points.game.pai_gow',
  [GamePointsGames.BACCARAT]: 'games_points.game.baccarat',
  [GamePointsGames.ANDAR_BAHAR]: 'games_points.game.andar_bahar',
  [GamePointsGames.TEEN_PATTI]: 'games_points.game.teen_patti',
  [GamePointsGames.STUMP]: 'games_points.game.stump',
  [GamePointsGames.CHEAT]: 'games_points.game.cheat',
  [GamePointsGames.PALACE]: 'games_points.game.palace',
  [GamePointsGames.DOU_DIZHU]: 'games_points.game.dou_dizhu',
  [GamePointsGames.SPOONS]: 'games_points.game.spoons',
  [GamePointsGames.SPEED]: 'games_points.game.speed',
  [GamePointsGames.GATE_RUSH]: 'games_points.game.gate_rush',
  [GamePointsGames.SLAP_STACK]: 'games_points.game.slap_stack',
  [GamePointsGames.WAR]: 'games_points.game.war',
  [GamePointsGames.OLD_MAID]: 'games_points.game.old_maid',
  [GamePointsGames.BACKGAMMON]: 'games_points.game.backgammon',
  [GamePointsGames.BADUK]: 'games_points.game.baduk',
  [GamePointsGames.BRIDGE]: 'games_points.game.bridge',
  [GamePointsGames.HANAFUDA]: 'games_points.game.hanafuda',
  [GamePointsGames.AIR_HOCKEY]: 'games_points.game.air_hockey',
  [GamePointsGames.DIE_TOSS]: 'games_points.game.die_toss',
  [GamePointsGames.FOUR_SQUARE]: 'games_points.game.four_square',
  [GamePointsGames.ROUNDNET]: 'games_points.game.roundnet',
  [GamePointsGames.TETHERBALL]: 'games_points.game.tetherball',
};

// games only NotSoBot's owners play for now: their line shows only when an owner asks
const OWNERS_ONLY_GAMES: ReadonlySet<GamePointsGames> = new Set([
  GamePointsGames.IMAGINE,
  GamePointsGames.CUE_CARDS,
  GamePointsGames.TARNEEB,
  GamePointsGames.TRIX,
  GamePointsGames.BRISCOLA,
  GamePointsGames.SUECA,
  GamePointsGames.TUTE,
  GamePointsGames.TWENTY_NINE,
  GamePointsGames.BELOTE,
  GamePointsGames.SKAT,
  GamePointsGames.CANASTA,
  GamePointsGames.BURACO,
  GamePointsGames.STUMP,
  GamePointsGames.SPEED,
  GamePointsGames.GATE_RUSH,
  GamePointsGames.SLAP_STACK,
  GamePointsGames.BACKGAMMON,
  GamePointsGames.BADUK,
  GamePointsGames.BRIDGE,
  GamePointsGames.HANAFUDA,
  GamePointsGames.AIR_HOCKEY,
  GamePointsGames.DIE_TOSS,
  GamePointsGames.FOUR_SQUARE,
  GamePointsGames.ROUNDNET,
  GamePointsGames.TETHERBALL,
]);

// the table games score by result (a win, tie or loss, or a place), so their best score says nothing
const FIXED_SCORE_GAMES: Array<GamePointsGames> = [
  GamePointsGames.DROP_FOUR,
  GamePointsGames.MANCALA,
  GamePointsGames.SPILL,
  GamePointsGames.DURAK,
  GamePointsGames.WILD_EIGHTS,
  GamePointsGames.CHECKERS,
  GamePointsGames.CHESS,
  GamePointsGames.DOMINOES,
  GamePointsGames.OKEY,
  GamePointsGames.CUP_TOSS,
  GamePointsGames.DOTS_BOXES,
  GamePointsGames.SEA_BATTLE,
  GamePointsGames.POOL,
  GamePointsGames.POKER,
  GamePointsGames.BLACKJACK,
  GamePointsGames.DARTS,
  GamePointsGames.ARCHERY,
  GamePointsGames.BACKWATER,
  GamePointsGames.MAHJONG_HK,
  GamePointsGames.RIICHI,
  GamePointsGames.STAR_CLUSTER_BALL,
  GamePointsGames.TIC_TAC_TOE,
  GamePointsGames.REVERSI,
  GamePointsGames.MARTIAL_GRID,
  GamePointsGames.WALL_MAZE,
  GamePointsGames.CORNHOLE,
  GamePointsGames.LAWN_DARTS,
  GamePointsGames.BOCCE,
  GamePointsGames.KUBB,
  GamePointsGames.BINGO,
  GamePointsGames.PIP_POND,
  GamePointsGames.REALM_TABLE,
  GamePointsGames.CROSSINGS,
  GamePointsGames.KONO,
  GamePointsGames.GO_FISH,
  GamePointsGames.SUNGKA,
  GamePointsGames.PRESIDENT,
  GamePointsGames.BIG_TWO,
  GamePointsGames.TIEN_LEN,
  GamePointsGames.WHIST,
  GamePointsGames.HEARTS,
  GamePointsGames.SPADES,
  GamePointsGames.EUCHRE,
  GamePointsGames.TARNEEB,
  GamePointsGames.TRIX,
  GamePointsGames.BRISCOLA,
  GamePointsGames.SUECA,
  GamePointsGames.TUTE,
  GamePointsGames.TWENTY_NINE,
  GamePointsGames.TRUCO,
  GamePointsGames.BELOTE,
  GamePointsGames.SKAT,
  GamePointsGames.RUMMY,
  GamePointsGames.CHINCHON,
  GamePointsGames.CANASTA,
  GamePointsGames.BURACO,
  GamePointsGames.SCOPA,
  GamePointsGames.CRIBBAGE,
  GamePointsGames.STAR_HOP,
  GamePointsGames.XIANGQI,
  GamePointsGames.PAI_GOW,
  GamePointsGames.BACCARAT,
  GamePointsGames.ANDAR_BAHAR,
  GamePointsGames.TEEN_PATTI,
  GamePointsGames.STUMP,
  GamePointsGames.CHEAT,
  GamePointsGames.PALACE,
  GamePointsGames.DOU_DIZHU,
  GamePointsGames.SPOONS,
  GamePointsGames.SPEED,
  GamePointsGames.GATE_RUSH,
  GamePointsGames.SLAP_STACK,
  GamePointsGames.WAR,
  GamePointsGames.OLD_MAID,
  GamePointsGames.BACKGAMMON,
  GamePointsGames.BADUK,
  GamePointsGames.BRIDGE,
  GamePointsGames.HANAFUDA,
  GamePointsGames.AIR_HOCKEY,
  GamePointsGames.DIE_TOSS,
  GamePointsGames.FOUR_SQUARE,
  GamePointsGames.ROUNDNET,
  GamePointsGames.TETHERBALL,
];

export interface CommandArgs {
  user: Structures.Member | Structures.User,
}

// the games whose record reads by place (Spill's, Dominoes', Okey's and Dots & Boxes' 2-4 players, Durak's, Crazy
// Eights' and Poker's 2-6, Spoons' and Stump's 2-8, the api's `places`), first to eighth
const PLACE_GAMES: Array<GamePointsGames> = [
  GamePointsGames.SPILL,
  GamePointsGames.DURAK,
  GamePointsGames.WILD_EIGHTS,
  GamePointsGames.DOMINOES,
  GamePointsGames.OKEY,
  GamePointsGames.DOTS_BOXES,
  GamePointsGames.POKER,
  GamePointsGames.BLACKJACK,
  GamePointsGames.BACKWATER,
  GamePointsGames.MAHJONG_HK,
  GamePointsGames.RIICHI,
  GamePointsGames.BOWLING,
  GamePointsGames.CROSSINGS,
  GamePointsGames.GO_FISH,
  GamePointsGames.PRESIDENT,
  GamePointsGames.BIG_TWO,
  GamePointsGames.TIEN_LEN,
  GamePointsGames.WHIST,
  GamePointsGames.HEARTS,
  GamePointsGames.SPADES,
  GamePointsGames.EUCHRE,
  GamePointsGames.TARNEEB,
  GamePointsGames.TRIX,
  GamePointsGames.BRISCOLA,
  GamePointsGames.SUECA,
  GamePointsGames.TUTE,
  GamePointsGames.TWENTY_NINE,
  GamePointsGames.TRUCO,
  GamePointsGames.BELOTE,
  GamePointsGames.SKAT,
  GamePointsGames.RUMMY,
  GamePointsGames.CHINCHON,
  GamePointsGames.CANASTA,
  GamePointsGames.BURACO,
  GamePointsGames.SCOPA,
  GamePointsGames.STAR_HOP,
  GamePointsGames.PAI_GOW,
  GamePointsGames.BACCARAT,
  GamePointsGames.ANDAR_BAHAR,
  GamePointsGames.TEEN_PATTI,
  GamePointsGames.STUMP,
  GamePointsGames.CHEAT,
  GamePointsGames.PALACE,
  GamePointsGames.DOU_DIZHU,
  GamePointsGames.SPOONS,
  GamePointsGames.SLAP_STACK,
  GamePointsGames.OLD_MAID,
  GamePointsGames.BRIDGE,
  GamePointsGames.HANAFUDA,
  GamePointsGames.FOUR_SQUARE,
];
const PLACE_KEYS: Array<TranslationKey> = [
  'games_points.record.place_1',
  'games_points.record.place_2',
  'games_points.record.place_3',
  'games_points.record.place_4',
  'games_points.record.place_5',
  'games_points.record.place_6',
  'games_points.record.place_7',
  'games_points.record.place_8',
];
// Poker showdown hand category id (0..9, `poker_hands.CATEGORIES`)
const POKER_HAND_KEYS: Array<TranslationKey> = [
  'games_points.stats.poker_hand_high_card',
  'games_points.stats.poker_hand_pair',
  'games_points.stats.poker_hand_two_pair',
  'games_points.stats.poker_hand_three_of_a_kind',
  'games_points.stats.poker_hand_straight',
  'games_points.stats.poker_hand_flush',
  'games_points.stats.poker_hand_full_house',
  'games_points.stats.poker_hand_four_of_a_kind',
  'games_points.stats.poker_hand_straight_flush',
  'games_points.stats.poker_hand_royal_flush',
];
// Teen Patti hand category id (0..5, `teen_patti_hands.CATEGORIES`)
const TEEN_PATTI_HAND_KEYS: Array<TranslationKey> = [
  'games_points.stats.poker_hand_high_card',
  'games_points.stats.poker_hand_pair',
  'games_points.stats.teen_patti_hand_colour',
  'games_points.stats.teen_patti_hand_sequence',
  'games_points.stats.teen_patti_hand_pure_sequence',
  'games_points.stats.teen_patti_hand_trail',
];

// a game's record on one line, like `12W • 5L • 1T • 2 left • 63% wins • streak 3 (best 7)`: wins/losses once a game
// had opponents, the rest only when there are any. The win rate counts every game with opponents (left ones too).
// Spill (3 or 4 players), Durak and Crazy Eights (up to 6) read their wins and losses by place instead, like
// `1st 3 • 2nd 2 • 3rd 1`: first always, the others they had (a shared first stays a tie)
function displayRecord(
  language: string,
  translate: Translator['translate'],
  game: GamePointsGames,
  entry: RestResponsesRaw.GameStatsEntry,
): string {
  const count = (value: number) => value.toLocaleString(language);
  const played = entry.wins + entry.losses + entry.ties + entry.left;
  const rate = (played) ? (entry.wins / played).toLocaleString(language, {
    maximumFractionDigits: 0,
    style: 'percent',
  }) : null;
  const placed = PLACE_GAMES.includes(game);
  const places = (played && placed) ? PLACE_KEYS.map((key, index) => {
    const value = entry.places[String(index + 1)] || 0;
    return (index === 0 || value) && translate(key, {count: count(value)});
  }) : [];
  return displayDetailsLine([
    (played && !placed) && translate('games_points.record.wins', {count: count(entry.wins)}),
    (played && !placed) && translate('games_points.record.losses', {count: count(entry.losses)}),
    ...places,
    (entry.ties) && translate('games_points.record.ties', {count: count(entry.ties)}),
    (entry.left) && translate('games_points.record.left', {count: count(entry.left)}),
    (entry.solo) && translate('games_points.record.solo', {count: count(entry.solo)}),
    (rate) && translate('games_points.record.win_rate', {percent: rate}),
    (entry.best_win_streak) && translate('games_points.record.streak', {
      best: count(entry.best_win_streak),
      streak: count(entry.win_streak),
    }),
  ]);
}

// a game's own stats as small text, missing ones are skipped. The table games' best score isn't shown, their scores are
// fixed (`FIXED_SCORE_GAMES`)
function displayGameStats(
  language: string,
  translate: Translator['translate'],
  game: GamePointsGames,
  entry: RestResponsesRaw.GameStatsEntry,
): string {
  const stats = entry.stats;
  const count = (key: TranslationKey, value: number | undefined) => {
    return (value !== undefined) ? displayDetail(translate(key), value.toLocaleString(language)) : null;
  };
  const details: Array<null | string> = [];
  switch (game) {
    case GamePointsGames.FLAG_GUESSER: {
      details.push(
        count('games_points.stats.named', stats.named),
        count('games_points.stats.firsts', stats.firsts),
        count('games_points.stats.best_streak', stats.best_streak),
      );
      if (stats.fastest_ms !== undefined) {
        const seconds = (stats.fastest_ms / 1000).toLocaleString(language, {
          maximumFractionDigits: 1,
          minimumFractionDigits: 1,
        });
        const fastest = translate('games_points.stats.seconds', {seconds});
        details.push(displayDetail(translate('games_points.stats.fastest'), fastest));
      }
    }; break;
    case GamePointsGames.LETTER_TRAIL: {
      details.push(
        count('games_points.stats.words', stats.words),
        count('games_points.stats.only_you', stats.only_you),
        (stats.longest_word) ? displayDetail(
          translate('games_points.stats.longest_word'),
          Markup.escape.all(stats.longest_word),
        ) : null,
      );
    }; break;
    case GamePointsGames.DROP_FOUR: {
      details.push(
        count('games_points.stats.moves', stats.moves),
        count('games_points.stats.fastest_win', stats.fastest_win),
      );
    }; break;
    case GamePointsGames.MANCALA: {
      details.push(
        count('games_points.stats.captures', stats.captures),
        count('games_points.stats.extra_turns', stats.extra_turns),
        count('games_points.stats.best_margin', stats.best_margin),
        count('games_points.stats.fastest_win', stats.fastest_win),
      );
    }; break;
    case GamePointsGames.SPILL: {
      details.push(
        count('games_points.stats.best_cells', stats.best_cells),
        count('games_points.stats.biggest_grab', stats.biggest_grab),
        count('games_points.stats.fastest_win', stats.fastest_win),
      );
    }; break;
    case GamePointsGames.DURAK: {
      details.push(
        count('games_points.stats.times_fool', stats.times_fool),
        count('games_points.stats.out_first', stats.out_first),
        count('games_points.stats.bouts_defended', stats.bouts_defended),
        count('games_points.stats.transfers', stats.transfers),
        (stats.best_fool_free_streak) ? displayDetail(
          translate('games_points.stats.fool_free_streak'),
          translate('games_points.stats.streak_best', {
            best: stats.best_fool_free_streak.toLocaleString(language),
            streak: (stats.fool_free_streak || 0).toLocaleString(language),
          }),
        ) : null,
      );
    }; break;
    case GamePointsGames.WILD_EIGHTS: {
      // the team lines only once they played Team play (the api leaves them out of other matches)
      details.push(
        count('games_points.stats.hands_won', stats.hands_won),
        count('games_points.stats.cards_drawn_on_others', stats.cards_drawn_on_others),
        count('games_points.stats.last_card_catches', stats.last_card_catches),
        count('games_points.stats.wilds_played', stats.wilds_played),
        count('games_points.stats.team_wins', stats.team_wins),
        count('games_points.stats.partner_finishes', stats.partner_finishes),
      );
    }; break;
    case GamePointsGames.CLEAR_GROUND: {
      // race boards only (solo boards are the browser's): the quickest clear per size, hits' penalties in
      details.push(
        count('games_points.stats.boards_cleared', stats.boards_cleared),
        count('games_points.stats.no_mark_clears', stats.no_mark_clears),
      );
      const times: Array<[TranslationKey, number | undefined]> = [
        ['games_points.stats.best_time_small', stats.best_time_small],
        ['games_points.stats.best_time_medium', stats.best_time_medium],
        ['games_points.stats.best_time_tall', stats.best_time_tall],
        ['games_points.stats.best_time_large', stats.best_time_large],
      ];
      for (const [key, ms] of times) {
        if (ms !== undefined) {
          const seconds = (ms / 1000).toLocaleString(language, {
            maximumFractionDigits: 1,
            minimumFractionDigits: 1,
          });
          details.push(displayDetail(translate(key), translate('games_points.stats.seconds', {seconds})));
        }
      }
    }; break;
    case GamePointsGames.CHECKERS: {
      details.push(
        count('games_points.stats.pieces_taken', stats.captures),
        count('games_points.stats.kings_crowned', stats.kings),
        count('games_points.stats.best_jump', stats.best_jump),
        count('games_points.stats.fastest_win', stats.fastest_win),
      );
    }; break;
    case GamePointsGames.CHESS: {
      details.push(
        count('games_points.stats.pieces_taken', stats.captures),
        count('games_points.stats.chess_checks', stats.checks),
        count('games_points.stats.chess_promotions', stats.promotions),
        count('games_points.stats.chess_castles', stats.castles),
        count('games_points.stats.chess_checkmates', stats.checkmates),
        count('games_points.stats.fastest_win', stats.fastest_win),
      );
    }; break;
    case GamePointsGames.DOMINOES: {
      // the All Fives lines only once they played All Fives, the team line only once they played Team play (the api
      // leaves them out of other matches)
      details.push(
        count('games_points.stats.hands_won', stats.hands_won),
        count('games_points.stats.went_out', stats.dominoes),
        count('games_points.stats.blocks_won', stats.blocks_won),
        count('games_points.stats.best_score_play', stats.best_score_play),
        count('games_points.stats.fives_points', stats.fives_points),
        count('games_points.stats.team_wins', stats.team_wins),
      );
    }; break;
    case GamePointsGames.OKEY: {
      details.push(
        count('games_points.stats.hands_won', stats.hands_won),
        count('games_points.stats.okey_finishes', stats.okey_finishes),
        count('games_points.stats.pairs_finishes', stats.pairs_finishes),
        count('games_points.stats.indicator_shows', stats.indicator_shows),
        count('games_points.stats.fastest_finish', stats.fastest_finish),
      );
    }; break;
    case GamePointsGames.CUP_TOSS: {
      details.push(
        count('games_points.stats.balls_thrown', stats.throws),
        count('games_points.stats.cups_sunk', stats.cups_hit),
        count('games_points.stats.balls_back', stats.balls_back),
        count('games_points.stats.overtime_wins', stats.overtime_wins),
        count('games_points.stats.cup_streak', stats.best_streak),
      );
    }; break;
    case GamePointsGames.DOTS_BOXES: {
      details.push(
        count('games_points.stats.boxes_taken', stats.boxes),
        count('games_points.stats.best_chain', stats.best_chain),
        count('games_points.stats.double_boxes', stats.double_boxes),
        count('games_points.stats.fastest_win', stats.fastest_win),
      );
    }; break;
    case GamePointsGames.SEA_BATTLE: {
      // accuracy: the best hit rate of a won match of 20+ of their own shots, a whole percent
      details.push(
        count('games_points.stats.shots_fired', stats.shots),
        count('games_points.stats.shots_hit', stats.hits),
        count('games_points.stats.ships_sunk', stats.sunk),
        (stats.best_accuracy !== undefined) ? displayDetail(
          translate('games_points.stats.best_accuracy'),
          (stats.best_accuracy / 100).toLocaleString(language, {style: 'percent'}),
        ) : null,
        count('games_points.stats.fewest_shots_win', stats.fewest_shots_win),
      );
    }; break;
    case GamePointsGames.POOL: {
      details.push(
        count('games_points.stats.shots_taken', stats.shots),
        count('games_points.stats.balls_potted', stats.balls_potted),
        count('games_points.stats.racks_won', stats.racks_won),
        count('games_points.stats.break_and_runs', stats.break_and_runs),
        count('games_points.stats.pool_run', stats.best_run),
        count('games_points.stats.scratches', stats.scratches),
      );
    }; break;
    case GamePointsGames.POKER: {
      const bestHandKey = (stats.best_hand !== undefined) ? POKER_HAND_KEYS[stats.best_hand] : undefined;
      details.push(
        count('games_points.stats.hands_won', stats.hands_won),
        count('games_points.stats.poker_biggest_pot', stats.biggest_pot),
        (bestHandKey) ? displayDetail(translate('games_points.stats.poker_best_hand'), translate(bestHandKey)) : null,
        count('games_points.stats.poker_showdowns_won', stats.showdowns_won),
        count('games_points.stats.poker_knockouts', stats.knockouts),
        count('games_points.stats.poker_all_ins_won', stats.all_ins_won),
      );
    }; break;
    case GamePointsGames.BLACKJACK: {
      details.push(
        count('games_points.stats.hands_won', stats.hands_won),
        count('games_points.stats.blackjack_blackjacks', stats.blackjacks),
        count('games_points.stats.blackjack_biggest_win', stats.biggest_win),
        count('games_points.stats.blackjack_splits_won', stats.splits_won),
        count('games_points.stats.blackjack_doubles_won', stats.doubles_won),
        count('games_points.stats.blackjack_bonus_hits', stats.bonus_hits),
      );
    }; break;
    case GamePointsGames.ARCHERY: {
      details.push(
        count('games_points.stats.archery_arrows', stats.arrows),
        count('games_points.stats.archery_tens', stats.tens),
        count('games_points.stats.archery_xs', stats.xs),
        count('games_points.stats.archery_best_end', stats.best_end),
        count('games_points.stats.archery_best_match', stats.best_match),
        count('games_points.stats.archery_shootoff_wins', stats.shootoff_wins),
      );
    }; break;
    case GamePointsGames.DARTS: {
      details.push(
        count('games_points.stats.darts_thrown', stats.darts),
        count('games_points.stats.darts_three_dart_avg', stats.three_dart_avg),
        count('games_points.stats.darts_checkouts', stats.checkouts),
        count('games_points.stats.darts_highest_checkout', stats.highest_checkout),
        count('games_points.stats.darts_ton_80s', stats.ton_80s),
        count('games_points.stats.darts_legs_won', stats.legs_won),
      );
    }; break;
    case GamePointsGames.BACKWATER: {
      details.push(
        count('games_points.stats.backwater_stilts', stats.stilts),
        count('games_points.stats.backwater_lodges', stats.lodges),
        count('games_points.stats.backwater_contracts', stats.contracts),
        count('games_points.stats.backwater_trades', stats.trades_made),
        count('games_points.stats.backwater_levee', stats.levee_given),
        count('games_points.stats.backwater_team_wins', stats.team_wins),
      );
    }; break;
    case GamePointsGames.MAHJONG_HK: {
      details.push(
        count('games_points.stats.hands_won', stats.hands_won),
        count('games_points.stats.mahjong_hk_self_draws', stats.self_draws),
        count('games_points.stats.mahjong_hk_dealt_in', stats.dealt_in),
        count('games_points.stats.mahjong_hk_best_faan', stats.best_faan),
        count('games_points.stats.mahjong_hk_limit_hands', stats.limit_hands),
        count('games_points.stats.mahjong_hk_kongs', stats.kongs),
        count('games_points.stats.mahjong_hk_robbed_kongs', stats.robbed_kongs),
        count('games_points.stats.mahjong_hk_dealer_repeats', stats.dealer_repeats),
      );
    }; break;
    case GamePointsGames.RIICHI: {
      details.push(
        count('games_points.stats.hands_won', stats.hands_won),
        count('games_points.stats.riichi_ron_wins', stats.ron_wins),
        count('games_points.stats.riichi_tsumo_wins', stats.tsumo_wins),
        count('games_points.stats.riichi_deal_ins', stats.deal_ins),
        count('games_points.stats.riichi_riichis', stats.riichis),
        count('games_points.stats.riichi_biggest_win', stats.biggest_win),
        count('games_points.stats.riichi_yakuman', stats.yakuman),
      );
    }; break;
    case GamePointsGames.RUMMAGE: {
      details.push(
        count('games_points.stats.rummage_objects_found', stats.objects_found),
        count('games_points.stats.rummage_first_finds', stats.first_finds),
        count('games_points.stats.rummage_no_hint_scenes', stats.no_hint_scenes),
      );
      if (stats.best_scene_ms !== undefined) {
        const seconds = (stats.best_scene_ms / 1000).toLocaleString(language, {
          maximumFractionDigits: 1,
          minimumFractionDigits: 1,
        });
        details.push(displayDetail(translate('games_points.stats.rummage_best_scene'), translate('games_points.stats.seconds', {seconds})));
      }
    }; break;
    case GamePointsGames.WORD_DUEL: {
      details.push(
        count('games_points.stats.word_duel_words_solved', stats.words_solved),
        count('games_points.stats.word_duel_first_solves', stats.first_solves),
        count('games_points.stats.word_duel_fewest_guesses', stats.fewest_guesses),
        count('games_points.stats.word_duel_clean_rounds', stats.clean_rounds),
      );
      if (stats.fastest_solve_ms !== undefined) {
        const seconds = (stats.fastest_solve_ms / 1000).toLocaleString(language, {
          maximumFractionDigits: 1,
          minimumFractionDigits: 1,
        });
        details.push(displayDetail(translate('games_points.stats.word_duel_fastest_solve'), translate('games_points.stats.seconds', {seconds})));
      }
    }; break;
    case GamePointsGames.LETTER_HEAP: {
      details.push(
        count('games_points.stats.letter_heap_rounds_won', stats.rounds_won),
        count('games_points.stats.letter_heap_wrong_calls', stats.wrong_calls),
        (stats.longest_word) ? displayDetail(
          translate('games_points.stats.longest_word'),
          Markup.escape.all(stats.longest_word),
        ) : null,
      );
      if (stats.fastest_out_ms !== undefined) {
        const seconds = (stats.fastest_out_ms / 1000).toLocaleString(language, {
          maximumFractionDigits: 1,
          minimumFractionDigits: 1,
        });
        details.push(displayDetail(translate('games_points.stats.letter_heap_fastest_out'), translate('games_points.stats.seconds', {seconds})));
      }
    }; break;
    case GamePointsGames.CROSSINGS: {
      details.push(
        count('games_points.stats.crossings_best_play', stats.best_play),
        count('games_points.stats.crossings_highest_game', stats.highest_game),
        (stats.longest_word) ? displayDetail(
          translate('games_points.stats.longest_word'),
          Markup.escape.all(stats.longest_word),
        ) : null,
        count('games_points.stats.crossings_seven_tile_plays', stats.seven_tile_plays),
      );
    }; break;
    case GamePointsGames.HANGMAN: {
      details.push(
        count('games_points.stats.hangman_words_solved', stats.words_solved),
        count('games_points.stats.hangman_perfect_solves', stats.perfect_solves),
        count('games_points.stats.hangman_bold_solves', stats.bold_solves),
        count('games_points.stats.hangman_letters_hit', stats.letters_hit),
        count('games_points.stats.hangman_best_streak', stats.best_streak),
        count('games_points.stats.hangman_words_stumped', stats.words_stumped),
      );
    }; break;
    case GamePointsGames.TIC_TAC_TOE: {
      details.push(
        count('games_points.stats.moves', stats.moves),
        count('games_points.stats.fastest_win', stats.fastest_win),
        count('games_points.stats.tic_tac_toe_swallows', stats.swallows),
        count('games_points.stats.tic_tac_toe_mini_boards_won', stats.mini_boards_won),
      );
    }; break;
    case GamePointsGames.REVERSI: {
      details.push(
        count('games_points.stats.moves', stats.moves),
        count('games_points.stats.fastest_win', stats.fastest_win),
        count('games_points.stats.reversi_discs_flipped', stats.discs_flipped),
        count('games_points.stats.reversi_biggest_flip', stats.biggest_flip),
        count('games_points.stats.reversi_corners_taken', stats.corners_taken),
        count('games_points.stats.best_margin', stats.best_margin),
        count('games_points.stats.reversi_shutouts', stats.shutouts),
      );
    }; break;
    case GamePointsGames.MARTIAL_GRID: {
      details.push(
        count('games_points.stats.moves', stats.moves),
        count('games_points.stats.fastest_win', stats.fastest_win),
        count('games_points.stats.captures', stats.captures),
        count('games_points.stats.martial_grid_shrine_wins', stats.shrine_wins),
        count('games_points.stats.martial_grid_master_kos', stats.master_kos),
      );
    }; break;
    case GamePointsGames.WALL_MAZE: {
      details.push(
        count('games_points.stats.moves', stats.moves),
        count('games_points.stats.fastest_win', stats.fastest_win),
        count('games_points.stats.wall_maze_walls_placed', stats.walls_placed),
        count('games_points.stats.wall_maze_jumps', stats.jumps),
        count('games_points.stats.wall_maze_walls_left_on_win', stats.walls_left_on_win),
      );
    }; break;
    case GamePointsGames.STAR_CLUSTER_BALL: {
      details.push(
        count('games_points.stats.balls_potted', stats.balls_potted),
        count('games_points.stats.star_cluster_ball_double_pots', stats.double_pots),
        count('games_points.stats.star_cluster_ball_triple_pots', stats.triple_pots),
        count('games_points.stats.star_cluster_ball_best_streak', stats.best_streak),
        count('games_points.stats.star_cluster_ball_best_half', stats.best_half),
        count('games_points.stats.star_cluster_ball_best_match', stats.best_match),
      );
    }; break;
    case GamePointsGames.IMAGINE: {
      details.push(
        count('games_points.stats.imagine_votes', stats.votes),
        count('games_points.stats.letter_heap_rounds_won', stats.round_wins),
        count('games_points.stats.imagine_entries', stats.entries),
      );
    }; break;
    case GamePointsGames.CUE_CARDS: {
      details.push(
        count('games_points.stats.letter_heap_rounds_won', stats.round_wins),
        count('games_points.stats.imagine_votes', stats.votes),
        count('games_points.stats.cue_cards_write_ins', stats.write_ins),
      );
    }; break;
    case GamePointsGames.KONO: {
      details.push(
        count('games_points.stats.moves', stats.moves),
        count('games_points.stats.fastest_win', stats.fastest_win),
        count('games_points.stats.pieces_taken', stats.captures),
        count('games_points.stats.kono_blocked_wins', stats.blocked_wins),
        count('games_points.stats.kono_count_out_wins', stats.count_out_wins),
        count('games_points.stats.games_won', stats.games_won),
      );
    }; break;
    case GamePointsGames.GO_FISH: {
      details.push(
        count('games_points.stats.go_fish_books', stats.books),
        count('games_points.stats.go_fish_big_catches', stats.big_catches),
        count('games_points.stats.go_fish_best_books', stats.best_books),
      );
    }; break;
    case GamePointsGames.SUNGKA: {
      details.push(
        count('games_points.stats.sungka_best_capture', stats.best_capture),
        count('games_points.stats.sungka_longest_chain', stats.longest_chain),
        count('games_points.stats.sungka_best_run', stats.best_run),
        count('games_points.stats.best_margin', stats.best_margin),
        count('games_points.stats.sungka_holes_burnt', stats.holes_burnt),
        count('games_points.stats.games_won', stats.games_won),
        count('games_points.stats.fastest_win', stats.fastest_win),
      );
    }; break;
    case GamePointsGames.PRESIDENT: {
      details.push(
        count('games_points.stats.president_hands_first', stats.hands_first),
        count('games_points.stats.president_hands_last', stats.hands_last),
        count('games_points.stats.president_revolutions', stats.revolutions),
      );
    }; break;
    case GamePointsGames.BIG_TWO: {
      details.push(
        count('games_points.stats.hands_won', stats.hands_won),
        count('games_points.stats.big_two_five_card_hands', stats.five_card_hands),
      );
    }; break;
    case GamePointsGames.TIEN_LEN: {
      details.push(
        count('games_points.stats.hands_won', stats.hands_won),
        count('games_points.stats.tien_len_chops', stats.chops),
        count('games_points.stats.tien_len_instant_wins', stats.instant_wins),
      );
    }; break;
    case GamePointsGames.WHIST: {
      details.push(
        count('games_points.stats.tricks_taken', stats.tricks_taken),
        count('games_points.stats.match_wins', stats.match_wins),
        count('games_points.stats.games_won', stats.games_won),
      );
    }; break;
    case GamePointsGames.SPADES: {
      details.push(
        count('games_points.stats.tricks_taken', stats.tricks_taken),
        count('games_points.stats.match_wins', stats.match_wins),
        count('games_points.stats.spades_nils_made', stats.nils_made),
        count('games_points.stats.spades_bags_taken', stats.bags_taken),
      );
    }; break;
    case GamePointsGames.HEARTS: {
      details.push(
        count('games_points.stats.hearts_moons_shot', stats.moons_shot),
        count('games_points.stats.hearts_queens_dodged', stats.queens_dodged),
      );
    }; break;
    case GamePointsGames.EUCHRE: {
      details.push(
        count('games_points.stats.tricks_taken', stats.tricks_taken),
        count('games_points.stats.match_wins', stats.match_wins),
        count('games_points.stats.euchre_marches', stats.marches),
        count('games_points.stats.euchre_loners', stats.loners),
      );
    }; break;
    case GamePointsGames.TARNEEB: {
      details.push(
        count('games_points.stats.tricks_taken', stats.tricks_taken),
        count('games_points.stats.match_wins', stats.match_wins),
        count('games_points.stats.tarneeb_top_bid_made', stats.top_bid_made),
      );
    }; break;
    case GamePointsGames.TRIX: {
      details.push(
        count('games_points.stats.tricks_taken', stats.tricks_taken),
        count('games_points.stats.match_wins', stats.match_wins),
        count('games_points.stats.trix_wins', stats.trix_wins),
        count('games_points.stats.trix_kingdoms_won', stats.kingdoms_won),
      );
    }; break;
    case GamePointsGames.BRISCOLA: {
      details.push(
        count('games_points.stats.tricks_taken', stats.tricks_taken),
        count('games_points.stats.match_wins', stats.match_wins),
        count('games_points.stats.hands_won', stats.hands_won),
      );
    }; break;
    case GamePointsGames.SUECA: {
      details.push(
        count('games_points.stats.tricks_taken', stats.tricks_taken),
        count('games_points.stats.match_wins', stats.match_wins),
        count('games_points.stats.sueca_marks', stats.marks),
        count('games_points.stats.sueca_bandeiras', stats.bandeiras),
      );
    }; break;
    case GamePointsGames.TUTE: {
      details.push(
        count('games_points.stats.tricks_taken', stats.tricks_taken),
        count('games_points.stats.match_wins', stats.match_wins),
        count('games_points.stats.hands_won', stats.hands_won),
        count('games_points.stats.tute_cantes', stats.cantes),
        count('games_points.stats.tute_tutes', stats.tutes),
      );
    }; break;
    case GamePointsGames.TRUCO: {
      details.push(
        count('games_points.stats.tricks_taken', stats.tricks_taken),
        count('games_points.stats.match_wins', stats.match_wins),
        count('games_points.stats.hands_won', stats.hands_won),
        count('games_points.stats.truco_trucos_won', stats.trucos_won),
        count('games_points.stats.truco_envidos_won', stats.envidos_won),
        count('games_points.stats.truco_best_envido', stats.best_envido),
      );
    }; break;
    case GamePointsGames.TWENTY_NINE: {
      details.push(
        count('games_points.stats.tricks_taken', stats.tricks_taken),
        count('games_points.stats.match_wins', stats.match_wins),
        count('games_points.stats.bids_made', stats.bids_made),
        count('games_points.stats.twenty_nine_pairs', stats.pairs),
      );
    }; break;
    case GamePointsGames.BELOTE: {
      details.push(
        count('games_points.stats.tricks_taken', stats.tricks_taken),
        count('games_points.stats.match_wins', stats.match_wins),
        count('games_points.stats.belote_contracts_made', stats.contracts_made),
        count('games_points.stats.belote_capots', stats.capots),
      );
    }; break;
    case GamePointsGames.SKAT: {
      details.push(
        count('games_points.stats.tricks_taken', stats.tricks_taken),
        count('games_points.stats.match_wins', stats.match_wins),
        count('games_points.stats.games_won', stats.games_won),
        count('games_points.stats.skat_grands_won', stats.grands_won),
      );
    }; break;
    case GamePointsGames.RUMMY: {
      details.push(
        count('games_points.stats.hands_won', stats.hands_won),
        count('games_points.stats.rummy_gins', stats.gins),
        count('games_points.stats.rummy_undercuts', stats.undercuts),
        count('games_points.stats.rummy_knocks', stats.knocks),
        count('games_points.stats.rummy_best_hand', stats.best_hand),
        count('games_points.stats.rummy_cards_dug', stats.cards_dug),
        count('games_points.stats.rummy_declarations', stats.declarations),
        count('games_points.stats.rummy_pools_won', stats.pools_won),
        count('games_points.stats.rummy_drops', stats.drops),
      );
    }; break;
    case GamePointsGames.CHINCHON: {
      details.push(
        count('games_points.stats.hands_won', stats.hands_won),
        count('games_points.stats.chinchon_closes', stats.closes),
        count('games_points.stats.chinchon_minus_tens', stats.minus_tens),
        count('games_points.stats.chinchon_chinchons', stats.chinchons),
      );
    }; break;
    case GamePointsGames.CANASTA: {
      details.push(
        count('games_points.stats.hands_won', stats.hands_won),
        count('games_points.stats.clean_canastas', stats.clean_canastas),
        count('games_points.stats.mixed_canastas', stats.mixed_canastas),
        count('games_points.stats.went_out', stats.went_out),
        count('games_points.stats.canasta_red_threes', stats.red_threes),
      );
    }; break;
    case GamePointsGames.BURACO: {
      details.push(
        count('games_points.stats.hands_won', stats.hands_won),
        count('games_points.stats.clean_canastas', stats.clean_canastas),
        count('games_points.stats.buraco_dirty_canastas', stats.dirty_canastas),
        count('games_points.stats.went_out', stats.went_out),
        count('games_points.stats.buraco_mortos', stats.mortos),
      );
    }; break;
    case GamePointsGames.SCOPA: {
      details.push(
        count('games_points.stats.scopa_sweeps', stats.sweeps),
        count('games_points.stats.scopa_settebelli', stats.settebelli),
        count('games_points.stats.scopa_primiera_won', stats.primiera_won),
        count('games_points.stats.scopa_games', stats.scopa_games),
        count('games_points.stats.escoba_games', stats.escoba_games),
      );
    }; break;
    case GamePointsGames.CRIBBAGE: {
      details.push(
        count('games_points.stats.rummy_best_hand', stats.best_hand),
        count('games_points.stats.cribbage_best_peg', stats.best_peg),
        count('games_points.stats.cribbage_peg_points', stats.peg_points),
        count('games_points.stats.cribbage_skunks', stats.skunks),
      );
    }; break;
    case GamePointsGames.STAR_HOP: {
      details.push(
        count('games_points.stats.moves', stats.moves),
        count('games_points.stats.fastest_win', stats.fastest_win),
        count('games_points.stats.star_hop_hops', stats.hops),
        count('games_points.stats.best_chain', stats.best_chain),
        count('games_points.stats.star_hop_finishes', stats.finishes),
      );
    }; break;
    case GamePointsGames.XIANGQI: {
      details.push(
        count('games_points.stats.pieces_taken', stats.captures),
        count('games_points.stats.chess_checks', stats.checks),
        count('games_points.stats.chess_checkmates', stats.checkmates),
        count('games_points.stats.xiangqi_reveals', stats.reveals),
        count('games_points.stats.fastest_win', stats.fastest_win),
      );
    }; break;
    case GamePointsGames.PRESS_RUN: {
      details.push(
        count('games_points.stats.press_run_races_won', stats.races_won),
        count('games_points.stats.press_run_races_finished', stats.races_finished),
        (stats.races_finished && stats.wpm_total !== undefined)
          ? count('games_points.stats.press_run_avg_wpm', Math.round(stats.wpm_total / stats.races_finished))
          : null,
        count('games_points.stats.press_run_best_wpm', stats.best_wpm),
        count('games_points.stats.press_run_perfect_races', stats.perfect_races),
        count('games_points.stats.press_run_words_typed', stats.words_typed),
      );
    }; break;
    case GamePointsGames.PAI_GOW: {
      details.push(
        count('games_points.stats.hands_won', stats.hands_won),
        count('games_points.stats.pushes', stats.pushes),
        count('games_points.stats.pai_gow_copies_lost', stats.copies_lost),
        count('games_points.stats.pai_gow_pairs_made', stats.pairs_made),
        count('games_points.stats.pai_gow_gee_joon', stats.gee_joon),
        count('games_points.stats.pai_gow_five_aces', stats.five_aces),
        count('games_points.stats.best_stack', stats.best_stack),
        count('games_points.stats.hands_as_banker', stats.hands_as_banker),
      );
    }; break;
    case GamePointsGames.BACCARAT: {
      details.push(
        count('games_points.stats.hands_won', stats.hands_won),
        count('games_points.stats.baccarat_ties_won', stats.ties_won),
        count('games_points.stats.baccarat_naturals_won', stats.naturals_won),
        count('games_points.stats.best_stack', stats.best_stack),
        count('games_points.stats.hands_as_banker', stats.hands_as_banker),
      );
    }; break;
    case GamePointsGames.ANDAR_BAHAR: {
      details.push(
        count('games_points.stats.hands_won', stats.hands_won),
        count('games_points.stats.andar_bahar_first_card_wins', stats.first_card_wins),
        count('games_points.stats.andar_bahar_longest_deal', stats.longest_deal),
        count('games_points.stats.best_stack', stats.best_stack),
        count('games_points.stats.hands_as_banker', stats.hands_as_banker),
      );
    }; break;
    case GamePointsGames.TEEN_PATTI: {
      const bestHandKey = (stats.best_hand !== undefined) ? TEEN_PATTI_HAND_KEYS[stats.best_hand] : undefined;
      details.push(
        count('games_points.stats.hands_won', stats.hands_won),
        count('games_points.stats.teen_patti_shows_won', stats.shows_won),
        count('games_points.stats.teen_patti_sideshows_won', stats.sideshows_won),
        count('games_points.stats.teen_patti_trails', stats.trails),
        (bestHandKey) ? displayDetail(translate('games_points.stats.poker_best_hand'), translate(bestHandKey)) : null,
        count('games_points.stats.teen_patti_blind_wins', stats.blind_wins),
      );
    }; break;
    case GamePointsGames.STUMP: {
      details.push(
        count('games_points.stats.moves', stats.moves),
        count('games_points.stats.fastest_win', stats.fastest_win),
        count('games_points.stats.stump_swings', stats.swings),
        count('games_points.stats.stump_sparks', stats.sparks),
        count('games_points.stats.poker_knockouts', stats.knockouts),
        count('games_points.stats.stump_fumbles', stats.fumbles),
        count('games_points.stats.stump_clean_wins', stats.clean_wins),
      );
    }; break;
    case GamePointsGames.CHEAT: {
      details.push(
        count('games_points.stats.cheat_doubts_right', stats.doubts_right),
        count('games_points.stats.cheat_doubts_wrong', stats.doubts_wrong),
        count('games_points.stats.cheat_lies_caught', stats.lies_caught),
        count('games_points.stats.cheat_lies_missed', stats.lies_missed),
        count('games_points.stats.biggest_pile', stats.biggest_pile),
      );
    }; break;
    case GamePointsGames.PALACE: {
      details.push(
        count('games_points.stats.palace_burns', stats.burns),
        count('games_points.stats.palace_pickups', stats.pickups),
      );
    }; break;
    case GamePointsGames.DOU_DIZHU: {
      details.push(
        count('games_points.stats.dou_dizhu_landlord_wins', stats.landlord_wins),
        count('games_points.stats.dou_dizhu_farmer_wins', stats.farmer_wins),
        count('games_points.stats.dou_dizhu_bombs', stats.bombs),
        count('games_points.stats.dou_dizhu_rockets', stats.rockets),
        count('games_points.stats.dou_dizhu_springs', stats.springs),
        (stats.top_multiplier !== undefined)
          ? displayDetail(translate('games_points.stats.dou_dizhu_top_multiplier'), `×${stats.top_multiplier.toLocaleString(language)}`)
          : null,
      );
    }; break;
    case GamePointsGames.SPOONS: {
      details.push(
        count('games_points.stats.letter_heap_rounds_won', stats.rounds_won),
        count('games_points.stats.spoons_four_of_a_kinds', stats.four_of_a_kinds),
      );
      if (stats.fastest_grab_ms !== undefined) {
        const seconds = (stats.fastest_grab_ms / 1000).toLocaleString(language, {
          maximumFractionDigits: 1,
          minimumFractionDigits: 1,
        });
        details.push(displayDetail(translate('games_points.stats.spoons_fastest_grab'), translate('games_points.stats.seconds', {seconds})));
      }
      details.push(
        count('games_points.stats.spoons_grabbed', stats.spoons_grabbed),
        count('games_points.stats.poker_knockouts', stats.knockouts),
      );
    }; break;
    case GamePointsGames.SPEED: {
      details.push(
        count('games_points.stats.letter_heap_rounds_won', stats.rounds_won),
        count('games_points.stats.speed_longest_chain', stats.longest_chain),
      );
      if (stats.fastest_round_ms !== undefined) {
        const seconds = (stats.fastest_round_ms / 1000).toLocaleString(language, {
          maximumFractionDigits: 1,
          minimumFractionDigits: 1,
        });
        details.push(displayDetail(translate('games_points.stats.fastest_round'), translate('games_points.stats.seconds', {seconds})));
      }
    }; break;
    case GamePointsGames.GATE_RUSH: {
      details.push(
        count('games_points.stats.letter_heap_rounds_won', stats.rounds_won),
        count('games_points.stats.gate_rush_pucks_through', stats.pucks_through),
      );
      if (stats.fastest_round_ms !== undefined) {
        const seconds = (stats.fastest_round_ms / 1000).toLocaleString(language, {
          maximumFractionDigits: 1,
          minimumFractionDigits: 1,
        });
        details.push(displayDetail(translate('games_points.stats.fastest_round'), translate('games_points.stats.seconds', {seconds})));
      }
    }; break;
    case GamePointsGames.SLAP_STACK: {
      details.push(
        count('games_points.stats.slap_stack_piles_won', stats.piles_won),
      );
      if (stats.fastest_slap_ms !== undefined) {
        const seconds = (stats.fastest_slap_ms / 1000).toLocaleString(language, {
          maximumFractionDigits: 1,
          minimumFractionDigits: 1,
        });
        details.push(displayDetail(translate('games_points.stats.slap_stack_fastest_slap'), translate('games_points.stats.seconds', {seconds})));
      }
      details.push(
        count('games_points.stats.slap_stack_wrong_slaps', stats.wrong_slaps),
        count('games_points.stats.slap_stack_comebacks', stats.comebacks),
      );
    }; break;
    case GamePointsGames.WAR: {
      details.push(
        count('games_points.stats.war_picks_won', stats.picks_won),
        count('games_points.stats.war_wars_won', stats.wars_won),
        count('games_points.stats.war_best_cards', stats.best_cards),
      );
    }; break;
    case GamePointsGames.OLD_MAID: {
      details.push(
        count('games_points.stats.old_maid_pairs', stats.pairs),
        count('games_points.stats.old_maid_first_safe', stats.first_safe),
        count('games_points.stats.old_maid_odd_cards', stats.odd_cards),
      );
    }; break;
  }
  if (!FIXED_SCORE_GAMES.includes(game)) {
    details.push(count('games_points.stats.best_score', stats.best_score));
  }
  return displayDetailsLine(details, true);
}

const TITLE_KEYS: Record<string, TranslationKey> = {
  'title.vip': 'games_points.title_item.vip',
  'title.high_roller': 'games_points.title_item.high_roller',
  'title.tactician': 'games_points.title_item.tactician',
  'title.night_owl': 'games_points.title_item.night_owl',
  'title.grandmaster': 'games_points.title_item.grandmaster',
  'title.polymath': 'games_points.title_item.polymath',
  'title.unstoppable': 'games_points.title_item.unstoppable',
  'title.puzzle_sage': 'games_points.title_item.puzzle_sage',
};

const TOTAL_ACHIEVEMENT_TIERS = 42;

// someone's global game points: their total, this week's, their ranks and what each game gave, with each game's record
// and stats once they finished a room game of it. The server rank only in a server (a user install's too, the api ranks
// by where points were earned)
export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  const { language, translate } = await getTranslator(context);
  const user = args.user;
  const isSelf = user.id === context.userId;
  const [targetUser, community] = await Promise.all([
    UserStore.getOrFetch(context, user.id, {readOnly: !isSelf}),
    (context.guildId) ? CommunitySettingsStore.getOrFetch(context, context.guildId, {readOnly: true}) : Promise.resolve(null),
  ]);
  if (!targetUser) {
    return displayReply(context, {
      description: translate('games_points.none', {user: `<@${user.id}>`}),
    });
  }
  const response = await fetchGamePointsUser(context, targetUser.id, {communityId: community?.id || null});
  // a game shows with points or a recorded game (one played to its end can give 0 points)
  const owner = context.client.isOwner(context.userId);
  const games = (Object.keys(GAME_NAMES) as Array<GamePointsGames>).filter((game) => {
    if (OWNERS_ONLY_GAMES.has(game) && !owner) {
      return false;
    }
    return response.games[game] || response.stats[game].games;
  });
  const achievementsCount = response.achievements?.length ?? 0;
  if (!response.total && !games.length && !response.tickets?.balance && !achievementsCount) {
    return displayReply(context, {
      description: translate('games_points.none', {user: `<@${user.id}>`}),
    });
  }

  const points = (value: number) => translate('games_points.points', {points: value.toLocaleString(language)});
  const rank = (value: number) => `#${value.toLocaleString(language)}`;
  const ticketsBadge = formatPremiumBadge(response.tickets?.premium_tier);
  const ticketsText = (response.tickets !== undefined)
    ? (
      (response.tickets.premium_mult > 1)
        ? translate('games_points.tickets_premium', {
          mult: String(response.tickets.premium_mult),
          tickets: response.tickets.balance.toLocaleString(language),
        })
        : translate('games_points.tickets_value', {tickets: response.tickets.balance.toLocaleString(language)})
    )
    : '';
  const equippedTitleKey = (response.loadout?.title) ? TITLE_KEYS[response.loadout.title] : undefined;
  return displayReply(context, {
    description: displayDetails([
      (response.premium_tier) ? displayDetail('NotSoPremium', formatPremiumTierLink(context, response.premium_tier)) : null,
      (equippedTitleKey) ? displayDetail(translate('games_points.player_title'), translate(equippedTitleKey)) : null,
      displayDetail(translate('games_points.total'), Markup.bold(points(response.total))),
      displayDetail(translate('games_points.this_week'), points(response.week)),
      (response.tickets !== undefined) ? displayDetail(
        translate('games_points.tickets'),
        (ticketsBadge) ? `${ticketsBadge} ${ticketsText}` : ticketsText,
      ) : null,
      (achievementsCount > 0) ? displayDetail(
        translate('games_points.achievements'),
        translate('games_points.achievements_value', {
          unlocked: achievementsCount.toLocaleString(language),
          total: TOTAL_ACHIEVEMENT_TIERS.toLocaleString(language),
        }),
      ) : null,
      (response.rank.guild) ? displayDetail(translate('games_points.server_rank'), rank(response.rank.guild)) : null,
      (response.rank.global) ? displayDetail(translate('games_points.global_rank'), rank(response.rank.global)) : null,
      (games.length) ? `\n${Markup.bold(translate('games_points.by_game'))}` : null,
      ...games.flatMap((game) => {
        const entry = response.stats[game];
        return [
          displayDetail(translate(GAME_NAMES[game]), points(response.games[game] || 0)),
          (entry.games) ? displayRecord(language, translate, game, entry) : null,
          (entry.games) ? displayGameStats(language, translate, game, entry) : null,
        ];
      }),
    ]),
    footer: translate('games_points.footer', {cap: GAME_POINTS_DAILY_CAP.toLocaleString(language)}),
    header: translate('games_points.title'),
    thumbnail: user.avatarUrl,
    title: Markup.escape.all(user.name),
  });
}
