import { Command, Interaction, Structures } from 'detritus-client';
import {
  InteractionCallbackTypes,
  MessageComponentInputTextStyles,
  MessageComponentTypes,
  MessageFlags,
} from 'detritus-client/lib/constants';
import {
  Components,
  ComponentActionRow,
  ComponentButton,
  ComponentContainer,
  ComponentContext,
  ComponentSection,
  ComponentSelectMenu,
  InteractionModal,
  InteractionModalArgs,
  InteractionModalContext,
  Markup,
} from 'detritus-client/lib/utils';

import { Translator, getCachedTranslator, getTranslator } from '../../i18n';

import { createTagUse, editTag, fetchFileVanity } from '../../../api';
import CommunitySettingsStore from '../../../stores/communitysettings';
import UserStore from '../../../stores/users';
import { getApiError } from '../../../api/errors';
import { RestResponsesRaw } from '../../../api/types';
import { EmbedColors, Mimetypes, MimetypesToExtension } from '../../../constants';
import {
  DefaultParameters,
  Page,
  PageObject,
  Paginator,
  TagFormatter,
  checkNSFW,
  editOrReply,
  mediaReplyFromOptions,
  ThinkingReply,
  timeLimitParts,
} from '../../../utils';
import { queueDeleteOf } from '../../messagedeletes';


export const COMMAND_ID = 'tag.show';

export interface CommandArgsBefore {
  arguments?: string,
  tag: false | null | RestResponsesRaw.Tag,
}

export interface CommandArgs {
  arguments?: string,
  tag: RestResponsesRaw.Tag,
}

// a button press (or the modal it opened) whose response is the reply, a new message after NotSoAI's earlier one
export type TagReplyTarget = ComponentContext | InteractionModalContext;

// NotSoAI's `ai`/`ai_input` components: a press sends its text as the user's next message (`continueAI` in tag.generate,
// passed in since tag.generate imports this file). Without it they're inert, like a user tag's would be
export interface TagMessageAIOptions {
  onContinue: (replyTo: TagReplyTarget, prompt: string) => Promise<unknown>,
}

export interface TagMessageOptions {
  ai?: TagMessageAIOptions,
  // the reply is `componentContext`'s response, a new message (NotSoAI continuing), not an edit of the pressed one
  continuation?: boolean,
}

// NotSoAI's questions get longer than a tag's buttons, someone has to read them and pick
export const AI_COMPONENTS_TIMEOUT = 10 * 60 * 1000;

// "-# premium plus · stops in 47 seconds" for a tag that started running at `startedAt`. `parse` picks its deadline
// right after that (the same `getMaxTime`, and these tags never pass their own limits), so it's at most a few ms early
export async function tagTimeLimitText(
  context: Command.Context | Interaction.InteractionContext,
  translate: Translator['translate'],
  startedAt: number,
  tagContext?: TagFormatter.TagContext,
): Promise<string> {
  const { maxTime, tier } = await TagFormatter.getMaxTimeTier(context, TagFormatter.TagLimitDefaults, tagContext);
  return `-# ${timeLimitParts(translate, tier, startedAt + maxTime).join(' · ')}`;
}


export async function parseTag(
  context: Command.Context | Interaction.InteractionContext,
  tagContent: string,
  args?: string,
  tagContext?: TagFormatter.TagContext,
): Promise<TagFormatter.TagResult> {
  const startedAt = Date.now();
  const thinking = new ThinkingReply(context, (translate) => tagTimeLimitText(context, translate, startedAt, tagContext));
  try {
    const parsedTag = await TagFormatter.parse(context, tagContent, args, undefined, tagContext);
    await TagFormatter.attachLoneMediaUrl(context, parsedTag, tagContent);
    return parsedTag;
  } finally {
    await thinking.stop();
  }
}


export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  // parse it
  const { tag } = args;
  const directoryVerified = await increaseUsage(context, tag);

  context.metadata = Object.assign({}, context.metadata, {tag});
  const tagContent = (tag.reference_tag) ? tag.reference_tag.content : tag.content;
  const parsedTag = await parseTag(context, tagContent, args.arguments, {directoryVerified});
  // maybeReplaceContent reads the refreshed attachment urls from here, it used to only be set later in createTagMessage
  context.metadata = Object.assign({}, context.metadata, {parsedTag});
  await maybeReplaceContent(context, tag);
  return await createTagMessage(context, parsedTag);
}


