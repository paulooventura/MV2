# MV2 shared journeys and the Palotino world

There are two ways to play online, and Paulo wants both (Dec 15 2026):

- **Journeys** (sections A–E): a storyline played solo or with friends, with save states and branching
  timelines.
- **The Palotino world** (section P): one live world that everyone drops into, like VRChat or Apex Legends.
  Everyone in it sees the same objects, the same foes and the same players.

## Status: built on branch `claude/shared-journeys` (Dec 15 2026), not shipped yet

Built:

- `claude/js/mv2_journeys.js` covers journeys A–C2.
  - **The JOURNEY box:** it sits on the rider screen of a private room. The host steps with ◀ ▶ through NEW JOURNEY
    or a saved journey, then any save on any timeline; joiners see the host's pick. The box shows the timeline tree
    and names the members who will be asleep.
  - **Saves:** at each gate (once the friends have arrived), at Savrah (anyone's), every 60 s, and when the host
    hides the app.
  - **Copies:** every rider keeps a full copy, and copies merge by point id when riders link. Points are sent in
    paced 24 KB chunks. A journey is about 11 KB per save.
  - **Branching:** starting from an older save opens a new timeline at the first save after it.
  - **Absent members:** they lie asleep (zzz, name and colour) where the save left them.
  - **Solo files:** a journey room never writes into the solo story files.
- `claude/js/mv2_keeper.js`, `scripts/palotino-keeper.mjs`, `PALOTINO-SERVER.bat` and `PALOTINO-AUTOSTART.bat`
  cover P1–P4, P6–P8.
  - **Bodiless host:** the keeper holds PALOTINO with no body. It sends presence only and is never p2.
  - **World file:** the world ledger is saved to `palotino-world.json`, next to the repo, every 30 s and on stop,
    and loaded again on start.
  - **Riders:** the room holds 7 riders plus the keeper.
  - **Fallback:** when the keeper is off, the first rider hosts. The keeper waits and claims the room once it empties.
- Hooks in `mv2_net.js`:
  - `launchJoin` starts from the journey's save point.
  - `beginShared` starts at that save's stage.
  - `KEEPER` sets presence only, `kp:1` and a cap of 8.
  - Joiners read the room's cap from the host.
  - `ledgerData()` and `ledgerLoad()` move the world ledger.
- **Tests:** `scripts/probe-shared-journeys.mjs` passes 33/33 and `scripts/probe-palotino-keeper.mjs` passes 17/17.
  Both ran here with the local broker (`scripts/local-broker.mjs`, then `--broker 127.0.0.1:9000`).
  `probe-online-journey.mjs` scores 96–98/105 here, the same as before this work. The misses come from this
  container: 3–5 fps software rendering, so frame-time and small-walk checks fail, and the Supabase relay is
  switched off. Per the ownership rule, run `npm run probe:online` on Palotino before shipping.

Not built yet:

- Renaming a journey.
- Pad and keyboard focus on the JOURNEY arrows (tap or click only).
- MOVE SAVES for shared journeys.
- P5: each rider's own hero and items kept between Palotino visits.
- The keeper taking a running room over without dropping anyone (it waits for the room to empty instead).
- Foes far from every rider: the keeper holds them still instead of running them.
- Saved rider positions are as the host saw them, to within a step.

## Journeys: save a timeline with friends and pick it up together

Paulo's ask (voice, Dec 15 2026):

> "We just want the players to have a fun experience. If they hop on the game and they want to start a
> journey with their friends, they should be able to save a timeline and continue that timeline with their
> friends whenever they want — stop and go again. We should always have the accessibility available."

He also wants nothing that costs money ("whatever I don't have to pay for"), so this runs with **no game
server**. It uses the same rooms as today (PeerJS direct links, with the Supabase relay as a fallback).

Owner: the Claude session "MV2 online play". This needs changes to `claude/js/mv2_net*.js`, and its owner
must make them (`.cursor/rules/ownership.mdc`). Claim the Journeys/save-slot screen before touching it.
When it is done, add it to `docs/ONLINE-JOURNEY.md` as section J, and add its steps to `npm run probe:online`.

## Where we are (build 594)

- An online GO always starts a fresh run of 1.1. In `mv2_net.js`, `launchJoin` clears `ledger` and resets
  `b.saves`, `b.progress` and `b.newRun()`.
- The header of `mv2_net.js` says "Saves stay local", and nothing from an online run is kept for the group.
- Palotino and private rooms are always available, because any rider can open them. That stays as it is.

## The journey

### A. Starting one

1. HOST A ROOM leads to the rider screen, which offers **NEW JOURNEY** and **CONTINUE JOURNEY**. A new journey
   gets a name. The default is the riders' names and the date, and anyone in the room can rename it.
2. A shared journey records:
   - **The journey:** id, name and members (each seat's name, colour and hat).
   - **Where the group is:** current stage and furthest stage.
   - **Each stage's world:** the world ledger for every stage, meaning doors, traps, crates, moved blocks,
     items and Knowl crystals/seeds taken, and chamber ships.
   - **Each rider:** hero, items, juice/lives and position.
   - **Bookkeeping:** playtime and a version number.

### B. Saving

3. It saves on its own at every stage clear, at Savrah save points and every 60 s. It also saves on pause,
   on LEAVE SERVER and when the link drops.
4. **Every member's device keeps a full copy** in its Journeys list. The list shows a "with friends" badge
   and the members' names. Because there is no server, nothing is lost when the host's device is off.
5. Each save raises the version number. The host sends the new copy to every rider, and each rider stores it.

### C. Continuing

6. Any member can pick the journey under CONTINUE JOURNEY. That opens a room, and friends join by code, link
   or QR as they do today.
7. When riders link, their devices **merge** their copies. Every save point from every device is kept, and
   save points are matched by id. Within one timeline, the newest save point is where that timeline stands.
   The merged copy goes to everyone. It does not matter who hosts next or who played last.
8. **The group picks where to restart** (Paulo, Dec 15: "I want to restart my game here from this point").
   CONTINUE JOURNEY lists these resume points:
   - **The last Savrah save**, the exact save state from the floppy-disc spirit: position, items, juice and
     that stage's world as it was.
   - **The gate of any stage the journey has reached**, which lets the group replay a stage from its start
     while the rest of the journey keeps its progress.
   The host picks one and everyone lands there. The default is the newest Savrah save, or the gate of the
   current stage if there isn't one.
9. A friend who is new to the journey can join and becomes a member.
10. A member may also continue the journey alone or with only some of the group. Their progress counts for
    the group, and the others get it the next time they link. (This is the default. Paulo can change it.)

### C2. Timelines: go back in time and take another path

Paulo, Dec 15: "just like Kingdom Come: Deliverance, you can save states and build multiple timelines and go
back in time so you can take different paths."

10b. Each Savrah save and each stage gate the group reaches is **kept** as a point on the journey's timeline.
     None of these is overwritten. Autosaves (the 60 s ones) keep only the last few per timeline.
10c. If the group loads an **older** point and plays on, that starts a **new timeline**, for example
     "Timeline 2 — from Savrah, 1.2". The old timeline stays as it was, and the group can continue it any
     time.
10d. CONTINUE JOURNEY shows the journey's timelines as a small tree, branching where each new timeline
     started. Each save point shows its stage, the time and who was there, and the group can pick any point
     on any timeline.
10e. Timelines never overwrite each other. Every member's device stores every timeline, and the newest save
     point wins only within its own timeline.
10f. Each timeline keeps its own world: crates broken, blocks moved and items taken on one path do not
     appear on another.

### D. Always available

11. No server and no fees. Any member's device can open the journey, at any time.
12. MOVE SAVES (`mv2_save_share.js`) also moves shared journeys to a new phone or PC.
13. Later, if Paulo wants it, there can be an optional cloud backup of journeys on the free Supabase tier.
    It is not needed for any step above.

### P. The Palotino world: one world for everyone who drops in

Paulo, Dec 15: "they can join the server and the world is going to be the way it is: one world for all the
players, the same objects, same foes, same players, like a world in VRChat or Apex Legends. You drop in and
everybody's interacting with the same thing." It must stay free.

P1. **The keeper.** An always-on host runs on the Palotino PC. It is a headless Chromium (Playwright, which
    is already a dev dependency) that opens the live game with `?keeper=1`, claims PALOTINO before anyone
    else, and holds it 24/7. Rooms are already a star, with guests connecting to the host and the host
    relaying state, so a host that never leaves acts as the server. Players connect the way they do today:
    PeerJS direct, or the Supabase relay as a fallback. No tunnel, no hosting and no fees.
P2. The keeper has no hero. It is invisible, foes ignore it, it never sleeps or times out, and it is not
    counted as a rider.
P3. The keeper runs every foe that no rider is near, so the world keeps living with nobody around. Crates,
    doors, moved blocks, items taken and foes are the same for everyone.
P4. **The world stays as it is.** The keeper saves the world state to disk on Palotino every 30 s and on
    exit, and loads it again on start. Riders leaving, or the keeper restarting, never resets the world.
P5. Each rider's own hero, items and juice are kept on their device under their identity, so they come back
    as they left. The world itself has no save states or timelines; those belong to journeys. (This is the
    default. Paulo can change it.)
P6. **More riders.** When the keeper hosts, raise MAX_PEERS for Palotino. Start at 12, then measure
    Palotino's upload and the frame time.
P7. When the Palotino PC is off (a CPU swap, a reboot), the first rider opens Palotino as they do today, so
    the world is always reachable. It runs from a fresh world until the keeper is back, and the keeper then
    claims the room again and restores the saved world. Later, and optionally, the keeper can back up its
    world to the free Supabase tier so a rider-hosted Palotino can start from it.
P8. It starts with `PALOTINO-SERVER.bat` plus a Windows Task Scheduler entry at logon, and restarts itself if
    it crashes.
P9. One keeper page per world. PALOTINO is Awdjoo 1.1 for now, and later each world gets its own room (1.2,
    Gauder Hills, and so on).
P10. **Reference:** `scripts/auth-server.mjs` (`AUTH-SERVER.bat`) is an earlier prototype that runs the real
     game headless as the world's authority. It drives the heroes from players' inputs, has 2 seats, and
     publishes through a free Cloudflare Quick Tunnel whose address changes on every restart. Keep it for
     later anti-cheat work. The keeper path is better for now because each rider's own hero stays local and
     smooth.

### E. Probe steps (add to `scripts/probe-online-journey.mjs`)

14. The PC host and the phone start a journey, break a crate, take an item, clear 1.1, and are autosaved.
    Then both leave.
15. The phone hosts CONTINUE JOURNEY and the PC joins. Both land in 1.2, the crate in 1.1 is still broken,
    and the item is still taken.
15b. The resume list shows the last Savrah save and the gates of 1.1 and 1.2. Picking the 1.1 gate puts
    both riders at the 1.1 start and keeps the journey's progress.
16. If the PC's copy is older, it receives the phone's newer save points, and nothing on either device is
    lost.
16b. The group loads the 1.1 Savrah save, takes another path (leaving the crate unbroken), and saves. The
     journey now has two timelines. The first one still has the crate broken, and the second has it whole.
17. A third rider joins mid-journey, becomes a member, and keeps a copy.
18. Palotino: the keeper is up, and the PC and the phone drop in. Both see the same foes, crates and each
    other, and the keeper never shows as a rider.
19. Both riders break a crate and leave. The keeper restarts, both drop in again, and the crate is still
    broken.
20. With the keeper off, the first rider opens Palotino. When the keeper comes back, it takes the room over
    without dropping anyone.
