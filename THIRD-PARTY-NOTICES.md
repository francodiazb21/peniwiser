# Componentes de terceros

Peniwiser incluye o descarga los siguientes componentes. Cada uno conserva su licencia.

## Transformers.js 3.8.1
- Archivo: `js/vendor/transformers.min.js`
- Autor: Hugging Face — https://github.com/huggingface/transformers.js
- Licencia: Apache License 2.0 (texto completo en `js/vendor/LICENSE-transformers.txt`)

## ONNX Runtime Web
- Archivos: `js/vendor/ort-wasm-simd-threaded.jsep.mjs`, `js/vendor/ort-wasm-simd-threaded.jsep.wasm`
- Autor: Microsoft — https://github.com/microsoft/onnxruntime
- Licencia: MIT

  Copyright (c) Microsoft Corporation.

  Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
  associated documentation files (the "Software"), to deal in the Software without restriction,
  including without limitation the rights to use, copy, modify, merge, publish, distribute,
  sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
  furnished to do so, subject to the following conditions:

  The above copyright notice and this permission notice shall be included in all copies or
  substantial portions of the Software.

  THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT
  NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
  NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES
  OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
  CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## Modelos de voz Whisper (base y small)
- No van incluidos: se descargan de https://huggingface.co/onnx-community la primera vez que se transcribe.
- Autor original: OpenAI — https://github.com/openai/whisper (conversión a ONNX: onnx-community)
- Licencia: MIT (Copyright (c) 2022 OpenAI), con el mismo texto que la de arriba.

## Iconos
- Los iconos de la interfaz siguen el estilo de Lucide (https://lucide.dev), licencia ISC.

## Node.js (solo en la versión de escritorio para Windows)
- Archivo: `runtime/node.exe` del ZIP de GitHub Releases, que ejecuta el servidor local (`serve.js`).
- Autor: OpenJS Foundation y colaboradores de Node.js — https://nodejs.org
- Licencia: MIT (texto completo, con las licencias de sus dependencias, en `runtime/LICENSE-node.txt`).
