import { existsSync } from "node:fs"
import { dirname, join } from "node:path"

/**
 * The folder of the package.
 *
 * The tests run from the built folder, so the folder of the package is found by walking up to
 * the folder that holds the package.json: the files of the package are the files of the source
 * and stay there.
 */
export function packageFolder(): string {
  let folder = import.meta.dirname
  while (!existsSync(join(folder, "package.json"))) folder = dirname(folder)
  return folder
}

/**
 * The folder of a fixture of the tests.
 *
 * The tests run from the built folder, so the fixtures of the source are found by walking up
 * to the folder of the package: the fixtures are the files of the source and stay there.
 */
export function fixtureFolder(name: string): string {
  return join(packageFolder(), "test", "fixtures", name)
}
