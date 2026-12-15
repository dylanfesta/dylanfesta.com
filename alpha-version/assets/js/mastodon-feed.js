/**
 * Compact, self-contained Mastodon feed widget for dylanfesta.com.
 * - Fetches recent public statuses (including boosts, excluding replies to others)
 * - Groups consecutive self-replies into chronological threads (1 -> 2 -> 3)
 * - Renders post HTML safely via an allowlisted DOM walker (no innerHTML)
 */

const ALLOWED_TAGS = new Set([
  "P",
  "BR",
  "A",
  "SPAN",
  "STRONG",
  "B",
  "EM",
  "I",
  "CODE",
  "PRE",
  "UL",
  "OL",
  "LI",
  "BLOCKQUOTE",
]);

function sanitizeHtmlToFragment(html) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html || "", "text/html");
  const fragment = document.createDocumentFragment();

  function cloneSafe(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      return document.createTextNode(node.textContent || "");
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return null;
    if (node.classList.contains("invisible")) return null;

    const tag = node.tagName;
    if (!ALLOWED_TAGS.has(tag)) {
      const inner = document.createDocumentFragment();
      for (const child of node.childNodes) {
        const safeChild = cloneSafe(child);
        if (safeChild) inner.appendChild(safeChild);
      }
      return inner;
    }

    const el = document.createElement(tag.toLowerCase());
    if (tag === "A") {
      const rawHref = node.getAttribute("href") || "";
      try {
        const parsed = new URL(rawHref);
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
          el.href = parsed.href;
          el.target = "_blank";
          el.rel = "noopener noreferrer";
        }
      } catch {
        // Ignore invalid URLs
      }
    }

    for (const child of node.childNodes) {
      const safeChild = cloneSafe(child);
      if (safeChild) el.appendChild(safeChild);
    }

    if (node.classList.contains("ellipsis")) {
      el.appendChild(document.createTextNode("…"));
    }

    return el;
  }

  for (const child of doc.body.childNodes) {
    const safeChild = cloneSafe(child);
    if (safeChild) fragment.appendChild(safeChild);
  }
  return fragment;
}

