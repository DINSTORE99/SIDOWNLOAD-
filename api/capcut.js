import { getUrl, setCors } from "../lib/downloader.js";
import { capcutDownload } from "../lib/media.js";

export const config = {
  maxDuration: 15,
};

const CAPCUT_URL =
  /https?:\/\/(?:[\w-]+\.)?(?:capcut\.com|capcut\.net|capcut\.cn)\/[^\s<>"']+/i;

const extractCapCutUrl = (text) => {
  const match = String(text || "").match(CAPCUT_URL);

  return match ? match[0].replace(/[.,!?;:)\]}]+$/g, "").trim() : "";
};

const fail = (res, status, message) =>
  res.status(status).json({
    success: false,
    creator: "DINSTORE",
    platform: "capcut",
    message,
  });

export default async function handler(req, res) {
  if (setCors(res, req)) return;

  res.setHeader("Content-Type", "application/json");

  if (req.method !== "GET" && req.method !== "POST") {
    return fail(res, 405, "Metode tidak diizinkan.");
  }

  const url = extractCapCutUrl(getUrl(req));

  if (!url) {
    return fail(res, 400, "URL CapCut tidak ditemukan.");
  }

  try {
    const data = await capcutDownload(url);

    if (!data) {
      return fail(res, 404, "Gagal mendapatkan video CapCut.");
    }

    return res.status(200).json({
      success: true,
      creator: "DINSTORE",
      platform: "capcut",
      message: "Berhasil mendapatkan video CapCut.",
      title: data.title,
      author: data.author,
      thumbnail: data.thumbnail,
      duration: data.duration,
      downloads: data.downloads,
      // kompatibel dengan format lama
      data: { download: data.downloads[0].url },
    });
  } catch (error) {
    console.error("CAPCUT API Error:", error);

    return fail(res, 500, "Terjadi kesalahan saat memproses CapCut.");
  }
}
