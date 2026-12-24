# Redline

Plan a road trip together, on your own server.

- **Map & route**: stops on a map with real driving routes (OpenStreetMap + OSRM, no keys), drive time and distance for every leg. Stops sit in **day folders** you can close; drag stops, plans and ideas between them. Search for places, tap the map, or press the **+** between two stops to add one right there.
- **Timeline**: optional day-by-day plan with times, drive and spare time in between, plans like "leave at 7", and campsite check-ins.
- **Activities**: everything fun on the trip, day by day. Sights and activities show up by themselves; planners can put any other stop there or take one off.
- **Cars**: everyone brings a car; each gets a name, an owner, a driver and passengers, a drawing (from a Charger to an RV) in any color, a gas estimate, and a spot on the leaderboard (first to each stop, top speed, MPG, people, gas). **Fewest gas stops** plans fill-ups around the car with the shortest range. Opt-in **live location** shows where the cars are (members only). With Redline open the screen stays on; to share with the phone locked, connect the free OwnTracks app from the Cars page.
- **Group radio**: share one Spotify Jam link with the whole convoy.
- **Bookings & campsites**, **costs** split between people with "who owes whom", **checklists**, and an **ideas** board with votes.
- **Find along the route**: gas, food, campgrounds and rest areas near the drive. Gas and food can be kept to the brands you like, and each device remembers them.
- **Plan with Claude**: admins can connect Claude's own app (Settings) to read and change the trip in a chat, on their own Claude plan. **What Claude remembers** (also in Settings) keeps details about the trip, like how many people are coming, for every later chat.
- **Live**: changes show up on everyone's screen within a second or two.
- **Public plan**: anyone can view the map, stops, timeline and cars without an account. Costs, lists, ideas, bookings and locations are members only.
- **Open sign-up**: anyone can make an account and joins the current trip. Admins make people planners, switch accounts off or delete them. "Sign in with Amethyst" works too.

One trip is current at a time; old trips stay under **All trips**, where you can open one just for yourself, edit it, or (admins) make it current for everyone.

Admins can turn features off for everyone else in **Admin → Features**. Nothing is deleted.

## Run it

```yaml
services:
  redline:
    image: rayderc/redline:latest
    ports: ["7120:7120"]
    volumes: ["./config:/config"]
```

Open it, make the admin account, and start adding stops. **Create the admin account before you put it on the internet.** Until one exists, whoever opens the site first becomes the admin. The app works on any address (domain, IP, port).
