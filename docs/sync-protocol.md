[← Back to Docs](README.md)

# Sync Protocol

`src/core/sync.ts` keeps every participant of a session in step. It opens up to three transports per session and sends the same `RealtimeMessage` over all of them.

## Transports

| Transport          | Scope                                         | Setup                                                                                                                                      |
| :----------------- | :-------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------- |
| `BroadcastChannel` | Tabs and windows of the same browser profile. | Channel name `pixelsprint_session_<sessionId>`.                                                                                            |
| PeerJS WebRTC      | Other devices.                                | Each client registers `pxs-<sessionId>-<clientId>`. The first client also claims `pxs-host-<sessionId>`. Others connect to that host peer. |
| WebSocket          | Optional relay.                               | Enabled only when `localStorage.pixelsprint_ws_server_url` is set.                                                                         |

Non-alphanumeric characters are stripped from the session ID before building peer IDs.

```mermaid
flowchart TD
    A["Client opens session"] --> B["Open BroadcastChannel"]
    A --> C["Register PeerJS peer"]
    C --> D{"Claim pxs-host-id"}
    D -->|"success"| E["Act as hub, accept connections"]
    D -->|"unavailable-id"| F["Connect to existing hub"]
    A --> G["Broadcast REQUEST_SYNC"]
```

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
| `UPVOTE_CARD`         | Any participant   | Card ID.                                     |
| `DOWNVOTE_CARD`       | Any participant   | Card ID.                                     |
| `MOVE_CARD`           | Host              | Card ID and target category.                 |
| `DELETE_CARD`         | Host              | Card ID.                                     |
| `CLEAR_CARDS`         | Host              | None.                                        |
| `TOGGLE_REVEAL_CARDS` | Host              | Reveal flag.                                 |
| `UPDATE_TIMER`        | Host              | `{ timerState }`                             |
| `REQUEST_SYNC`        | Joining client    | None.                                        |
| `SYNC_STATE`          | Any online client | Full card list, reveal flag and timer state. |

## Late Joiners

A device that opens a session sends `REQUEST_SYNC`. Any connected peer replies with `SYNC_STATE`. If no peer is online, the joiner starts with whatever its own `localStorage` holds for that session.
