import { useStore } from '../state/store'
import { createApi } from './client'

export * from './client'
export const api = createApi(process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8787', () => useStore.getState().jwt)
