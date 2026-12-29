(function (global) {
  const INLINE_SAFE_BYTES = 12 * 1024 * 1024;
  const CHUNK_SECONDS = 8 * 60;
  const OVERLAP_SECONDS = 6;
  const LONG_SECONDS = 20 * 60;

  function normalizeMime(file) {
    const type = (file.type || "").toLowerCase();
    if (type === "audio/mp3" || type === "audio/mpeg") return "audio/mp3";
    if (type === "audio/wav" || type === "audio/wave" || type === "audio/x-wav") return "audio/wav";
    if (type === "audio/mp4" || type === "audio/m4a" || type === "audio/x-m4a") return "audio/m4a";
    if (type === "audio/aac") return "audio/aac";
    if (type === "audio/ogg") return "audio/ogg";
    if (type === "audio/flac") return "audio/flac";
    if (type === "audio/webm") return "audio/webm";
    const name = (file.name || "").toLowerCase();
    if (name.endsWith(".mp3")) return "audio/mp3";
    if (name.endsWith(".wav")) return "audio/wav";
    if (name.endsWith(".m4a")) return "audio/m4a";
    if (name.endsWith(".aac")) return "audio/aac";
    if (name.endsWith(".ogg")) return "audio/ogg";
    if (name.endsWith(".flac")) return "audio/flac";
    if (name.endsWith(".webm")) return "audio/webm";
    return type || "audio/mp3";
  }

  function readDuration(file) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const audio = new Audio();
      const done = (value) => {
        URL.revokeObjectURL(url);
        resolve(value);
      };
      audio.preload = "metadata";
      audio.onloadedmetadata = () => done(Number.isFinite(audio.duration) ? audio.duration : null);
      audio.onerror = () => done(null);
      audio.src = url;
    });
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1]);
      reader.onerror = () => reject(new Error("קריאת קובץ השמע נכשלה."));
      reader.readAsDataURL(blob);
    });
  }

  function encodeWav(audioBuffer) {
    const channel = audioBuffer.numberOfChannels > 1
      ? mixToMono(audioBuffer)
      : audioBuffer.getChannelData(0);
    const sampleRate = audioBuffer.sampleRate;
    const bytes = channel.length * 2;
    const buffer = new ArrayBuffer(44 + bytes);
    const view = new DataView(buffer);
    writeString(view, 0, "RIFF");
    view.setUint32(4, 36 + bytes, true);
    writeString(view, 8, "WAVE");
    writeString(view, 12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeString(view, 36, "data");
    view.setUint32(40, bytes, true);
    let offset = 44;
    for (let i = 0; i < channel.length; i++, offset += 2) {
      const sample = Math.max(-1, Math.min(1, channel[i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
    }
    return new Blob([buffer], { type: "audio/wav" });
  }

  function mixToMono(audioBuffer) {
    const length = audioBuffer.length;
    const mixed = new Float32Array(length);
    for (let c = 0; c < audioBuffer.numberOfChannels; c++) {
      const data = audioBuffer.getChannelData(c);
      for (let i = 0; i < length; i++) mixed[i] += data[i] / audioBuffer.numberOfChannels;
    }
    return mixed;
  }

  function writeString(view, offset, text) {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  }

  async function decodeFile(file) {
    const context = new (window.AudioContext || window.webkitAudioContext)();
    try {
      const buffer = await file.arrayBuffer();
      return await context.decodeAudioData(buffer.slice(0));
    } finally {
      await context.close();
    }
  }

  function sliceBuffer(audioBuffer, startSec, endSec) {
    const start = Math.max(0, Math.floor(startSec * audioBuffer.sampleRate));
    const end = Math.min(audioBuffer.length, Math.floor(endSec * audioBuffer.sampleRate));
    const length = Math.max(1, end - start);
    const context = new (window.AudioContext || window.webkitAudioContext)();
    const sliced = context.createBuffer(1, length, audioBuffer.sampleRate);
    const mono = audioBuffer.numberOfChannels > 1 ? mixToMono(audioBuffer) : audioBuffer.getChannelData(0);
    sliced.copyToChannel(mono.subarray(start, end), 0);
    context.close();
    return sliced;
  }

  async function buildChunks(file) {
    const decoded = await decodeFile(file);
    const duration = decoded.duration;
    const chunks = [];
    let start = 0;
    let index = 0;
    while (start < duration - 0.05) {
      const end = Math.min(duration, start + CHUNK_SECONDS);
      const blob = encodeWav(sliceBuffer(decoded, start, end));
      chunks.push({
        index,
        start,
        end,
        blob,
        mimeType: "audio/wav",
        label: `קטע ${index + 1}`,
      });
      if (end >= duration) break;
      start = Math.max(0, end - OVERLAP_SECONDS);
      index += 1;
    }
    return { duration, chunks };
  }

  function shouldChunk(file, duration) {
    if (duration && duration > LONG_SECONDS) return true;
    if (file.size > INLINE_SAFE_BYTES) return true;
    return false;
  }

  global.TorahAudio = {
    INLINE_SAFE_BYTES,
    CHUNK_SECONDS,
    normalizeMime,
    readDuration,
    blobToBase64,
    buildChunks,
    shouldChunk,
  };
})(window);
