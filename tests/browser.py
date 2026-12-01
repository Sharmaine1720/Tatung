"""Run against a local static server. Requires Playwright for Python and Chromium."""
import asyncio
import os
import re
import statistics
import time

from playwright.async_api import async_playwright, expect

URL = os.getenv("TATUNG_URL", "http://127.0.0.1:3000/")
FAKE_SPEECH = """
window.clockOffset = 0;
const now = performance.now.bind(performance);
Object.defineProperty(performance, 'now', { value: () => now() + window.clockOffset });
class FakeRecognition {
  start() {
    window.recognition = this;
    this.onstart?.();
  }
  abort() {}
}
window.SpeechRecognition = FakeRecognition;
"""


async def speak(page, words):
    await page.locator("#speak").click()
    await page.evaluate("""words => {
      const handler = window.recognition.onresult;
      handler({ results: [{ isFinal: false, 0: { transcript: 'turn right' } }] });
      const finalResult = { results: [{ isFinal: true, 0: { transcript: words } }] };
      handler(finalResult);
      handler(finalResult);
    }""", words)


async def missions(page, index):
    precision = index == 0
    await expect(page.locator("#progress")).to_have_text("Mission 1 of 2")
    await expect(page.locator("#stage")).to_be_visible()
    await expect(page.locator("#results")).to_be_hidden()
    if precision:
        await page.evaluate("window.clockOffset += 61000")
        await speak(page, "turn right")
        await expect(page.locator("#feedback")).to_contain_text("can’t go")
        await speak(page, "go straight")
        await expect(page.locator("#undo")).to_be_enabled()
        await page.locator("#undo").click()
        await expect(page.locator("#facing")).to_have_attribute("aria-label", "Facing north")
        await expect(page.locator("#undo")).to_be_disabled()
    for word in ("go straight", "turn left at the intersection", "turn right"):
        await speak(page, word)
    await expect(page.locator("#title")).to_have_text("Mission 1 Complete!")
    await expect(page.locator("#results")).to_be_hidden()
    transition = time.monotonic()
    if precision:
        await page.evaluate("window.clockOffset += 12000")
    await expect(page.locator("#progress")).to_have_text("Mission 2 of 2")
    await expect(page.locator("#stage")).to_be_visible()
    await expect(page.locator("#undo")).to_be_disabled()
    transition_ms = (time.monotonic() - transition) * 1000
    route = (
        ("go straight", "turn left", "turn right", "turn right", "turn left")
        if index % 2 == 0 else ("go straight", "go straight", "turn left", "turn right")
    )
    for word in route:
        await speak(page, word)
    await expect(page.locator("#results")).to_be_visible()
    result = await page.locator("#time").inner_text()
    assert re.fullmatch(r"\d{2,}:[0-5]\d", result), result
    return result, transition_ms


