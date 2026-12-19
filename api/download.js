export const config = {
  maxDuration: 15,
};

// ==========================================================
// DETEKSI PLATFORM (berdasarkan hostname, anti-SSRF)
// ==========================================================

const detectPlatformByHost = (url) => {
  let hostname = "";

  try {
    hostname = new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }

  hostname = hostname.replace(/^www\./, "");

  if (
    hostname === "tiktok.com" ||
    hostname.endsWith(".tiktok.com")
  ) {
    return "tiktok";
  }

  if (
    hostname === "instagram.com" ||
    hostname.endsWith(".instagram.com") ||
    hostname === "instagr.am" ||
    hostname.endsWith(".instagr.am")
  ) {
    return "instagram";
  }

  if (
    hostname === "facebook.com" ||
    hostname.endsWith(".facebook.com") ||
    hostname === "fb.watch"
  ) {
    return "facebook";
  }

  if (
    hostname === "capcut.com" ||
    hostname.endsWith(".capcut.com") ||
    hostname === "capcut.net" ||
    hostname.endsWith(".capcut.net") ||
    hostname === "capcut.cn" ||
    hostname.endsWith(".capcut.cn")
  ) {
    return "capcut";
  }

  if (
    hostname === "spotify.com" ||
    hostname.endsWith(".spotify.com") ||
    hostname === "open.spotify.com"
  ) {
    return "spotify";
  }

  if (
    hostname === "youtube.com" ||
    hostname.endsWith(".youtube.com") ||
    hostname === "youtu.be"
  ) {
    return "youtube";
  }

  return null;
};

// ==========================================================
// HELPER CapCut, Instagram & YouTube
// Parser toleran, banyak sumber paralel, hanya fetch host resmi.
// ==========================================================

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

const SIPUTZX = "https://api.siputzx.my.id/api/d";

// ----------------------------------------------------------
// Low level
// ----------------------------------------------------------

const timeoutFetch = async (
  url,
  { timeoutMs = 6000, headers = {}, redirect = "follow" } = {}
) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      method: "GET",
      redirect,
      signal: controller.signal,
      headers: { "User-Agent": UA, ...headers },
    });
  } finally {
    clearTimeout(timer);
  }
};

const shortLog = (url) => String(url).split("?")[0];

const fetchJson = async (url, options = {}) => {
  try {
    const response = await timeoutFetch(url, {
      ...options,
      headers: {
        Accept: "application/json, text/plain, */*",
        ...(options.headers || {}),
      },
    });

    const text = await response.text();

    try {
      return JSON.parse(text);
    } catch {
      console.error(
        `NOT JSON [${response.status}] ${shortLog(url)}:`,
        text.slice(0, 150)
      );
      return null;
    }
  } catch (error) {
    console.error(`FETCH ERROR ${shortLog(url)}:`, error?.message || error);
    return null;
  }
};

