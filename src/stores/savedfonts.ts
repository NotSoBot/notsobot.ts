import { Command, Interaction } from 'detritus-client';

import CommunitySettingsStore from './communitysettings';
import { Store } from './store';
import UserStore from './users';

import { RestResponsesRaw, fetchSavedFonts } from '../api';
import { FetchVersions } from '../utils/fetchversions';


type SavedFontsContext = Command.Context | Interaction.InteractionContext | Interaction.InteractionAutoCompleteContext;


// a community's fonts can be changed by any of its admins (or on the dashboard), so they're only kept for a bit
const EXPIRE = 5 * 60 * 1000;


// Stores the saved fonts (`/fonts`) a command can pick from: a user's own (`user.<userId>`) and a community's
// (`community.<communityId>`), fetched together the first time something needs them (a `font` that isn't bundled, the
// font autocompletes). The bot's own font commands put what the api answered back in, changes from elsewhere show up
// once it expires
class SavedFontsStore extends Store<string, RestResponsesRaw.SavedFonts> {
  promises = new Map<string, Promise<null | RestResponsesRaw.FetchSavedFonts>>();
  // a fetch only caches what it got for a key if nothing was inserted for it since it started (or a font a command just
  // saved would vanish until it expires)
  fetches = new FetchVersions<string>();

  constructor() {
    super({expire: EXPIRE});
  }

  insert(context: SavedFontsContext, fonts: RestResponsesRaw.SavedFonts, guildId?: null | string): void {
    let key: null | string = null;
    if (guildId) {
      const community = CommunitySettingsStore.getByDiscordId(guildId);
      if (community) {
        key = `community.${community.id}`;
      }
    } else {
      const user = UserStore.getByDiscordId(context.userId);
      if (user) {
        key = `user.${user.id}`;
      }
    }
    if (!key) {
      return;
    }
    this.fetches.bump(key);
    this.set(key, fonts);
  }

  // without `get()`'s touch: no api event says a list changed (the dashboard, another cluster), only expiring does, and
  // font autocomplete reading it on every keystroke kept it from ever expiring
  peek(key: string): RestResponsesRaw.SavedFonts | undefined {
    return (this.has(key)) ? this.cache.get(key) : undefined;
  }

  async getOrFetch(context: SavedFontsContext): Promise<RestResponsesRaw.FetchSavedFonts> {
    const [user, community] = await Promise.all([
      UserStore.getOrFetch(context, context.userId),
      (context.guildId) ? CommunitySettingsStore.getOrFetch(context, context.guildId) : Promise.resolve(null),
    ]);
    if (!user) {
      return {guild: null, user: null};
    }

    const userKey = `user.${user.id}`;
    const communityKey = (community) ? `community.${community.id}` : null;
    if (this.has(userKey) && (!communityKey || this.has(communityKey))) {
      return {guild: (communityKey) ? this.peek(communityKey) || null : null, user: this.peek(userKey)!};
    }

    const promiseKey = `${userKey}.${communityKey}`;
    let promise = this.promises.get(promiseKey);
    if (!promise) {
      const userVersion = this.fetches.start(userKey);
      const communityVersion = (communityKey) ? this.fetches.start(communityKey) : 0;
      promise = (async () => {
        let payload: null | RestResponsesRaw.FetchSavedFonts = null;
        try {
          payload = await fetchSavedFonts(context, (community) ? {communityId: community.id} : undefined);
        } catch(error) {
          // a command still works with the bundled fonts
        } finally {
          this.promises.delete(promiseKey);
        }
        // cached once here instead of by every caller, and only for the keys nothing was inserted for in the meantime
        const userUnchanged = this.fetches.end(userKey, userVersion);
        const communityUnchanged = !!communityKey && this.fetches.end(communityKey, communityVersion);
        if (payload) {
          if (payload.user && userUnchanged) {
            this.set(userKey, payload.user);
          }
          if (communityKey && payload.guild && communityUnchanged) {
            this.set(communityKey, payload.guild);
          }
        }
        return payload;
      })();
      this.promises.set(promiseKey, promise);
    }

    const payload = await promise;
    if (payload) {
      return payload;
    }
    return {guild: (communityKey) ? this.peek(communityKey) || null : null, user: this.peek(userKey) || null};
  }
}

export default new SavedFontsStore();
