export const config = {
  maxDuration: 15,
};

// ==========================================
// CREATOR
// ==========================================

const CREATOR = "DINSTORE";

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
    return value;
  }

  return match[0]
    .replace(/[.,!?;:)\]}]+$/g, "")
    .trim();
};

// ==========================================
// DETECT PLATFORM
// ==========================================

const detectPlatform = (rawUrl) => {
  const url = extractUrl(rawUrl).toLowerCase();

  if (!url) return null;

  if (
    url.includes("instagram.com") ||
    url.includes("instagr.am")
  ) {
    return "instagram";
  }

  if (
    url.includes("facebook.com") ||
    url.includes("fb.watch")
  ) {
    return "facebook";
  }

  if (
    url.includes("tiktok.com") ||
    url.includes("vt.tiktok.com") ||
    url.includes("vm.tiktok.com")
  ) {
    return "tiktok";
  }

  if (
    url.includes("capcut.com") ||
    url.includes("capcut.net") ||
    url.includes("capcut.cn")
  ) {
    return "capcut";
  }

  if (
    url.includes("spotify.com") ||
    url.includes("open.spotify.com")
  ) {
    return "spotify";
  }

  if (
    url.includes("youtube.com") ||
    url.includes("youtu.be")
  ) {
    return "youtube";
  }

  return null;
};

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

