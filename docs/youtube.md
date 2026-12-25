# Phase 45 · YouTube playlists

Use **Connected accounts → YouTube** on a single local Mac. Each signed-in Memora user can choose one ordinary playlist they own, including a private one. New saves and removals appear on the next successful sync. The playlist has its own search across titles, channels and descriptions. Open a result to watch on YouTube.

![A connected playlist with synthetic examples](images/youtube-playlist.png)

## Configure Google once

1. In Google Cloud, select the project that owns your existing Memora web client. Enable [YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com).
2. Open [Google Auth Platform → Data Access](https://console.cloud.google.com/auth/scopes). Select **Add or remove scopes**, add only `https://www.googleapis.com/auth/youtube.readonly` for this feature, update and save. Keep your existing sign-in scopes.
3. In [Clients](https://console.cloud.google.com/auth/clients), edit the **Web application**. Add the following **Authorized redirect URI** exactly and save. Keep the sign-in callback `http://127.0.0.1:8080/login/oauth2/code/google`. Both addresses belong under redirect URIs.

   ```text
   http://127.0.0.1:8080/api/v1/youtube/callback
   ```

4. For a small group of personal accounts, open [Audience](https://console.cloud.google.com/auth/audience) and check **External**. Choose **Publish app** and confirm **In production** before connecting. This changes the OAuth audience for the whole project. It does not deploy Memora or open any ports. With an external project in **Testing**, grants including YouTube normally expire in seven days. Reconnect if you granted access during testing. Google may still show a warning for an unverified application. Review [publishing status](https://support.google.com/cloud/answer/15549945?hl=en) and [limited personal use](https://support.google.com/cloud/answer/13464323?hl=en) before sharing. Public distribution requires a separate policy review.

By default the server uses the existing Google web client in the private `.memora.properties` file. Sign-in still requests only identity and email. To isolate revocation or publishing status, use a separate Google project and set both `memora.youtube.client-id` and `memora.youtube.client-secret` in that file, then restart. Never put credentials in the browser bundle or repository.

## Connect and check

1. Create a regular playlist in YouTube and add a video. [Watch Later and watch history](https://developers.google.com/youtube/v3/docs/playlistItems/list) are unavailable. [Owned playlists](https://developers.google.com/youtube/v3/docs/playlists/list) exclude other people's saved lists.
2. Sign in to Memora on the Mac at [127.0.0.1:8080](http://127.0.0.1:8080/#youtube). Use that exact origin throughout authorization. Read the privacy notice, consent and choose **Connect YouTube**. Select the Google account or channel that owns the playlist.
3. Choose the playlist and **Save & sync**. Save another video to it from your phone. Select **Sync now**, search for the video and open the result. Remove it on YouTube and sync again to check that it disappears.
4. Leave the Mac awake, online and running Memora for automatic updates. The browser and Node helper can be closed. The default is every 30 minutes. Other options are one hour, six hours, one day and manual. A restart reloads scheduled lists unless a retry delay or authorization pause is active. Check [sync history](sync-activity.md) for the trigger and next attempt. In manual mode choose **Sync now** to reload after restart.

## Data and recovery

- The server requests [offline access](https://developers.google.com/identity/protocols/oauth2/web-server) with a ten-minute, single-use session state and PKCE. It requests a fresh access token for each pass. It never asks for a pasted token. If access expires, disconnect and reconnect.
- Flyway V30 stores one encrypted refresh token, selection and interval per user. The owner-only grant key lives under `~/.memora-connectors/youtube/` outside database backups. Use a single local server with a persistent, private key directory. A database-only restore on another machine requires reconnection. Protect database backups, which include the encrypted grant and playlist ID.
- A pass reads up to 100 pages of 50 rows per resource, follows page tokens and deduplicates video IDs in playlist order. Missing video metadata is counted separately. Incomplete passes preserve the last complete list for that selection until expiry. A lost grant or playlist clears its results. A quota response delays automatic retry for one day. After fixing API settings use **Sync now**.
- The server keeps the list in memory for up to 24 hours. It does not download media, create permanent notes, train a model, embed descriptions or send them to the AI assistant. See [YouTube developer policies](https://developers.google.com/youtube/terms/developer-policies).
- **Disconnect YouTube** removes the live grant, its local key, results and recent sync history, then requests revocation from Google. Revocation can affect other Google permissions for the same project. If offline or if revocation fails, remove access under [Google Account connections](https://myaccount.google.com/connections).

## Regression tests

Run `mvn -Dtest=YouTubeTests test` in `memora-server` and `node test/youtube.browser.cjs` in `web` with web and connector dependencies installed and Chrome available. Both use synthetic accounts. They do not verify Google Cloud configuration or consent on a real account.
