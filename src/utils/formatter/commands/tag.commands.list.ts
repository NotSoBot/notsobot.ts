import { Command, Interaction } from 'detritus-client';
import { Markup } from 'detritus-client/lib/utils';

import { fetchGuildTagsCommands, fetchUserTagsCommands } from '../../../api';
import { getTranslator } from '../../i18n';
import { RestResponsesRaw } from '../../../api/types';
import { EmbedColors } from '../../../constants';
import TagCustomSlashListener from '../../../listeners/tagcustomslash';
import UserStore from '../../../stores/users';
import {
  DisplayPayload,
  Paginator,
  chunkArray,
  displayReply,
} from '../../../utils';
import {
  MAX_GUILD_TAG_SLASH_COMMANDS,
  getLocalGuildSlashInfo,
  getReservedGlobalSlashNames,
  planDesiredGuildTagSlashCommands,
} from '../../../utils/tagslashcommands';


export const COMMAND_ID = 'tag.commands.list';

export const RESULTS_PER_PAGE = 28;
const MAX_EMBED_FIELD_VALUE_LENGTH = 1024;


function joinTagCommandLines(
  rows: Array<{base: string, compact: string, full: string}>,
): string {
  const full = rows.map((row) => row.full).join('\n');
  if (full.length <= MAX_EMBED_FIELD_VALUE_LENGTH) {
    return full;
  }
  const lines = rows.map((row) => row.full);
  for (let i = rows.length - 1; i >= 0 && lines.join('\n').length > MAX_EMBED_FIELD_VALUE_LENGTH; i--) {
    lines[i] = rows[i].compact;
  }
  if (lines.join('\n').length <= MAX_EMBED_FIELD_VALUE_LENGTH) {
    return lines.join('\n');
  }
  for (let i = rows.length - 1; i >= 0 && lines.join('\n').length > MAX_EMBED_FIELD_VALUE_LENGTH; i--) {
    lines[i] = rows[i].base;
  }
  return lines.join('\n').slice(0, MAX_EMBED_FIELD_VALUE_LENGTH);
}


export interface CommandArgs {
  showMeOnly?: boolean,
}

export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  const { language, translate } = await getTranslator(context);

  const showMeOnly = context.inDm || args.showMeOnly;

  const { count, tags } = (showMeOnly)
    ? await (async () => {
      const user = await UserStore.getOrFetch(context, context.userId);
      return (user) ? fetchUserTagsCommands(context, user.id) : {count: 0, tags: []};
    })()
    : await fetchGuildTagsCommands(context, context.guildId!);

  const slugByTagId = new Map<string, string>();
  if (!showMeOnly && context.guildId) {
    if (tags.length && !TagCustomSlashListener.hasSyncedGuild(context.guildId)) {
      const cluster = context.client.cluster || context.client;
      TagCustomSlashListener.scheduleSync(cluster, context.guildId, 0, {isBackfill: true});
    }
    const interactionClient = context.interactionCommandClient || context.client.interactionCommandClient;
    const reservedNames = getReservedGlobalSlashNames(interactionClient);
    const localGuild = getLocalGuildSlashInfo(interactionClient, context.guildId);
    const desired = planDesiredGuildTagSlashCommands(tags, {
      maxCommands: MAX_GUILD_TAG_SLASH_COMMANDS - localGuild.count,
      preservedGuildNames: localGuild.names,
      reservedNames,
    });
    for (const item of desired) {
      for (const leaf of item.leaves) {
        slugByTagId.set(leaf.tag.id, leaf.fullName);
      }
    }
  }

  const pages = chunkArray<RestResponsesRaw.Tag>(tags, RESULTS_PER_PAGE);
  if (pages.length) {
    const pageLimit = pages.length;
    const paginator = new Paginator(context, {
      pageLimit,
      onPage: (pageNumber) => {
        const payload: DisplayPayload = {fields: []};
        payload.color = EmbedColors.DEFAULT;

        {
          const description: Array<string> = [];
          if (showMeOnly) {
            description.push(translate('tag_commands_list.showing_your_global_custom_commands'));
          } else {
            description.push(translate('tag_commands_list.showing_this_server_s_custom_commands'));
          }
          payload.description = description.join('\n');
        }

        let footer = (showMeOnly) ? translate('tag_commands_list.global_custom_commands') : translate('tag_commands_list.server_custom_commands')
        if (pageLimit !== 1) {
          footer = translate('tag_commands_list.page_of', {footer: footer, pageLimit: pageLimit, pageNumber: pageNumber});
        }
        payload.footer = translate('tag_commands_list.total_tags', {count: count.toLocaleString(language), footer: footer});

        const page = pages[pageNumber - 1];

        {
          for (let i = 0; i < page.length; i += RESULTS_PER_PAGE / 2) {
            const rows: Array<{base: string, compact: string, full: string}> = [];

            const section = page.slice(i, i + RESULTS_PER_PAGE / 2);
            for (let x = 0; x < section.length; x++) {
              const tag = section[x];
              const base = `**${(i + x + 1) + ((pageNumber - 1) * RESULTS_PER_PAGE)}**. ${Markup.escape.all(tag.name)}`;
              const slug = slugByTagId.get(tag.id);
              const synced = (!showMeOnly && context.guildId) ? TagCustomSlashListener.getSyncedCommand(context.guildId, tag.id) : null;
              const compact = (slug) ? `${base} (\`/${slug}\`)` : base;
              const full = (synced) ? `${base} (</${synced.name}:${synced.id}>)` : compact;
              rows.push({base, compact, full});
            }

            payload.fields!.push({inline: true, name: '\u200b', value: joinTagCommandLines(rows)});
          }
        }

        return {display: payload};
      },
    });
    return await paginator.start();
  }

  const text = (showMeOnly) ? translate('tag_commands_list.you_don_t_have_any_global_custom') : translate('tag_commands_list.this_server_has_no_custom_commands');
  return displayReply(context, {description: text});
}
