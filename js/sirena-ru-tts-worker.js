// Adapted from tiny-voca-ru web/public/worker.js at ce5da767253437bc7dba4c1bf1d6cfc11091b865.
// Apache-2.0, upstream Evgeniy Chetvertkov and tiny-voca by Muhammed Nazeem; see docs/licenses/ru-narration/.
// Modifications: verified in-memory transport, strict CSP isolation, bounded one-shot synthesis.
"use strict";
const PYODIDE = location.origin + "/__local_verified_pyodide__/";
const ORT_WASM=location.origin+"/__local_verified_ort__/ort-wasm-simd-threaded.wasm";
const nativeImport=globalThis.importScripts.bind(globalThis);
const assets=new Map();
const expected={"pyodide/pyodide.js":14761,"pyodide/pyodide.asm.js":1229099,"pyodide/pyodide.asm.wasm":10088051,"pyodide/python_stdlib.zip":2341872,"pyodide/pyodide-lock.json":106335,"ort/ort.wasm.min.js":49026,"ort/ort-wasm-simd-threaded.mjs":24618,"ort/ort-wasm-simd-threaded.wasm":11246032,"model/model.onnx":21398935,"model/model.json":928,"model/omograph.onnx":10517401,"frontend/tiny_voca_ru/__init__.py":2087,"frontend/tiny_voca_ru/config.py":3633,"frontend/tiny_voca_ru/frontend/__init__.py":1898,"frontend/tiny_voca_ru/frontend/clean.py":2722,"frontend/tiny_voca_ru/frontend/data/accent.onnx":803402,"frontend/tiny_voca_ru/frontend/data/omograph_vocab.txt.gz":128594,"frontend/tiny_voca_ru/frontend/data/stress.txt.gz":1436313,"frontend/tiny_voca_ru/frontend/g2p.py":14961,"frontend/tiny_voca_ru/frontend/lexicon.py":5754,"frontend/tiny_voca_ru/frontend/normalize.py":36924,"frontend/tiny_voca_ru/frontend/numbers.py":13036,"frontend/tiny_voca_ru/frontend/omograph.py":7778,"frontend/tiny_voca_ru/frontend/stress.py":17562,"frontend/tiny_voca_ru/frontend/symbols.py":2765,"frontend/tiny_voca_ru/frontend/tables.py":31344,"frontend/tiny_voca_ru/frontend/tokenize.py":10159};
let stage="empty";
const blobURLs=new Set();
function blob(name,type){const url=URL.createObjectURL(new Blob([assets.get(name)],{type}));blobURLs.add(url);return url;}
function installRuntime(entries){
  if(!Array.isArray(entries)||entries.length!==Object.keys(expected).length)throw new Error("Invalid verified asset set");
  for(const [name,value] of entries){
    if(!Object.hasOwn(expected,name)||assets.has(name)||!(value instanceof ArrayBuffer)||value.byteLength!==expected[name])throw new Error("Invalid verified asset");
    assets.set(name,new Uint8Array(value));
  }
  // Runtime fetches can only obtain previously verified static bytes, not the network.
  globalThis.fetch=async(input)=>{
    const url=typeof input==="string"?input:input instanceof URL?input.href:input.url;
    if(url===ORT_WASM)return new Response(assets.get("ort/ort-wasm-simd-threaded.wasm"),{headers:{"Content-Type":"application/wasm"}});
    if(typeof url!=="string"||!url.startsWith(PYODIDE))throw new Error("Network denied in narration worker");
    const name=url.slice(PYODIDE.length);
    if(!/^(pyodide\.asm\.wasm|python_stdlib\.zip|pyodide-lock\.json)$/.test(name))throw new Error("Unapproved runtime request");
    const data=assets.get("pyodide/"+name);
    if(!data)throw new Error("Missing verified runtime asset");
    return new Response(data,{headers:{"Content-Type":name.endsWith(".wasm")?"application/wasm":name.endsWith(".json")?"application/json":"application/octet-stream"}});
  };
  globalThis.importScripts=(...urls)=>{
    for(const url of urls){
      if(url===PYODIDE+"pyodide.asm.js")nativeImport(blob("pyodide/pyodide.asm.js","text/javascript"));
      else if(blobURLs.has(url))nativeImport(url);
      else throw new Error("Unapproved script");
    }
  };
  globalThis.importScripts(blob("pyodide/pyodide.js","text/javascript"),blob("ort/ort.wasm.min.js","text/javascript"));
  ort.env.wasm.numThreads=1;
  ort.env.wasm.wasmPaths={mjs:blob("ort/ort-wasm-simd-threaded.mjs","text/javascript"),wasm:ORT_WASM};
}
let pyodide, phonemize, unknownWords, learnStress, homographQueries, accentuateSentence;
let session, accent, omograph, config;

