import { Collections, Command, Interaction } from 'detritus-client';
import { MarkupTimestampStyles } from 'detritus-client/lib/constants';
import { Markup } from 'detritus-client/lib/utils';

import { CommunitySettingsLogger } from '../../../api/structures/communitysettings';
import UserStore from '../../../stores/users';
import { EmbedColors, GuildLoggerTypes } from '../../../constants';
import { DisplayPayload, I18n, Paginator, chunkArray, displayReply } from '../../../utils';

import * as ServerLoggersIgnore from './server.loggers.ignore';


export const COMMAND_ID = 'server.loggers.list';

export interface CommandArgs {
  only: GuildLoggerTypes | null,
}

const ELEMENTS_PER_PAGE = 10;

export function getLoggerTypeText(translate: I18n.Translator['translate'], type: GuildLoggerTypes): string {
  switch (type) {
    case GuildLoggerTypes.BANS: return translate('loggers.type.ban');
    case GuildLoggerTypes.CHANNELS: return translate('loggers.type.channel');
    case GuildLoggerTypes.DECOY: return translate('loggers.type.decoy');
    case GuildLoggerTypes.MEMBERS: return translate('loggers.type.member');
    case GuildLoggerTypes.MESSAGES: return translate('loggers.type.message');
    case GuildLoggerTypes.MODERATION: return translate('loggers.type.moderation');
    case GuildLoggerTypes.REPORTS: return translate('loggers.type.reports');
    case GuildLoggerTypes.ROLES: return translate('loggers.type.role');
    case GuildLoggerTypes.USERS: return translate('loggers.type.user');
    case GuildLoggerTypes.VOICE: return translate('loggers.type.voice');
  }
  return `${type}`;
}

export async function createLoggersEmbed(
  context: Command.Context | Interaction.InteractionContext,
  loggers: Collections.BaseCollection<string, CommunitySettingsLogger>,
  options: {note?: string, only?: GuildLoggerTypes | null, title?: string} = {},
) {
  const { translate } = await I18n.getTranslator(context);

  let sorted = loggers.toArray();
  if (options.only !== null && options.only !== undefined) {
    sorted = sorted.filter((logger) => logger.type === options.only);
  }
  sorted.sort((x, y) => {
    return y.added.localeCompare(x.added);
  });
  // maybe compare dates?

  const pages = chunkArray<CommunitySettingsLogger>(sorted, ELEMENTS_PER_PAGE);

  let title = options.title || translate('loggers.title');
  let footer = translate('loggers.title');

  let onlyText: string | undefined;
  switch (options.only) {
    case GuildLoggerTypes.BANS: onlyText = translate('loggers.types.ban'); break;
    case GuildLoggerTypes.CHANNELS: onlyText = translate('loggers.types.channel'); break;
    case GuildLoggerTypes.DECOY: onlyText = translate('loggers.types.decoy'); break;
    case GuildLoggerTypes.MEMBERS: onlyText = translate('loggers.types.member'); break;
    case GuildLoggerTypes.MESSAGES: onlyText = translate('loggers.types.message'); break;
    case GuildLoggerTypes.MODERATION: onlyText = translate('loggers.types.moderation'); break;
    case GuildLoggerTypes.REPORTS: onlyText = translate('loggers.types.reports'); break;
    case GuildLoggerTypes.ROLES: onlyText = translate('loggers.types.role'); break;
    case GuildLoggerTypes.USERS: onlyText = translate('loggers.types.user'); break;
    case GuildLoggerTypes.VOICE: onlyText = translate('loggers.types.voice'); break;
  }
  if (onlyText) {
    footer = translate('loggers.footer_only', {types: onlyText});
  }

  if (pages.length) {
    const pageLimit = pages.length;
    const paginator = new Paginator(context, {
      pageLimit,
      onPage: async (pageNumber) => {
        const payload: DisplayPayload = {fields: []};
        payload.color = EmbedColors.DEFAULT;

        payload.title = title;
        payload.footer = (pageLimit === 1) ? footer : translate('moderation.page_of', {footer, page: pageNumber, total: pageLimit});

        const page = pages[pageNumber - 1];
        {
          const description = await Promise.all(page.map(async (logger, i) => {
            const creator = await UserStore.discordIdForUser(context, logger.userId);
            const type = getLoggerTypeText(translate, logger.type);
            const lines = [
              translate('moderation.entry_added', {index: ((pageNumber - 1) * ELEMENTS_PER_PAGE) + i + 1, type, when: Markup.timestamp(Date.parse(logger.added), MarkupTimestampStyles.RELATIVE)}),
              `-> ${translate('loggers.by_in', {channel: `<#${logger.channelId}>`, user: creator ? `<@${creator}>` : translate('common.unknown')})}`,
            ];
            if (logger.ignoredIds.length) {
              const targets = logger.ignoredIds.map((id) => ServerLoggersIgnore.formatIgnoredId(logger.type, id)).join(', ');
              lines.push(`-> ${translate('loggers.ignore.ignoring', {targets})}`);
            }
            return lines.join('\n');
          }));

          payload.description = description.join('\n');
          if (options.note) {
            payload.description += `\n\n${options.note}`;
          }
        }
        return {display: payload};
      },
    });
    return await paginator.start();
  } else {
    const payload: DisplayPayload = {fields: []};
    payload.color = EmbedColors.DEFAULT;

    payload.title = title;
    if (onlyText) {
      payload.description = translate('loggers.empty_only', {types: onlyText});
    } else {
      payload.description = translate('loggers.empty');
    }
    payload.footer = footer;
    return displayReply(context, payload);
  }
}