export async function createTagMessage(
  context: Command.Context | Interaction.InteractionContext,
  parsedTag: TagFormatter.TagResult,
  title?: string,
  componentContext?: TagReplyTarget,
  messageOptions: TagMessageOptions = {},
) {
  const { language, translate, translateMaybe } = await getTranslator(context);
  context.metadata = Object.assign({}, context.metadata, {parsedTag});
  // component/timeout executions are not the first parse, so their {newline}s are not replaced yet
  parsedTag.text = parsedTag.text.replace(TagFormatter.REGEX_NEWLINE_SENTINEL, '\n');

  if (parsedTag.pages.length) {
    // a paginator would take over the command's reply, not the press's
    if (context instanceof ComponentContext || messageOptions.continuation) {
      throw new TagFormatter.TagError(translate('tag_show.tagscript_does_not_support_pages_inside_of'));
    }

    const pages = generatePages(context, parsedTag);
    const paginator = new Paginator(context, {pages});
    return await paginator.start();
  }

  let isComponentsV2 = false;

  const options: Command.EditOrReply = {};
  if (parsedTag.components) {
    const components = generateComponents(context, parsedTag, {
      ai: messageOptions.ai,
      replyTo: (messageOptions.continuation) ? componentContext : undefined,
    });
    if (components) {
      options.components = components;
      isComponentsV2 = components.isV2;
    }
  }

  let content = parsedTag.text.trim().slice(0, 4000).trim();
  // text that's only zero width spaces/blank characters would reply with what looks like an empty message, so the tag
  // gets "returned no content" instead
  if (isInvisibleText(content)) {
    content = '';
  }
  if (title) {
    content = [title + '\n', content].join('\n').slice(0, 4000).trim();
  }
  content = TagFormatter.breakInviteLinks(content);

  if (content) {
    if (isComponentsV2) {
      // add text display component
      if (options.components && options.components instanceof Components) {
        options.components.createTextDisplay({content});
        options.components.components.unshift(options.components.components.pop()!);
        if (40 < options.components.components.length) {
          options.components.components = options.components.components.slice(0, 40);
        }
      }
    } else {
      options.content = content.slice(0, 2000);
    }
  }

  if (parsedTag.embeds.length && !isComponentsV2) {
    // add checks for embed lengths
    options.embeds = parsedTag.embeds.slice(0, 10);
  }

  if (parsedTag.files.length) {
    options.files = parsedTag.files.slice(0, 10).map((file) => {
      if (file.waveform && !isComponentsV2) {
        options.flags = MessageFlags.IS_VOICE_MESSAGE;
      }
      return {
        description: file.description,
        durationSecs: file.durationSecs,
        filename: file.filename,
        hasSpoiler: file.spoiler,
        title: TagFormatter.getTagFileTitle(file),
        waveform: file.waveform,
        value: file.buffer,
      };
    });
  }

  await maybeCheckNSFW(context, options);

  // what's left to send, not what the tag asked for: components that all got dropped, or embeds with nothing in them,
  // made a message discord refuses as empty ("Cannot send an empty message", 50006)
  const hasComponents = (
    !!options.components &&
    ((options.components instanceof Components) ? !!options.components.components.length : !!(options.components as Array<any>).length)
  );
  if (
    !options.content &&
    !hasComponents &&
    !(options.embeds && options.embeds.some(hasEmbedContent)) &&
    !(options.files && options.files.length)
  ) {
    options.content = translate('tag_show.tag_returned_no_content');
  }

  if (options.flags && (content.length || parsedTag.embeds.length || parsedTag.files.length !== 1 || parsedTag.components)) {
    options.flags = undefined;
  }

  if (options.content && (!options.embeds || !options.embeds.length)) {
    options.flags = (options.flags || 0) | MessageFlags.SUPPRESS_EMBEDS;
  }

  // a lone file or nsb.gg url gets shown like a media command's reply. not for button/select runs, editing their
  // message into components v2 would keep its old content
  if (!componentContext) {
    const media = await getMediaReplyOptions(context, parsedTag, content, options);
    if (media) {
      return mediaReplyFromOptions(context, media.value, media.options);
    }
  }

  if (!componentContext && options.flags && (options.flags & MessageFlags.IS_VOICE_MESSAGE)) {
    await deletePreviousReply(context);
  }

  return editOrReply(componentContext || context, options);
}


// a message can't be edited into a voice message, so a reply from before (like "Thinking...") has to go first
async function deletePreviousReply(context: Command.Context | Interaction.InteractionContext): Promise<void> {
  if (!(context instanceof Command.Context)) {
    return;
  }
  const old = context.commandClient.replies.get(context.messageId);
  if (!old) {
    return;
  }
  context.commandClient.replies.delete(context.messageId);
  if (!old.reply.deleted) {
    try {
      await queueDeleteOf(old.reply);
    } catch(error) {
      // no access anymore, the voice message still goes out
    }
  }
}


// `https://cdn.nsb.gg/{vanity}.{extension}` or `https://nsb.gg/{vanity}.{extension}`, assets (`/assets/...`) aren't files
const REGEX_NSB_GG_URL = /^<?(https?:\/\/(?:cdn\.)?nsb\.gg\/([^\s\/<>.]+)\.[a-z0-9]+)>?$/i;

