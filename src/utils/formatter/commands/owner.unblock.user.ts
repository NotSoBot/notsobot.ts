import { Command, Interaction, Structures } from 'detritus-client';

import { editUser } from '../../../api';
import UserStore from '../../../stores/users';
import { getTranslator } from '../../i18n';
import { createUserString, displayReply } from '../../../utils';


export interface CommandArgsBefore {
  user: Structures.Member | Structures.User | null,
}

export interface CommandArgs {
  user: Structures.Member | Structures.User,
}


export const COMMAND_ID = 'owner.unblock.user';

export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  const { language, translate, translateMaybe } = await getTranslator(context);
  const user = await UserStore.getOrFetch(context, args.user.id);
  if (user) {
    await editUser(context, user.id, {blocked: false});
  }
  return displayReply(context, {description: translate('owner_unblock_user.alright_unblocked', {user: createUserString(args.user.id, args.user)})});
}
