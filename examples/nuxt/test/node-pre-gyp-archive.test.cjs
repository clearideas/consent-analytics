const assert = require('node:assert/strict')
const { mkdir, mkdtemp, readFile, rm, writeFile } = require('node:fs/promises')
const { createRequire } = require('node:module')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const test = require('node:test')
const { pathToFileURL } = require('node:url')
const { promisify } = require('node:util')

const fromNodePreGyp = createRequire(require.resolve('@mapbox/node-pre-gyp/package.json'))
const pack = promisify(require('@mapbox/node-pre-gyp/lib/package.js'))
const install = promisify(require('@mapbox/node-pre-gyp/lib/install.js'))

test('node-pre-gyp packages and installs an archive with tar 8', async () => {
  assert.match(fromNodePreGyp('tar/package.json').version, /^8\./)
  const originalDirectory = process.cwd()
  const directory = await mkdtemp(join(tmpdir(), 'nuxt-node-pre-gyp-'))
  const binaryDirectory = join(directory, 'Release')
  const binary = join(binaryDirectory, 'fixture.node')
  const archive = join(directory, 'build', 'stage', 'fixture.tar.gz')
  const contents = Buffer.from('fixture bytes for the archive round trip')
  const gyp = {
    opts: {},
    package_json: {
      name: 'nuxt-archive-fixture',
      version: '1.0.0',
      main: 'Release/fixture.node',
      binary: {
        module_name: 'fixture',
        module_path: 'Release',
        package_name: 'fixture.tar.gz',
        host: pathToFileURL(join(directory, 'build', 'stage')).href,
      },
    },
  }

  try {
    process.chdir(directory)
    await mkdir(binaryDirectory)
    await writeFile(binary, contents)
    await pack(gyp, [])

    await rm(binary)
    await install(gyp, [])
    assert.deepEqual(await readFile(binary), contents)

    await rm(binary)
    await writeFile(archive, 'invalid archive')
    await assert.rejects(install(gyp, []))
    await assert.rejects(readFile(binary), { code: 'ENOENT' })
  } finally {
    process.chdir(originalDirectory)
    await rm(directory, { recursive: true, force: true })
  }
})
