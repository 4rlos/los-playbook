// Cloudflare Pages Function: GET /api/canvas?url=<Canvas calendar feed .ics>
// Fetches the student's Canvas calendar feed server-side (browsers block it directly)
// and returns the raw .ics text to the Assignments page.
export async function onRequestGet({ request }) {
  const target = new URL(request.url).searchParams.get("url") || "";
  let feed;
  try {
    feed = new URL(target);
  } catch {
    return new Response("Missing or invalid feed link.", { status: 400 });
  }
  // Only allow Canvas calendar feeds, so this can't be used as an open proxy.
  if (feed.protocol !== "https:" || !/^\/feeds\/calendars\/[^/]+\.ics$/i.test(feed.pathname)) {
    return new Response("That isn't a Canvas calendar feed link.", { status: 400 });
  }
  try {
    const r = await fetch(feed.toString(), { headers: { "User-Agent": "Playbook-Planner" } });
    if (!r.ok) return new Response("Canvas answered " + r.status + ".", { status: 502 });
    const text = await r.text();
    if (!text.includes("BEGIN:VCALENDAR")) {
      return new Response("That link didn't return a calendar.", { status: 502 });
    }
    return new Response(text, {
      headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "no-store" },
    });
  } catch (err) {
    return new Response("Couldn't reach Canvas.", { status: 502 });
  }
}
