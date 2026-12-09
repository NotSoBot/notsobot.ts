import { Command, Interaction } from 'detritus-client';
import { InteractionCallbackTypes, MessageComponentButtonStyles, Permissions } from 'detritus-client/lib/constants';
import { ComponentContext, Components, Markup } from 'detritus-client/lib/utils';

import { deleteTag } from '../../../api';
import { Confirmer } from '../../confirmer';
import { getTranslator } from '../../i18n';
import { RestResponsesRaw } from '../../../api/types';
import { EmbedColors, StatusEmojis } from '../../../constants';
import CommunitySettingsStore from '../../../stores/communitysettings';
import {
  DisplayPayload,
  createUserString,
  displayDetailsLine,
  displayReply,
  displayTimestamp,
  fetchMemberOrUserById,
} from '../../../utils';


export const COMMAND_ID = 'tag.remove';

export interface CommandArgsBefore {
  force?: boolean,
  tag: false | null | RestResponsesRaw.Tag,
}

export interface CommandArgs {
  force?: boolean,
  tag: RestResponsesRaw.Tag,
}

export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  const { language, translate, translateMaybe } = await getTranslator(context);

  const communityTarget = CommunitySettingsStore.getDiscordCommunityTarget(context);
  const community = (communityTarget)
    ? await CommunitySettingsStore.getOrFetch(context, communityTarget.serverId, {kind: communityTarget.kind})
    : null;
  const communityId = community?.id;

  const { tag } = args;
  if (tag.user.discord_id !== context.userId) {
    let hasPermissionsToForceRemove = context.user.isClientOwner;
    if (!hasPermissionsToForceRemove) {
      if (tag.is_on_directory || !tag.community_id) {
        hasPermissionsToForceRemove = false;
      } else if (context.member && (context.member.canManageGuild || context.member.canBanMembers)) {
        hasPermissionsToForceRemove = true;
      } else if (context.inDm && context.channel && context.channel.ownerId === context.userId) {
        // most likely a group dm, check to see if is owner of it
        hasPermissionsToForceRemove = true;
      }
    }

    if (args.force) {
      if (!hasPermissionsToForceRemove) {
        return displayReply(context, {description: `${StatusEmojis.WARNING} ${translate('tag_remove.not_enough_permissions_to_force_remove_this')}`});
      }
    } else {
      if (!hasPermissionsToForceRemove) {
        return displayReply(context, {description: `${StatusEmojis.WARNING} ${translate('tag_remove.you_re_not_the_owner_of_this')}`});
      }

      const payload: DisplayPayload = {};
      payload.color = EmbedColors.DEFAULT;
      payload.title = translate('tag_remove.force_remove_tag');

      // same layout as tag info, nsfw only shows when it is
      {
        const ownerDiscordId = tag.user.discord_id;
        const owner = (ownerDiscordId) ? await fetchMemberOrUserById(context, ownerDiscordId) : null;
        const ownerText = (ownerDiscordId)
          ? createUserString(ownerDiscordId, owner, translate('tag.deleted_user'))
          : Markup.escape.all(tag.user.username);
        const first = [
          translate('tag_remove.owner', {user: ownerText}),
          translate('tag_remove.uses', {uses: tag.uses.toLocaleString(language)}),
        ];
        if (tag.nsfw) {
          first.push(translate('tag_remove.nsfw', {nsfw: translate('common.yes')}));
        }

        const second = [translate('tag_remove.created', {timestamp: displayTimestamp(tag.created)})];
        if (tag.edited) {
          second.push(translate('tag_remove.edited', {timestamp: displayTimestamp(tag.edited)}));
        }

        payload.description = [
          translate('tag_remove.tag', {name: Markup.codestring(tag.name)}),
          displayDetailsLine(first, true),
          displayDetailsLine(second, true),
        ].join('\n');
      }

      const confirmer = new Confirmer(context);
      const components = new Components({timeout: 5 * (60 * 1000)});
      components.createButton({
        label: translate('tag_remove.continue'),
        style: MessageComponentButtonStyles.DANGER,
        run: async (ctx: ComponentContext) => {
          if (ctx.userId !== context.userId) {
            return ctx.respond(InteractionCallbackTypes.DEFERRED_UPDATE_MESSAGE);
          }

          return confirmer.run(ctx, async () => {
            await deleteTag(context, {communityId, name: tag.name});
            payload.color = EmbedColors.LOG_CREATION;
            payload.title = translate('tag_remove.successfully_force_removed_tag');
            await displayReply(context, payload, {replyTo: ctx});
          });
        },
      });

      components.createButton({
        label: translate('tag_remove.cancel'),
        style: MessageComponentButtonStyles.SECONDARY,
        run: async (ctx: ComponentContext) => {
          if (ctx.userId !== context.userId) {
            return ctx.respond(InteractionCallbackTypes.DEFERRED_UPDATE_MESSAGE);
          }

          return confirmer.cancel(ctx, () => {
            payload.color = EmbedColors.ERROR;
            payload.title = translate('tag_remove.cancelled_force_removal_of_tag');
            return displayReply(context, payload, {replyTo: ctx});
          });
        },
      });

      const message = await displayReply(context, {...payload, components});
      components.onTimeout = () => confirmer.expire(async () => {
        try {
          payload.color = EmbedColors.ERROR;
          payload.footer = translate('tag_remove.request_expired_press_a_button_next_time');
          // edits the response for both prefixed commands and interactions
          await displayReply(context, payload);
        } catch(error) {

        }
      });
      return message;
    }
  }

  await deleteTag(context, {communityId, name: tag.name});
  return displayReply(context, {description: translate('tag_remove.removed_tag', {name: tag.name})});
}
