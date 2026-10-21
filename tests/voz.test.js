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
      const pcm = []; for (let i = 44; i + 1 < buf.length; i += 2) pcm.push(+(buf.readInt16LE(i) / 32768).toFixed(5));
      for (const device of ['webgpu', 'wasm']) {
        const r = await t.ev(`
          const w = new Worker('js/stt-worker.js', { type: 'module' });
          await new Promise((res) => { w.onmessage = (e) => { if (e.data.type === 'ready' || e.data.type === 'error') res(); }; w.postMessage({ type: 'load', model: 'small', device: '${device}' }); });
          const audio = new Float32Array(${JSON.stringify(pcm)});
          const res = await new Promise((r) => { w.onmessage = (e) => { if (e.data.type === 'result' || e.data.type === 'error') r(e.data); }; w.postMessage({ type: 'transcribe', id: 1, model: 'small', device: '${device}', audio, lang: '${c.lang}' }); });
          w.terminate();
          return { text: res.text, ms: res.ms, ran: res.device, err: res.message, secs: audio.length / 16000 };`);
        const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
        const words = norm(c.text).split(' '), got = new Set(norm(r.text).split(' '));
        const hit = words.filter((x) => got.has(x)).length / words.length;
        console.log(`  ${c.lang} · ${device}${r.ran && r.ran !== device ? ' (→ ' + r.ran + ')' : ''}: ${(r.ms / 1000).toFixed(1)} s para ${r.secs.toFixed(1)} s · «${String(r.text).trim()}»`);
        t.check(`${c.lang} con ${device}: al menos el 90 % de las palabras`, hit >= 0.9, r);
      }
    }
  },
};
