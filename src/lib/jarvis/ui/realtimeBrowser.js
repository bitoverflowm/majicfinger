/**
 * Browser WebRTC transcription/voice connection.
 * Uses only a server-issued ephemeral secret. Tool work is delegated to the planner.
 */
export async function connectRealtimeBrowser({
  session,
  stream,
  onPartial,
  onFinal,
}) {
  if (!session?.clientSecret) {
    throw new Error("Missing ephemeral voice secret");
  }
  const pc = new RTCPeerConnection();
  const audio = document.createElement("audio");
  audio.autoplay = true;
  audio.setAttribute("playsinline", "true");
  pc.ontrack = (event) => {
    audio.srcObject = event.streams[0];
  };
  for (const track of stream.getAudioTracks()) {
    pc.addTrack(track, stream);
  }
  const channel = pc.createDataChannel("oai-events");
  let partial = "";
  channel.addEventListener("message", (event) => {
    let payload;
    try {
      payload = JSON.parse(event.data);
    } catch {
      return;
    }
    const type = payload?.type || "";
    if (
      type === "conversation.item.input_audio_transcription.delta" ||
      type === "response.output_audio_transcript.delta"
    ) {
      partial += payload.delta || "";
      onPartial?.(partial);
    }
    if (type === "conversation.item.input_audio_transcription.completed") {
      const text = String(payload.transcript || partial || "").trim();
      partial = "";
      if (text) {
        onFinal?.({
          text,
          segmentId: payload.item_id || payload.event_id || null,
          isFinal: true,
        });
      }
    }
  });

  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  const sdpResponse = await fetch("https://api.openai.com/v1/realtime/calls", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.clientSecret}`,
      "Content-Type": "application/sdp",
    },
    body: offer.sdp,
  });
  if (!sdpResponse.ok) {
    pc.close();
    throw new Error("Realtime WebRTC negotiation failed");
  }
  const answer = await sdpResponse.text();
  await pc.setRemoteDescription({ type: "answer", sdp: answer });

  return {
    pc,
    audio,
    async stop() {
      try {
        channel.close();
      } catch {
        /* ignore */
      }
      pc.close();
      audio.srcObject = null;
    },
    async speakPlannerText(text) {
      if (channel.readyState !== "open") return;
      channel.send(
        JSON.stringify({
          type: "response.create",
          response: {
            instructions: `Speak this planner reply verbatim and do not add facts: ${String(text || "").slice(0, 800)}`,
          },
        }),
      );
    },
  };
}
