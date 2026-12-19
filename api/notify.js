const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const CHAT_ID = process.env.TELEGRAM_CHAT_ID;

// Telegram parse_mode HTML: karakter <, > dan & harus di-escape,
// kalau tidak pesan ditolak (400 "can't parse entities").
const esc = (value, max = 500) =>
  String(value ?? "-")
    .slice(0, max)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

const parseBody = (body) => {
  if (!body) return {};
  if (typeof body === "string") {
    try {
      return JSON.parse(body);
    } catch {
      return {};
    }
  }
  return body;
};

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ success: false, message: "Method not allowed" });
  }

  const { type, details: rawDetails } = parseBody(req.body);
  const details = rawDetails && typeof rawDetails === "object" ? rawDetails : {};
  const userAgent = esc(req.headers["user-agent"] || "-", 300);
  const referer = esc(req.headers["referer"] || "-");
  const origin = esc(req.headers["origin"] || req.headers["referer"] || "-");

  const timeString = new Date().toLocaleString("id-ID", { timeZone: "Asia/Jakarta" });
  let message = "";

  if (type === "visit") {
    message = `🌐 <b>SIDOWNLOAD</b>\n\n👤 <b>WEBSITE DIBUKA</b>\n\n🔗 <b>URL:</b>\n${origin}\n\n↩️ <b>Referrer:</b>\n${referer}\n\n📱 <b>User Agent:</b>\n<code>${userAgent}</code>\n\n🕐 <b>Waktu:</b>\n${timeString}\n\n━━━━━━━━━━━━━━\nSIDOWNLOAD`;
  } else if (type === "process") {
    message = `🔎 <b>SIDOWNLOAD</b>\n\n📥 <b>LINK DIPROSES</b>\n\n🌐 <b>Platform:</b>\n${esc(details?.platform)}\n\n🔗 <b>Link:</b>\n<code>${esc(details?.url)}</code>\n\n📱 <b>User Agent:</b>\n<code>${userAgent}</code>\n\n🕐 <b>Waktu:</b>\n${timeString}\n\n━━━━━━━━━━━━━━\nSIDOWNLOAD`;
  } else if (type === "downloaded") {
    
    let downloadLinksText = "-";
    if (Array.isArray(details?.downloads) && details.downloads.length > 0) {
      downloadLinksText = details.downloads
        .slice(0, 5)
        .map((dl, idx) => `${idx + 1}. <b>${esc(dl.text || dl.type || "Link", 100)}</b>: <code>${esc(dl.url, 400)}</code>`)
        .join("\n");
    } else if (details?.url) {
      downloadLinksText = `<code>${esc(details.url)}</code>`;
    }

    message = `✅ <b>SIDOWNLOAD</b>\n\n🎉 <b>MEDIA BERHASIL DIUNDUH</b>\n\n🏷️ <b>Judul:</b>\n${esc(details?.title, 300)}\n\n🌐 <b>Platform:</b>\n${esc(details?.platform)}\n\n📥 <b>Format Dipilih:</b>\n${esc(details?.label, 200)}\n\n🔗 <b>Daftar Link Unduhan:</b>\n${downloadLinksText}\n\n🕐 <b>Waktu:</b>\n${timeString}\n\n━━━━━━━━━━━━━━\nSIDOWNLOAD`;
  }

  if (!message || !BOT_TOKEN || !CHAT_ID) {
    return res.status(200).json({ success: true, warning: "Bot credentials not set" });
  }

  try {
    const telegramUrl = `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`;
    const response = await fetch(telegramUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: CHAT_ID,
        text: message,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
    });

    const data = await response.json();

    if (!data?.ok) {
      console.error("TELEGRAM ERROR:", data);
    }

    return res.status(200).json({ success: Boolean(data?.ok) });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
}
