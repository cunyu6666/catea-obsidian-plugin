/**
 * [WHO]: Provides VaultConversationStore
 * [FROM]: Depends on ../../agent-core/src/contracts, ./data-dir, ./storage, node:fs/promises
 * [TO]: Consumed by apps/obsidian/src/composition.ts
 * [HERE]: packages/integrations/src/conversation-store.ts - vault-backed session persistence with serialized writes, bounded retention, missing-index rebuild and index rollback
 */
import { readdir, unlink } from 'node:fs/promises'
import type { ConversationStore, Session, SessionSummary } from '../../agent-core/src/contracts'
import { dataPath } from './data-dir'
import { Serial, errnoCode, readJson, writeJson, within } from './storage'

export class VaultConversationStore implements ConversationStore {
  private writes = new Serial()
  constructor(private vault: string) {}
  private id(value: string) {
    if (!/^[\w-]+$/.test(value) || value === 'index') throw new Error('无效会话')
    return value
  }
  private sessionPath(id: string) {
    return within(this.vault, dataPath('sessions', `${this.id(id)}.json`))
  }
  private indexPath() {
    return within(this.vault, dataPath('sessions', 'index.json'))
  }
  private async sessionIds(): Promise<string[]> {
    const directory = await within(this.vault, dataPath('sessions'))
    let names: string[]
    try {
      names = await readdir(directory)
    } catch (error: unknown) {
      if (errnoCode(error) === 'ENOENT') return []
      throw error
    }
    return names
      .filter((name) => name !== 'index.json' && /^[\w-]+\.json$/.test(name))
      .map((name) => name.slice(0, -5))
  }
  /** Rebuilds a missing index from the session files, newest first; unreadable files are skipped and left on disk. */
  private async rebuildIndex(): Promise<SessionSummary[]> {
    const rows: Array<SessionSummary & { updated: number }> = []
    for (const id of await this.sessionIds()) {
      try {
        const stored = await this.load(id)
        if (
          stored?.id === id &&
          typeof stored.title === 'string' &&
          Array.isArray(stored.messages) &&
          Array.isArray(stored.transcript)
        )
          rows.push({ id, title: stored.title, updated: Number(stored.updated) || 0 })
      } catch {
        continue
      }
    }
    rows.sort((a, b) => b.updated - a.updated)
    return rows.map(({ id, title }) => ({ id, title }))
  }
  private async readIndex(path: string): Promise<SessionSummary[]> {
    return (await readJson<SessionSummary[] | null>(path, null)) ?? this.rebuildIndex()
  }
  async list(): Promise<SessionSummary[]> {
    return (await this.readIndex(await this.indexPath())).slice(0, 500)
  }
  async load(id: string): Promise<Session | null> {
    return readJson(await this.sessionPath(id), null)
  }
  async save(session: Readonly<Session>): Promise<void> {
    const snapshot = structuredClone(session)
    await this.writes.run(async () => {
      const path = await this.indexPath(),
        index = await this.readIndex(path)
      await writeJson(await this.sessionPath(snapshot.id), snapshot)
      const candidates = [
        { id: snapshot.id, title: snapshot.title },
        ...index.filter((row) => row.id !== snapshot.id),
      ]
      const retained = candidates.slice(0, 500)
      await writeJson(path, retained)
      const retainedIds = new Set(retained.map((row) => row.id))
      // Only remove sessions explicitly evicted by the retention cap.
      for (const { id } of candidates.slice(500)) {
        if (retainedIds.has(id) || id === 'index' || !/^[\w-]+$/.test(id)) continue
        try {
          await unlink(await this.sessionPath(id))
        } catch (error: unknown) {
          if (errnoCode(error) !== 'ENOENT') throw error
        }
      }
    })
  }
  async delete(id: string): Promise<void> {
    const safeId = this.id(id)
    await this.writes.run(async () => {
      const path = await this.indexPath(),
        index = await this.readIndex(path)
      if (!index.some((row) => row.id === safeId)) return
      const file = await this.sessionPath(safeId)
      await writeJson(path, index.filter((row) => row.id !== safeId).slice(0, 500))
      try {
        await unlink(file)
      } catch (error: unknown) {
        if (errnoCode(error) !== 'ENOENT') {
          await writeJson(path, index.slice(0, 500))
          throw error
        }
      }
    })
  }
}
