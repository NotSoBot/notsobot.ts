import { Command, Interaction } from 'detritus-client';
import { MarkupTimestampStyles } from 'detritus-client/lib/constants';
import { Markup } from 'detritus-client/lib/utils';
import { Endpoints } from 'detritus-client-rest';

import { fetchUserReminders } from '../../../api';
import { getTranslator } from '../../i18n';
import { RestResponsesRaw } from '../../../api/types';
import { EmbedColors } from '../../../constants';
import CommunitySettingsStore from '../../../stores/communitysettings';
import UserStore from '../../../stores/users';
import {
  DisplayPayload,
  Paginator,
  chunkArray,
} from '../../../utils';


export const COMMAND_ID = 'reminder.list.user';

// a slash reminder has no message of its own (it used to link to `.../null`), it links to its channel instead
export function reminderJumpLink(reminder: RestResponsesRaw.Reminder): null | string {
  if (!reminder.channel_id) {
    return null;
  }
  const path = (reminder.message_id) ?
    Endpoints.Routes.MESSAGE(reminder.discord_guild_id, reminder.channel_id, reminder.message_id) :
    Endpoints.Routes.CHANNEL(reminder.discord_guild_id, reminder.channel_id);
  return Endpoints.Routes.URL + path;
}

export const RESULTS_PER_PAGE = 8;

export interface CommandArgs {
  global?: boolean,
}

export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  const { language, translate } = await getTranslator(context);

  const serverId = context.guildId || null;
  const communityTarget = (!args.global) ? CommunitySettingsStore.getDiscordCommunityTarget(context) : null;
  const [user, community] = await Promise.all([
    UserStore.getOrFetch(context, context.user.id),
    (communityTarget) ? CommunitySettingsStore.getOrFetch(context, communityTarget.serverId, {kind: communityTarget.kind}) : Promise.resolve(null),
  ]);
  const communityId = (args.global) ? undefined : (community?.id || 0);

  const result = await fetchUserReminders(context, user!.id, {communityId});
  const results = result.reminders.reverse();

  const pages = chunkArray<RestResponsesRaw.Reminder>(results, RESULTS_PER_PAGE);
  const pageLimit = pages.length;
  const paginator = new Paginator(context, {
    pageLimit,
    onPage: (pageNumber) => {
      const payload: DisplayPayload = {fields: []};
      payload.color = EmbedColors.DEFAULT;
      if (args.global) {
        payload.title = translate('reminder_list_me.all_of_your_reminders');
      } else {
        payload.title = translate('reminder_list_me.your_reminders_for_this_server');
      }

      let footer = translate('reminder_list_me.reminders', {count: result.count.toLocaleString(language)});
      if (pageLimit !== 1) {
        footer = translate('reminder_list_me.page_of', {footer: footer, pageLimit: pageLimit, pageNumber: pageNumber});
      }
      payload.footer = footer;

      const reminders = pages[pageNumber - 1];
      if (reminders && reminders.length) {
        const description: Array<string> = [];
        for (let reminder of reminders) {
          const title = (reminder.discord_guild_id === serverId) ? translate('reminder_list_me.message_in_this_server') : translate('reminder_list_me.message');
  
          let content: string;
          if (!reminder.content) {
            content = ''; //getReminderMessage(reminder.id);
          } else if (128 < reminder.content.length) {
            // maybe make this 69?
            content = `${Markup.codestring(reminder.content.slice(0, 126))}...`;
          } else {
            content = Markup.codestring(reminder.content);
          }
  
          const jumpLink = reminderJumpLink(reminder);
          const timestamp = Markup.timestamp(Date.parse(reminder.timestamp_start), MarkupTimestampStyles.RELATIVE);
          description.push(`${Markup.bold(String(reminder.position))}: ${timestamp} (${((jumpLink) ? Markup.url(title, jumpLink) : title)})`);
          if (content) {
            description.push(`-> ${content}`);
          }
        }
        payload.description = description.join('\n');
      } else {
        payload.description = translate('reminder_list_me.no_reminders_found');
      }

      return {display: payload};
    },
  });
  return await paginator.start();
}
