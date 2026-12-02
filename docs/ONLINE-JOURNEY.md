# MV2 online play: the whole journey

One spec for online play. Each step is something Paulo asked for (the Cursor build it came from is in brackets).
`npm run probe:online` (`scripts/probe-online-journey.mjs`) walks every step with a PC-sized host and a
phone-sized guest (touch, Android user agent, 412×915 screen, its own browser profile) through the real
PeerJS broker. One failing step means the change is not pushed (`.cursor/rules/ownership.mdc`).

Owner: the Claude session "MV2 online play". Files: `claude/js/mv2_net.js`, `mv2_net_ui.js`, `mv2_voice.js`,
`mv2_identity.js`, `scripts/probe-online*.mjs`.

## A. Opening a room (PC host)

1. From the select screen, ONLINE opens the room panel. It shows PALOTINO, HOST A ROOM and JOIN A ROOM. [422, 467]
2. HOST A ROOM gives a 4-letter code, a join link `…?join=CODE` and a QR of that link. [419, 422]
3. A private room shows a 15:00 join clock that counts down where everyone can see it. [465, 466]
4. The host's own row is in the roster: name, colour and hat (Mind = purple gaucho by default). [443, 468]

## B. Joining (phone guest)

5. **By code.** JOIN A ROOM, then type the code. Every letter lands, S and Backspace included (they are title-menu keys elsewhere). Four letters join by themselves. [461]
6. **By link.** Opening `?join=CODE` on a phone shows the join screen with the code filled in, and waits for one tap on JOIN, because iOS fails a connection started before a tap. A PC opens the link and joins with no tap. [459]
7. **By QR.** The QR on the host screen encodes exactly the join link, so scanning it is step 6. [419]
8. A join that misses keeps trying for 15 minutes. It never gives up on the first miss, and a dropped broker socket never tells the phone to check its internet. [459, 465, 473]
9. Once linked, both screens show the same roster with 2/5 and each rider's name, colour and hat. [468]

## C. Identity

10. Each rider picks a name (shown above the head), a colour (purple, red, yellow, blue, green, orange, black or white) and a hat (gaucho or baseball cap). [457, 462, 463]
11. One colour per rider. A colour someone else has is greyed out and cannot be taken. [464, 466]
12. The colour paints the sprite (wheel, bulb, glove) and the hat, never a square over it. [457, 462, 466]
13. A change made in the room reaches every other screen. [463]

## D. GO: into the map together

14. GO is green and live as soon as you are in a room. It never waits for a friend who is already connected. [469]
15. A click on the PC and a tap on a phone both press GO. [471]
16. Whoever presses GO first, everyone in the room enters the same run of stage 1.1. A private 1.1 started alone is never mistaken for the shared one. [469, 470]
17. Palotino is the main room. PALOTINO walks you in from anywhere. If it is empty, the first rider opens it, and two riders arriving at once never open two Palotinos. [467, 468]
18. A second rider stays in Palotino and shows up on the map. [475]

## E. In the stage

19. Each screen shows the other hero in its own colour and hat, with the name above it. [463, 466]
20. Movement shows both ways, the phone's included, smoothly (interpolated, ~90 ms behind). [477]
21. Punches, a held item, shots, the loaded-jump charge, MAG water, the air bubble and the rope all show on the other screen. [423–426]
22. Enemies stay in step. A hit on an enemy the other side owns goes to that side, and both see it go down. [427]
23. Crates and doors are shared: one rider breaking a crate breaks it for everyone. [427]
24. Proximity voice: OFF by default. OPEN MIC and PUSH-TO-TALK both work, and a friend is loud up close and silent far away. Voice never ducks or cuts the music. [c046dd7]
25. The online chip in the corner shows TOGETHER, the code, the head count and ping.

## F. Drops, leaving, coming back

26. A phone that sleeps or loses the link comes back on its own within the 15 minutes. It gets the same seat, the same colour and the same stage. The host shows "blinked", not "left". [468]
27. A rider who leaves can rejoin by the link. Their seat is held for 15 minutes. [468]
28. A private room accepts new riders for 15 minutes. After that a new join is told the time is up. Palotino has no clock. [465]
29. A seat held for a rider who never comes back is freed after 15 minutes. [468]

## G. Frame rate

30. Online play keeps the frame rate steady: no frame-long stalls from the network, and per-frame network work in the sub-millisecond range. [Claude perf pass, 5f3fe2c]

## H. When a network blocks direct links

31. The direct PeerJS link is tried first. If it has not opened after 8 s, the joiner takes the
    Supabase Realtime relay (`claude/js/mv2_relay.js`, settings in `claude/js/mv2_net_cfg.js`): both
    sides connect out to Supabase, so no TURN server is needed. Everything in steps 9–25 works over
    it except voice (the relay carries no audio). Each link sends at most 10 bundles a second, and
    only the newest pose and enemy batch are kept in a bundle. A 2-rider room on the relay costs about
    40 Realtime messages a second (Supabase bills the send plus each receiver). The probe tests it with
    `?relay=1`, which makes the phone skip the direct link.

## I. Build 494 (Paulo's build-493 feedback)

34. **Two screens.** ONLINE first shows the server screen (PALOTINO, HOST A ROOM, JOIN A ROOM). Once you
    are in a room, the rider screen comes next: name, colour, hat, voice and GO, with the room name, the
    head count and the friendly-fire rule at the top. The host of a private room stays on the code and QR
    until NEXT, so friends can read them. A joiner, and anyone in Palotino, goes straight on. BACK on the
    rider screen returns to the room screen and keeps the room.
35. **Sleepers.** A rider who pauses, hides the app or loses the link stays in the world, still, with zzz
    over their head, until they come back or their seat is let go. Foes leave sleepers alone. A punch on a
    sleeper never hurts. It sends them "<name> is asking you to come play": on screen, a buzz, and a phone
    notification when the game is in the background (permission is asked once, on GO).
36. **Friendly fire** is chosen on the server screen before HOST A ROOM (ON by default; Palotino is ON).
    ON: a punch knocks a friend back. OFF: punches pass through friends. Every rider's screen follows the
    host's choice.
37. **LEAVE SERVER** (pause menu) lets the seat go at once, leaving no sleeper behind. Coming back later
    starts at the 1.1 gate. A blink or a closed app still holds the seat for 15 minutes (step 27), and that
    rider comes back where they stood.

Also in 494, with no probe step yet: level music follows the stage leader's song position once a second
(MV_MUSIC in beta_audio.js). `MV_NET.heroes()` and `MV_NET.hitRider()` are ready for foes to chase every rider.

## What the probe cannot prove

- Real phone radios, carrier NAT and the TURN relay across the ocean. The probe runs both browsers on one PC
  through the real broker, so ICE finds a local path. Paulo's phone test covers the rest.
- How touch feels. The probe taps GO and JOIN with real touch events and drives the phone hero with the same
  keys the on-screen pad sends.