export async function getMediaReplyOptions(
  context: Command.Context | Interaction.InteractionContext,
  parsedTag: TagFormatter.TagResult,
  content: string,
  options: Command.EditOrReply,
): Promise<{options: Parameters<typeof mediaReplyFromOptions>[2], value: Buffer} | null> {
  if (
    // the tag asked for discord's own attachment/link instead
    parsedTag.variables[TagFormatter.PrivateVariables.SETTINGS][TagFormatter.TagSettings.DISPLAY_MEDIA_AS_NATIVE] ||
    (parsedTag.components && parsedTag.components.components.length) ||
    parsedTag.embeds.length ||
    // voice messages stay as discord's own player
    (options.flags && (options.flags & MessageFlags.IS_VOICE_MESSAGE))
  ) {
    return null;
  }

  // text alongside the file goes above it, like a media command's description
  if (parsedTag.files.length === 1) {
    const file = parsedTag.files[0];
    if (!file.buffer) {
      return null;
    }
    // mediaReply adds the extension back on
    const dot = file.filename.lastIndexOf('.');
    if (dot <= 0) {
      return null;
    }
    const extension = file.filename.slice(dot + 1);
    const value = (typeof(file.buffer) === 'string') ? Buffer.from(file.buffer) : file.buffer;
    const { response } = file;
    const item = (response) ? response.items[0] : null;
    const metadata = (item) ? item.file.metadata : null;
    return {
      options: {
        altText: file.description,
        content: content.slice(0, 2000) || undefined,
        extension,
        filename: file.filename.slice(0, dot),
        framecount: (metadata) ? metadata.framecount : undefined,
        height: (metadata) ? metadata.height : undefined,
        mimetype: (metadata) ? metadata.mimetype : getMimetypeFromExtension(extension),
        size: value.length,
        spoiler: file.spoiler || (!!item && item.file.has_nsfw),
        took: (response) ? response.took : undefined,
        width: (metadata) ? metadata.width : undefined,
      },
      value,
    };
  }

  if (!parsedTag.files.length) {
    const match = content.match(REGEX_NSB_GG_URL);
    if (match) {
      const [ , url, vanity ] = match;
      // uploads from the tag's own functions are saved, anything else gets looked up
      const response = TagFormatter.getStorageResponse(parsedTag, url);
      const item = (response) ? response.items[0] : null;
      let storage = (item) ? item.storage : null;
      if (!storage) {
        try {
          storage = await fetchFileVanity(context, vanity);
        } catch(error) {
          // expired or not a file, leave it as a link
          return null;
        }
      }
      return {
        options: {
          extension: storage.metadata.extension,
          filename: storage.filename_safe_base,
          framecount: storage.metadata.framecount,
          height: storage.metadata.height,
          mimetype: storage.metadata.mimetype,
          size: storage.metadata.size,
          spoiler: !!item && item.file.has_nsfw,
          storage,
          took: (response) ? response.took : undefined,
          width: storage.metadata.width,
        },
        value: Buffer.alloc(0),
      };
    }
  }

  return null;
}


function getMimetypeFromExtension(extension: string): string | undefined {
  extension = extension.toLowerCase();
  if (extension === 'jpeg') {
    return Mimetypes.IMAGE_JPEG;
  }
  if (extension === 'apng') {
    return Mimetypes.IMAGE_X_APNG;
  }
  for (let mimetype of Object.values(Mimetypes)) {
    if (MimetypesToExtension[mimetype] === extension) {
      return mimetype;
    }
  }
  return undefined;
}


// what a tag message's components are doing, see `generateComponents`
type ComponentsState = 'idle' | 'executing' | 'continuing' | 'locked' | 'expired';

export interface GenerateComponentsOptions {
  ai?: TagMessageAIOptions,
  // the message is this press's response (NotSoAI continuing), its components are turned off through it
  replyTo?: TagReplyTarget,
}