const status = (text, progress) => postMessage({ type: "status", text, progress });
async function loadPhonemizer() {
  status("Загрузка фонетизатора");
  pyodide = await loadPyodide({ indexURL: PYODIDE });
  status("Запуск фонетизатора");
  for (const [key, value] of assets) {
    if (!key.startsWith("frontend/") || key.endsWith(".onnx")) continue;
    const path = "/phonemizer/" + key.slice("frontend/".length);
    pyodide.FS.mkdirTree(path.slice(0, path.lastIndexOf("/")));
    pyodide.FS.writeFile(path, value);
  }
  pyodide.runPython(`
import json, sys
sys.path.insert(0, "/phonemizer")
from tiny_voca_ru import frontend

provider = frontend.stress_provider()

def phonemize_json(sentence, stressed=False):
    try:
        result = frontend.phonemize(sentence, stressed=stressed)
    except frontend.NothingToPronounce:
        return "null"
    return json.dumps(
        {
            "ids": list(result.ids),
            "stress": list(result.stress),
            "text": frontend.transcribe(sentence, stressed=stressed),
        },
        ensure_ascii=False,
    )

def unknown_json(raw):
    return json.dumps(
        [[word, frontend.accent_input_ids(word)] for word in frontend.unknown_words(raw, provider)],
        ensure_ascii=False,
    )

def learn_stress(word, logits):
    provider.extra[word] = frontend.stress_from_logits(word, json.loads(logits))

def homographs_json(sentence):
    normalized = frontend.normalize(sentence)
    queries = [
        [start, end, candidates, frontend.omograph_input_ids(normalized, start, end, candidates)]
        for start, end, candidates in provider.homographs(normalized)
    ]
    return json.dumps({"text": normalized, "queries": queries}, ensure_ascii=False)

def accentuate_json(normalized, resolved_json):
    overrides = {
        (int(start), int(end)): reading
        for start, end, reading in json.loads(resolved_json)
    }
    return provider.accentuate_with(normalized, overrides)

phonemize_json("Разминка.")
`);
  phonemize = pyodide.globals.get("phonemize_json");
  unknownWords = pyodide.globals.get("unknown_json");
  learnStress = pyodide.globals.get("learn_stress");
  homographQueries = pyodide.globals.get("homographs_json");
  accentuateSentence = pyodide.globals.get("accentuate_json");
}

async function loadModel() {
  config = JSON.parse(new TextDecoder().decode(assets.get("model/model.json")));
  config.model = {max_tokens:config.max_tokens,max_frames:config.max_frames};
  const bytes = assets.get("model/model.onnx");
  status("Запуск модели");
  session = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"] });
}

// Character accent model for OOV words (onnxruntime is not available inside Pyodide).
async function loadAccent() {
  const bytes = assets.get("frontend/tiny_voca_ru/frontend/data/accent.onnx");
  accent = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"] });
}

// INT8 tiny2.1 contextual homograph resolver.
async function loadOmograph() {
  const bytes = assets.get("model/omograph.onnx");
  omograph = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"] });
}

