import { parentPort, workerData } from 'node:worker_threads'
import '../../scripts/application-imports.mjs'

const { createDatabaseHandle } = await import('../../server/db/client.ts')
const { executeAtomicSpin } = await import('../../server/utils/spin-engine.ts')
const { sqlite } = createDatabaseHandle(workerData)
parentPort.on('message', (payload) => {
  if (!payload) {
    sqlite.close()
    parentPort.close()
    return
  }
  parentPort.postMessage(executeAtomicSpin(sqlite, payload))
})
parentPort.postMessage('ready')
