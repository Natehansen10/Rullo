# Heart rate: how Zwift and ROUVY get it, and what Rullo does (Dec 22, 2026)

Nate asked for a heart rate workaround modeled on Zwift and ROUVY.

## What they do

- **ROUVY has no Apple Watch connection of its own.** It reads any standard Bluetooth heart rate signal. For an Apple Watch its help page sends riders to HeartCast, a relay app on the iPhone and the watch, and ROUVY must run on another device. ([ROUVY help](https://support.rouvy.com/hc/en-us/articles/4402922951569-Use-your-watch-as-a-heart-rate-monitor))
- **Zwift does not officially support the Apple Watch**, according to an independent site that cites Zwift's accessories page and a staff post. It used to, through a Watch app and Companion. Riders use relay apps. Zwift's own pages were not read. ([ZwiftSvenska](https://zwiftsvenska.se/en/articles/zwift-apple-watch-pulsmatare/))
- **Garmin and similar watches** broadcast heart rate themselves, with no relay app.
- **The Kickr Core 2 can carry a sensor.** KICKR Bridge stores one heart rate monitor in the trainer, and an app reads it from the trainer. ([Wahoo](https://support.wahoofitness.com/hc/en-us/articles/28126062260370-How-to-use-the-KICKR-Bridge))

So there is no hidden method to copy. Rullo already read the same standard signal. It was missing the trainer route, and it was too strict for a watch.

## What changed

- **Heart rate through the trainer.** On connect, `ble.ts` looks on the trainer for the standard Heart Rate service (0x180D) and listens to it. It also reads the heart rate field of Indoor Bike Data. Wahoo does not document which one the Kickr uses; a [log from a Kickr Core](https://github.com/pepperstm/velopopuli/issues/127) shows 0x180D on the trainer.
- **It cannot hold up a ride.** The look takes 2 seconds at most, runs before the first control command, and any failure is ignored.
- **The tile says "Trainer"** in place of Connect while the number comes that way. If it goes quiet, Connect comes back.
- **A sensor connected directly wins** while it is fresh; the trainer's reading is the fallback.
- **Readings may be 7 seconds apart** (`HR_STALE_AFTER_MS`, `HR_FRESH_MS`; were 3 and 2). One home-built watch relay measured 4 to 6 seconds between readings, which would have made the tile flicker and left most recorded seconds empty. The cost: after a drop, the last reading is recorded for up to 7 seconds.
- **Trainers are left out of the heart rate device list.** Picking the Kickr there would have let the tile's Disconnect drop the trainer mid-ride.
- **The watch card** lists HeartCast first and says to keep it on the iPhone's screen until connected, and not to start a workout on the watch ([HeartCast FAQ](https://www.heartcast.app/faq-help-support-issues/)).
- **Garmin on the card.** Riders here use both an Apple Watch and a Garmin, so the card says how to start a Garmin's broadcast. Each should be their own rider in Rullo, so each keeps their own sensor.

## Not built

- **A Rullo watch or phone app.** It needs an Apple Developer account and App Store review, and would do what HeartCast does.
- **A cloud relay.** It would send live heart rate through a server, and nothing on the Ride tab may wait on the network.

## Needs the real Kickr and sensor

1. Pair the sensor to the Kickr in the Wahoo app (KICKR Bridge, Add Sensor), close the Wahoo app, connect the trainer in Rullo. The tile should show bpm and say "Trainer".
2. Without a bridged sensor, connect the watch through HeartCast. Does HeartCast show in the browser's list, and does the number stay black?
3. Can the Kickr hold the watch through HeartCast? No source says. DC Rainmaker saw bridged heart rate freeze on some rides, so compare it with the watch.
4. The Garmin: turn on Broadcast Heart Rate, press Connect on the tile, pick the watch. Does it show in the list?
5. A trainer remembered with the Chrome flags from `docs/pairing.md` was allowed before this change, so the browser may refuse its heart rate until it is picked from the list again.
