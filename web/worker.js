// Reads pieces of a file on another core. One message in, one answer out.
let wasm, answer, stream, tag, held, failure
const ready = WebAssembly.instantiateStreaming(fetch('worker.wasm'), { env: {
  sheets_out: (p, n) => { answer = { bytes: memory(p, n).slice() } },
  sheets_bad: (p, n) => { answer = { bad: new TextDecoder().decode(memory(p, n)) } },
} }).then(made => { wasm = made.instance.exports; wasm.__wasm_call_ctors?.() })
const memory = (p, n) => new Uint8Array(wasm.memory.buffer, p >>> 0, n >>> 0)
const read = async (file, from, to) => new Uint8Array(await file.slice(from, to).arrayBuffer())

// Calls with some bytes lent to the program.
function lend(all, call) {
  const at = all.map(b => {
    const p = wasm.blood_alloc(Math.max(b.length, 1), 16) >>> 0
    if (!p) throw Error('No memory')
    return p
  })
  all.forEach((b, i) => memory(at[i], b.length).set(b))
  answer = null
  call(...at)
  all.forEach((b, i) => wasm.blood_free(at[i], Math.max(b.length, 1)))
  return answer
}

// The start of the first line after `at`.
async function lineAfter(file, at) {
  for (; at < file.size; at += 65536) {
    const i = (await read(file, at, at + 65536)).indexOf(10)
    if (i >= 0) return at + i + 1
  }
  return file.size
}

// Where the last whole row or shared text ends, or 0.
function cut(b) {
  for (let i = b.length - tag.length - 1; i > 0; i--) {
    if (b[i] !== 60) continue
    const end = b[i + tag.length]
    if ((end === 32 || end === 62) && tag.every((c, j) => b[i + j] === c)) return i
  }
  return 0
}

const jobs = {
  async csv({ file, from, to, mark }) {
    const start = from ? await lineAfter(file, from) : 0, end = await lineAfter(file, to)
    const b = await read(file, start, Math.max(start, end))
    return lend([b], p => wasm.sheets_csv(p, b.length, from ? mark : 0, end >= file.size ? 1 : 0))
  },
  cells: ({ bytes, styles }) => lend([bytes, styles], (p, s) => wasm.sheets_cells(p, bytes.length, s, styles.length)),
  shared: ({ bytes }) => lend([bytes], p => wasm.sheets_shared(p, bytes.length)),
  unpack({ file, from, to, deflated, name }) {
    const raw = file.slice(from, to).stream()
    stream = (deflated ? raw.pipeThrough(new DecompressionStream('deflate-raw')) : raw).getReader()
    tag = [...new TextEncoder().encode(name)]
    held = []
    return {}
  },
  // The next few megabytes, ending between rows.
  async next({ size }) {
    let length = held.reduce((n, b) => n + b.length, 0), want = size
    for (;;) {
      let done = false
      while (length < want && !done) {
        const got = await stream.read()
        done = got.done
        if (!done) { held.push(got.value); length += got.value.length }
      }
      const all = new Uint8Array(length)
      let at = 0
      for (const b of held) { all.set(b, at); at += b.length }
      const end = done ? length : cut(all)
      if (end || done) { held = done ? [] : [all.slice(end)]; return { bytes: all.slice(0, end), done } }
      held = [all]
      want *= 2
    }
  },
}

onmessage = async ({ data }) => {
  try {
    await ready
    if (failure) return postMessage({ error: failure })
    const said = await jobs[data.kind](data)
    postMessage(said, said.bytes ? [said.bytes.buffer] : [])
  } catch (error) {
    // The pool may already have queued another piece, but a trapped instance can't run it.
    wasm = null
    failure = String(error?.message ?? error) || 'A helper stopped'
    postMessage({ error: failure })
  }
}
