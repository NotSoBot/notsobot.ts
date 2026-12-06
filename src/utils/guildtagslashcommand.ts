import { Interaction, Structures } from 'detritus-client';
import { ApplicationCommandTypes } from 'detritus-client/lib/constants';

import { CommandCategories } from '../constants';
import TagCustomCommandStore from '../stores/tagcustomcommands';
import { BaseSlashCommand } from '../commands/interactions/basecommand';
import { replyWarning as replyErrorWarning, warning } from '../commands/errors';
import * as Formatter from './formatter';
import * as I18n from './i18n';
import {
  GuildTagSlashArgsBefore,
  MAX_GUILD_TAG_SLASH_COMMANDS,
  buildGuildTagSlashOptions,
  getLocalGuildSlashInfo,
  getReservedGlobalSlashNames,
  resolveTagForSlashName,
} from './tagslashcommands';


// the class lives apart from ./tagslashcommands: listeners/tagcustomslash loads that file while
// commands/interactions/basecommand is still half loaded, and `extends` needs the finished class
function scheduleStaleGuildSlashCleanup(context: Interaction.InteractionContext, guildId: string): void {
  try {
    // lazy require prevents a circular dependency with listeners/tagcustomslash.ts
    const listener = (require('../listeners/tagcustomslash') as typeof import('../listeners/tagcustomslash')).default;
    const cluster = context.client.cluster;
    if (cluster && listener && typeof listener.scheduleSync === 'function') {
      listener.scheduleSync(cluster, guildId, 0, {forceRemoteCheck: true});
    }
  } catch (error) {

  }
}


export class GuildTagSlashCommand extends BaseSlashCommand {
  description = 'Run a custom command tag';
  disableDm = true;
  metadata = {
    category: CommandCategories.TAGS,
    id: Formatter.Commands.TagShowCustomCommand.COMMAND_ID,
  };
  name = 'custom-tag-command';

  constructor() {
    super({
      options: buildGuildTagSlashOptions(),
    });
    this._transferValuesToChildren();
  }

  override getInvoker(data: Structures.InteractionDataApplicationCommand) {
    if (data.type === ApplicationCommandTypes.CHAT_INPUT && data.guildId) {
      return this;
    }
    return null;
  }

  async onBeforeRun(context: Interaction.InteractionContext, args: GuildTagSlashArgsBefore) {
    const invokedName = context.data.fullName || context.data.name;
    args.tag = null;
    args.text = invokedName;

    if (!context.guildId) {
      return false;
    }

    const tags = await TagCustomCommandStore.maybeGetOrFetchGuildCommands(context, context.guildId);
    if (!tags) {
      scheduleStaleGuildSlashCleanup(context, context.guildId);
      return false;
    }

    const reservedNames = getReservedGlobalSlashNames(context.interactionCommandClient);
    const localGuild = getLocalGuildSlashInfo(context.interactionCommandClient, context.guildId);
    const tag = resolveTagForSlashName(tags.values(), invokedName, {
      maxCommands: MAX_GUILD_TAG_SLASH_COMMANDS - localGuild.count,
      preservedGuildNames: localGuild.names,
      reservedNames,
    });
    if (!tag) {
      scheduleStaleGuildSlashCleanup(context, context.guildId);
      return false;
    }

    const isNsfw = Boolean(tag.nsfw || tag.reference_tag?.nsfw);
    if (isNsfw && !(context.channel && context.channel.nsfw)) {
      args.nsfwBlocked = true;
      return false;
    }

    args.tag = tag;
    args.text = tag.name;
    return true;
  }

  async onCancelRun(context: Interaction.InteractionContext, args: GuildTagSlashArgsBefore) {
    const { translate } = await I18n.getTranslator(context);
    if (args.nsfwBlocked) {
      return replyErrorWarning(context, warning(translate('errors.not_nsfw_channel')), {ephemeral: true});
    }
    return replyErrorWarning(context, translate('tag.unknown'), {ephemeral: true});
  }

  async run(context: Interaction.InteractionContext, args: Formatter.Commands.TagShowCustomCommand.CommandArgs) {
    return Formatter.Commands.TagShowCustomCommand.createMessage(context, args);
  }
}
