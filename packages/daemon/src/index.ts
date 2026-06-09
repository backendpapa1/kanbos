import { buildServer } from './server'
import { getDb } from './db'
import { startStaleClaimer } from './rules/stale'
import { broadcast } from './ws'
import { selectPort, writePortFile, readPortFile } from './config'

async function main() {
  const db = getDb()
  const port = await selectPort()
  writePortFile(port)
  const app = await buildServer(db)
  await app.listen({ port, host: '127.0.0.1' })
  startStaleClaimer(db, broadcast)
  const url = `http://127.0.0.1:${port}`
  console.log(`kanbos daemon running — board: ${url}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