export function generateComponents(
  context: Command.Context | Interaction.InteractionContext,
  parsedTag: TagFormatter.TagResult,
  options: GenerateComponentsOptions = {},
): Components | null {
  const { language, translate, translateMaybe } = getCachedTranslator(context);
  if (!parsedTag.components || !parsedTag.components.components.length) {
    return null;
  }

  const { replyTo } = options;
  // one thing at a time on the message: a tagscript press (`executing`), NotSoAI's turn after a press (`continuing`) or
  // the timeout. `locked` is after a one-time `ai` pick and `expired` after the timeout, nothing works after either
  let state: ComponentsState = 'idle';
  const hasAI = parsedTag.components.components.some(TagFormatter.hasComponentAI);

  // the message these components are on (the command's reply, or the press NotSoAI continued from) with its buttons and
  // select menus turned off, `message` is it when we have it already
  const disableOwnerComponents = async (message?: Structures.Message | null) => {
    let response: Structures.Message | null = message || null;
    if (!response) {
      if (replyTo) {
        response = await replyTo.fetchResponse().catch(() => null);
      } else if (context instanceof Command.Context) {
        response = (context.response && context.response.canEdit) ? context.response : null;
      } else {
        response = context.response;
      }
    }
    if (!response) {
      return;
    }
    const raw = disableComponentsJSON(JSON.parse(JSON.stringify(response.components)));
    const components = {toJSON: () => raw};
    if (replyTo) {
      await replyTo.editOrRespond({components} as any);
    } else if (context instanceof Command.Context) {
      if (context.response && context.response.canEdit) {
        await context.response.edit({components});
      }
    } else {
      await editOrReply(context, {attachments: undefined, content: undefined, components, embeds: undefined} as any);
    }
  };

  // the onTimeout script, or the components stripped (turned off for components v2)
  const expire = async () => {
    if (parsedTag.components && parsedTag.components.onTimeout) {
      // fresh limits like a press gets, a tag that used up its iterations printed the script as raw text (and one that
      // used up its function calls or requests errored). the files stay, the edit re-sends what the message shows
      const files = parsedTag.files;
      TagFormatter.resetTagLimits(parsedTag);
      parsedTag.files = files;
      await TagFormatter.increaseComponentExecutions(parsedTag);
      const newParsedTag = await TagFormatter.parse(
        context,
        parsedTag.components.onTimeout,
        '',
        parsedTag.variables,
        parsedTag.context,
        parsedTag.limits,
        parsedTag.files,
        true,
        {isRoot: true},
      );
      return createTagMessage(context, newParsedTag);
    }

    if (replyTo) {
      return disableOwnerComponents();
    }

    let response: Structures.Message | null = null;
    if (context instanceof Command.Context) {
      const contextResponse = context.response;
      if (contextResponse && contextResponse.canEdit) {
        response = contextResponse;
      }
    } else if (context instanceof Interaction.InteractionContext) {
      response = context.response;
    }

    let components: any;
    if (response) {
      if (response.hasFlagComponentsV2) {
        const raw = disableComponentsJSON(JSON.parse(JSON.stringify(response.components)));
        components = {toJSON: () => raw};
      } else {
        components = [];
      }

      if (context instanceof Command.Context) {
        return await response.edit({components});
      } else if (context instanceof Interaction.InteractionContext) {
        return editOrReply(context, {
          attachments: undefined,
          content: undefined,
          components,
          embeds: undefined,
        });
      }
    } else {
      // fall back to just clearing out all components and pray its not ComponentsV2
      if (context instanceof Interaction.InteractionContext) {
        return editOrReply(context, {
          attachments: undefined,
          content: undefined,
          components: [],
          embeds: undefined,
        });
      }
    }
  };

  const components = new Components({
    timeout: (hasAI) ? AI_COMPONENTS_TIMEOUT : 1 * (60 * 1000),
    onError: async (componentContext: ComponentContext, error: Error) => {
      // a components v2 message can't have content, discord refused the edit and the press failed without a word
      const pressed = componentContext.interaction.message;
      const isComponentsV2 = !!(pressed && pressed.hasFlagComponentsV2);
      return componentContext.editOrRespond(await formatComponentErrorReply(context, error, isComponentsV2));
    },
    onTimeout: async () => {
      // NotSoAI's turn is on another message and leaves this one's listener as is, it expires once the turn is done.
      // a tagscript press re-arms this listener when it turns the buttons off, but one running past it (premium tags
      // run longer than the listener lasts) expires once it's done unless its result brought its own components. after
      // a one-time pick the buttons are already off
      if (state === 'continuing' || state === 'executing') {
        state = 'expired';
        return;
      }
      if (state !== 'idle') {
        return;
      }
      state = 'expired';
      return expire();
    },
  });

  // NotSoAI's turn after a press: the press's response is the new reply, a one-time pick turns the message's components off
  // first. only one at a time, a double click shouldn't spend twice
  const continueAI = async (
    target: TagReplyTarget,
    pressed: Structures.Message | null | undefined,
    once: boolean,
    prompt: string,
  ) => {
    state = 'continuing';
    let locks = false;
    try {
      await target.respond(InteractionCallbackTypes.DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE);
      if (once) {
        locks = true;
        await disableOwnerComponents(pressed).catch(() => {});
      }
      await options.ai!.onContinue(target, prompt);
    } finally {
      // the listener timed out during the turn (the cast undoes the narrowing to `continuing`)
      const timedOut = (state as ComponentsState) === 'expired';
      state = (locks) ? 'locked' : (timedOut) ? 'expired' : 'idle';
      if (timedOut && !locks) {
        await expire().catch(() => {});
      }
    }
  };

  function injectAIIntoComponent(x: Record<string, any>): void {
    const aiText: string | undefined = x.ai;
    const aiInput: TagFormatter.ComponentAIInput | undefined = x.ai_input;
    const once = x.once !== false;
    delete x.ai;
    delete x.ai_input;
    delete x.once;

    x.run = async (componentContext: ComponentContext) => {
      // only who asked, even with `ALLOW_COMPONENT_EXECUTIONS_FROM_EVERYONE`: the turn runs with the asker's context (their
      // memory, music permissions, credits), so someone else's press would act as them
      if (!options.ai || state !== 'idle' || componentContext.userId !== context.userId) {
        await componentContext.respond(InteractionCallbackTypes.DEFERRED_UPDATE_MESSAGE).catch(() => {});
        return;
      }
      const pressed = componentContext.interaction.message;

      if (aiInput) {
        const modal = new InteractionModal({
          timeout: AI_COMPONENTS_TIMEOUT,
          title: aiInput.title,
          run: async (modalContext: InteractionModalContext, args: InteractionModalArgs) => {
            const input = String(args.input || '').trim();
            if (!options.ai || state !== 'idle' || !input) {
              await modalContext.respond(InteractionCallbackTypes.DEFERRED_UPDATE_MESSAGE).catch(() => {});
              return;
            }
            const prompt = (aiText) ?
              ((aiText.includes(TagFormatter.COMPONENT_AI_INPUT)) ? aiText.split(TagFormatter.COMPONENT_AI_INPUT).join(input) : `${aiText}\n${input}`) :
              input;
            await continueAI(modalContext, pressed, once, prompt);
          },
        });
        modal.createLabel({label: aiInput.label}).createInputText({
          customId: 'input',
          maxLength: aiInput.max_length,
          placeholder: aiInput.placeholder,
          required: aiInput.required,
          style: (aiInput.paragraph) ? MessageComponentInputTextStyles.PARAGRAPH : MessageComponentInputTextStyles.SHORT,
        });
        await componentContext.respond(modal);
        return;
      }

      let prompt = aiText || '';
      const values = componentContext.data.values;
      if (values && values.length) {
        const picked = values.join(', ');
        prompt = (prompt.includes(TagFormatter.COMPONENT_AI_VALUES)) ?
          prompt.split(TagFormatter.COMPONENT_AI_VALUES).join(picked) :
          [prompt, picked].filter(Boolean).join('\n');
      }
      if (!prompt) {
        await componentContext.respond(InteractionCallbackTypes.DEFERRED_UPDATE_MESSAGE).catch(() => {});
        return;
      }
      await continueAI(componentContext, pressed, once, prompt);
    };
  }

  function injectRunIntoComponent(x: Record<string, any>): void {
    if (x.ai !== undefined || x.ai_input !== undefined) {
      return injectAIIntoComponent(x);
    }
    delete x.once;
    if (x.run || !x.url) {
      const runTagScript = x.run;
      x.run = async (componentContext: ComponentContext) => {
        if (!runTagScript) {
          // is not the tagscript executor or the button is a filler button
          await componentContext.respond(InteractionCallbackTypes.DEFERRED_UPDATE_MESSAGE);
          return;
        }
        const shouldAllowEveryone = !!(
          parsedTag.variables
          [TagFormatter.PrivateVariables.SETTINGS]
          [TagFormatter.TagSettings.ALLOW_COMPONENT_EXECUTIONS_FROM_EVERYONE]
        );
        // problem is that the original user's context is still passed into the tag parsing, so {userid} will show the wrong id
        if (!shouldAllowEveryone && componentContext.userId !== context.userId) {
          await componentContext.respond(InteractionCallbackTypes.DEFERRED_UPDATE_MESSAGE);
          return;
        }
        if (state !== 'idle') {
          // ack it so a double click doesn't show 'This interaction failed'
          await componentContext.respond(InteractionCallbackTypes.DEFERRED_UPDATE_MESSAGE).catch(() => {});
          return;
        }

        state = 'executing';
        // whether the press's result put its own components (and listener) on the message
        let replaced = false;
        // reset in a finally, otherwise one failed parse leaves every later click doing nothing
        try {
          for (let x of components.components) {
            if (x instanceof ComponentActionRow) {
              for (let v of x.components) {
                if (v instanceof ComponentButton || v instanceof ComponentSelectMenu) {
                  v.disabled = true;
                }
              }
            } else if (x instanceof ComponentContainer) {
              for (let v of x.components) {
                if (v instanceof ComponentActionRow) {
                  for (let c of v.components) {
                    if (c instanceof ComponentButton || c instanceof ComponentSelectMenu) {
                      c.disabled = true;
                    }
                  }
                } else if (v instanceof ComponentSection) {
                  if (v.accessory instanceof ComponentButton) {
                    v.accessory.disabled = true;
                  }
                }
              }
            } else if (x instanceof ComponentSection) {
              if (x.accessory instanceof ComponentButton) {
                x.accessory.disabled = true;
              }
            }
          }

          await componentContext.editOrRespond({
            attachments: undefined,
            content: undefined,
            components,
            embeds: undefined,
          });

          if (componentContext.data.values) {
            parsedTag.variables[TagFormatter.PrivateVariables.VALUES] = JSON.stringify(componentContext.data.values);
          }

          await TagFormatter.resetTagLimits(parsedTag);
          await TagFormatter.increaseComponentExecutions(parsedTag);
          const newParsedTag = await TagFormatter.parse(
            context,
            runTagScript,
            '',
            parsedTag.variables,
            parsedTag.context,
            parsedTag.limits,
            parsedTag.files,
            true,
            {isRoot: true},
          );
          const result = await createTagMessage(context, newParsedTag, '', componentContext);
          replaced = !!(newParsedTag.components && newParsedTag.components.components.length);
          return result;
        } finally {
          // the listener timed out while it ran (the cast undoes the narrowing to `executing`), its onTimeout script
          // never ran. not when the result's own components took over, their listener times out on its own
          const timedOut = (state as ComponentsState) === 'expired';
          state = (timedOut) ? 'expired' : 'idle';
          if (timedOut && !replaced) {
            await expire().catch(() => {});
          }
        }
      };
    }
  }

  for (let x of parsedTag.components.components) {
    switch (x.type) {
      case MessageComponentTypes.ACTION_ROW: {
        for (let v of x.components) {
          switch (v.type) {
            case MessageComponentTypes.BUTTON:
            case MessageComponentTypes.SELECT_MENU: {
              injectRunIntoComponent(v);
            }; break;
          }
        }
        components.createActionRow(x);
      }; break;
      case MessageComponentTypes.BUTTON: {
        injectRunIntoComponent(x);
        components.createButton(x);
      }; break;
      case MessageComponentTypes.CONTAINER: {
        for (let v of x.components) {
          switch (v.type) {
            case MessageComponentTypes.ACTION_ROW: {
              for (let c of v.components) {
                switch (c.type) {
                  case MessageComponentTypes.BUTTON:
                  case MessageComponentTypes.SELECT_MENU: {
                    injectRunIntoComponent(c);
                  }; break;
                }
              }
            }; break;
            case MessageComponentTypes.SECTION: {
              if (v.accessory) {
                switch (v.accessory.type) {
                  case MessageComponentTypes.BUTTON: {
                    injectRunIntoComponent(v.accessory);
                  }; break;
                }
              }
            }; break;
          }
        }
        components.createContainer(x);
      }; break;
      case MessageComponentTypes.FILE: components.createFile(x); break;
      case MessageComponentTypes.MEDIA_GALLERY: components.createMediaGallery(x); break;
      case MessageComponentTypes.SECTION: {
        if (x.accessory) {
          switch (x.accessory.type) {
            case MessageComponentTypes.BUTTON: {
              injectRunIntoComponent(x.accessory);
            }; break;
          }
        }
        components.createSection(x);
      }; break;
      case MessageComponentTypes.SELECT_MENU: {
        injectRunIntoComponent(x);
        components.createSelectMenu(x);
      }; break;
      case MessageComponentTypes.SEPARATOR: components.createSeparator(x); break;
      case MessageComponentTypes.TEXT_DISPLAY: components.createTextDisplay(x); break;
      default: {
        throw new TagFormatter.TagError(translate('tag_show.unknown_component_type', {type: x.type}));
      };
    }
  }

  return components;
}


