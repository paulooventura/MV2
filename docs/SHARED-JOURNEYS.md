# MV2 shared journeys: save a timeline with friends and pick it up together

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
