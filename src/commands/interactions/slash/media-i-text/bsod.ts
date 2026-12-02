import { Interaction } from 'detritus-client';

import { Formatter, I18n, Parameters } from '../../../../utils';

import { BaseInteractionCommandOption } from '../../basecommand';


export const COMMAND_NAME = 'bsod';

const Bsod = Formatter.Commands.MediaICreateBsod;

export class MediaIBsodCommand extends BaseInteractionCommandOption {
  description = 'Make a fake Windows blue screen, from Windows 1.01 to 11 24H2';
  descriptionLocalizations = I18n.localizations('commands.media_i.fun.bsod.description');
  metadata = {
    credits: Bsod.CREDITS,
    id: Bsod.COMMAND_ID,
  };
  name = COMMAND_NAME;
  nameLocalizations = I18n.localizations('commands.media_i.fun.bsod.name');

  constructor() {
    super({
      options: [
        {
          name: 'text',
          description: 'The message (Default: the real one)',
          ...I18n.optionLocalizations('commands.media_i.fun.bsod.text'),
          maxLength: 1000,
          value: Parameters.selectedText({maxLength: 1000, parseMentions: true}),
        },
        {
          name: 'os',
          description: 'Which Windows (Default: 10)',
          ...I18n.optionLocalizations('commands.media_i.fun.bsod.os'),
          choices: Parameters.Slash.oneOf<string>({
            choices: Bsod.BsodSystems,
            defaultChoice: Bsod.BsodSystems.WIN_10,
            descriptions: Bsod.BsodSystemsToText,
            doNotSort: true,
          }),
        },
        {
          name: 'format',
          description: 'Which screen, not every Windows has each one (Default: Stop error)',
          ...I18n.optionLocalizations('commands.media_i.fun.bsod.format'),
          choices: Parameters.Slash.oneOf<string>({
            choices: Bsod.BsodFormats,
            defaultChoice: Bsod.BsodFormats.STOP,
            descriptions: Bsod.BsodFormatsToText,
            doNotSort: true,
          }),
        },
        {
          name: 'stop-code',
          description: 'A stop code name, hex like 0x7E, or random',
          ...I18n.optionLocalizations('commands.media_i.fun.bsod.stop_code'),
          label: 'code',
          maxLength: 64,
          onAutoComplete: Parameters.AutoComplete.bsodStopCodes,
          value: Parameters.string({maxLength: 64}),
        },
        {
          name: 'driver',
          description: 'The file that failed, like nvlddmkm.sys',
          ...I18n.optionLocalizations('commands.media_i.fun.bsod.driver'),
          maxLength: 64,
          value: Parameters.string({maxLength: 64}),
        },
        {
          name: 'style',
          description: 'Draw it like another system (Default: Authentic)',
          ...I18n.optionLocalizations('commands.media_i.fun.bsod.style'),
          choices: Parameters.Slash.oneOf<string>({
            choices: Bsod.BsodStyles,
            defaultChoice: Bsod.BsodStyles.AUTHENTIC,
            descriptions: Bsod.BsodStylesToText,
            doNotSort: true,
          }),
        },
        {
          name: 'theme',
          description: 'Background color (Default: Authentic)',
          ...I18n.optionLocalizations('commands.media_i.fun.bsod.theme'),
          choices: Parameters.Slash.oneOf<string>({
            choices: Bsod.BsodThemes,
            defaultChoice: Bsod.BsodThemes.AUTHENTIC,
            descriptions: Bsod.BsodThemesToText,
            doNotSort: true,
          }),
        },
        {
          name: 'percent',
          description: 'Progress, where the screen shows one',
          ...I18n.optionLocalizations('commands.media_i.fun.bsod.percent'),
          maxValue: 100,
          minValue: 0,
          type: Number,
        },
        {
          name: 'aspect',
          description: 'Screen shape (Default: 16:9)',
          ...I18n.optionLocalizations('commands.media_i.fun.bsod.aspect'),
          choices: Parameters.Slash.oneOf<string>({
            choices: Bsod.BsodAspects,
            defaultChoice: Bsod.BsodAspects.WIDE,
            descriptions: Bsod.BsodAspectsToText,
            doNotSort: true,
          }),
        },
        {
          name: 'resolution',
          description: 'Image size (Default: 1080p)',
          ...I18n.optionLocalizations('commands.media_i.fun.bsod.resolution'),
          choices: Parameters.Slash.oneOf<string>({
            choices: Bsod.BsodResolutions,
            defaultChoice: Bsod.BsodResolutions.FHD,
            descriptions: Bsod.BsodResolutionsToText,
            doNotSort: true,
          }),
          label: 'res',
        },
        {
          name: 'crt',
          description: 'Draw CRT scanlines over it',
          ...I18n.optionLocalizations('commands.media_i.fun.bsod.crt'),
          type: Boolean,
        },
      ],
    });
  }

  async run(context: Interaction.InteractionContext, args: Formatter.Commands.MediaICreateBsod.CommandArgs) {
    return Formatter.Commands.MediaICreateBsod.createMessage(context, args);
  }
}