// a press's error for its message. One from the api (an `{ai}` without the credits or premium it needs, a ratelimit)
// gets the same translated text and store link as a command's error would; a TagError stays visually distinct from
// official command errors so a tag cannot spoof them on component clicks
async function formatComponentErrorReply(
  context: Command.Context | Interaction.InteractionContext,
  error: any,
  isComponentsV2: boolean,
): Promise<Record<string, any>> {
  const translator = await getTranslator(context);
  // required here, commands/errors imports utils (and this file with it) back
  const {
    createRunErrorPayload,
    createTagErrorPayload,
    formatErrorDescription,
    warning,
  }: typeof import('../../../commands/errors') = require('../../../commands/errors');

  try {
    if (await getApiError(error)) {
      const payload = await createRunErrorPayload(context, '', error, translator);
      const content = warning(formatErrorDescription(context, payload));
      if (isComponentsV2) {
        const errorComponents = new Components();
        errorComponents.createTextDisplay({content});
        return {allowedMentions: {parse: []}, components: errorComponents};
      }
      return {allowedMentions: {parse: []}, content};
    }
  } catch(e) {

  }

  if (TagFormatter.isTagError(error)) {
    const payload = createTagErrorPayload(context, error, translator);
    if (isComponentsV2) {
      const errorComponents = new Components();
      const container = errorComponents.createContainer();
      container.setAccentColor(payload.color ?? EmbedColors.TAG_ERROR);
      container.addTextDisplay({
        content: [(payload.title) ? `### ${payload.title}` : '', payload.description].filter(Boolean).join('\n'),
      });
      for (let file of payload.files || []) {
        container.createFile({file: {url: `attachment://${file.filename}`}});
      }
      if (payload.footer) {
        container.addSeparator();
        container.addTextDisplay({content: `-# ${payload.footer}`});
      }
      return {allowedMentions: {parse: []}, components: errorComponents, files: payload.files};
    }
    const content = [
      (payload.title) ? `**${payload.title}**` : '',
      payload.description,
      (payload.footer) ? `-# ${payload.footer}` : '',
    ].filter(Boolean).join('\n');
    return {
      allowedMentions: {parse: []},
      components: [],
      content,
      embeds: [],
      files: payload.files,
      flags: MessageFlags.SUPPRESS_EMBEDS,
    };
  }

  const errorText = '\n' + Markup.codeblock(String((error && error.message) || error).slice(0, 1500));
  const content = translator.translate('tag_show.tagscript_error_has_occured', {error: errorText});
  if (isComponentsV2) {
    const errorComponents = new Components();
    errorComponents.createTextDisplay({content});
    return {allowedMentions: {parse: []}, components: errorComponents};
  }
  return {
    allowedMentions: {parse: []},
    components: [],
    content,
    embeds: [],
    flags: MessageFlags.SUPPRESS_EMBEDS,
  };
}


