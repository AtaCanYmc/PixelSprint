[← Back to Docs](README.md)

# Sync Protocol

`src/core/sync.ts` keeps every participant of a session in step. It opens up to three transports per session and sends the same `RealtimeMessage` over all of them.

## Transports

| Transport          | Scope                                         | Setup                                                                                                                                             |
| :----------------- | :-------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------ |
| `BroadcastChannel` | Tabs and windows of the same browser profile. | Channel name `pixelsprint_session_<sessionId>`.                                                                                                   |
| PeerJS WebRTC      | Other devices.                                | The first client claims `pxs-host-<sessionId>` and becomes the hub. The others register `pxs-<sessionId>-<clientId>-<attempt>` and connect to it. |
| WebSocket          | Optional relay.                               | Enabled only when `localStorage.pixelsprint_ws_server_url` is set.                                                                                |

Non-alphanumeric characters are stripped from the session ID before building peer IDs.

```mermaid
flowchart TD
    A["Client opens session"] --> B["Open BroadcastChannel"]
    A --> D{"Claim pxs-host-id"}
    D -->|"success"| E["Act as hub, accept connections"]
    D -->|"unavailable-id"| F["Register own peer, connect to hub"]
    F -->|"hub lost or unreachable"| H["Wait with jittered backoff"]
    H --> D
    A --> G["Broadcast REQUEST_SYNC"]
```

The hub is the first device online, which is not always the session host. If it leaves, another device takes over. See [Hub Loss](#hub-loss).

PeerJS uses the public broker at `0.peerjs.com` for signaling. Data channels are direct when NAT allows it.

## Message Shape

```ts
interface RealtimeMessage {
  id?: string; // unique per message, used to drop duplicates
  type: RealtimeEventType;
  sessionId: string;
  senderId: string; // random per page load
  targetId?: string; // set on SYNC_STATE replies
  timestamp: number;
  payload?: any;
}
```

Messages whose `senderId` matches the local client are ignored. So are messages with a `targetId` of another client, and messages whose `id` was already applied.

## Relay and Merge

Guests connect only to the hub. The hub forwards every event it receives over WebRTC to the other guests, except `REQUEST_SYNC` and `SYNC_STATE`, which stay between the two peers. Guests never forward, so no loop can form.

On connect, only the joining guest sends `REQUEST_SYNC`. It merges the reply into its own board:

- Cards both sides have take the hub's version.
- Cards only the guest has are kept and sent on as `ADD_CARD`.
- Deleted cards stay deleted. Each client remembers deleted card IDs and shares them as `deletedIds` in `SYNC_STATE`. The guest sends deletions the hub does not know yet as one `DELETE_CARD` with an `ids` array.

## Event Catalog

| Type                  | Sender            | Payload                                      |
| :-------------------- | :---------------- | :------------------------------------------- |
| `ADD_CARD`            | Any participant   | New card.                                    |
| `UPVOTE_CARD`         | Any participant   | Card ID and both vote totals.                |
| `DOWNVOTE_CARD`       | Any participant   | Card ID and both vote totals.                |
| `MOVE_CARD`           | Host              | Card ID and target category.                 |
| `DELETE_CARD`         | Host              | Card ID.                                     |
| `CLEAR_CARDS`         | Host              | None.                                        |
| `TOGGLE_REVEAL_CARDS` | Host              | Reveal flag.                                 |
| `UPDATE_TIMER`        | Host              | `{ timerState }`                             |
| `REQUEST_SYNC`        | Joining client    | None.                                        |
| `SYNC_STATE`          | Any online client | Full card list, reveal flag and timer state. |

## Incoming Limits

`src/core/store.ts` validates card and timer payloads before applying them.

| Field           | Limit                                                   |
| :-------------- | :------------------------------------------------------ |
| Cards           | 500 per session. Further `ADD_CARD` events are ignored. |
| Card text       | Cut at 2000 characters.                                 |
| Card ID         | Card is rejected above 80 characters.                   |
| Vote totals     | Clamped to 0 through 10000.                             |
| Timer durations | Clamped to 24 hours.                                    |

## Late Joiners

A device that opens a session sends `REQUEST_SYNC`. A connected peer replies with `SYNC_STATE`, which is merged as described in [Relay and Merge](#relay-and-merge). If no peer is online, the joiner starts with whatever its own `localStorage` holds for that session.

## Hub Loss

When the hub closes, reloads or drops off the network, each guest tries to claim `pxs-host-<sessionId>` again. The first one to get it becomes the hub. The others get `unavailable-id`, dial the new hub and merge as on any join, so cards added during the gap reach everyone. A returning hub takes the same path and usually comes back as a guest.

- A closed or reloaded hub is noticed at once, because every page closes its connections on `pagehide`. A page restored with the Back button connects again. A crashed or sleeping one is noticed when WebRTC reports the connection as `failed`, about 15 seconds later in Chrome.
- The wait before attempt _n_ is random, between half and all of `500 ms × 2ⁿ` (_n_ starts at 0), capped at 30 seconds. It resets once the device is connected.
- An attempt that gets no answer within 15 seconds counts as failed.
- While `navigator.onLine` is false no attempt is scheduled. The next one follows the browser's `online` event.
- Leaving or switching the session cancels pending attempts.
- A hub that loses only the broker keeps its guests and reclaims its ID. If another device took the ID meanwhile, the old hub becomes a guest and its guests follow.

## Known Limitations

| Limitation                                   | What happens                                                                                                   |
| :------------------------------------------- | :------------------------------------------------------------------------------------------------------------- |
| The hub's version wins on reconnect.         | A vote or move made on another device while the hub is away can be lost. Cards and deletions are kept.         |
| Votes are absolute totals.                   | Vote events carry the card's new totals, so two votes on one card at the same moment can overwrite each other. |
| The public broker limits connections per IP. | While `0.peerjs.com` answers HTTP 429, devices behind that IP cannot join or reconnect.                        |
