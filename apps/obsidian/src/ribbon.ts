/**
 * [WHO]: Provides showDockRibbon
 * [FROM]: Depends on (none)
 * [TO]: Consumed by apps/obsidian/src/main.tsx
 * [HERE]: apps/obsidian/src/ribbon.ts - turns Obsidian's own ribbon back on, because the Catea dock lives inside it
 */

/**
 * `getConfig` and `setConfig` are long-standing but undeclared Vault methods,
 * so both are optional and probed before use.
 */
interface VaultConfig {
  getConfig?(key: string): unknown
  setConfig?(key: string, value: unknown): void
}

/**
 * Obsidian 1.15.1 no longer shows the ribbon in new vaults, and its
 * `showRibbon` switch hides the whole ribbon, Catea dock included. Only an
 * explicit `false` is changed, so older hosts without the switch are untouched.
 */
export function showDockRibbon(vault: object): void {
  const config: VaultConfig = vault
  try {
    if (typeof config.getConfig !== 'function' || typeof config.setConfig !== 'function') return
    if (config.getConfig('showRibbon') === false) config.setConfig('showRibbon', true)
  } catch (error) {
    console.warn('[Catea] Could not restore the navigation ribbon.', error)
  }
}