const resolveTikTokUrl = async (url) => {
  try {
    const controller =
      new AbortController();

    const timer = setTimeout(() => {
      controller.abort();
    }, 7000);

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

    clearTimeout(timer);

    const finalUrl =
      response?.url || "";

    if (
      finalUrl &&
      finalUrl.includes("tiktok.com")
    ) {
      return finalUrl;
    }

    return url;
  } catch (error) {
    console.error(
      "TIKTOK RESOLVE ERROR:",
      error
    );

    return url;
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

  const downloads = [];

  downloads.push({
    url: videoLink,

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
      url: audioLink,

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
    root?.like_count !== undefined &&
    root?.like_count !== null
  ) {
    stat.push(
      `❤️ ${root.like_count}`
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

    thumbnail,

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

  if (
    cleanUrl
      .toLowerCase()
      .includes("vt.tiktok.com") ||
    cleanUrl
      .toLowerCase()
      .includes("vm.tiktok.com")
  ) {
    tiktokUrl =
      await resolveTikTokUrl(
        cleanUrl
      );
  }

  console.log(
    "TIKTOK INPUT:",
    cleanUrl
  );

  console.log(
    "TIKTOK RESOLVED:",
    tiktokUrl
  );

  // ======================================
  // API 1
  // MUSICALDOWN
  // ======================================

  try {
    const data =
      await safeFetchJson(
        `https://api.siputzx.my.id/api/d/tiktok?url=${encodeURIComponent(
          tiktokUrl
        )}`,
        7000
      );

    const parsed =
      parseTikTokData(data);

    if (
      parsed &&
      parsed.downloads?.length
    ) {
      console.log(
        "TIKTOK API 1 SUCCESS"
      );

      return parsed;
    }
  } catch (error) {
    console.error(
      "TIKTOK API 1 ERROR:",
      error
    );
  }

  // ======================================
  // API 2
  // TIKTOK V2
  // ======================================

  try {
    const data =
      await safeFetchJson(
        `https://api.siputzx.my.id/api/d/tiktok/v2?url=${encodeURIComponent(
          tiktokUrl
        )}`,
        7000
      );

    const parsed =
      parseTikTokData(data);

    if (
      parsed &&
      parsed.downloads?.length
    ) {
      console.log(
        "TIKTOK API 2 SUCCESS"
      );

      return parsed;
    }
  } catch (error) {
    console.error(
      "TIKTOK API 2 ERROR:",
      error
    );
  }

  // ======================================
  // SEMUA API GAGAL
  // ======================================

  return null;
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
      const [
        mp4Data,
        mp3Data,
      ] = await Promise.all([
        safeFetchJson(
          `https://api.azbry.com/api/download/ytmp4?url=${encodedUrl}`
        ),

        safeFetchJson(
          `https://api.azbry.com/api/download/ytmp3?url=${encodedUrl}`
        ),
      ]);

      const validResult =
        mp4Data?.result ||
        mp3Data?.result;

      if (validResult) {
        title =
          validResult.title ||
          "YouTube Media";

        author =
          validResult.channel ||
          validResult.author ||
          "";

        thumbnail =
          validResult.thumbnail ||
          "";

        if (
          validResult.duration
        ) {
          const dur =
            Number(
              validResult.duration
            );

          if (!isNaN(dur)) {
            const m =
              Math.floor(
                dur / 60
              );

            const s =
              dur % 60;

            duration =
              `${m}:${s < 10 ? "0" : ""}${s}`;
          } else {
            duration =
              String(
                validResult.duration
              );
          }
        }

        if (
          mp4Data?.result?.download
        ) {
          downloads.push({
            url:
              mp4Data.result.download,

            text:
              `Download Video (${mp4Data.result.quality || "MP4"})`,

            type:
              "youtube",
          });
        }

        if (
          mp3Data?.result?.download
        ) {
          downloads.push({
            url:
              mp3Data.result.download,

            text:
              "Download Audio (MP3)",

            type:
              "audio",
          });
        }
      }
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
      const ccData =
        await safeFetchJson(
          `https://api.siputzx.my.id/api/d/capcut?url=${encodedUrl}`
        );

      if (!ccData) {
        return res.status(502).json({
          success: false,
          creator: CREATOR,
          platform: "capcut",
          message:
            "Server CapCut tidak memberikan response.",
        });
      }

      if (
        ccData?.status !== true
      ) {
        return res.status(404).json({
          success: false,
          creator: CREATOR,
          platform: "capcut",
          message:
            "API CapCut gagal memproses link tersebut.",
        });
      }

      const capcutData =
        ccData?.data || {};

      const capcutLink =
        capcutData?.originalVideoUrl ||
        capcutData?.videoUrl ||
        capcutData?.downloadUrl ||
        capcutData?.download ||
        "";

      if (!capcutLink) {
        return res.status(404).json({
          success: false,
          creator: CREATOR,
          platform: "capcut",
          message:
            "Video CapCut tidak ditemukan.",
        });
      }

      title =
        capcutData?.title ||
        "CapCut Video";

      author =
        capcutData?.author ||
        "CapCut";

      thumbnail =
        capcutData?.thumbnail ||
        capcutData?.cover ||
        "";

      duration =
        capcutData?.duration ||
        "";

      downloads.push({
        url:
          capcutLink,

        text:
          "Download Video (MP4)",

        type:
          "capcut",
      });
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
      const igData =
        await safeFetchJson(
          `https://api.siputzx.my.id/api/d/sssinstagram?url=${encodedUrl}`
        );

      const root =
        igData?.data ||
        {};

      title =
        root?.title ||
        root?.caption ||
        "Instagram Media";

      author =
        root?.username ||
        root?.author ||
        "";

      thumbnail =
        root?.thumbnail ||
        root?.thumb ||
        root?.cover ||
        root?.image ||
        "";

      if (
        Array.isArray(
          root?.media
        )
      ) {
        for (
          const media
          of root.media
        ) {
          if (!media) {
            continue;
          }

          const mediaUrl =
            typeof media ===
            "string"
              ? media
              : media?.url;

          if (!mediaUrl) {
            continue;
          }

          const mediaType =
            String(
              media?.type ||
              ""
            ).toLowerCase();

          const label =
            media?.label ||
            (
              media?.quality
                ? `${media.quality}p`
                : ""
            );

          if (
            mediaType === "mp4" ||
            mediaType === "video" ||
            mediaUrl
              .toLowerCase()
              .includes(".mp4")
          ) {
            downloads.push({
              url:
                mediaUrl,

              text:
                label
                  ? `Download Video (${label})`
                  : "Download Video",

              type:
                "instagram",
            });

            continue;
          }

          if (
            mediaType === "mp3" ||
            mediaType === "m4a" ||
            mediaType === "aac" ||
            mediaType === "audio"
          ) {
            downloads.push({
              url:
                mediaUrl,

              text:
                label
                  ? `Download Audio (${label})`
                  : "Download Audio",

              type:
                "audio",
            });

            continue;
          }

          downloads.push({
            url:
              mediaUrl,

            text:
              label
                ? `Download Media (${label})`
                : "Download Media",

            type:
              "instagram",
          });
        }
      }

      if (
        downloads.length === 0
      ) {
        const possibleUrls = [
          root?.download_url,
          root?.download,
          root?.video_url,
          root?.video,
          root?.url,
          root?.media_url,
        ];

        for (
          const mediaUrl
          of possibleUrls
        ) {
          if (!mediaUrl) {
            continue;
          }

          downloads.push({
            url:
              mediaUrl,

            text:
              "Download Media",

            type:
              "instagram",
          });
        }
      }

      if (
        downloads.length === 0 &&
        Array.isArray(igData)
      ) {
        igData.forEach(
          (
            item,
            index
          ) => {
            const mediaUrl =
              typeof item ===
              "string"
                ? item
                : item?.url;

            if (!mediaUrl) {
              return;
            }

            downloads.push({
              url:
                mediaUrl,

              text:
                `Download Media #${index + 1}`,

              type:
                "instagram",
            });
          }
        );
      }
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