const hostMatches = (value, domains) => {
  try {
    const host = new URL(value).hostname.toLowerCase().replace(/^www\./, "");
    return domains.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
};

// Ikuti redirect (link pendek / link "share"), tetapi HANYA untuk host
// yang diizinkan, dan hasil akhirnya juga harus host yang diizinkan.
const resolveRedirect = async (url, domains, timeoutMs = 3500) => {
  if (!hostMatches(url, domains)) return url;

  try {
    const response = await timeoutFetch(url, {
      timeoutMs,
      headers: { Accept: "text/html,application/xhtml+xml,*/*;q=0.8" },
    });

    try {
      await response.body?.cancel?.();
    } catch {}

    const finalUrl = response.url || "";

    if (finalUrl && hostMatches(finalUrl, domains)) {
      // Instagram kadang melempar ke halaman login: ?next=/reel/XXXX/
      try {
        const parsed = new URL(finalUrl);

        if (parsed.pathname.startsWith("/accounts/login")) {
          const next = parsed.searchParams.get("next");

          if (next) {
            const nextUrl = new URL(next, parsed.origin).href;

            if (hostMatches(nextUrl, domains)) return nextUrl;
          }

          return url;
        }
      } catch {}

      return finalUrl;
    }
  } catch (error) {
    console.error(`RESOLVE ERROR ${shortLog(url)}:`, error?.message || error);
  }

  return url;
};

// ----------------------------------------------------------
// Pencari field generik
// ----------------------------------------------------------

// Cari string pertama untuk salah satu nama field (BFS, urut prioritas)
const findByKeys = (root, keys) => {
  const wanted = keys.map((k) => k.toLowerCase());
  const queue = [root];
  let visited = 0;

  while (queue.length && visited++ < 500) {
    const node = queue.shift();

    if (!node || typeof node !== "object") continue;

    const entries = Object.entries(node);

    for (const key of wanted) {
      for (const [k, v] of entries) {
        if (
          k.toLowerCase() === key &&
          typeof v === "string" &&
          v.trim()
        ) {
          return v.trim();
        }
      }
    }

    for (const [, v] of entries) {
      if (v && typeof v === "object") queue.push(v);
    }
  }

  return "";
};

const absUrl = (value, base) => {
  if (!value || typeof value !== "string") return "";

  try {
    return new URL(value, base).href;
  } catch {
    return value;
  }
};

const formatDuration = (value) => {
  if (value === undefined || value === null || value === "") return "";

  const n = Number(value);

  if (Number.isNaN(n) || n <= 0) return String(value);

  // beberapa API mengirim milidetik
  const seconds = Math.round(n > 100000 ? n / 1000 : n);
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;

  return `${m}:${s < 10 ? "0" : ""}${s}`;
};

// ==========================================================
// CAPCUT
// ==========================================================

const CAPCUT_HOSTS = ["capcut.com", "capcut.net", "capcut.cn"];

const CAPCUT_VIDEO_KEYS = [
  "originalVideoUrl",
  "original_video_url",
  "videoUrl",
  "video_url",
  "downloadUrl",
  "download_url",
  "download",
  "playUrl",
  "play_url",
  "video",
  "url",
];

const normalizeCapcut = (data, base) => {
  if (!data || typeof data !== "object") return null;

  const video = absUrl(findByKeys(data, CAPCUT_VIDEO_KEYS), base);

  if (!/^https?:\/\//i.test(video)) return null;

  return {
    title:
      findByKeys(data, ["title", "name", "templateName"]) || "CapCut Video",
    author:
      findByKeys(data, [
        "authorName",
        "author_name",
        "nickname",
        "username",
        "author",
      ]) || "CapCut",
    thumbnail: absUrl(
      findByKeys(data, ["coverUrl", "cover_url", "cover", "thumbnail"]),
      base
    ),
    duration: formatDuration(
      findByKeys(data, ["duration", "durationMs"]) ||
        (typeof data?.duration === "number" ? data.duration : "") ||
        (typeof data?.data?.duration === "number" ? data.data.duration : "")
    ),
    downloads: [
      {
        url: video,
        text: "Download Video (MP4)",
        type: "capcut",
      },
    ],
  };
};

const capcutViaSiputzx = async (url) => {
  const data = await fetchJson(
    `${SIPUTZX}/capcut?url=${encodeURIComponent(url)}`,
    { timeoutMs: 6000 }
  );

  const result = data?.status === false ? null : normalizeCapcut(data, url);

  if (!result) {
    console.error(
      "CAPCUT [siputzx] rejected:",
      JSON.stringify(data)?.slice(0, 300)
    );
    throw new Error("siputzx capcut: invalid result");
  }

  console.log("CAPCUT [siputzx] SUCCESS");
  return result;
};

// ID template CapCut: ?template_id=..., /template-detail/<id>, atau angka panjang
const extractCapcutId = (value) => {
  const text = String(value || "");

  try {
    const fromQuery = new URL(text).searchParams.get("template_id");

    if (fromQuery && /^\d{8,}$/.test(fromQuery)) return fromQuery;
  } catch {}

  const patterns = [
    /template[_-]?id["'=:\s]+["']?(\d{8,})/i,
    /template-detail\/(?:[^/?"'\s]+\/)?(\d{8,})/i,
  ];

  for (const re of patterns) {
    const m = text.match(re);

    if (m) return m[1];
  }

  return "";
};

const MOBILE_UA =
  "Mozilla/5.0 (Linux; Android 12; Pixel 6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";

// Link bagikan dari aplikasi (capcut.com/tv2/XXXX, /t/XXXX) tidak memuat
// ID template. Ikuti redirect-nya; kalau ID masih belum ada di URL akhir,
// cari di isi halaman. Hanya untuk host capcut (anti-SSRF).
const resolveCapcut = async (url) => {
  const result = { url, id: extractCapcutId(url) };

  if (result.id || !hostMatches(url, CAPCUT_HOSTS)) return result;

  try {
    const response = await timeoutFetch(url, {
      timeoutMs: 3500,
      headers: {
        "User-Agent": MOBILE_UA,
        Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
      },
    });

    const finalUrl = response.url || "";

    if (finalUrl && hostMatches(finalUrl, CAPCUT_HOSTS)) {
      result.url = finalUrl;
      result.id = extractCapcutId(finalUrl);
    }

    if (!result.id) {
      // baca maksimal ~300KB awal halaman
      const html = (await response.text()).slice(0, 300000);

      result.id = extractCapcutId(html);
    } else {
      try {
        await response.body?.cancel?.();
      } catch {}
    }
  } catch (error) {
    console.error(
      `CAPCUT RESOLVE ERROR ${shortLog(url)}:`,
      error?.message || error
    );
  }

  return result;
};

// Cadangan: langsung ke ssscap.net (sumber yang sama dengan banyak bot)
const capcutViaSssCap = async (templateId) => {
  if (!templateId) throw new Error("ssscap: template id not found");

  const home = await timeoutFetch("https://ssscapcut.com/", {
    timeoutMs: 3000,
  });

  let cookies = [];

  try {
    const raw =
      typeof home.headers.getSetCookie === "function"
        ? home.headers.getSetCookie()
        : [home.headers.get("set-cookie") || ""];

    cookies = raw
      .filter(Boolean)
      .map((c) => c.split(";")[0])
      .filter(Boolean);
  } catch {}

  try {
    await home.body?.cancel?.();
  } catch {}

  const data = await fetchJson(
    `https://ssscap.net/api/download/${templateId}`,
    {
      timeoutMs: 4000,
      headers: {
        Referer: "https://ssscap.net/",
        Cookie: cookies.join("; "),
      },
    }
  );

  const result = normalizeCapcut(data, "https://ssscapcut.com/");

  if (!result) {
    console.error(
      "CAPCUT [ssscap] rejected:",
      JSON.stringify(data)?.slice(0, 300)
    );
    throw new Error("ssscap: invalid result");
  }

  console.log("CAPCUT [ssscap] SUCCESS");
  return result;
};

const capcutDownload = async (rawUrl) => {
  const resolved = await resolveCapcut(rawUrl);

  console.log("CAPCUT INPUT:", rawUrl);
  console.log("CAPCUT RESOLVED:", resolved.url, "ID:", resolved.id || "-");

  // beberapa bentuk URL untuk siputzx, tanpa duplikat
  const candidates = [
    resolved.url,
    resolved.id
      ? `https://www.capcut.com/template-detail/${resolved.id}`
      : "",
    rawUrl,
  ].filter((v, i, arr) => v && arr.indexOf(v) === i);

  const attempts = candidates.map((candidate) =>
    capcutViaSiputzx(candidate)
  );

  if (resolved.id) attempts.push(capcutViaSssCap(resolved.id));

  try {
    return await Promise.any(attempts);
  } catch {
    return null;
  }
};

// ==========================================================
// INSTAGRAM
// ==========================================================

const INSTAGRAM_HOSTS = ["instagram.com", "instagr.am"];

// Buang parameter tracking (?igsh=...) dan pastikan format /p/CODE/
const cleanInstagramUrl = (url) => {
  try {
    const parsed = new URL(url);
    let path = parsed.pathname;

    if (!path.endsWith("/")) path += "/";

    return `${parsed.origin}${path}`;
  } catch {
    return url;
  }
};

const SKIP_KEY = /thumb|avatar|profile|preview|poster|icon|logo|cover/i;

const kindOf = (url, hint = "") => {
  const clean = String(url).toLowerCase().split("?")[0];
  const h = String(hint).toLowerCase();

  if (/\.(mp3|m4a|aac|wav|ogg)$/.test(clean)) return "audio";
  if (/\.(mp4|m4v|webm|mov)$/.test(clean)) return "video";
  if (/\.(jpe?g|png|webp|heic)$/.test(clean)) return "image";

  if (/mp3|m4a|aac|audio/.test(h)) return "audio";
  if (/mp4|webm|mov|video/.test(h)) return "video";
  if (/jpe?g|png|webp|image|photo|picture/.test(h)) return "image";

  return "media";
};

const collectInstagramMedia = (data) => {
  const found = [];

  const walk = (node, key = "", hint = "", depth = 0) => {
    if (node === null || node === undefined || depth > 8) return;

    if (typeof node === "string") {
      if (/^https?:\/\//i.test(node) && !SKIP_KEY.test(key)) {
        found.push({ url: node.trim(), hint: `${hint} ${key}` });
      }

      return;
    }

    if (Array.isArray(node)) {
      node.forEach((item) => walk(item, key, hint, depth + 1));
      return;
    }

    if (typeof node === "object") {
      const ownHint =
        [node.type, node.ext, node.format, node.mime, node.mime_type]
          .filter((v) => typeof v === "string")
          .join(" ") || hint;

      for (const [k, v] of Object.entries(node)) {
        walk(v, k, ownHint, depth + 1);
      }
    }
  };

  const root = data?.data ?? data?.result ?? data;

  // Prioritaskan array media bila ada, supaya tidak ikut
  // mengambil banyak ukuran gambar / link profil.
  const arrays = Array.isArray(root)
    ? [root]
    : ["media", "medias", "urls", "links", "items", "downloads", "result"]
        .map((k) => root?.[k])
        .filter(Array.isArray);

  if (arrays.length) {
    arrays.forEach((arr) => walk(arr, "", "", 0));
  }

  if (!found.length) walk(root, "", "", 0);

  return found.filter((item) => !hostMatches(item.url, INSTAGRAM_HOSTS));
};

const normalizeInstagram = (data) => {
  if (!data || typeof data !== "object") return null;
  if (data.status === false || data.success === false) return null;

  const items = collectInstagramMedia(data);

  const seen = new Set();
  const unique = items.filter((item) => {
    if (seen.has(item.url)) return false;
    seen.add(item.url);
    return true;
  });

  if (!unique.length) return null;

  const typed = unique
    .map((item) => ({ ...item, kind: kindOf(item.url, item.hint) }))
    .slice(0, 12);

  const count = (kind) => typed.filter((t) => t.kind === kind).length;
  const counters = { video: 0, image: 0, audio: 0, media: 0 };
  const names = {
    video: "Video",
    image: "Foto",
    audio: "Audio",
    media: "Media",
  };

  const downloads = typed.map((item) => {
    counters[item.kind] += 1;

    const suffix =
      count(item.kind) > 1 ? ` #${counters[item.kind]}` : "";

    return {
      url: item.url,
      text: `Download ${names[item.kind]}${suffix}`,
      type: item.kind === "audio" ? "audio" : "instagram",
    };
  });

  const root = data?.data ?? data?.result ?? data;

  return {
    title:
      findByKeys(root, ["title", "caption", "description", "text"]) ||
      "Instagram Media",
    author: findByKeys(root, [
      "username",
      "author_name",
      "authorName",
      "owner_username",
      "nickname",
      "author",
    ]),
    thumbnail: findByKeys(root, [
      "thumbnail",
      "thumb",
      "thumbnail_url",
      "cover",
      "image",
    ]),
    duration: "",
    downloads,
  };
};

const instagramVia = (name, endpoint) => async (url) => {
  const data = await fetchJson(`${endpoint}?url=${encodeURIComponent(url)}`, {
    timeoutMs: 7000,
  });

  const result = normalizeInstagram(data);

  if (!result) {
    console.error(
      `INSTAGRAM [${name}] rejected:`,
      JSON.stringify(data)?.slice(0, 300)
    );
    throw new Error(`${name}: invalid result`);
  }

  console.log(`INSTAGRAM [${name}] SUCCESS`);
  return result;
};

const instagramSources = [
  instagramVia("siputzx-sss", `${SIPUTZX}/sssinstagram`),
  instagramVia("siputzx-igdl", `${SIPUTZX}/igdl`),
];

const instagramDownload = async (rawUrl) => {
  // link "share" (instagram.com/share/reel/XXXX) harus di-resolve dulu
  let url = rawUrl;

  try {
    const parsed = new URL(rawUrl);

    if (
      hostMatches(rawUrl, INSTAGRAM_HOSTS) &&
      (parsed.pathname.startsWith("/share/") ||
        parsed.hostname.endsWith("instagr.am"))
    ) {
      url = await resolveRedirect(rawUrl, INSTAGRAM_HOSTS);
    }
  } catch {}

  url = cleanInstagramUrl(url);

  console.log("INSTAGRAM INPUT:", rawUrl);
  console.log("INSTAGRAM CLEANED:", url);

  try {
    return await Promise.any(instagramSources.map((run) => run(url)));
  } catch {
    return null;
  }
};

// ==========================================================
// YOUTUBE
// ==========================================================

const YOUTUBE_HOSTS = ["youtube.com", "youtu.be", "youtube-nocookie.com"];

const youtubeIdFromUrl = (value) => {
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");

    let id = "";

    if (host === "youtu.be") {
      id = parsed.pathname.split("/")[1] || "";
    } else {
      id =
        parsed.searchParams.get("v") ||
        (parsed.pathname.match(
          /^\/(?:shorts|embed|live|v)\/([\w-]{11})/
        )?.[1] ??
          "");
    }

    return /^[\w-]{11}$/.test(id) ? id : "";
  } catch {
    return "";
  }
};

// Cari nilai pertama (BFS) untuk salah satu nama field yang lolos `accept`
const findValue = (root, keys, accept) => {
  const wanted = keys.map((k) => k.toLowerCase());
  const queue = [root];
  let visited = 0;

  while (queue.length && visited++ < 500) {
    const node = queue.shift();

    if (!node || typeof node !== "object") continue;

    const entries = Object.entries(node);

    for (const key of wanted) {
      for (const [k, v] of entries) {
        if (k.toLowerCase() === key && accept(v)) return v;
      }
    }

    for (const [, v] of entries) {
      if (v && typeof v === "object") queue.push(v);
    }
  }

  return "";
};

// URL file hasil konversi: bukan link YouTube itu sendiri dan bukan gambar
const isFileUrl = (v) =>
  typeof v === "string" &&
  /^https?:\/\//i.test(v.trim()) &&
  !hostMatches(v.trim(), [...YOUTUBE_HOSTS, "ytimg.com", "ggpht.com"]) &&
  !/\.(jpe?g|png|webp|gif)(\?|$)/i.test(v.split("?")[0]);

const isText = (v) => typeof v === "string" && v.trim().length > 0;
const isTextOrNumber = (v) =>
  (typeof v === "number" && v > 0) || isText(v);

const normalizeYoutube = (data) => {
  if (!data || typeof data !== "object") return null;
  if (data.status === false || data.success === false) return null;

  const file = findValue(
    data,
    [
      "download",
      "download_url",
      "downloadUrl",
      "dl",
      "url",
      "link",
      "mp4",
      "mp3",
      "audio",
      "video",
    ],
    isFileUrl
  );

  if (!file) return null;

  let quality = String(
    findValue(data, ["quality", "resolution", "format"], isTextOrNumber) || ""
  ).trim();

  if (/^\d{3,4}$/.test(quality)) quality += "p";

  return {
    url: file.trim(),
    quality,
    title: findValue(data, ["title", "name"], isText),
    author: findValue(
      data,
      ["channel", "author", "uploader", "author_name", "channelTitle"],
      isText
    ),
    thumbnail: findValue(
      data,
      ["thumbnail", "thumb", "thumbnail_url", "image", "cover"],
      (v) => isText(v) && /^https?:\/\//i.test(v)
    ),
    duration: findValue(
      data,
      ["duration", "lengthSeconds", "length_seconds", "timestamp"],
      isTextOrNumber
    ),
  };
};

const YOUTUBE_SOURCES = {
  mp4: [
    ["azbry", "https://api.azbry.com/api/download/ytmp4"],
    ["siputzx", `${SIPUTZX}/ytmp4`],
    ["zenkey", "https://api.zenkey.my.id/api/download/ytmp4"],
  ],
  mp3: [
    ["azbry", "https://api.azbry.com/api/download/ytmp3"],
    ["siputzx", `${SIPUTZX}/ytmp3`],
    ["zenkey", "https://api.zenkey.my.id/api/download/ytmp3"],
  ],
};

const youtubeVia = (kind, name, endpoint) => async (url) => {
  const data = await fetchJson(`${endpoint}?url=${encodeURIComponent(url)}`, {
    timeoutMs: 12000,
  });

  const result = normalizeYoutube(data);

  if (!result) {
    console.error(
      `YOUTUBE ${kind} [${name}] rejected:`,
      JSON.stringify(data)?.slice(0, 300)
    );
    throw new Error(`${name} ${kind}: invalid result`);
  }

  console.log(`YOUTUBE ${kind} [${name}] SUCCESS`);
  return result;
};

const raceYoutube = (kind, url) =>
  Promise.any(
    YOUTUBE_SOURCES[kind].map(([name, endpoint]) =>
      youtubeVia(kind, name, endpoint)(url)
    )
  );

// Judul / channel / thumbnail resmi (tanpa API key)
const youtubeOembed = async (url) => {
  const data = await fetchJson(
    `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`,
    { timeoutMs: 3500 }
  );

  return data && typeof data === "object" ? data : null;
};

const youtubeDownload = async (rawUrl) => {
  const id = youtubeIdFromUrl(rawUrl);

  if (!id) {
    console.error("YOUTUBE: video id not found in", rawUrl);
    return null;
  }

  // https://youtu.be/ID?si=..., /shorts/ID, music.youtube.com -> satu bentuk baku
  const url = `https://www.youtube.com/watch?v=${id}`;

  console.log("YOUTUBE INPUT:", rawUrl);
  console.log("YOUTUBE CANONICAL:", url);

  const [mp4, mp3, meta] = await Promise.allSettled([
    raceYoutube("mp4", url),
    raceYoutube("mp3", url),
    youtubeOembed(url),
  ]);

  const video = mp4.status === "fulfilled" ? mp4.value : null;
  const audio = mp3.status === "fulfilled" ? mp3.value : null;
  const oembed = meta.status === "fulfilled" ? meta.value : null;

  if (!video && !audio) return null;

  const info = video || audio;

  const downloads = [];

  if (video) {
    downloads.push({
      url: video.url,
      text: `Download Video (${video.quality || "MP4"})`,
      type: "youtube",
    });
  }

  if (audio) {
    downloads.push({
      url: audio.url,
      text: "Download Audio (MP3)",
      type: "audio",
    });
  }

  return {
    title:
      info.title || video?.title || audio?.title ||
      oembed?.title ||
      "YouTube Media",
    author:
      info.author || audio?.author || video?.author ||
      oembed?.author_name ||
      "",
    thumbnail:
      info.thumbnail || video?.thumbnail || audio?.thumbnail ||
      oembed?.thumbnail_url ||
      `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    duration: formatDuration(
      video?.duration || audio?.duration || ""
    ),
    downloads,
  };
};

// ==========================================================
// HANDLER UTAMA
// ==========================================================



// ==========================================
// CREATOR
// ==========================================

const CREATOR = "DINSTORE";

const KNOWN_PLATFORMS = [
  "tiktok",
  "instagram",
  "facebook",
  "capcut",
  "spotify",
  "youtube",
];

// ==========================================
// EXTRACT URL
// ==========================================

const extractUrl = (text) => {
  if (!text) return "";

  const value = String(text).trim();

  const match = value.match(
    /https?:\/\/[^\s<>"']+/i
  );

  if (!match) {
    return /^[\w-]+(\.[\w-]+)+\//.test(value)
      ? `https://${value}`
      : value;
  }

  return match[0]
    .replace(/[.,!?;:)\]}]+$/g, "")
    .trim();
};

// ==========================================
// DETECT PLATFORM
// ==========================================

const detectPlatform = (rawUrl) =>
  detectPlatformByHost(extractUrl(rawUrl));

// ==========================================
// SAFE FETCH JSON
// ==========================================

const safeFetchJson = async (
  url,
  timeoutMs = 10000
) => {
  const controller = new AbortController();

  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(url, {
      method: "GET",

      signal: controller.signal,

      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",

        Accept:
          "application/json, text/plain, */*",
      },
    });

    const text = await response.text();

    clearTimeout(timer);

    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  } catch (error) {
    clearTimeout(timer);

    console.error(
      "UPSTREAM FETCH ERROR:",
      error
    );

    return null;
  }
};