async function stressUnknownWords(text) {
  for (const [word, ids] of JSON.parse(unknownWords(text))) {
    const integers = (values) => new ort.Tensor("int64", BigInt64Array.from(values.map(BigInt)), [1, ids.length]);
    const output = await accent.run({
      input_ids: integers(ids),
      attention_mask: integers(ids.map(() => 1)),
      token_type_ids: integers(ids.map(() => 0)),
    });
    const logits = Array.from(output.logits.data);
    learnStress(word, JSON.stringify(ids.map((_, i) => logits.slice(3 * i, 3 * i + 3))));
  }
}

async function resolveHomographs(sentence) {
  const { text, queries } = JSON.parse(homographQueries(sentence));
  if (!queries.length) return accentuateSentence(text, "[]");
  const chosen = [];
  for (const [start, end, candidates, sequences] of queries) {
    let bestIndex = 0;
    let bestScore = -Infinity;
    for (let i = 0; i < sequences.length; i++) {
      const ids = sequences[i];
      const integers = (values) => new ort.Tensor("int64", BigInt64Array.from(values.map(BigInt)), [1, ids.length]);
      const output = await omograph.run({
        input_ids: integers(ids),
        attention_mask: integers(ids.map(() => 1)),
      });
      const logits = output.logits.data;
      const score = logits[1] - logits[0];
      if (score > bestScore) { bestScore = score; bestIndex = i; }
    }
    chosen.push([start, end, candidates[bestIndex]]);
  }
  return accentuateSentence(text, JSON.stringify(chosen));
}

// Keep sentence splitting and terminal punctuation in sync with tiny_voca_ru.frontend.tokenize.
const ABBREVIATIONS = /(?<![\p{L}\p{N}_])(?:тыс|млн|млрд|руб|коп|долл|ул|пр|просп|пер|наб|пл|обл|кв|корп|стр|рис|табл|см|ср|напр|проф|акад|доц|им|св|гр|тел|др|т\.\s?е|т\.\s?д|т\.\s?п|т\.\s?к|т\.\s?н|г|д|п|т|ч|р|в|с|н)\.$/iu;

