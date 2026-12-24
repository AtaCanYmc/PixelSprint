[← Back to Docs](README.md)

# Facilitator Guide

How to run a sprint retrospective with PixelSprint, from opening the board to sharing the report.

## Before the Meeting

1. Open <https://atacanymc.com.tr/PixelSprint/> in the browser you will present from.
2. Create a session with the sprint name. This browser becomes the host.
3. Keep the tab open. Every other device connects to the first one online, so open the session here first and do not reload it during the meeting.

Host rights live in this browser's site data. A private window loses them when it closes.

## During the Meeting

1. **Connect everyone.** Share the link or QR code. People who join late receive the cards that are already on the board.
2. **Write in silence.** New sessions start masked, so card text is hidden. Start a timer for 3, 5, 10 or 15 minutes. When it expires, only the host can add cards.
3. **Reveal.** Unmask the cards and discuss them. Every connected device shows the full board.
4. **Vote.** Each browser has one vote per card, up or down.
5. **Agree on actions.** Add or move cards to the Action Items column. Only the host can move and delete cards.

## After the Meeting

Export from the host browser. The board stays in that browser's `localStorage` until you delete the session or clear site data. Formats are listed in [features.md](features.md#export).

## Troubleshooting

| Symptom                            | Cause and fix                                                                                                                                                   |
| :--------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A participant sees an empty board. | Their device has not connected. Check that the session ID matches and the first device still has the board open, then reload.                                   |
| New cards stop arriving.           | The first device closed or reloaded the board. Open it there again, then reload the other devices. See [Known Limitations](sync-protocol.md#known-limitations). |
| No device connects.                | The network may block WebRTC or `0.peerjs.com`. Try another network, or run the retro on one shared screen.                                                     |
| "Add card" shows an alert.         | The timer expired. The host can extend it by 2 or 5 minutes, or reset it.                                                                                       |
| Host controls are missing.         | You are in a different browser or profile from the one that created the session, or its site data was cleared.                                                  |
| The app shows an old version.      | The service worker updates in the background. Close all PixelSprint tabs and open the app again.                                                                |