// ==========================================
// RESOLVE TIKTOK URL
// ==========================================

const isTikTokShortHost = (url) => {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === "vt.tiktok.com" || host === "vm.tiktok.com";
  } catch {
    return false;
  }
};

const resolveTikTokUrl = async (url) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);

  try {
    const response = await fetch(url, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36",
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
    });

    const finalUrl = response?.url || "";

    try {
      const host = new URL(finalUrl).hostname.toLowerCase();

      if (host === "tiktok.com" || host.endsWith(".tiktok.com")) {
        return finalUrl;
      }
    } catch {}

    return url;
  } catch (error) {
    console.error("TIKTOK RESOLVE ERROR:", error);
    return url;
  } finally {
    clearTimeout(timer);
  }
};

// ==========================================
// CHECK TIKTOK RESULT
// ==========================================

const isBadTikTokText = (value) => {
  if (!value) return false;

  const text = String(value)
    .toLowerCase()
    .trim();

  const badTexts = [
    "this app is outdated",
    "download new",
    "update on google play",
    "update on app store",
    "download new app",
    "outdated app",
  ];

  return badTexts.some((item) =>
    text.includes(item)
  );
};

// ==========================================
// VALIDATE TIKTOK DATA
// ==========================================

const getTikTokRoot = (data) => {
  if (!data) return null;

  const candidates = [
    data?.data,
    data?.result,
    data?.result?.data,
    data,
  ];

  for (
    const candidate of candidates
  ) {
    if (
      candidate &&
      typeof candidate === "object"
    ) {
      return candidate;
    }
  }

  return null;
};

