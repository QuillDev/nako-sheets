// Opens a file on every core. Helpers read pieces of it, and the page's program puts them together in order.
const STRIPE = 8 << 20, PIECE = 4 << 20
const cores = Math.min(Math.max(navigator.hardwareConcurrency || 4, 2), 16)

class Helper {
  constructor() { this.worker = new Worker('worker.js') }
  ask(job, give = []) {
    return new Promise((ok, no) => {
      this.worker.onmessage = ({ data }) => data.error ? no(Error(data.error)) : ok(data)
      this.worker.onerror = e => no(Error(e.message || 'A helper stopped'))
      this.worker.postMessage(job, give)
    })
  }
  stop() { this.worker.terminate() }
}

class Pool {
  idle = []; all = []; line = []
  async run(job, give) {
    let one = this.idle.pop()
    if (!one && this.all.length < cores) this.all.push(one = new Helper())
    one ||= await new Promise(ok => this.line.push(ok))
    try { return await one.ask(job, give) }
    finally { const next = this.line.shift(); next ? next(one) : this.idle.push(one) }
  }
  helper() { const one = new Helper(); this.all.push(one); return one }
  stop() { for (const one of this.all) one.stop() }
}

// `lend` calls the program with some bytes, and `told` returns what it last answered.
export async function load(file, { wasm, id, lend, told, wake }) {
  const pool = new Pool()
  const read = async (from, to) => new Uint8Array(await file.slice(from, to).arrayBuffer())
  // False when a csv was cut inside a cell. Undefined when the program has already said what is wrong.
  const add = (sheet, got, share, done) => {
    if (got.bad) { lend([new TextEncoder().encode(got.bad)], p => wasm.sheets_fail(id, p[0], p[1])); return }
    const said = lend([got.bytes], p => wasm.sheets_add(id, sheet, p[0], p[1], share, done))
    wake()
    return said === 2 ? undefined : said === 1
  }

  async function csv() {
    let mark = 44
    for (let at = 0; at < file.size; at += 65536) {
      const b = await read(at, at + 65536), end = b.indexOf(10), tab = b.indexOf(9)
      if (tab >= 0 && (end < 0 || tab < end)) mark = 9
      if (end >= 0 || mark === 9) break
    }
    const waiting = []
    let next = 0, done = 0
    const more = () => {
      if (next >= file.size) return
      const from = next, to = next = Math.min(from + STRIPE, file.size)
      const reading = pool.run({ kind: 'csv', file, from, to, mark })
      reading.catch(() => {})
      waiting.push([reading, to - from])
    }
    for (let i = 0; i < cores * 2; i++) more()
    while (waiting.length) {
      const [reading, size] = waiting.shift()
      const got = await reading
      done += size
      if (!add(0, got, size / file.size, done / file.size)) return false
      more()
    }
    return true
  }

  // A cell with line breaks can only be told from the top.
  async function fromTop() {
    for (let at = 0; at < file.size; at += PIECE) {
      const b = await read(at, at + PIECE)
      lend([b], p => wasm.sheets_feed(id, p[0], p[1]))
      wake()
    }
  }

  async function xlsx() {
    let start = Math.max(0, file.size - (1 << 20))
    for (;;) {
      const tail = await read(start, file.size)
      const said = lend([tail], p => wasm.sheets_directory(id, p[0], p[1], start))
      if (said === -2) return
      if (said === -1) break
      start = said
    }
    const files = told()
    const place = async f => {
      const head = await read(f.local, f.local + 30), v = new DataView(head.buffer)
      const from = f.local + 30 + v.getUint16(26, true) + v.getUint16(28, true)
      return { from, to: from + f.size, deflated: f.deflated }
    }
    const small = async path => {
      const f = files.find(one => one.path === path)
      if (!f) return new Uint8Array()
      const { from, to } = await place(f), raw = file.slice(from, to).stream()
      return new Uint8Array(await new Response(f.deflated ? raw.pipeThrough(new DecompressionStream('deflate-raw')) : raw).arrayBuffer())
    }
    const parts = await Promise.all(['xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml'].map(small))
    if (!lend(parts, p => wasm.sheets_outline(id, ...p))) return
    const { shared, sheets, styles: numbers } = told(), styles = new Uint8Array(Uint32Array.from(numbers).buffer)
    const all = [...sheets, ...(shared == null ? [] : [shared])].reduce((n, k) => n + files[k].full, 0) || 1
    let done = 0
    // Unpacks one file while the pool reads the rows it already has.
    async function flow(sheet, f) {
      const unpacker = pool.helper(), waiting = []
      await unpacker.ask({ kind: 'unpack', file, ...await place(f), name: sheet < 0 ? '<si' : '<row' })
      const take = async () => {
        const [reading, size] = waiting.shift()
        const got = await reading
        done += size
        return add(sheet, got, size / (f.full || 1), done / all)
      }
      for (let ended = false; !ended;) {
        const { bytes, done: last } = await unpacker.ask({ kind: 'next', size: PIECE })
        ended = last
        const size = bytes.length
        if (size) {
          const reading = pool.run(sheet < 0 ? { kind: 'shared', bytes } : { kind: 'cells', bytes, styles }, [bytes.buffer])
          reading.catch(() => {})
          waiting.push([reading, size])
        }
        while (waiting.length > (ended ? 0 : cores)) if (!await take()) return false
      }
      unpacker.stop()
      return true
    }
    // Every sheet looks its texts up in the shared ones, so those come first.
    if (shared != null && !await flow(-1, files[shared])) return
    let next = 0, fine = true
    const lane = async () => { while (fine && next < sheets.length) { const k = next++; if (!await flow(k, files[sheets[k]])) fine = false } }
    await Promise.all(Array.from({ length: Math.max(1, cores >> 1) }, lane))
    return fine
  }

  try {
    const head = await read(0, 4)
    if (head[0] === 80 && head[1] === 75) { if (!await xlsx()) return false }
    else if (!await csv()) await fromTop()
    lend([], () => wasm.sheets_done(id))
    return true
  } finally { pool.stop() }
}
