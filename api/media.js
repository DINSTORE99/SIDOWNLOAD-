// ==========================================================
// Helper CapCut & Instagram (dipakai api/download.js,
// api/capcut.js dan api/instagram.js)
//
// Prinsip: API pihak ketiga sering berubah bentuk response,
// jadi parser di sini sengaja toleran (cari field berdasarkan
// nama + scan rekursif), memakai beberapa sumber sekaligus
// (paralel, ambil yang valid duluan) dan hanya meng-fetch
// host yang memang milik platform (anti-SSRF).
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

export const fetchJson = async (url, options = {}) => {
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
export const findByKeys = (root, keys) => {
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

// Cadangan: langsung ke ssscap.net (sumber yang sama dengan banyak bot)
const capcutViaSssCap = async (url) => {
  const idMatch =
    url.match(/template-detail\/(?:[^/]+\/)?(\d{8,})/i) ||
    url.match(/(\d{8,})/);

  if (!idMatch) throw new Error("ssscap: template id not found");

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
    `https://ssscap.net/api/download/${idMatch[1]}`,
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

export const capcutDownload = async (rawUrl) => {
  // link pendek capcut.com/t/XXXX -> link template penuh
  const url = await resolveRedirect(rawUrl, CAPCUT_HOSTS);

  console.log("CAPCUT INPUT:", rawUrl);
  console.log("CAPCUT RESOLVED:", url);

  const attempts = [capcutViaSiputzx(url), capcutViaSssCap(url)];

  // kalau hasil resolve berbeda, coba juga link aslinya di siputzx
  if (url !== rawUrl) attempts.push(capcutViaSiputzx(rawUrl));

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

export const instagramDownload = async (rawUrl) => {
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
