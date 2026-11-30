// The activity's launch messages ("**name** is messing around in NotSoBot" + Join), one per channel: a launch while the
// channel's last one is still near the bottom replaces it (the old one deleted, the new one posted), one that has
// scrolled up is left where it is. Read and written by `announceLaunch` (utils/editoractivity.ts), counted by the
// LaunchMessagesListener from the gateway.
//
// Kept per process, like the rest of the launch state: a server's interactions and its messages reach the same cluster.
// A restart forgets them, which costs at most one message left beside a new one. Only the small things it needs, the
// listener reads it on every message


// how many messages after a launch message it still counts as on screen. A launch into the channel while it's within
// this many replaces it, further up it stays and a new one is posted under everything
export const LAUNCH_MESSAGE_WINDOW = 20;
// the same person launching again in the channel within this gets no new message, wherever their last one is
// (launching, leaving and launching again used to be a message each time)
export const LAUNCH_MESSAGE_USER_COOLDOWN = 10 * 60 * 1000;
// discord's interaction tokens last 15 minutes, a minute less so a delete never races it
const TOKEN_LIFETIME = 14 * 60 * 1000;
// a channel's message is forgotten after this (a day-old message isn't counted as on screen anyway)
const FORGET_AFTER = 24 * 60 * 60 * 1000;
// how often the maps are swept of what ran out, from the launches themselves
const SWEEP_INTERVAL = 60 * 1000;


export interface LaunchMessage {
  // the interaction it was posted as a follow-up of: deleted with its token while that's good
  applicationId: string,
  token: string,
  tokenExpiresAt: number,
  channelId: string,
  messageId: string,
  // the activity instance it was posted for: a launch into the same one while it's on screen posts nothing
  instanceId: string,
  userId: string,
  postedAt: number,
  // where the bot is in the server: the channel's messages reach this process (counted in `messagesAfter`) and the bot
  // can delete its own message once the token is gone. elsewhere (a user install in a server without the bot, a dm
  // between people) it's only known to be on screen, and deletable, while the token lasts
  counted: boolean,
  messagesAfter: number,
}

interface LaunchMessagesState {
  // channel id -> its newest launch message
  channels: Map<string, LaunchMessage>,
  // `<channel id>.<user id>` -> when they last got one there
  users: Map<string, number>,
  // channel id -> the launch message work going on there, so two launches at once post one after the other
  queues: Map<string, Promise<void>>,
  sweptAt: number,
}

// kept on the process, so a `.refresh` (it reloads this module) doesn't forget them
const state: LaunchMessagesState = (globalThis as any).notsobotLaunchMessages = (globalThis as any).notsobotLaunchMessages || {
  channels: new Map(),
  users: new Map(),
  queues: new Map(),
  sweptAt: 0,
};


function sweep(now: number): void {
  if (now - state.sweptAt < SWEEP_INTERVAL) {
    return;
  }
  state.sweptAt = now;
  for (let [ channelId, message ] of state.channels) {
    if (FORGET_AFTER < now - message.postedAt) {
      state.channels.delete(channelId);
    }
  }
  for (let [ key, at ] of state.users) {
    if (LAUNCH_MESSAGE_USER_COOLDOWN < now - at) {
      state.users.delete(key);
    }
  }
}


// Runs `work` after whatever launch message work this channel already has going, never at the same time as it. Never
// throws, a failed one doesn't hold up the next
export function withLaunchMessageChannel(channelId: string, work: () => Promise<void>): Promise<void> {
  const previous = state.queues.get(channelId) || Promise.resolve();
  const next = previous.then(work).catch(() => {});
  state.queues.set(channelId, next);
  next.then(() => {
    if (state.queues.get(channelId) === next) {
      state.queues.delete(channelId);
    }
  });
  return next;
}

export function getLaunchMessage(channelId: string): LaunchMessage | null {
  const now = Date.now();
  sweep(now);
  const message = state.channels.get(channelId);
  if (!message || FORGET_AFTER < now - message.postedAt) {
    return null;
  }
  return message;
}

export function isLaunchMessageUserCoolingDown(channelId: string, userId: string): boolean {
  const at = state.users.get(`${channelId}.${userId}`);
  return at !== undefined && Date.now() - at < LAUNCH_MESSAGE_USER_COOLDOWN;
}

// whether it's still near the bottom of the channel: fewer than `LAUNCH_MESSAGE_WINDOW` messages under it, or where they
// can't be counted, its token still good
export function isLaunchMessageOnScreen(message: LaunchMessage): boolean {
  if (message.counted) {
    return message.messagesAfter < LAUNCH_MESSAGE_WINDOW;
  }
  return Date.now() < message.tokenExpiresAt;
}

export function canDeleteWithToken(message: LaunchMessage): boolean {
  return Date.now() < message.tokenExpiresAt;
}

export function rememberLaunchMessage(message: Omit<LaunchMessage, 'messagesAfter' | 'postedAt' | 'tokenExpiresAt'>): void {
  const now = Date.now();
  state.channels.set(message.channelId, {...message, messagesAfter: 0, postedAt: now, tokenExpiresAt: now + TOKEN_LIFETIME});
  state.users.set(`${message.channelId}.${message.userId}`, now);
}


// ---- from the gateway (LaunchMessagesListener) ----

// a message posted in a channel: one more under its launch message. Its own creation (it can arrive before or after
// it's remembered) doesn't count
export function noteChannelMessage(channelId: string, messageId: string): void {
  const message = state.channels.get(channelId);
  if (message && message.counted && message.messageId !== messageId) {
    message.messagesAfter++;
  }
}

// a message deleted: when it's the channel's launch message (by a mod, or by us replacing it), there's nothing left to
// replace
export function forgetLaunchMessage(channelId: string, messageIds: ReadonlyArray<string>): void {
  const message = state.channels.get(channelId);
  if (message && messageIds.includes(message.messageId)) {
    state.channels.delete(channelId);
  }
}

// the channel itself is gone
export function forgetLaunchMessageChannel(channelId: string): void {
  state.channels.delete(channelId);
}
