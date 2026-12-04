import assert from "node:assert/strict";
import test from "node:test";
import { hasTikTokStudioTabInList } from "./publisher-connection.ts";

test("detects TikTok Studio on the approved TikTok hosts and route", () => {
  assert.equal(
    hasTikTokStudioTabInList("- 0: [TikTok Studio](https://www.tiktok.com/tiktokstudio/upload?from=webapp&tab=video)"),
    true,
  );
  assert.equal(
    hasTikTokStudioTabInList("- 1: [TikTok Studio](https://tiktok.com/tiktokstudio/)"),
    true,
  );
});

test("does not accept lookalike hosts or unrelated routes", () => {
  const rejectedLists = [
    "- 0: [Studio](https://tiktok.com.evil.example/tiktokstudio)",
    "- 0: [Studio](https://evil-tiktok.com/tiktokstudio)",
    "- 0: [Studio](https://www.tiktok.com/not-tiktokstudio)",
    "- 0: [Studio](https://www.tiktok.com/tiktokstudiox)",
  ];

  for (const list of rejectedLists) {
    assert.equal(hasTikTokStudioTabInList(list), false, list);
  }
});

test("requires HTTPS and rejects credentials, malformed links, and non-tab text", () => {
  const rejectedLists = [
    "- 0: [Studio](http://www.tiktok.com/tiktokstudio)",
    "- 0: [Studio](https://user@www.tiktok.com/tiktokstudio)",
    "- 0: [Studio](not a URL)",
    "TikTok Studio https://www.tiktok.com/tiktokstudio",
    "",
  ];

  for (const list of rejectedLists) {
    assert.equal(hasTikTokStudioTabInList(list), false, list);
  }
});