function formatRelativeTime(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";

  const diffSec = Math.round((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return "now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 14) return `${diffDay}d`;

  const sameYear = date.getFullYear() === new Date().getFullYear();
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(date);
}

/**
 * Group self-reply threads so posts inside a thread appear in chronological
 * order (1 -> 2 -> 3) while distinct threads/posts remain newest-first.
 */
function organizeIntoThreads(statuses, accountId, limit) {
  const byId = new Map(statuses.map((s) => [s.id, s]));
  const threadMap = new Map();

  function findRootId(status) {
    let curr = status;
    const seen = new Set([curr.id]);
    while (
      !curr.reblog &&
      curr.in_reply_to_id &&
      curr.in_reply_to_account_id === accountId &&
      byId.has(curr.in_reply_to_id) &&
      !seen.has(curr.in_reply_to_id)
    ) {
      curr = byId.get(curr.in_reply_to_id);
      seen.add(curr.id);
    }
    return curr.id;
  }

  for (const status of statuses) {
    const rootId = findRootId(status);
    if (!threadMap.has(rootId)) {
      threadMap.set(rootId, []);
    }
    threadMap.get(rootId).push(status);
  }

  // Chronological inside each thread; newest-activity-first across threads
  const groups = Array.from(threadMap.values()).map((items) => {
    items.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    const latestMs = Math.max(...items.map((i) => new Date(i.created_at).getTime()));
    return { items, latestMs };
  });
  groups.sort((a, b) => b.latestMs - a.latestMs);

  // Take up to `limit` total posts, starting from the beginning of each thread
  const result = [];
  let shown = 0;
  for (const group of groups) {
    if (shown >= limit) break;
    const remaining = limit - shown;
    const slice = group.items.slice(0, remaining);
    const truncated = group.items.length > remaining;
    slice.forEach((status, idx) => {
      result.push({
        status,
        threadNext: idx < slice.length - 1,
        threadPrev: idx > 0,
        threadMoreUrl:
          truncated && idx === slice.length - 1
            ? group.items[0].url || status.url
            : null,
        threadTotal: group.items.length,
      });
    });
    shown += slice.length;
  }

  return result;
}

function buildPostElement(entry) {
  const { status, threadNext, threadPrev, threadMoreUrl, threadTotal } = entry;
  const isBoost = Boolean(status.reblog);
  const post = isBoost ? status.reblog : status;
  const author = post.account || {};

  const li = document.createElement("li");
  li.className = "masto-item";
  if (threadNext) li.classList.add("is-thread-continued");
  if (threadPrev) li.classList.add("is-thread-reply");

  if (isBoost) {
    const boostLine = document.createElement("div");
    boostLine.className = "masto-boost";
    boostLine.textContent = "↻ Boosted";
    li.appendChild(boostLine);
  }

  const row = document.createElement("div");
  row.className = "masto-row";

  // Left column: avatar + optional thread connector line
  const gutter = document.createElement("div");
  gutter.className = "masto-gutter";

  const avatar = document.createElement("img");
  avatar.className = "masto-avatar";
  avatar.src = author.avatar_static || author.avatar || "";
  avatar.alt = "";
  avatar.width = 34;
  avatar.height = 34;
  avatar.loading = "lazy";
  avatar.decoding = "async";
  gutter.appendChild(avatar);

  if (threadNext) {
    const line = document.createElement("span");
    line.className = "masto-thread-line";
    line.setAttribute("aria-hidden", "true");
    gutter.appendChild(line);
  }

  // Right column: author meta + content + media + stats
  const body = document.createElement("div");
  body.className = "masto-body";

  const head = document.createElement("div");
  head.className = "masto-head";

  const authorWrap = document.createElement("span");
  authorWrap.className = "masto-author";

  const nameEl = document.createElement("strong");
  nameEl.className = "masto-name";
  nameEl.textContent = author.display_name || author.username || "Unknown";
  authorWrap.appendChild(nameEl);

  if (author.acct) {
    const acctEl = document.createElement("span");
    acctEl.className = "masto-acct";
    acctEl.textContent = `@${author.acct}`;
    authorWrap.appendChild(acctEl);
  }

  const timeLink = document.createElement("a");
  timeLink.className = "masto-time";
  timeLink.href = post.url || status.url || "#";
  timeLink.target = "_blank";
  timeLink.rel = "noopener noreferrer";
  timeLink.title = new Date(post.created_at || status.created_at).toLocaleString();

  const time = document.createElement("time");
  time.dateTime = post.created_at || status.created_at || "";
  time.textContent = formatRelativeTime(post.created_at || status.created_at);
  timeLink.appendChild(time);

  head.appendChild(authorWrap);
  head.appendChild(timeLink);
  body.appendChild(head);

  const contentWrap = document.createElement("div");
  contentWrap.className = "masto-content";
  contentWrap.appendChild(sanitizeHtmlToFragment(post.content));

  if (post.spoiler_text) {
    const details = document.createElement("details");
    details.className = "masto-cw";
    const summary = document.createElement("summary");
    summary.textContent = `CW: ${post.spoiler_text}`;
    details.appendChild(summary);
    details.appendChild(contentWrap);
    body.appendChild(details);
  } else {
    body.appendChild(contentWrap);
  }

  const images = (post.media_attachments || []).filter(
    (m) => m.type === "image" && (m.preview_url || m.url)
  );
  if (images.length > 0) {
    const mediaGrid = document.createElement("div");
    mediaGrid.className = "masto-media";
    for (const imgData of images.slice(0, 4)) {
      const link = document.createElement("a");
      link.href = post.url || imgData.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";

      const img = document.createElement("img");
      img.src = imgData.preview_url || imgData.url;
      img.alt = imgData.description || "Attached Mastodon image";
      img.loading = "lazy";
      img.decoding = "async";

      link.appendChild(img);
      mediaGrid.appendChild(link);
    }
    body.appendChild(mediaGrid);
  }

  const foot = document.createElement("div");
  foot.className = "masto-foot";

  const stats = document.createElement("span");
  stats.className = "masto-stats";
  const parts = [];
  if (post.replies_count) parts.push(`↩ ${post.replies_count}`);
  if (post.reblogs_count) parts.push(`↻ ${post.reblogs_count}`);
  if (post.favourites_count) parts.push(`★ ${post.favourites_count}`);
  stats.textContent = parts.join("  ·  ");
  if (parts.length > 0) foot.appendChild(stats);

  if (threadMoreUrl) {
    const moreLink = document.createElement("a");
    moreLink.className = "masto-more";
    moreLink.href = threadMoreUrl;
    moreLink.target = "_blank";
    moreLink.rel = "noopener noreferrer";
    moreLink.textContent = `Read full thread (${threadTotal} posts) ↗`;
    foot.appendChild(moreLink);
  }

  if (foot.childNodes.length > 0) {
    body.appendChild(foot);
  }

  row.appendChild(gutter);
  row.appendChild(body);
  li.appendChild(row);

  return li;
}

async function initMastodonFeed() {
  const container = document.getElementById("mastodon-feed");
  if (!container) return;

  const instance = (container.dataset.instance || "").replace(/\/+$/, "");
  const acct = container.dataset.acct || "";
  const limit = Number.parseInt(container.dataset.limit || "3", 10) || 3;
  const profileUrl = `${instance}/@${acct}`;

  if (!instance || !acct) return;

  try {
    const lookupRes = await fetch(
      `${instance}/api/v1/accounts/lookup?acct=${encodeURIComponent(acct)}`,
      { headers: { Accept: "application/json" } }
    );
    if (!lookupRes.ok) throw new Error(`Account lookup failed (${lookupRes.status})`);
    const account = await lookupRes.json();

    // Fetch a slightly larger window so self-reply threads can be grouped chronologically
    const fetchLimit = Math.max(limit * 4, 12);
    const statusesRes = await fetch(
      `${instance}/api/v1/accounts/${encodeURIComponent(account.id)}/statuses?limit=${fetchLimit}&exclude_replies=true`,
      { headers: { Accept: "application/json" } }
    );
    if (!statusesRes.ok) throw new Error(`Statuses fetch failed (${statusesRes.status})`);
    const statuses = await statusesRes.json();

    if (!Array.isArray(statuses) || statuses.length === 0) {
      container.replaceChildren();
      const empty = document.createElement("p");
      empty.className = "masto-status";
      empty.textContent = "No recent posts found.";
      container.appendChild(empty);
      return;
    }

    const entries = organizeIntoThreads(statuses, account.id, limit);

    const list = document.createElement("ul");
    list.className = "masto-list";
    list.setAttribute("role", "list");

    for (const entry of entries) {
      list.appendChild(buildPostElement(entry));
    }

    container.replaceChildren(list);
  } catch (err) {
    console.warn("Mastodon feed unavailable:", err);
    container.replaceChildren();
    const fallback = document.createElement("p");
    fallback.className = "masto-status";
    fallback.append("Could not load recent posts right now. ");
    const link = document.createElement("a");
    link.href = profileUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "View posts on Mastodon →";
    fallback.appendChild(link);
    container.appendChild(fallback);
  }
}

initMastodonFeed();
