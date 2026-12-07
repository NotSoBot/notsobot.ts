import { Command, Interaction, Structures } from 'detritus-client';
import { Markup } from 'detritus-client/lib/utils';

import { fetchGamePointsUser } from '../../../api';
import { RestResponsesRaw } from '../../../api/types';
import { GAME_POINTS_DAILY_CAP, GamePointsGames } from '../../../constants';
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
  [GamePointsGames.BINGO]: 'games_points.game.bingo',
  [GamePointsGames.PIP_POND]: 'games_points.game.pip_pond',
  [GamePointsGames.REALM_TABLE]: 'games_points.game.realm_table',
  [GamePointsGames.LETTER_HEAP]: 'games_points.game.letter_heap',
};

// games only NotSoBot's owners play for now (the api's `LETTER_HEAP_PUBLIC`): their line shows only when an owner asks
const OWNERS_ONLY_GAMES: ReadonlySet<GamePointsGames> = new Set([GamePointsGames.LETTER_HEAP]);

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
  GamePointsGames.BINGO,
  GamePointsGames.PIP_POND,
  GamePointsGames.REALM_TABLE,
];

export interface CommandArgs {
  user: Structures.Member | Structures.User,
}

// the games whose record reads by place (Spill's, Dominoes', Okey's and Dots & Boxes' 2-4 players, Durak's, Crazy
// Eights' and Poker's 2-6, the api's `places`), first to sixth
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
];
const PLACE_KEYS: Array<TranslationKey> = [
  'games_points.record.place_1',
  'games_points.record.place_2',
  'games_points.record.place_3',
  'games_points.record.place_4',
  'games_points.record.place_5',
  'games_points.record.place_6',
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

const TOTAL_ACHIEVEMENT_TIERS = 34;

// someone's global game points: their total, this week's, their ranks and what each game gave, with each game's record
// and stats once they finished a room game of it. The server rank only in a server (a user install's too, the api ranks
// by where points were earned)
export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  const { language, translate } = await getTranslator(context);
  const user = args.user;
  const response = await fetchGamePointsUser(context, user.id, {guildId: context.guildId});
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