// ==========================================
// EXTRACT TIKTOK DATA
// ==========================================

const parseTikTokData = (data) => {
  const root =
    getTikTokRoot(data);

  if (!root) {
    return null;
  }

  const title =
    root?.text ||
    root?.title ||
    root?.desc ||
    root?.description ||
    "";

  const thumbnail =
    root?.cover_link ||
    root?.origin_cover ||
    root?.cover ||
    root?.thumbnail ||
    root?.coverUrl ||
    root?.cover_url ||
    "";

  const author =
    root?.author_nickname ||
    root?.author?.nickname ||
    root?.author?.unique_id ||
    root?.author?.uniqueId ||
    root?.username ||
    "";

  const videoLink =
    root?.no_watermark_link_hd ||
    root?.no_watermark_link ||
    root?.hdplay ||
    root?.download_url ||
    root?.downloadUrl ||
    root?.play ||
    root?.video ||
    root?.video_url ||
    root?.videoUrl ||
    root?.url ||
    "";

  const audioLink =
    root?.music_link ||
    root?.music ||
    root?.audio ||
    root?.music_url ||
    root?.musicUrl ||
    "";

  // ======================================
  // VALIDASI HASIL PALSU
  // ======================================

  if (
    isBadTikTokText(title) ||
    isBadTikTokText(author)
  ) {
    return null;
  }

  // ======================================
  // VIDEO WAJIB ADA
  // ======================================

  if (!videoLink) {
    return null;
  }

  // ======================================
  // BUAT DOWNLOAD
  // ======================================

  const absUrl = (value) =>
    typeof value === "string" && value.startsWith("/")
      ? `https://www.tikwm.com${value}`
      : value;

  const downloads = [];

  downloads.push({
    url: absUrl(videoLink),

    text:
      "Download Video (No Watermark)",

    type:
      "tiktok",
  });

  if (
    audioLink &&
    !isBadTikTokText(audioLink)
  ) {
    downloads.push({
      url: absUrl(audioLink),

      text:
        "Download Audio (MP3)",

      type:
        "audio",
    });
  }

  // ======================================
  // STATS
  // ======================================

  const stat = [];

  if (
    root?.play_count !== undefined &&
    root?.play_count !== null
  ) {
    stat.push(
      `👁️ ${root.play_count}`
    );
  }

  if (
    (root?.like_count ?? root?.digg_count) !== undefined &&
    (root?.like_count ?? root?.digg_count) !== null
  ) {
    stat.push(
      `❤️ ${root.like_count ?? root.digg_count}`
    );
  }

  // ======================================
  // DURATION
  // ======================================

  let duration = "";

  if (
    root?.duration !== undefined &&
    root?.duration !== null
  ) {
    const value =
      Number(root.duration);

    if (
      !isNaN(value) &&
      value > 0
    ) {
      const minutes =
        Math.floor(value / 60);

      const seconds =
        value % 60;

      duration =
        `${minutes}:${seconds < 10 ? "0" : ""}${seconds}`;
    } else {
      duration =
        String(root.duration);
    }
  }

  return {
    title:
      isBadTikTokText(title)
        ? ""
        : title,

    thumbnail: absUrl(thumbnail),

    author:
      isBadTikTokText(author)
        ? ""
        : author,

    duration,

    stats:
      stat.join("   "),

    downloads,
  };
};

