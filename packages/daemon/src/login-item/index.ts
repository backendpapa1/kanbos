import { platform } from 'os'
import type { install as InstallFn, uninstall as UninstallFn, getStatus as GetStatusFn } from './macos'

type Status = { running: boolean; pid?: number; port?: number }

export async function install(): Promise<void> {
  const p = platform()
  if (p === 'darwin') {
    const mod = await import('./macos.js') as { install: typeof InstallFn }
    return mod.install()
  }
  if (p === 'linux') {
    const mod = await import('./linux.js') as { install: typeof InstallFn }
    return mod.install()
  }
  console.warn('Login item setup is only supported on macOS and Linux.')
  console.warn('Start the daemon manually with: node dist/index.js')
}

export async function uninstall(): Promise<void> {
  const p = platform()
  if (p === 'darwin') {
    const mod = await import('./macos.js') as { uninstall: typeof UninstallFn }
    return mod.uninstall()
  }
  if (p === 'linux') {
    const mod = await import('./linux.js') as { uninstall: typeof UninstallFn }
    return mod.uninstall()
  }
}

export async function getStatus(): Promise<Status> {
  const p = platform()
  if (p === 'darwin') {
    const mod = await import('./macos.js') as { getStatus: typeof GetStatusFn }
    return mod.getStatus()
  }
  if (p === 'linux') {
    const mod = await import('./linux.js') as { getStatus: typeof GetStatusFn }
    return mod.getStatus()
  }
  return { running: false }
}