function sentences(text) {
  const parts = [];
  let current = "";
  for (const piece of text.replace(/\s+/g, " ").trim().split(/(?<=[.!?…]["')\]»“]?)\s+(?=["'(\[«„]?\+?[A-ZА-ЯЁ0-9])/u)) {
    current = current ? current + " " + piece : piece;
    const plain = current.replace(/\+/g, "");
    if (!ABBREVIATIONS.test(plain) && !/(?<![\p{L}\p{N}_])[A-ZА-ЯЁ]\.$/u.test(plain)) { parts.push(current); current = ""; }
  }
  if (current) parts.push(current);
  return parts.filter((part) => /[\p{L}\p{N}]/u.test(part));
}

function finished(text) {
  const body = text.replace(/\s+$/, "");
  if (!body) return text;
  const last = body.split(/\s+/).pop();
  const marked = /[\p{L}\p{N}]/u.test(last) ? /[.!?…,;:]["'”’)\]»]*$/.test(last) : /[.!?…]/.test(last) || /^[,;:]$/.test(last);
  return marked ? text : body + ".";
}

function fit(sentence) {
  const result = JSON.parse(phonemize(sentence, true));
  if (!result) return [];
  if (result.ids.length <= config.model.max_tokens - 12) return [result];
  const pieces = sentence.split(/(?<=[,;:—])\s+/);
  if (pieces.length > 1) return pieces.flatMap(fit);
  const words = sentence.split(" ");
  if (words.length < 2) return [];
  const half = Math.ceil(words.length / 2);
  return [...fit(words.slice(0, half).join(" ")), ...fit(words.slice(half).join(" "))];
}

async function synthesize(phones, voice, speed) {
  const count = phones.ids.length;
  const integers = (values) => new ort.Tensor("int64", BigInt64Array.from(values.map(BigInt)), [1, count]);
  const scalar = (value) => new ort.Tensor("float32", Float32Array.from([value]), [1]);
  const output = await session.run({
    tokens: integers(phones.ids),
    stress: integers(phones.stress),
    voice: new ort.Tensor("int64", BigInt64Array.from([BigInt(voice)]), [1]),
    speed: scalar(speed),
    pitch_shift: scalar(0),
    pitch_range: scalar(1),
  });
  return output.audio.data;
}

const PEAK = 0.99;
function limitPeak(samples) {
  let loudest = 0;
  for (let i = 0; i < samples.length; i++) loudest = Math.max(loudest, Math.abs(samples[i]));
  if (loudest > PEAK) for (let i = 0; i < samples.length; i++) samples[i] *= PEAK / loudest;
}

const RUSSIAN_ONLY = "tiny-voca-ru пока читает только по-русски.";

async function speak({ id, text, voice, speed }) {
  const started = performance.now();
  const list = sentences(finished(text));
  const chunks = [];
  let phonemeTime = 0;
  let modelTime = 0;
  for (let index = 0; index < list.length; index++) {
    let mark = performance.now();
    const stressed = await resolveHomographs(list[index]);
    const utterances = sentences(stressed).flatMap(fit);
    phonemeTime += performance.now() - mark;
    for (const phones of utterances) {
      mark = performance.now();
      const audio = await synthesize(phones, voice, speed);
      modelTime += performance.now() - mark;
      if(!audio?.length||audio.length>config.sample_rate*45||chunks.reduce((n,x)=>n+x.length,0)+audio.length>config.sample_rate*45)throw new Error("Narration exceeds 45 seconds");
      chunks.push(audio);
      postMessage({type:"sentence",id,index,total:list.length});
    }
  }
  if (!chunks.length) {
    postMessage({ type: "error", id, message: RUSSIAN_ONLY, plain: true });
    return;
  }
  const length = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const audio = new Float32Array(length);
  let offset = 0;
  for (const chunk of chunks) { audio.set(chunk, offset); offset += chunk.length; }
  limitPeak(audio);
  postMessage(
    {
      type: "done",
      id,
      audio,
      sampleRate: config.sample_rate,
      phonemeTime,
      modelTime,
      totalTime: performance.now() - started,
    },
    [audio.buffer],
  );
}

onmessage = async ({ data }) => {
  try {
    if (data?.type === "load" && stage==="empty") {
      stage="loading";installRuntime(data.assets);
      await Promise.all([loadPhonemizer(), loadModel(), loadAccent(), loadOmograph()]);
      // Fail closed if this worker was served without its required network-denying CSP.
      // The probes can never contact the network: even a missing CSP only reads a local Blob
      // or evaluates a harmless fixed data URL. No user text has been sent yet.
      let xhrDenied=false,scriptDenied=false;
      const probe=URL.createObjectURL(new Blob(["local"],{type:"text/plain"}));
      try{await new Promise((resolve,reject)=>{const xhr=new XMLHttpRequest();xhr.open("GET",probe);xhr.onload=resolve;xhr.onerror=reject;xhr.send();});}catch(_){xhrDenied=true;}
      finally{URL.revokeObjectURL(probe);}
      try{nativeImport("data:text/javascript,void%200");}catch(_){scriptDenied=true;}
      if(!xhrDenied||!scriptDenied)throw new Error("Narration worker isolation unavailable");
      globalThis.fetch=async()=>{throw new Error("Narration worker network disabled");};
      globalThis.importScripts=()=>{throw new Error("Narration worker script loading disabled");};
      assets.clear();for(const url of blobURLs)URL.revokeObjectURL(url);blobURLs.clear();
      stage="ready";
      postMessage({type:"ready",voices:config.voices,sampleRate:config.sample_rate});
    } else if (data?.type === "speak" && stage==="ready") {
      if(typeof data.text!=="string"||data.text.length<1||data.text.length>650||!/[А-Яа-яЁё]/u.test(data.text)||![0,1].includes(data.voice)||data.speed!==1)throw new Error("Invalid narration request");
      stage="speaking";await stressUnknownWords(data.text);
      await speak(data);stage="done";
    } else {throw new Error("Invalid narration state");}
  } catch (error) {
    stage="failed";postMessage({type:"error",id:data?.id,message:"Локальный синтез не завершён. Попробуйте сократить текст или использовать готовый аудиофайл."});
  }
};
