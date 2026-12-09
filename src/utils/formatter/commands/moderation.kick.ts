import { Command, Interaction, Structures } from 'detritus-client';
import { Permissions } from 'detritus-client/lib/constants';
import { ComponentContext, Markup } from 'detritus-client/lib/utils';
import { Timers } from 'detritus-utils';

import CommunitySettingsStore from '../../../stores/communitysettings';
import { DateMomentLogFormat, EmbedColors, GuildModerationDmFlags, PermissionsText, StatusEmojis } from '../../../constants';
import { Translator, getGuildTranslator, getTranslator, getTranslatorForUser } from '../../i18n';
import { DisplayPayload, DisplayReplyOptions, Parameters, createTimestampMomentFromGuild, displayReply, formatDuration, formatUserTag } from '../../../utils';

import { banUsers } from './moderation.ban';


export interface CommandArgsBefore {
  clean?: number,
  payload: Parameters.BanPayloadMembersOnly | null,
}

export interface CommandArgs {
  clean?: number,
  payload: Parameters.BanPayloadMembersOnly,
}

export const COMMAND_ID = 'moderation.kick';

// how long to wait before each retry of a cleaning kick's unban
const UNBAN_RETRY_DELAYS = [1000, 3000];

export async function createMessage(
  context: ComponentContext | Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
  // like a modal from the buttons under a warning, to respond through instead of editing the command's reply
  options: DisplayReplyOptions = {},
) {
  const { label, language, translate } = await getTranslator(context);
  const { payload } = args;

  // cleaning messages bans then unbans the member, so it needs the same permissions as a ban
  if (args.clean && 0 < args.clean) {
    const permissions = Markup.codestring(label('permissions', (PermissionsText as any)[String(Permissions.BAN_MEMBERS)]));
    const command = Markup.codestring(`${COMMAND_ID} -clean`);
    if (!context.member || !context.member.can(Permissions.BAN_MEMBERS)) {
      return displayReply(context, {
        description: `${StatusEmojis.WARNING} ${translate('errors.prefix_user_missing_permissions', {command, permissions})}`,
      }, options);
    }
    if (!context.me || !context.me.can(Permissions.BAN_MEMBERS)) {
      return displayReply(context, {
        description: `${StatusEmojis.WARNING} ${translate('errors.prefix_bot_missing_permissions', {command, permissions})}`,
      }, options);
    }
  }

  const canEdit: Array<Structures.Member> = [];
  const cannotEdit: Array<Structures.Member> = [];
  const clientCannotEdit: Array<Structures.Member> = [];
  const us: Array<Structures.Member> = [];

  const admin = context.member;
  const me = context.me;
  for (let member of payload.membersOrUsers) {
    if (me && me.id === member.id) {
      us.push(member);
    } else if (admin && admin.id === member.id) {
      us.push(member);
    } else if (!me || !me.canEdit(member)) {
      clientCannotEdit.push(member);
    } else if (!admin || !admin.canEdit(member)) {
      cannotEdit.push(member);
    } else {
      canEdit.push(member);
    }
  }

  let deleteMessageSeconds: number = 0;
  if (args.clean) {
    deleteMessageSeconds = Math.max(Math.min(args.clean, 7 * 24 * 60 * 60), 0);
  }

  // built in a given language: the server's for the audit log (the whole server sees it), the member's for their dm
  // the reason goes last since it can be multiple lines (discord caps audit log reasons at 512 characters, so only the
  // end of a long reason gets cut off)
  const createReason = (translator: Translator): string => {
    const description: Array<string> = [];
    description.push(translator.translate('moderation_kick.moderator', {user: formatUserTag(context.user), user2: context.user.id}));
    {
      const timestamp = createTimestampMomentFromGuild(Date.now(), context.guildId);
      description.push(translator.translate('moderation_kick.date', {timestamp: timestamp.format(DateMomentLogFormat)}));
    }
    if (deleteMessageSeconds) {
      // the audit log only shows a ban and an unban for these, so say it was a kick
      description.push(translator.translate('moderation_kick.type_kick_cleaning'));
      description.push(translator.translate('moderation_kick.message_cleaning', {duration: formatDuration(deleteMessageSeconds * 1000, translator.language)}));
    }
    description.push(translator.translate('moderation_kick.reason', {text: payload.text || translator.translate('moderation.unspecified_reason')}));
    return description.join('\n').slice(0, 512);
  };
  const auditTranslator = await getGuildTranslator(context);
  const reason = createReason(auditTranslator);

  const guild = context.guild;
  // dm'd before any of the kicks, they can't get it once they don't share a server with the bot anymore
  const dms = new Map<string, Structures.Message>();
  if (guild && canEdit.length && await CommunitySettingsStore.canModerationDm(context, guild.id, GuildModerationDmFlags.KICK)) {
    for (let member of canEdit) {
      try {
        // in their language (or the server's), not the moderator's
        const dm = await getTranslatorForUser(context, member.id);
        const dmReason = (dm.language === auditTranslator.language) ? reason : createReason(dm);
        const message = await member.createMessage([
          dm.translate('moderation_kick.you_have_been_kicked_from', {guild: guild.id, name: Markup.escape.all(guild.name)}),
          '',
          dm.translate('moderation_kick.details', {reason: Markup.codeblock(dmReason)}),
        ].join('\n'));
        dms.set(member.id, message);
      } catch(error) {
        // maybe log this?
      }
    }
  }

  const failed: Array<{error: any, member: Structures.Member}> = [];
  const stillBanned: Array<{error: any, member: Structures.Member}> = [];
  if (deleteMessageSeconds) {
    // there's no bulk kick, but the ban half of a cleaning kick can go through the bulk ban
    const errors = await banUsers(context, context.guildId!, canEdit.map((member) => member.id), {deleteMessageSeconds, reason});
    for (let { error, userId } of errors) {
      failed.push({error, member: canEdit.find((member) => member.id === userId)!});
    }
    for (let member of canEdit) {
      if (errors.some(({ userId }) => userId === member.id)) {
        continue;
      }
      // retried with a wait (a 429 or a hiccup right after the ban), otherwise a kick would leave them banned
      for (let attempt = 0; ; attempt++) {
        try {
          await member.removeBan({reason});
          break;
        } catch(error) {
          if (UNBAN_RETRY_DELAYS.length <= attempt) {
            // they're banned, not just not kicked, said apart so the moderator knows to unban them
            stillBanned.push({error, member});
            break;
          }
          await Timers.sleep(UNBAN_RETRY_DELAYS[attempt]);
        }
      }
    }
  } else {
    // one failure (rate limit, 5xx, missing permissions) shouldn't stop the rest or the summary
    for (let member of canEdit) {
      try {
        await member.remove({reason});
      } catch(error) {
        failed.push({error, member});
      }
    }
  }
  for (let { member } of [...failed, ...stillBanned]) {
    canEdit.splice(canEdit.indexOf(member), 1);
    // they weren't kicked, so the dm saying they were shouldn't stay around
    const message = dms.get(member.id);
    if (message) {
      try {
        await message.delete();
      } catch(error) {
        // they still got it, nothing else to do
      }
    }
  }

  const display: DisplayPayload = {fields: []};
  display.color = EmbedColors.DEFAULT;
  {
    const description: Array<string> = [];
    if (canEdit.length) {
      const members = canEdit.map((member) => `${member.mention} ${Markup.spoiler(`(${member})`)}`);
      for (let member of members) {
        description.push(`-> ${member}`);
      }
      if (reason) {
        description.push('');
        description.push(translate('moderation_kick.audit_log_reason', {reason: Markup.codeblock(reason)}));
      }
      description.push('\u200b');
    }
    if (description.length) {
      display.fields!.push({name: translate('moderation_kick.kicked'), value: description.join('\n')});
    }
  }

  {
    const description: Array<string> = [];
    if (cannotEdit.length || clientCannotEdit.length) {
      if (clientCannotEdit.length) {
        const members = clientCannotEdit.map((member) => `${member.mention} ${Markup.spoiler(`(${member})`)}`);
        description.push(translate('moderation_kick.couldn_t_kick_due_to_bot_s'));
        for (let member of members) {
          description.push(`-> ${member}`);
        }
      }
      description.push('');
      if (cannotEdit.length) {
        const members = cannotEdit.map((member) => `${member.mention} ${Markup.spoiler(`(${member})`)}`);
        description.push(translate('moderation_kick.couldn_t_kick_due_to_your_role'));
        for (let member of members) {
          description.push(`-> ${member}`);
        }
      }
      description.push('');
    }

    if (failed.length) {
      description.push(translate('moderation_kick.couldn_t_kick_errored'));
      for (let { error, member } of failed) {
        description.push(`-> ${member.mention} ${Markup.spoiler(`(${member})`)} ${Markup.codestring(String((error && error.message) || error).slice(0, 100))}`);
      }
      description.push('');
    }

    if (stillBanned.length) {
      description.push(translate('moderation_kick.still_banned'));
      for (let { error, member } of stillBanned) {
        description.push(`-> ${member.mention} ${Markup.spoiler(`(${member})`)} ${Markup.codestring(String((error && error.message) || error).slice(0, 100))}`);
      }
      description.push('');
    }

    if (us.length) {
      const members = us.map((member) => `${member.mention} ${Markup.spoiler(`(${member})`)}`);
      description.push(translate('moderation_kick.cannot_kick_yourself_or_myself'));
      for (let member of members) {
        description.push(`-> ${member}`);
      }
    }

    if (description.length) {
      display.fields!.push({name: translate('moderation_kick.unable_to_kick'), value: description.join('\n')});
    }
  }

  if (payload.notFound.length) {
    const text = payload.notFound.map((notFound) => Markup.escape.all(notFound)).join(', ');
    display.fields!.push({name: translate('moderation_kick.not_found'), value: text});
  }

  {
    const kicked = canEdit.length;
    const unableToKick = cannotEdit.length + clientCannotEdit.length + us.length + failed.length + stillBanned.length;
    const notFound = payload.notFound.length;

    const description: Array<string> = [];
    if (kicked) {
      description.push((1 < kicked) ? translate('moderation_kick.kicked_members', {kicked: kicked.toLocaleString(language)}) : translate('moderation_kick.kicked_member', {kicked: kicked.toLocaleString(language)}));
    }
    if (unableToKick) {
      description.push((1 < unableToKick) ? translate('moderation_kick.unable_to_kick_members', {unableToKick: unableToKick.toLocaleString(language)}) : translate('moderation_kick.unable_to_kick_member', {unableToKick: unableToKick.toLocaleString(language)}));
    }
    if (notFound) {
      description.push((1 < notFound) ? translate('moderation_kick.unable_to_find_members', {notFound: notFound.toLocaleString(language)}) : translate('moderation_kick.unable_to_find_member', {notFound: notFound.toLocaleString(language)}));
    }
    if (description.length) {
      display.footer = description.join(', ');
    }
  }

  return displayReply(context, display, options);
}
