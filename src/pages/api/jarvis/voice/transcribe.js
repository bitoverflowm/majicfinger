import { isJarvisUiEnabled } from "@/lib/jarvis/ui/flag";
import { resolveUiActor } from "@/lib/jarvis/ui/serverSession";
import { transcribeAudioBuffer } from "@/lib/jarvis/ui/voiceServer";

export const config = {
  api: {
    bodyParser: false,
  },
};

function readBody(req, limit = 4_000_000) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("Audio payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!isJarvisUiEnabled()) {
    return res.status(404).json({ error: "Jarvis UI is disabled" });
  }
  const auth = await resolveUiActor(req);
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });

  try {
    const buffer = await readBody(req);
    const result = await transcribeAudioBuffer({
      buffer,
      mimeType: req.headers["content-type"] || "audio/webm",
    });
    if (!result.ok) {
      return res.status(503).json({ ...result, textFallback: true });
    }
    return res.status(200).json(result);
  } catch (error) {
    return res.status(400).json({ error: error.message || "Invalid audio" });
  }
}
