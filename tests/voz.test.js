// Whisper con voz real (sintetizada con las voces de Windows) en la tarjeta gráfica y en el procesador.
// Lenta: descarga el modelo la primera vez (se guarda en tests/out/perfiles/voz, que no se borra).
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

function makeWav(file, culture, text) {
  if (fs.existsSync(file)) return true;
  const ps = `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer;
    $v = $s.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Culture.Name -like '${culture}*' } | Select-Object -First 1;
    if (-not $v) { exit 3 }; $s.SelectVoice($v.VoiceInfo.Name);
    $f = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono);
    $s.SetOutputToWaveFile('${file.replace(/'/g, "''")}', $f); $s.Speak('${text}'); $s.Dispose()`;
  try { execFileSync('powershell.exe', ['-NoProfile', '-Command', ps], { stdio: 'ignore' }); return fs.existsSync(file); } catch { return false; }
}

module.exports = {
  title: 'transcripción con Whisper (tarjeta gráfica y procesador)',
  slow: true,
  keepProfile: 'voz',
  edgeArgs: ['--enable-unsafe-webgpu'],
  async run(t) {
    const cases = [
      { lang: 'es', culture: 'es', text: 'Mañana tengo que revisar el boceto del puente y añadir las medidas de la estructura.' },
      { lang: 'en', culture: 'en', text: 'Tomorrow I need to check the bridge sketch and add the measurements.' },
    ];
    await t.open();
    for (const c of cases) {
      const wav = path.join(t.OUT, `voz-${c.lang}.wav`);
      if (!makeWav(wav, c.culture, c.text)) { console.log(`  (sin voz de Windows para «${c.lang}»: se omite)`); continue; }
      const buf = fs.readFileSync(wav);
      // limpia, con ruido de fondo y en voz baja con ruido (como un micrófono real): la voz limpia
      // sola no basta, la versión fp16 del modelo la transcribía bien y fallaba con las otras
      let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
      const clip = (level, gain) => { const out = []; for (let i = 44; i + 1 < buf.length; i += 2) out.push(+((buf.readInt16LE(i) * gain + rnd() * level + Math.sin(i / 9) * level * 0.2) / 32768).toFixed(5)); return out; };
      const clips = { limpia: clip(0, 1), 'con ruido': clip(3500, 0.8), 'baja y con ruido': clip(2500, 0.25) };
      const hits = {}; // dispositivo → audio → % de palabras
      for (const device of ['webgpu', 'wasm']) {
        hits[device] = {};
        const r = await t.ev(`
          const w = new Worker('js/stt-worker.js', { type: 'module' });
          await new Promise((res) => { w.onmessage = (e) => { if (e.data.type === 'ready' || e.data.type === 'error') res(); }; w.postMessage({ type: 'load', model: 'small', device: '${device}' }); });
          const out = {};
          for (const [k, pcm] of Object.entries(${JSON.stringify(clips)})) {
            const audio = new Float32Array(pcm);
            const res = await new Promise((r) => { w.onmessage = (e) => { if (e.data.type === 'result' || e.data.type === 'error') r(e.data); }; w.postMessage({ type: 'transcribe', id: 1, model: 'small', device: '${device}', audio, lang: '${c.lang}' }); });
            out[k] = { text: res.text, ms: res.ms, ran: res.device, err: res.message, secs: audio.length / 16000 };
          }
          w.terminate();
          return out;`);
        const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
        const words = norm(c.text).split(' ');
        for (const [k, x] of Object.entries(r)) {
          const got = new Set(norm(x.text).split(' '));
          const hit = words.filter((w) => got.has(w)).length / words.length;
          console.log(`  ${c.lang} · ${device}${x.ran && x.ran !== device ? ' (→ ' + x.ran + ')' : ''} · ${k}: ${Math.round(hit * 100)} % en ${(x.ms / 1000).toFixed(1)} s · «${String(x.text).trim()}»`);
          hits[device][k] = hit;
          if (k === 'limpia') t.check(`${c.lang} con ${device}, voz limpia: al menos el 90 % de las palabras`, hit >= 0.9, x);
        }
      }
      // con ruido no hay un mínimo fijo, pero la tarjeta gráfica no debe entender peor que el procesador
      for (const k of ['con ruido', 'baja y con ruido']) {
        t.check(`${c.lang}, ${k}: la tarjeta gráfica entiende como el procesador (${Math.round(hits.webgpu[k] * 100)} % frente a ${Math.round(hits.wasm[k] * 100)} %)`, hits.webgpu[k] >= hits.wasm[k] - 0.1, hits);
      }
    }
  },
};