// a message's components json with every button and select menu turned off, its files pointed at the uploads it
// already has (`attachment://`) so editing it doesn't drop them
function disableComponentsJSON(raw: Array<any>): Array<any> {
  for (let component of raw) {
    switch (component.type) {
      case MessageComponentTypes.ACTION_ROW: {
        for (let x of component.components) {
          switch (x.type) {
            case MessageComponentTypes.BUTTON:
            case MessageComponentTypes.SELECT_MENU: {
              x.disabled = true;
            }; break;
          }
        }
      }; break;
      case MessageComponentTypes.CONTAINER: {
        for (let x of component.components) {
          switch (x.type) {
            case MessageComponentTypes.ACTION_ROW: {
              for (let c of x.components) {
                switch (c.type) {
                  case MessageComponentTypes.BUTTON:
                  case MessageComponentTypes.SELECT_MENU: {
                    c.disabled = true;
                  }; break;
                }
              }
            }; break;
            case MessageComponentTypes.FILE: {
              const filename = x.file.url.split('?').shift()!.split('/').pop()!;
              x.file.url = `attachment://${filename}`;
            }; break;
            case MessageComponentTypes.SECTION: {
              if (x.accessory) {
                switch (x.accessory.type) {
                  case MessageComponentTypes.BUTTON: {
                    x.accessory.disabled = true;
                  }; break;
                }
              }
            }; break;
          }
        }
      }; break;
      case MessageComponentTypes.FILE: {
        const filename = component.file.url.split('?').shift()!.split('/').pop()!;
        component.file.url = `attachment://${filename}`;
      }; break;
      case MessageComponentTypes.SECTION: {
        if (component.accessory) {
          switch (component.accessory.type) {
            case MessageComponentTypes.BUTTON: {
              component.accessory.disabled = true;
            }; break;
          }
        }
      }; break;
    }
  }
  return raw;
}