// ==========================================
// TIKTOK DOWNLOADER
// ==========================================

const getTikTokData = async (
  cleanUrl
) => {
  // ======================================
  // RESOLVE SHORT LINK
  // ======================================

  let tiktokUrl = cleanUrl;

  if (isTikTokShortHost(cleanUrl)) {
    tiktokUrl = await resolveTikTokUrl(cleanUrl);
  }

  console.log("TIKTOK INPUT:", cleanUrl);
  console.log("TIKTOK RESOLVED:", tiktokUrl);

  // Dua API dipanggil paralel, ambil yang valid duluan.
  // Sebelumnya berurutan (7s + 7s + 7s) sehingga melewati
  // maxDuration 15s dan Vercel mengembalikan 504 non-JSON.
  const encoded = encodeURIComponent(tiktokUrl);

  const endpoints = [
    {
      name: "siputzx-v1",
      url: `https://api.siputzx.my.id/api/d/tiktok?url=${encoded}`,
      check: (d) => d?.status !== false,
    },
    {
      name: "siputzx-v2",
      url: `https://api.siputzx.my.id/api/d/tiktok/v2?url=${encoded}`,
      check: (d) => d?.status !== false,
    },
    {
      name: "tikwm",
      url: `https://www.tikwm.com/api/?url=${encoded}&hd=1`,
      check: (d) => d?.code === 0,
    },
  ];

  const attempts = endpoints.map(async (endpoint) => {
    const data = await safeFetchJson(endpoint.url, 6000);

    if (!data) {
      console.error(`TIKTOK [${endpoint.name}] no/invalid JSON response`);
      throw new Error(`${endpoint.name}: no response`);
    }

    const parsed = endpoint.check(data) ? parseTikTokData(data) : null;

    if (parsed && parsed.downloads?.length) {
      console.log(`TIKTOK [${endpoint.name}] SUCCESS`);
      return parsed;
    }

    console.error(
      `TIKTOK [${endpoint.name}] rejected:`,
      JSON.stringify(data).slice(0, 300)
    );

    throw new Error(`${endpoint.name}: invalid result`);
  });

  try {
    return await Promise.any(attempts);
  } catch {
    return null;
  }
};