async def classroom_user(context, index, opening, loaded):
    await context.add_init_script(FAKE_SPEECH)
    page = await context.new_page()
    errors = []
    failures = []
    def record_response(response):
        if response.status >= 400:
            failures.append(response.url)

    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("requestfailed", lambda request: failures.append(request.url))
    page.on("response", record_response)
    await opening.wait()
    opened = time.monotonic()
    await page.goto(URL, wait_until="domcontentloaded")
    await page.locator(".hero img").evaluate("(image) => image.decode()")
    home_ms = (time.monotonic() - opened) * 1000
    assert not any("map1.jpg" in name or "map2.jpg" in name for name in await page.evaluate(
        "performance.getEntriesByType('resource').map(entry => entry.name)"
    ))
    await page.locator("#start").click()
    await expect(page.locator("#title")).to_have_text("Microphone Check")
    await loaded.wait()
    if index == 0:
        await page.evaluate("window.clockOffset += 240000")
        await speak(page, "cross the road")
        await expect(page.locator("#feedback")).to_contain_text("Try again")
        await page.locator("#speak").click()
        await page.evaluate("window.recognition.onerror({error: 'network'})")
        await expect(page.locator("#feedback")).to_contain_text("Wi-Fi")

    start = time.monotonic()
    await speak(page, "go straight")
    await expect(page.locator("#stage")).to_be_visible()
    mission_ms = (time.monotonic() - start) * 1000
    result, transition_ms = await missions(page, index)
    if index == 0:
        minutes, seconds = map(int, result.split(":"))
        assert 73 <= minutes * 60 + seconds < 240, result
        await page.evaluate("window.clockOffset += 75000")
        await expect(page.locator("#time")).to_have_text(result)
        await page.locator("#again").click()
        await expect(page.locator("#progress")).to_have_text("Mission 1 of 2")
        await expect(page.locator("#results")).to_be_hidden()
        await expect(page.locator("#stage")).to_be_visible()
        page.on("dialog", lambda dialog: dialog.accept())
        await page.locator("#restart").click()
        await expect(page.locator("#undo")).to_be_disabled()
        await page.locator("#home-button").click()
        await expect(page.locator("#home")).to_be_visible()
    assert not errors, errors
    assert not failures, failures
    return home_ms, mission_ms, transition_ms, result


async def recovery(browser):
    context = await browser.new_context(viewport={"width": 768, "height": 1024}, reduced_motion="reduce")
    await context.add_init_script(FAKE_SPEECH)
    page = await context.new_page()
    async def fail_image(route):
        await route.abort()
    await page.route("**/map2.jpg", fail_image)
    await page.goto(URL)
    await page.locator("#start").click()
    await speak(page, "go straight")
    await expect(page.locator("#stage")).to_be_visible()
    for word in ("go straight", "turn left", "turn right"):
        await speak(page, word)
    await expect(page.locator("#retry")).to_be_visible()
    assert await page.locator("#progress").inner_text() == "Mission 2 of 2"
    await page.evaluate("window.clockOffset += 30000")
    await page.unroute("**/map2.jpg", fail_image)
    await page.locator("#retry").click()
    await expect(page.locator("#stage")).to_be_visible()
    for word in ("go straight", "go straight", "turn left", "turn right"):
        await speak(page, word)
    await expect(page.locator("#results")).to_be_visible()
    seconds = int((await page.locator("#time").inner_text()).split(":")[1])
    assert seconds >= 30, seconds
    await page.locator("#return").click()
    await expect(page.locator("#home")).to_be_visible()
    await page.locator("#start").click()
    await expect(page.locator("#speak")).to_be_enabled()
    await page.locator("#speak").click()
    await expect(page.locator("#feedback")).to_contain_text("did not return any words", timeout=12000)
    await expect(page.locator("#speak")).to_be_enabled()
    await context.close()


async def main():
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(
            executable_path=os.getenv("CHROMIUM", "/usr/bin/chromium"),
            args=["--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
        )
        contexts = await asyncio.gather(*(browser.new_context(
            viewport={"width": 1024, "height": 768}, reduced_motion="reduce"
        ) for _ in range(30)))
        opening = asyncio.Barrier(30)
        loaded = asyncio.Barrier(30)
        tasks = [
            asyncio.create_task(classroom_user(context, index, opening, loaded))
            for index, context in enumerate(contexts)
        ]
        results = await asyncio.wait_for(asyncio.gather(*tasks), 90)
        await asyncio.gather(*(context.close() for context in contexts))
        await recovery(browser)
        await browser.close()
        for label, data in zip(("Home image ready", "Mission 1 stage ready", "Observed mission transition"), zip(*results)):
            print(f"{label}: median {statistics.median(data):.0f} ms, worst {max(data):.0f} ms")
        print(f"30/30 isolated users reached results. Timer probe: {results[0][3]}.")
        print("Map 2 failed-load recovery, alternate route and speech timeout passed.")


if __name__ == "__main__":
    asyncio.run(main())
