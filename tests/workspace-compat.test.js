import assert from 'node:assert/strict'
import test from 'node:test'
import { apply, Config } from '../index.js'
import { SETTINGS_METHOD } from '../settings.js'

async function settingsFromRegistry(registry) {
  let route
  const connection = { fetch: { register(value) { route = value; return () => {} } } }
  const services = { workspaceRegistry: registry, credentials: { async readRecord() {} } }
  const ctx = {
    get: key => services[key],
    effect: effect => effect(),
    inject(keys, callback) {
      if (keys.includes('connection')) callback({ get: () => connection, effect: effect => effect() })
    },
  }
  await apply(ctx, Config({}))
  const response = await route.fetch(new Request(`http://localhost/api/${SETTINGS_METHOD}`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'client-request', method: SETTINGS_METHOD, rpcId: 'compat', payload: { operation: 'get', input: {} } }),
  }))
  const envelope = await response.json()
  assert.equal(envelope.result.ok, true)
  return envelope.result.value
}

const id = 'e56a5888-fca8-49fa-bdf6-4b51e9b2a502'
test('DSH 0.4 workspace records use their default environment main directory', async () => {
  const state = await settingsFromRegistry({
    list: () => [{ id, title: 'Workspace', defaultEnvironmentId: 'environment-id', path: '/stale' }],
    environments: { mainDirectory(environmentId) {
      assert.equal(environmentId, 'environment-id')
      return '/default/main'
    } },
  })
  assert.equal(state.workspaceStatus, 'ready')
  assert.deepEqual(state.workspaces, [{ id, title: 'Workspace', path: '/default/main' }])
})

test('legacy workspace paths remain supported; environment failures keep settings available', async () => {
  const legacy = { list: () => [{ id, title: 'Legacy', path: '/legacy', privateExtra: 'not exported' }] }
  assert.deepEqual((await settingsFromRegistry(legacy)).workspaces, [{ id, title: 'Legacy', path: '/legacy' }])
  const state = await settingsFromRegistry({
    list: () => [{ id, title: 'Broken', defaultEnvironmentId: 'missing' }],
    environments: { mainDirectory() { throw new Error('private environment error') } },
  })
  assert.equal(state.workspaceStatus, 'unavailable')
  assert.deepEqual(state.workspaces, [])
  assert(!JSON.stringify(state).includes('private environment error'))
})
