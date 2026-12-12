"use strict";

function startReleaseCountdown() {
    const date = document.getElementById("countdown-date");
    const timer = document.getElementById("release-timer");
    const days = document.getElementById("countdown-days");
    const hours = document.getElementById("countdown-hours");
    const minutes = document.getElementById("countdown-minutes");
    const seconds = document.getElementById("countdown-seconds");
    const status = document.getElementById("countdown-status");
    const retry = document.getElementById("countdown-retry");
    const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeZone: "Africa/Cairo" });
    let sample = null;
    let lastRenderedSeconds = null;
    let refreshing = false;

    function showStatus(message) {
        if (status.textContent !== message) status.textContent = message;
        status.hidden = !message;
    }

    function renderCountdown() {
        if (!sample) return;
        const elapsed = Math.floor((performance.now() - sample.receivedAt) / 1000);
        const remaining = Math.max(0, sample.seconds - elapsed);

        if (remaining === lastRenderedSeconds) return;
        lastRenderedSeconds = remaining;
        days.textContent = String(Math.floor(remaining / 86400));
        hours.textContent = String(Math.floor(remaining / 3600) % 24).padStart(2, "0");
        minutes.textContent = String(Math.floor(remaining / 60) % 60).padStart(2, "0");
        seconds.textContent = String(remaining % 60).padStart(2, "0");
        timer.hidden = false;
        if (remaining === 0 && retry.hidden) showStatus("Release day has arrived.");
    }

    async function refreshCountdown() {
        if (refreshing) return;
        refreshing = true;
        retry.disabled = true;
        if (!sample) showStatus("Loading countdown…");
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 8000);

        try {
            const response = await fetch(API + "/api/countdown", { cache: "no-store", signal: controller.signal });
            if (!response.ok) throw new Error("Countdown request failed");
            const data = await response.json();
            if (!data || typeof data.releaseAt !== "string" || !Number.isInteger(data.remainingSeconds) || data.remainingSeconds < 0) {
                throw new Error("Invalid countdown response");
            }
            const release = new Date(data.releaseAt);
            if (Number.isNaN(release.getTime())) throw new Error("Invalid release date");

            sample = { seconds: data.remainingSeconds, receivedAt: performance.now() };
            date.dateTime = data.releaseAt;
            date.textContent = dateFormat.format(release);
            date.hidden = false;
            retry.hidden = true;
            showStatus("");
            lastRenderedSeconds = null;
            renderCountdown();
        } catch {
            showStatus("Couldn’t load the countdown. You can try again.");
            retry.hidden = false;
        } finally {
            clearTimeout(timeout);
            retry.disabled = false;
            refreshing = false;
        }
    }

    retry.addEventListener("click", refreshCountdown);
    document.addEventListener("visibilitychange", () => {
        if (!document.hidden) refreshCountdown();
    });
    setInterval(renderCountdown, 250);
    setInterval(refreshCountdown, 60000);
    refreshCountdown();
}

startReleaseCountdown();
