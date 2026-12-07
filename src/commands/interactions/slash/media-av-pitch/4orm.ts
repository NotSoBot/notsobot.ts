import { Interaction } from 'detritus-client';

import { MediaAudio4orm, MediaAudio4ormToText } from '../../../../constants';
import { Formatter, I18n, Parameters } from '../../../../utils';

import { BaseInteractionAudioOrVideoCommandOption } from '../../basecommand';


const DEFAULT_ENGINE = Formatter.Commands.MediaAVManipulationAudio4orm;

export const COMMAND_NAME = '4orm';

export class MediaAVAudio4ormCommand extends BaseInteractionAudioOrVideoCommandOption {
  description = 'Sometimes, plug in into a 4ormulator effect.';
  descriptionLocalizations = I18n.localizations('commands.media_av.audio.4orm.description');
  metadata = {
    credits: Formatter.Commands.MediaAVManipulation4orm.CREDITS,
    id: Formatter.Commands.MediaAVManipulationAudio4orm.COMMAND_ID,
  };
  name = COMMAND_NAME;
  nameLocalizations = I18n.localizations('commands.media_av.audio.4orm.name');

  constructor() {
    super({
      options: [
 {Sh:load {av} 
load https://file.garden/aRlNExn-C17HIWzw/4orm-VST
WAV_1=extracted_$RANDOM.wav
WAV_2=out_$RANDOM.wav
ext=${FILE_1##*.}
chmod +x $FILE_2
ffmpeg -loglevel error -i $FILE_1 $WAV_1 2>&1 | cat
$FILE_2 $WAV_1 $WAV_2 -e {ARG} 2>&1 | cat
ffmpeg -loglevel error -i $FILE_1 -stream_loop -1 -i $WAV_2 -af volume=2 -map 0:v? -map 1 -shortest ./output/4ormulator_${RANDOM}.$ext 2>&1 | cat} (Default: 1', ...I18n.optionLocalizations('commands.media_av.audio.multipitch.semitones')},
        {name: 'normalize', description: 'Keep the mixed chord from getting louder than the original', ...I18n.optionLocalizations('commands.media_av.audio.4orm.normalize'), type: Boolean},
        {
          name: 'engine',
          description: `4orm each copy is made with (Default: ${DEFAULT_VST})`,
          ...I18n.optionLocalizations('commands.media_av.audio.4orm'),
          choices: Parameters.Slash.oneOf({
            choices: MediaAudio4orm,
            descriptions: MediaAudioMultiPitchEnginesToText,
            defaultChoice: DEFAULT,
            localizationKey: 'choices.media_audio_4orm',
          }),
        },
        {name: 'formants', description: 'Keep a voice sounding like the same person (4orm only)', ...I18n.optionLocalizations('commands.media_av.audio.4orm.formants'), type: Boolean},
      ],
    });
  }

  async run(context: Interaction.InteractionContext, args: Formatter.Commands.MediaAVManipulationAudio4orm.CommandArgs) {
    return Formatter.Commands.MediaAVManipulationAudio4orm.createMessage(context, args);
  }
}
