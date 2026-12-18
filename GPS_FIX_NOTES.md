# Nirapotta GPS reliability update

This release changes only the GPS sharing flow, GPS freshness handling, and the live-map GPS status labels. Other application pages, AppLink callback routes, SMS/USSD flows, SOS, journeys, worker management, community reports, and Banglalink-inspired styling are retained from the previous multi-page release.

## What changed

1. **Network-assisted location first:** the browser first requests a lower-power location fix, which is often more reliable on laptops and desktops without a dedicated GPS receiver.
2. **Device GPS fallback:** if the first request times out or cannot determine a location, Nirapotta retries with high accuracy. If the first result is coarse, it tries a more accurate fix but retains the usable first result if that attempt fails.
3. **Longer, explicit timeouts:** initial network-assisted lookup allows 25 seconds; the device-GPS fallback allows 35 seconds. The ongoing watcher uses a 60-second timeout.
4. **Periodic refresh:** `watchPosition()` is supplemented with a low-power location read every 30 seconds. This helps when a worker is stationary and the browser does not emit movement events.
5. **Navigation-safe sharing:** the browser watcher is held in a module-level runtime so navigating between Nirapotta pages does not stop GPS. Sharing stops when the user selects Stop GPS Sharing or signs out.
6. **Consent is not silently revoked:** a missed location update no longer turns off the worker's GPS-sharing consent. Coordinates older than 2 minutes are removed from the live map, while the consent flag remains active until explicitly stopped.
7. **Freshness indicators:** the worker GPS card and live map distinguish recent locations from stale/last-known locations. The map marks locations older than 90 seconds as STALE.
8. **Actionable errors:** permission denied, position unavailable, and timeout errors now have separate instructions.

## Local test procedure (Windows PowerShell)

1. Stop the previous app and mock server with `Ctrl+C` in their terminals.
2. Extract this release into a new folder; do not overwrite the old folder.
3. Open PowerShell in the new folder and run:

   ```powershell
   npm ci
   Copy-Item .env.example .env.local
   notepad .env.local
   ```

4. Ensure these lines are present in `.env.local` (inside Notepad, not as PowerShell commands):

   ```env
   APPLINK_MODE=mock
   NIRAPOTTA_SEED_DEMO_DATA=true
   ```

5. Start the AppLink mock server in terminal 1:

   ```powershell
   npm run mock:applink
   ```

6. Start Next.js in terminal 2:

   ```powershell
   npm run dev -- -p 3001
   ```

7. Open `http://localhost:3001/worker`, sign in, select a demo worker, and enable GPS sharing.
8. Keep the worker page open for at least 60 seconds. Then navigate to `/map`; GPS sharing should continue and the location timestamp should refresh.
9. Select Stop GPS Sharing to stop the browser watcher and clear the current shared coordinate.

## Browser/device requirements

- `localhost` is a secure context for local testing. A public deployment must use HTTPS for browser geolocation.
- Allow location access for the site in the browser.
- On Windows, enable Settings > Privacy & security > Location > Location services and allow desktop apps to access location.
- Keep Wi-Fi enabled. Desktop location is commonly network-assisted and may be less accurate than a phone's GNSS/GPS receiver.
- For a realistic worker demonstration, test on an Android/iPhone browser with location permission enabled. A laptop without a GPS receiver cannot provide phone-grade GPS accuracy.
- The browser must remain open for continuous updates. If the device sleeps, the browser is closed, or the operating system suspends the tab, updates may pause. Nirapotta labels old fixes stale and removes coordinates from the live map after 2 minutes; it does not pretend that a stale coordinate is live.
- Location is shared only after the user explicitly enables it. Stop sharing to revoke consent and clear the current live coordinate. Feature-phone SMS/USSD workflows do not require GPS.

## Verification boundary

The source changes are syntax-checked in this build environment. A complete Next.js production build and real-device GPS test must still be run on the user's Windows machine because this environment did not complete dependency installation and cannot access the user's device location services. Browser location availability depends on the user's operating system, browser permission, Wi-Fi/GPS hardware, and network conditions.
