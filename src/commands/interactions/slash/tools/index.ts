import { ApplicationIntegrationTypes, InteractionContextTypes } from 'detritus-client/lib/constants';

import { I18n } from '../../../../utils';

import { BaseSlashCommand } from '../../basecommand';

import { ToolsCodeCommand } from './code';
import { ToolsColorCommand } from './color';
import { ToolsExifCommand } from './exif';
import { ToolsHashCommand } from './hash';
import { ToolsImageToAudioCommand } from './image-to-audio';
import { ToolsLabelsCommand } from './labels';
import { ToolsMathCommand } from './math';
import { ToolsOCRCommand } from './ocr';
import { ToolsOCRTranslateCommand } from './ocr-translate';
import { ToolsSafetyLabelsCommand } from './safety-labels';
import { ToolsSSTVCommand } from './sstv';
import { ToolsToneCommand } from './tone';
import { ToolsTranscribeCommand } from './transcribe';
import { ToolsTranscribeTranslateCommand } from './transcribe-translate';
import { ToolsTranslateCommand } from './translate';
import { ToolsUnicodeCommand } from './unicode';
import { ToolsWeatherCommand } from './weather';

import { ToolsFaxGroupCommand } from './fax';
import { ToolsFSKGroupCommand } from './fsk';
import { ToolsMLGroupCommand } from './ml';
import { ToolsQrGroupCommand } from './qr';


export default class ToolsGroupCommand extends BaseSlashCommand {
  description = 'Translate, OCR, math, QR codes, weather and more';
  descriptionLocalizations = I18n.localizations('commands.tools.description');
  name = 'tools';
  nameLocalizations = I18n.localizations('commands.tools.name');

  contexts = [
    InteractionContextTypes.GUILD,
    InteractionContextTypes.BOT_DM,
    InteractionContextTypes.PRIVATE_CHANNEL,
  ];
  integrationTypes = [
    ApplicationIntegrationTypes.GUILD_INSTALL,
    ApplicationIntegrationTypes.USER_INSTALL,
  ];

  constructor() {
    super({
      options: [
        new ToolsCodeCommand(),
        new ToolsColorCommand(),
        new ToolsExifCommand(),
        new ToolsFaxGroupCommand(),
        new ToolsFSKGroupCommand(),
        new ToolsHashCommand(),
        new ToolsImageToAudioCommand(),
        new ToolsLabelsCommand(),
        new ToolsMLGroupCommand(),
        new ToolsMathCommand(),
        new ToolsOCRCommand(),
        new ToolsOCRTranslateCommand(),
        new ToolsQrGroupCommand(),
        new ToolsSafetyLabelsCommand(),
        new ToolsSSTVCommand(),
        new ToolsToneCommand(),
        new ToolsTranscribeCommand(),
        new ToolsTranscribeTranslateCommand(),
        new ToolsTranslateCommand(),
        new ToolsUnicodeCommand(),
        new ToolsWeatherCommand(),
      ],
    });
  }
}
