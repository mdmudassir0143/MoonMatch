import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  isDevice: { value: true },
  getPerms: vi.fn(),
  requestPerms: vi.fn(),
  getToken: vi.fn(),
  setChannel: vi.fn(),
  registerPush: vi.fn(),
  navigate: vi.fn(),
  mem: new Map<string, string>(),
  constants: { expoConfig: { extra: { eas: { projectId: 'pid' } } } as any, easConfig: undefined as any },
}))

vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}))
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => m.mem.get(k) ?? null,
    setItem: async (k: string, v: string) => void m.mem.set(k, v),
    removeItem: async (k: string) => void m.mem.delete(k),
  },
}))
vi.mock('expo-device', () => ({
  get isDevice() {
    return m.isDevice.value
  },
}))
vi.mock('expo-constants', () => ({ default: m.constants }))
vi.mock('expo-notifications', () => ({
  AndroidImportance: { HIGH: 4 },
  setNotificationChannelAsync: m.setChannel,
  getPermissionsAsync: m.getPerms,
  requestPermissionsAsync: m.requestPerms,
  getExpoPushTokenAsync: m.getToken,
}))
vi.mock('../src/api', () => ({ api: { registerPush: m.registerPush } }))
vi.mock('expo-router', () => ({ router: { navigate: m.navigate } }))

import { handleNotificationUrl } from '../src/push/links'
import { registerForPush } from '../src/push/register'
import { useStore } from '../src/state/store'

const MINT = 'So11111111111111111111111111111111111111112'

beforeEach(() => {
  vi.clearAllMocks()
  m.mem.clear()
  m.isDevice.value = true
  m.constants.expoConfig = { extra: { eas: { projectId: 'pid' } } }
  m.getPerms.mockResolvedValue({ status: 'granted', canAskAgain: true })
  m.getToken.mockResolvedValue({ data: 'ExponentPushToken[abc]' })
  m.registerPush.mockResolvedValue({ ok: true })
  useStore.setState({ jwt: 'jwt', wallet: 'W1' })
})

describe('registerForPush', () => {
  it('returns null on a non-physical device', async () => {
    m.isDevice.value = false
    expect(await registerForPush()).toBeNull()
    expect(m.registerPush).not.toHaveBeenCalled()
  })

  it('returns null without re-prompting when permission is permanently denied', async () => {
    m.getPerms.mockResolvedValue({ status: 'denied', canAskAgain: false })
    expect(await registerForPush()).toBeNull()
    expect(m.requestPerms).not.toHaveBeenCalled()
    expect(m.registerPush).not.toHaveBeenCalled()
  })

  it('returns null when the user denies the prompt', async () => {
    m.getPerms.mockResolvedValue({ status: 'denied', canAskAgain: true })
    m.requestPerms.mockResolvedValue({ status: 'denied' })
    expect(await registerForPush()).toBeNull()
    expect(m.registerPush).not.toHaveBeenCalled()
  })

  it('registers the token once and creates the channel', async () => {
    expect(await registerForPush()).toBe('ExponentPushToken[abc]')
    expect(m.registerPush).toHaveBeenCalledExactlyOnceWith('ExponentPushToken[abc]')
    expect(m.getToken).toHaveBeenCalledWith({ projectId: 'pid' })
    expect(m.setChannel).toHaveBeenCalledWith('ghosted', expect.objectContaining({ name: 'Ghosted alerts' }))
  })

  it('skips the API call for the same token and wallet, but re-registers for another wallet', async () => {
    await registerForPush()
    await registerForPush()
    expect(m.registerPush).toHaveBeenCalledTimes(1)
    useStore.setState({ wallet: 'W2' })
    await registerForPush()
    expect(m.registerPush).toHaveBeenCalledTimes(2)
  })

  it('returns null when the EAS projectId is missing', async () => {
    m.constants.expoConfig = { extra: {} }
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(await registerForPush()).toBeNull()
    expect(m.registerPush).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalled()
  })

  it('returns null (no throw) on an API error, and retries next time', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    m.registerPush.mockRejectedValueOnce(new Error('boom'))
    expect(await registerForPush()).toBeNull()
    expect(await registerForPush()).toBe('ExponentPushToken[abc]')
    expect(m.registerPush).toHaveBeenCalledTimes(2)
  })
})

describe('handleNotificationUrl', () => {
  it('navigates to Matches with mint and network', () => {
    expect(handleNotificationUrl(`moonmatch://matches?mint=${MINT}&network=mainnet`)).toBe(true)
    expect(m.navigate).toHaveBeenCalledWith({ pathname: '/matches', params: { mint: MINT, network: 'mainnet' } })
  })

  it('does not touch the store network', () => {
    useStore.setState({ network: 'devnet' })
    handleNotificationUrl(`moonmatch://matches?mint=${MINT}&network=mainnet`)
    expect(useStore.getState().network).toBe('devnet')
  })

  it('drops invalid params but still opens Matches', () => {
    handleNotificationUrl('moonmatch://matches?mint=bad&network=evil')
    expect(m.navigate).toHaveBeenCalledWith({ pathname: '/matches', params: {} })
  })

  it.each([
    'https://matches?mint=x',
    'evil://matches',
    'moonmatch://settings',
    'moonmatch://matches/extra',
    42,
    undefined,
  ])('ignores %s', (url) => {
    expect(handleNotificationUrl(url)).toBe(false)
    expect(m.navigate).not.toHaveBeenCalled()
  })

  it('ignores links when not signed in', () => {
    useStore.setState({ jwt: null })
    expect(handleNotificationUrl(`moonmatch://matches?mint=${MINT}`)).toBe(false)
    expect(m.navigate).not.toHaveBeenCalled()
  })
})
