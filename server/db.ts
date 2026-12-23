import { PGlite } from '@electric-sql/pglite'
import { backfillIssues } from './analytics.ts'
import { expireRecordings } from './privacy.ts'
import { mkdir, readFile } from 'node:fs/promises'

export async function openDatabase(directory: string) {
  if (directory !== 'memory://') await mkdir(directory, { recursive: true })
  const db = new PGlite(directory)
  try {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS app_metadata (
        key TEXT PRIMARY KEY,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO app_metadata (key) VALUES ('installation')
        ON CONFLICT (key) DO NOTHING;
    `)
    await db.exec(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'))
    await expireRecordings(db)
    await backfillIssues(db)
    const cleanup = setInterval(() => {
      void expireRecordings(db).catch(()=>console.error('Recording cleanup failed. Will retry in one hour.'))
    }, 3600000)
    cleanup.unref()
    return {
      db,
      async probe() {
        const result = await db.query<{ created_at: Date }>(
          "SELECT created_at FROM app_metadata WHERE key = 'installation'"
        )
        if (result.rows.length !== 1) throw new Error('Missing installation record')
        return result.rows[0].created_at
      },
      close: () => { clearInterval(cleanup); return db.close() },
    }
  } catch (error) {
    await db.close()
    throw error
  }
}
