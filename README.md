# Redline

Plan a road trip together, on your own server.

- **Map & route**: stops on a map with real driving routes (OpenStreetMap + OSRM, no keys), drive time and distance for every leg. Drag to reorder, search for places or tap the map.
- **Timeline**: optional day-by-day plan with times, plans like "leave at 7", and campsite check-ins.
- **Cars**: everyone brings a car; each gets a name, emoji, color, driver and passengers, a gas estimate, and a spot on the scoreboard. Opt-in **live location** shows where the cars are (members only).
- **Bookings & campsites**, **costs** split between people with "who owes whom", **checklists**, and an **ideas** board with votes.
- **Live**: changes show up on everyone's screen within a second or two.
- **Public plan**: anyone can view the map, stops, timeline and cars without an account. Costs, lists, ideas, bookings and locations are members only.
- **Open sign-up**: anyone can make an account and joins the current trip. Admins make people planners, switch accounts off or delete them. "Sign in with Amethyst" works too.

One trip is current at a time; old trips stay under All trips.

## Run it

```yaml
services:
  redline:
    image: rayderc/redline:latest
    ports: ["7120:7120"]
    volumes: ["./config:/config"]
```

Open it, make the admin account, and start adding stops. The app works on any address (domain, IP, port).
