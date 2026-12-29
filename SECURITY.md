# Security policy

## Reporting a vulnerability

Please **do not open a public issue** for security problems. Instead, use
[GitHub private vulnerability reporting](../../security/advisories/new)
(Security tab → "Report a vulnerability"). You should get a reply within a week.

## Threat model in short

Party Hub is a static site with no backend. The TV tab is the authoritative
game host and phones connect to it directly over WebRTC (PeerJS).

- **Room codes are short and guessable.** Anyone who knows or guesses the
  4-letter code while a room is open can join. The VIP can kick players from
  the lobby. Don't use it for anything sensitive.
- **Signaling** goes through the free public PeerJS cloud server
  (`0.peerjs.com`). Game data itself is sent peer-to-peer, encrypted by WebRTC
  (DTLS).
- **IP addresses**: as with any WebRTC app, peers in a room can learn each
  other's IP addresses.
- **Player identity**: each phone holds a random secret (kept in
  `sessionStorage`) used to reclaim its seat. The public player ids shown to
  other phones cannot be used to impersonate someone.
- **All phone input is untrusted.** The TV validates message shapes,
  rate-limits each connection and checks permissions (VIP-only commands,
  clue-giver-only actions) before changing state.
- Nothing is stored on any server. The only data kept is in the browser's
  local/session storage (your name, language and current room).
