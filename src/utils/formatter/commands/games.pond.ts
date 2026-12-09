import { Command, Interaction, Structures } from 'detritus-client';
import { Markup } from 'detritus-client/lib/utils';

import { fetchGamePondUser } from '../../../api';
import CommunitySettingsStore from '../../../stores/communitysettings';
import UserStore from '../../../stores/users';
import { displayDetail, displayDetails, displayReply, formatPremiumTierLink } from '../../../utils';
import { getTranslator, TranslationKey } from '../../i18n';


export const COMMAND_ID = 'games.pond';

// Pip's Pond's species and rare visitors (the api's economy.json: 8 species, 5 sightings)
const SPECIES = 8;
const SIGHTINGS = 5;

export interface CommandArgs {
  user: Structures.Member | Structures.User,
}

// a number the pond saves as text (`12`, `1.5e40`), past a double too: the language's compact words while it fits
// (`4.2K`, `3,1 M`), then `1.23e45` with the exponent in steps of three like the pond shows it
export function formatPondNumber(text: string, language: string): string {
  const match = /^(-?\d+(?:\.\d+)?)(?:e([+-]?\d+))?$/i.exec(text.trim());
  if (!match) {
    return text;
  }
  const mantissa = Number(match[1]);
  const exponent = (match[2]) ? Number(match[2]) : 0;
  if (exponent < 15) {
    const value = mantissa * Math.pow(10, exponent);
    if (Math.abs(value) < 1e15) {
      return value.toLocaleString(language, {maximumSignificantDigits: 3, notation: 'compact'});
    }
  }
  const digits = Math.floor(Math.log10(Math.abs(mantissa) || 1)) + exponent;
  const step = Math.floor(digits / 3) * 3;
  const shown = mantissa * Math.pow(10, exponent - step);
  return `${shown.toLocaleString(language, {maximumSignificantDigits: 3})}e${step}`;
}

// someone's pond: years passed, silt and lifetime Bloom, species and visitors found, their league place this week and,
// in a server, its wetland's goal. A pond from signed-out play says it doesn't score
export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  const { language, translate } = await getTranslator(context);
  const user = args.user;
  const [targetUser, community] = await Promise.all([
    UserStore.getOrFetch(context, user.id, {readOnly: user.id !== context.userId}),
    (context.guildId) ? CommunitySettingsStore.getOrFetch(context, context.guildId, {readOnly: true}) : Promise.resolve(null),
  ]);
  const response = await fetchGamePondUser(context, (targetUser) ? targetUser.id : '0', {communityId: community?.id || null});
  const pond = response.pond;
  const wetland = response.wetland;
  const wetlandLines = (wetland) ? [
    `\n${Markup.bold(translate('games_pond.wetland'))}`,
    translate(`games_pond.theme.${wetland.theme}` as TranslationKey),
    displayDetail(translate('games_pond.wetland_progress'), translate('games_pond.wetland_count', {
      done: wetland.done.toLocaleString(language),
      goal: wetland.goal.toLocaleString(language),
    })),
    (wetland.reached) ? translate('games_pond.wetland_reached') : null,
  ] : [];
  if (!pond) {
    return displayReply(context, {
      description: displayDetails([translate('games_pond.none', {user: `<@${user.id}>`}), ...wetlandLines]),
      footer: translate('games_pond.footer'),
      header: translate('games_pond.title'),
    });
  }

  const count = (value: number) => value.toLocaleString(language);
  const week = response.week;
  return displayReply(context, {
    description: displayDetails([
      (response.premium_tier) ? displayDetail('NotSoPremium', formatPremiumTierLink(context, response.premium_tier)) : null,
      displayDetail(translate('games_pond.years'), Markup.bold(count(pond.years))),
      displayDetail(translate('games_pond.silt'), formatPondNumber(pond.silt, language)),
      displayDetail(translate('games_pond.bloom'), formatPondNumber(pond.life_bloom, language)),
      displayDetail(translate('games_pond.species'), translate('games_pond.of', {count: count(pond.species), total: count(SPECIES)})),
      displayDetail(translate('games_pond.sightings'), translate('games_pond.of', {count: count(pond.sightings), total: count(SIGHTINGS)})),
      (week) ? displayDetail(translate('games_pond.week'), translate('games_pond.week_place', {
        league: translate(`games_pond.league.${week.league}` as TranslationKey),
        place: (week.rank) ? `#${count(week.rank)}` : translate('games_pond.week_none'),
      })) : null,
      (!pond.ranked) ? translate('games_pond.unranked') : null,
      ...wetlandLines,
    ]),
    footer: translate('games_pond.footer'),
    header: translate('games_pond.title'),
    thumbnail: user.avatarUrl,
    title: Markup.escape.all(user.name),
  });
}
