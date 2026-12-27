import { createInterface } from 'node:readline'
const tools = [
  ['scene', 'Inspect the open scene, selection and palette'],
  ['models', 'List available 3draft-models files', 'filter'],
  [
    'command',
    'Apply one editor command. /select NAME or index, /box, /move x N, /rotate y DEG, /scale 1:10 * 2, /material rough N, /color #rrggbb, /target, /undo, /save NAME, /load NAME, /last. Existing saves are never overwritten.',
    'line',
  ],
].map(([name, description, arg]) => ({
  name,
  description,
  inputSchema: {
    type: 'object',
    properties: arg ? { [arg]: { type: 'string' } } : {},
    required: name === 'command' ? ['line'] : [],
    additionalProperties: false,
  },
}))
export async function rpc(e, { method, params = {}, id }) {
  if (id === undefined) return
  const wrap = (result) => ({ jsonrpc: '2.0', id, result })
  if (method === 'initialize')
    return wrap({
      protocolVersion: ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'].includes(
        params.protocolVersion,
      )
        ? params.protocolVersion
        : '2025-06-18',
      capabilities: { tools: {} },
      serverInfo: { name: 'bloo3d-ray', version: '1.0.0' },
    })
  if (method === 'ping') return wrap({})
  if (method === 'tools/list') return wrap({ tools })
  if (method !== 'tools/call')
    return { jsonrpc: '2.0', id, error: { code: -32601, message: 'Unknown method' } }
  try {
    const a = params.arguments || {}
    if (params.name === 'command') {
      if (typeof a.line !== 'string' || e.drag) throw Error('Expected a command and idle editor')
      await e.command(a.line)
    } else if (!['scene', 'models'].includes(params.name)) throw Error('Unknown tool')
    const result =
      params.name === 'models'
        ? await e.io.list(a.filter)
        : {
            objects: e.scene.objects.map((o, i) => [i, o.name]),
            selected: e.object,
            face: e.face,
            material: e.mat,
            palette: e.scene.palette,
            status: e.note,
          }
    return wrap({ content: [{ type: 'text', text: JSON.stringify(result) }] })
  } catch (err) {
    return wrap({ isError: true, content: [{ type: 'text', text: err.message }] })
  }
}
export async function serve(e, close) {
  for await (const line of createInterface({ input: process.stdin })) {
    try {
      const response = await rpc(e, JSON.parse(line))
      if (response) console.log(JSON.stringify(response))
    } catch {
      console.log(
        JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }),
      )
    }
  }
  close()
}
