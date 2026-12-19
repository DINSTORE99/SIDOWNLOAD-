import { getUrl, setCors } from "../lib/downloader.js";
import { instagramDownload } from "../lib/media.js";

export const config = {
  maxDuration: 15,
};

const INSTAGRAM_URL =
  /https?:\/\/(?:[\w-]+\.)?(?:instagram\.com|instagr\.am)\/[^\s<>"']+/i;

const extractInstagramUrl = (text) => {
  const match = String(text || "").match(INSTAGRAM_URL);

  return match ? match[0].replace(/[.,!?;:)\]}]+$/g, "").trim() : "";
};

const fail = (res, status, message) =>
  res.status(status).json({
    success: false,
    creator: "DINSTORE",
    platform: "instagram",
    message,
  });

export default async function handler(req, res) {
  if (setCors(res, req)) return;

  if (req.method !== "GET" && req.method !== "POST") {
    return fail(res, 405, "Method not allowed");
  }

  const url = extractInstagramUrl(getUrl(req));

  if (!url) {
    return fail(res, 400, "URL Instagram wajib diisi");
  }

  try {
    const data = await instagramDownload(url);

    if (!data) {
      return fail(res, 404, "Media Instagram tidak ditemukan.");
    }

    return res.status(200).json({
      success: true,
      creator: "DINSTORE",
      platform: "instagram",
      ...data,
    });
  } catch (error) {
    console.error("Instagram API Error:", error);

    return fail(res, 500, "Gagal memproses Instagram");
  }
}
