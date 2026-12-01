# Pikmin’s Directions Adventure

**Two Maps. One Adventure!** A static English-speaking game for Ta Tung Elementary School. Students guide two Pikmin to Ah Xi Chicken Rice and Dai Shi Turkey Rice. The microphone check happens before the attempt. The only displayed time is the total, revealed after both maps.

## Develop and test

From the existing Tatung checkout, run `python3 -m http.server 3000 --bind 0.0.0.0`. The home page is at the server root. Open it on localhost for development or use HTTPS on a separate device. Python serves the static files. The app needs no build, package installation, backend, or credentials.

- `node --test tests/navigation.test.mjs` runs the route and command unit tests with Node 24.
- `python3 tests/browser.py` runs 30 isolated Chromium contexts against the running server and then exercises failure recovery. It requires Python 3.11+ with Playwright and Chromium. Set `CHROMIUM` if the executable differs from `/usr/bin/chromium`, or `TATUNG_URL` for a different **authorized test server**.
- The browser harness injects simulated speech into test contexts. The student interface has three spoken commands and exposes no movement simulation.

## Maps and navigation

`maps.js` owns the two independent graphs. Each graph defines a reference image size, a starting heading in screen radians, named points in reference-image pixels, and two-way connections. The renderer divides each position by the reference width and height before placing the character. Each optional bend is expressed in those same coordinates. A crossing flag labels crosswalk edges for development inspection. A destination node named `restaurant` completes the mission. A starting node named `gate` starts the mission.

- Map 1 starts on the northbound road beside the school’s west edge. The apparent school frontage is decorative and the map shows no explicit gate onto that road. The restaurant approach runs from Chenggong Street to the foot of the front steps. The north-south street beside the school is unlabeled.
- Map 2 starts on Xinrong Road at the school-side crosswalk. Both parallel streets meet Xinrong Road. On the west side, the marked crossing connects Chenggong and Kangle. The restaurant approach uses the storefront’s south-side sidewalk from Kangle. The illustrated westmost road is partly clipped and its Minzu connection is obscured by the restaurant, so the graph uses the marked crossing and stops Minzu at the visible segment.
- Street ends are dead ends in the game. Use Undo Last Move to restore the last node and heading without changing the timer.
- To inspect alignment during development, import `maps.js` and `navigation.js` in the local browser console, then call `createNavigation(maps[index]).drawGraph(canvas)` on a temporary canvas over the corresponding image. Give the canvas the same displayed width and height as the map. The shipped UI never creates this overlay.

The speech session, parser, polyline interpolation, and orientation-based edge selection adapt the code from `Sharmaine1720/Turkey-Rice-Maps` at `5c4edc5`. Tatung includes its own sources and images. Gameplay state lives in memory per tab. Refreshing starts a fresh attempt from Home, and the app does not record audio or collect student information. Safari or another compatible browser may send speech to its own online recognition service.

## Review and publish

1. Review the changed files and run the checks above from the Tatung checkout.
2. Commit the new files to a branch in `Sharmaine1720/Tatung`, open a pull request targeting `main`, and merge it after review.
3. In **Tatung → Settings → Pages**, choose **Deploy from a branch**, select `main` and `/(root)`, and save. Wait for the Pages deployment in **Actions**, then open **Visit site** from Pages settings.
4. Use the HTTPS project URL for the classroom. Verify that the school iPads allow microphone access and that school Wi-Fi can reach the browser’s recognition service.

## Classroom acceptance

| Stage | What to verify on the school’s Wi-Fi |
| --- | --- |
| 1 iPad | Open in Safari, check landscape and portrait, grant the microphone permission, pass the mic check, speak all three directions, undo a wrong turn, and finish both maps. Check that the final time stays fixed and that Play Again starts from Map 1. |
| 5 iPads | Open together, pass the mic check, speak concurrently at normal classroom spacing, and take different routes. Confirm each student gets their own result. |
| 15 iPads | Repeat simultaneous loading and speech. Check Map 2 transitions, denied permission and retries, and whether nearby voices cause recognition errors. |
| 30 iPads | Use the actual classroom seating and Wi-Fi. Time cold access and transitions, check for failed loads, and confirm students can finish independently and show their own times. Have students pass the mic check before their timed practice. |

## Files and asset transfer

- `index.html`, `style.css`, `game.js` implement the static UI, speech flow, and continuous attempt timer.
- `maps.js`, `navigation.js`, `speech.js` define map geometry, movement, and recognition.
- `assets/pikmin1.webp` and `assets/pikmin2.webp` are cropped transparency derivatives of the original character JPGs. The five originals remain in the repository.
- `tests/navigation.test.mjs` and `tests/browser.py` provide repeatable validation.

| Runtime image | Bytes |
| --- | ---: |
| Home | 196,744 |
| Map 1 | 194,884 |
| Map 2 | 192,179 |
| Rock Pikmin | 9,056 |
| Yellow Pikmin | 9,138 |
| Full unique image payload | 602,001 |

Home loads before either mission map. Map 2 and its character preload once Map 1 is playable. These are local file payload sizes. Transfer timings on the published Pages site require a separate measurement.

## Automated test report

Three Node tests passed. They covered destination reachability, interpolation endpoints, no U-turns, and valid and ambiguous transcripts.

Thirty isolated Chromium contexts opened the local server together at 1024 × 768, loaded Mission 1 together, and all finished both maps using two different routes on Map 2. The successful run reported these wall-clock observations with the browser and static server on the same Cloud machine.

| Browser check | Median | Slowest |
| --- | ---: | ---: |
| Home image decoded | 1,772 ms | 1,814 ms |
| Mission 1 visible after starting the simulated mic check | 586 ms | 1,284 ms |
| Mission 2 visible after the Mission 1 celebration appeared | 1,332 ms | 1,391 ms |

The 30 sessions reported zero failed HTTP requests and zero uncaught JavaScript errors. Both maps used the same clock. A timer probe added 240 seconds before gameplay, 61 seconds in Mission 1, and 12 seconds during the transition. It returned **01:16**, then held that value. The harness also passed undo and heading restoration, Play Again, Home, restart, rejected and duplicate recognition events, network error recovery, and a nine-second recognition timeout. A separate portrait run intentionally blocked Map 2, then retried it and completed the adventure with the original timer.

These measurements cover localhost HTTP, Chromium, and simulated speech with reduced motion. Physical iPad Safari, school Wi-Fi, actual speech recognition and its concurrency, GitHub Pages performance, and per-client memory remain to be measured.