// ==========================================
// HANDLER
// ==========================================

export default async function handler(
  req,
  res
) {
  // ========================================
  // CORS
  // ========================================

  res.setHeader(
    "Content-Type",
    "application/json"
  );

  res.setHeader(
    "Access-Control-Allow-Origin",
    "*"
  );

  res.setHeader(
    "Access-Control-Allow-Methods",
    "GET, POST, OPTIONS"
  );

  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type"
  );

  // ========================================
  // OPTIONS
  // ========================================

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  // ========================================
  // METHOD
  // ========================================

  if (
    req.method !== "GET" &&
    req.method !== "POST"
  ) {
    return res.status(405).json({
      success: false,
      creator: CREATOR,
      message:
        "Metode tidak diizinkan.",
    });
  }

  // ========================================
  // GET / POST URL
  // ========================================

  const rawUrl =
    req.method === "POST"
      ? req.body?.url ||
        req.body?.link
      : req.query?.url ||
        req.query?.link;

  const cleanUrl =
    extractUrl(rawUrl);


  if (!cleanUrl) {
    return res.status(400).json({
      success: false,
      creator: CREATOR,
      message:
        "URL tidak boleh kosong.",
    });
  }

  // ========================================
  // DETECT PLATFORM
  // ========================================

  const platform =
    detectPlatform(cleanUrl);

  if (!platform) {
    return res.status(400).json({
      success: false,
      creator: CREATOR,
      message:
        "Platform tidak didukung.",
    });
  }

  // opsional: ?platform=tiktok memastikan link memang dari platform itu
  const wanted = String(req.query?.platform || "").toLowerCase();

  if (KNOWN_PLATFORMS.includes(wanted) && wanted !== platform) {
    return res.status(400).json({
      success: false,
      creator: CREATOR,
      platform: wanted,
      message: `URL bukan link ${wanted}.`,
    });
  }


  try {
    let title = "";
    let thumbnail = "";
    let author = "";
    let duration = "";
    let stats = "";

    const downloads = [];

    const encodedUrl =
      encodeURIComponent(cleanUrl);

    // ========================================
    // YOUTUBE
    // ========================================

    if (
      platform === "youtube"
    ) {
      const yt = await youtubeDownload(cleanUrl);

      if (!yt) {
        return res.status(404).json({
          success: false,
          creator: CREATOR,
          platform: "youtube",
          message:
            "Video YouTube tidak ditemukan atau server downloader sedang bermasalah. Pastikan link adalah video (bukan playlist/channel) dan coba lagi.",
        });
      }

      title = yt.title;
      author = yt.author;
      thumbnail = yt.thumbnail;
      duration = yt.duration;

      yt.downloads.forEach((item) => downloads.push(item));
    }
    // ========================================
    // SPOTIFY
    // ========================================

    else if (
      platform === "spotify"
    ) {
      const spData =
        await safeFetchJson(
          `https://api.azbry.com/api/download/spotify?url=${encodedUrl}`
        );

      if (
        spData &&
        (
          spData.downloadLink ||
          spData.rawLink
        )
      ) {
        title =
          spData.title ||
          "Spotify Track";

        author =
          spData.author ||
          "";

        thumbnail =
          spData.cover ||
          "";

        downloads.push({
          url:
            spData.downloadLink ||
            spData.rawLink,

          text:
            "Download Audio (MP3)",

          type:
            "spotify",
        });
      }
    }

    // ========================================
    // TIKTOK
    // ========================================

    else if (
      platform === "tiktok"
    ) {
      const ttResult =
        await getTikTokData(
          cleanUrl
        );

      if (
        !ttResult ||
        !ttResult.downloads ||
        ttResult.downloads.length === 0
      ) {
        return res.status(404).json({
          success: false,
          creator: CREATOR,
          platform: "tiktok",
          message:
            "Video TikTok tidak ditemukan atau server downloader tidak dapat mengambil data video yang benar.",
        });
      }

      title =
        ttResult.title ||
        "TikTok Video";

      thumbnail =
        ttResult.thumbnail ||
        "";

      author =
        ttResult.author ||
        "";

      duration =
        ttResult.duration ||
        "";

      stats =
        ttResult.stats ||
        "";

      ttResult.downloads.forEach(
        (item) => {
          downloads.push(item);
        }
      );
    }

    // ========================================
    // CAPCUT
    // ========================================

    else if (
      platform === "capcut"
    ) {
      const cc = await capcutDownload(cleanUrl);

      if (!cc) {
        return res.status(404).json({
          success: false,
          creator: CREATOR,
          platform: "capcut",
          message:
            "Video CapCut tidak ditemukan atau server downloader sedang bermasalah. Pastikan link template CapCut valid dan coba lagi.",
        });
      }

      title = cc.title;
      author = cc.author;
      thumbnail = cc.thumbnail;
      duration = cc.duration;

      cc.downloads.forEach((item) => downloads.push(item));
    }

    // ========================================
    // FACEBOOK
    // ========================================

    else if (
      platform === "facebook"
    ) {
      const fbData =
        await safeFetchJson(
          `https://api.siputzx.my.id/api/d/facebook?url=${encodedUrl}`
        );

      const root =
        fbData?.data ||
        fbData ||
        {};

      thumbnail =
        root?.thumbnail ||
        root?.thumb ||
        root?.cover ||
        "";

      title =
        root?.title ||
        "Facebook Video";

      duration =
        root?.duration ||
        "";

      if (
        Array.isArray(
          root?.downloads
        )
      ) {
        root.downloads
          .filter(
            (item) =>
              item?.url
          )
          .forEach(
            (item) => {
              downloads.push({
                url:
                  item.url,

                text:
                  `Download Video - ${item.quality || "Video"}`,

                type:
                  "facebook",
              });
            }
          );
      } else {
        if (root?.hd) {
          downloads.push({
            url:
              root.hd,

            text:
              "Video HD (MP4)",

            type:
              "facebook",
          });
        }

        if (root?.sd) {
          downloads.push({
            url:
              root.sd,

            text:
              "Video SD (MP4)",

            type:
              "facebook",
          });
        }
      }
    }

    // ========================================
    // INSTAGRAM
    // ========================================

    else if (
      platform === "instagram"
    ) {
      const ig = await instagramDownload(cleanUrl);

      if (!ig) {
        return res.status(404).json({
          success: false,
          creator: CREATOR,
          platform: "instagram",
          message:
            "Media Instagram tidak ditemukan. Pastikan akun tidak private dan link adalah post/reel/story yang valid.",
        });
      }

      title = ig.title;
      author = ig.author;
      thumbnail = ig.thumbnail;
      duration = ig.duration;

      ig.downloads.forEach((item) => downloads.push(item));
    }

    // ========================================
    // REMOVE DUPLICATE
    // ========================================

    const uniqueDownloads =
      downloads.filter(
        (
          item,
          index,
          array
        ) =>
          item?.url &&
          array.findIndex(
            (x) =>
              x?.url ===
              item.url
          ) === index
      );

    // ========================================
    // NO DOWNLOAD
    // ========================================

    if (
      uniqueDownloads.length ===
      0
    ) {
      return res.status(404).json({
        success: false,
        creator: CREATOR,
        platform,
        message:
          "Server penyedia gagal memproses media ini atau link tidak valid.",
      });
    }

    // ========================================
    // SUCCESS
    // ========================================

    return res.status(200).json({
      success: true,
      creator: CREATOR,
      platform,
      title,
      thumbnail,
      author,
      duration,
      stats,
      downloads:
        uniqueDownloads,
    });

  } catch (err) {
    console.error(
      "SIDOWNLOAD API ERROR:",
      err
    );

    return res.status(500).json({
      success: false,
      creator: CREATOR,
      platform,
      message:
        "Terjadi gangguan saat memproses request di server.",
    });
  }
}
