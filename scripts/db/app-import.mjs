// Loads the app's pure export/import module in Node.
//
// The app is TypeScript and its imports are extensionless (`./defaults`), which Node's ESM resolver
// doesn't do. A tiny resolve hook adds `.ts` so the CLI validates export files with exactly the same
// code as Settings → Import in the app instead of a second, drifting implementation.
import { registerHooks } from 'node:module'

let cached

export async function loadAppExportImport() {
  cached ??= (async () => {
    registerHooks({
      resolve(specifier, context, nextResolve) {
        if (
          (specifier.startsWith('./') || specifier.startsWith('../')) &&
          !/\.[cm]?[jt]sx?$/.test(specifier)
        ) {
          try {
            return nextResolve(`${specifier}.ts`, context)
          } catch {
            // Fall through to the normal resolution error below.
          }
        }
        return nextResolve(specifier, context)
      },
    })
    const [exportImport, defaults] = await Promise.all([
      import('../../src/domain/exportImport.ts'),
      import('../../src/domain/defaults.ts'),
    ])
    return { ...exportImport, defaultSettings: defaults.defaultSettings }
  })()
  return cached
}
