import { MessageComponentTypes, MessageFlags } from 'detritus-client/lib/constants';
import { Components, Embed } from 'detritus-client/lib/utils';
import { RequestTypes } from 'detritus-client-rest';
import { spoilerfy } from 'detritus-client-rest/lib/utils';

type Edit = RequestTypes.EditWebhookTokenMessage;

// Discord requires a literal null when clearing existing text during the switch to V2.
export function componentEdit(input: Edit | string, wasV2: boolean) {
  const options = typeof input === 'string' ? {content: input} : input;
  const source = options.components;
  const rows = source instanceof Components ? source.components : Array.isArray(source) ? source : source?.toJSON() || [];
  const setsV2 = !!((options.flags || 0) & MessageFlags.IS_COMPONENTS_V2) || (
    source instanceof Components ? source.isV2 :
    rows.some((item) => {
      const row = 'toJSON' in item ? item.toJSON() : item;
      return row.type !== MessageComponentTypes.ACTION_ROW ||
        row.components?.some((child) => ('toJSON' in child ? child.toJSON() : child).type === MessageComponentTypes.OVERFLOW_MENU);
    })
  );
  if (!wasV2 && !setsV2) {
    return input;
  }

  const {content, embed, embeds, ...edit} = options;
  const result = {
    ...edit,
    flags: (edit.flags || 0) | MessageFlags.IS_COMPONENTS_V2,
    content: wasV2 ? undefined : null,
    embeds: wasV2 ? undefined : [],
  };
  const files = [...(options.file ? [options.file] : []), ...(options.files || [])];
  // Native layouts already choose which files to show. A partial attachment edit also keeps its layout.
  if (!content && !embed && !embeds?.length && (setsV2 || (!source && !files.length))) {
    return result;
  }
  const attachments = [...(options.attachments || [])];
  for (const [i, file] of files.entries()) {
    const named = {...file, filename: file.filename || file.value?.name || `blob-${i}`};
    const {filename} = (file.hasSpoiler || options.hasSpoiler) ? spoilerfy(named) : named;
    attachments.push({id: i, filename});
  }
  if (!content && !embed && !embeds?.length && !attachments.length) {
    return result;
  }

  // Share the original rows (and their click handlers) without changing the caller's reusable layout.
  const components = source instanceof Components
    ? new Components({...source, id: source.id === source._registeredId ? undefined : source.id})
    : new Components({components: rows as Components['components']});
  const display = new Components();
  if (content) {
    display.addTextDisplay({content});
  }
  if (embed || embeds?.length) {
    // The bot installs the interaction guard before the command modules finish loading.
    const {createDisplayLayout, displayPayloadFromEmbed}: typeof import('./tools') = require('./tools');
    for (const item of [...(embed ? [embed] : []), ...(embeds || [])]) {
      display.components.push(...createDisplayLayout(displayPayloadFromEmbed(item as Embed)).components);
    }
  }
  // V2 only shows attachments referenced by a component. Preserve existing gallery/file layouts.
  const urls = new Set<string>();
  if (attachments.length) {
    JSON.stringify([...display.components, ...components.components], (key, value) => {
      if (key === 'url' && typeof value === 'string') urls.add(value);
      return value;
    });
  }
  for (const {filename} of attachments) {
    const url = `attachment://${filename}`;
    if (filename && !urls.has(url)) {
      display.addFile({file: {url}, spoiler: filename.startsWith('SPOILER_')});
      urls.add(url);
    }
  }
  components.components.unshift(...display.components);
  return {...result, components};
}