export function generatePages(
  context: Command.Context | Interaction.InteractionContext,
  parsedTag: TagFormatter.TagResult,
): Array<Page> {
  const pages = parsedTag.pages;
  if (parsedTag.files.length) {
    const used = new Set<string>();
    // no prototype, a file named `constructor` used to be found in a plain object
    const files: Record<string, any> = Object.create(null);
    for (let file of parsedTag.files.slice(0, 10)) {
      files[file.filename] = {
        description: file.description,
        durationSecs: file.durationSecs,
        filename: file.filename,
        hasSpoiler: file.spoiler,
        title: TagFormatter.getTagFileTitle(file),
        value: file.buffer,
      };
    }

    // spoilered files are uploaded as `SPOILER_filename` (detritus adds it), so a page can point at either name. the
    // prefixed one used to be missed, and the file got treated as unused and sent with every page
    const addFileToPage = (page: TagFormatter.TagResult['pages'][number], url: string | undefined | null): void => {
      if (!url || !url.startsWith('attachment://')) {
        return;
      }
      let filename: string | null = url.slice('attachment://'.length);
      if (!(filename in files)) {
        const unprefixed = (filename.startsWith('SPOILER_')) ? filename.slice('SPOILER_'.length) : null;
        filename = (unprefixed && unprefixed in files && files[unprefixed].hasSpoiler) ? unprefixed : null;
      }
      if (filename !== null) {
        if (!Array.isArray(page.files)) {
          page.files = [];
        }
        // the same file in multiple spots (like the embed's image and thumbnail) used to be uploaded multiple times
        if (!page.files.includes(files[filename])) {
          page.files.push(files[filename]);
        }
        used.add(filename);
      }
    };

    for (let i = 0; i < pages.length; i++) {
      const page = pages[i];
      if (
        (!page.filenames || !page.filenames.length) &&
        (!page.embeds || !page.embeds[0]) &&
        (!page.components || !page.components.length)
      ) {
        continue;
      }

      if (page.embeds && page.embeds.length) {
        const embed = page.embeds[0];
        addFileToPage(page, (embed.author) ? embed.author.iconUrl : null);
        addFileToPage(page, (embed.footer) ? embed.footer.iconUrl : null);
        addFileToPage(page, (embed.thumbnail) ? embed.thumbnail.url : null);
        addFileToPage(page, (embed.image) ? embed.image.url : null);
      }
      if (page.components && page.components.length) {
        // files the page's components point to (media galleries, files, thumbnails)
        const raw = JSON.stringify(page.components);
        for (let match of raw.matchAll(/attachment:\/\/([^"?\s]+)/g)) {
          addFileToPage(page, match[0]);
        }
      }
      if (page.filenames && page.filenames.length) {
        for (let filename of page.filenames) {
          addFileToPage(page, (filename.startsWith('attachment://')) ? filename : `attachment://${filename}`);
        }
      }
    }

    for (let filename in files) {
      if (!used.has(filename)) {
        for (let page of pages) {
          if (!Array.isArray(page.files)) {
            page.files = [];
          }
          page.files.push(files[filename]);
        }
      }
    }
  }

  return pages;
}


// resolves with whether the tag runs a verified directory listing (for `TagContext.directoryVerified`), false if the
// use couldn't be recorded
export async function increaseUsage(
  context: Command.Context | Interaction.InteractionContext,
  tag: RestResponsesRaw.Tag,
): Promise<boolean> {
  let timestamp: number;
  if (context instanceof Interaction.InteractionContext) {
    timestamp = context.interaction.createdAtUnix;
  } else {
    timestamp = context.message.editedAtUnix || context.message.createdAtUnix;
  }

  try {
    const communityTarget = CommunitySettingsStore.getDiscordCommunityTarget(context);
    const [user, community] = await Promise.all([
      UserStore.getOrFetch(context, context.userId),
      (communityTarget) ? CommunitySettingsStore.getOrFetch(context, communityTarget.serverId, {kind: communityTarget.kind}) : Promise.resolve(null),
    ]);
    if (!user) {
      return false;
    }
    const response = await createTagUse(context, tag.id, {
      communityId: community?.id,
      timestamp,
      userId: user.id,
    });
    tag.last_used = response.last_used;
    // update TagCustomCommandStore using community_id or user.id, problem is that its only for this cluster
    return !!response.directory_verified;
  } catch(e) {

  }
  return false;
}


export async function maybeCheckNSFW(
  context: Command.Context | Interaction.InteractionContext,
  options: Command.EditOrReply,
): Promise<void> {
  const { language, translate, translateMaybe } = await getTranslator(context);
  let contentToCheck: Array<string> = [];

  if (options.content) {
    if (150 <= (options.content.match(/\r\n|\r|\n/g) || []).length) {
      options.content = translate('tag_show.content_has_been_filtered_due_to_spam');
    } else {
      contentToCheck.push(options.content);
    }
  }

  if (options.components) {
    const text = getComponentsText(options.components).join('\n').trim();
    if (text) {
      contentToCheck.push(text);
    }
  }

  if (options.embeds) {
    for (let embed of JSON.parse(JSON.stringify(options.embeds))) {
      const description: Array<string> = [];
      if (embed.title) {
        description.push(embed.title);
      }
      if (embed.description) {
        description.push(embed.description);
      }
      if (embed.fields) {
        for (let field of embed.fields) {
          description.push(`${field.name}: ${field.value}`);
        }
      }
      if (embed.footer && embed.footer.text) {
        description.push(embed.footer.text);
      }
      const text = description.filter(Boolean).join('\n').trim();
      if (text) {
        contentToCheck.push(text);
      }
    }
  }

  // text that's only links reads like spam to the scanner and gets falsely flagged, there's nothing to scan in it anyways
  contentToCheck = contentToCheck.filter((text) => !isOnlyUrls(text));

  if (contentToCheck.length) {
    const [ isAwfulNSFW ] = await checkNSFW(context, contentToCheck.join('\n'), {context: 'tag', safe: DefaultParameters.safe(context)});
    if (isAwfulNSFW) {
      // drop the components too, components v2 messages can't have content alongside them
      options.content = translate('tag_show.content_has_been_filtered_due_to_potential');
      options.components = [];
      options.embeds = [];
    }
  }
}


// an embed discord would show something for, one with only a color (or empty fields) shows nothing
function hasEmbedContent(embed: any): boolean {
  const raw = JSON.parse(JSON.stringify(embed || {}));
  return Object.keys(raw).some((key) => {
    if (key === 'color' || key === 'type') {
      return false;
    }
    const value = raw[key];
    if (value === null || value === undefined || value === '') {
      return false;
    }
    if (Array.isArray(value)) {
      return !!value.length;
    }
    if (typeof(value) === 'object') {
      return Object.values(value).some((x) => x !== null && x !== undefined && x !== '');
    }
    return true;
  });
}


// true if every whitespace separated piece is a url (embed suppressing <url> included)
export function isOnlyUrls(text: string): boolean {
  const parts = text.split(/\s+/).filter(Boolean);
  return !!parts.length && parts.every((part) => /^<?https?:\/\/[^\s<>]+>?$/i.test(part));
}


// characters discord renders as nothing (or a blank gap) that `trim()` leaves alone: zero width spaces/joiners,
// direction marks, variation selectors, the braille blank and the hangul fillers
const REGEX_INVISIBLE_TEXT = /^[\s­͏ᅟᅠ឴឵᠋-᠏​-‏‪-‮⁠-⁯⠀ㅤ︀-️﻿ﾠ]*$/;

export function isInvisibleText(text: string): boolean {
  return REGEX_INVISIBLE_TEXT.test(text);
}


// pulls every user-visible string out of components (v1 and v2), including nested containers and section accessories
export function getComponentsText(components: any): Array<string> {
  const text: Array<string> = [];
  const walk = (raw: any) => {
    if (!raw || typeof(raw) !== 'object') {
      return;
    }
    if (Array.isArray(raw)) {
      raw.forEach(walk);
      return;
    }
    // text displays use content, buttons/select options use label, selects use placeholder, media uses description
    for (let key of ['content', 'label', 'placeholder', 'description']) {
      if (typeof(raw[key]) === 'string' && raw[key]) {
        text.push(raw[key]);
      }
    }
    walk(raw.components);
    walk(raw.accessory);
    walk(raw.items);
    walk(raw.options);
  };
  walk(JSON.parse(JSON.stringify(components)));
  return text;
}


export async function maybeReplaceContent(
  context: Command.Context | Interaction.InteractionContext,
  tag: RestResponsesRaw.Tag,
) {
  const tagId = (tag.reference_tag) ? tag.reference_tag.id : tag.id;

  const replacementContent = context?.metadata?.parsedTag?.replacement;
  if (replacementContent) {
    try {
      // update tag without updating the edit time
      await editTag(context, tagId, {
        content: replacementContent,
        isUrlRefresh: true,
      });
    } catch(e) {
  
    }
  }
}
