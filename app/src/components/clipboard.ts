import { copy } from '../copy'
import { toast } from './Toast'

type SetString = (text: string) => void

let override: SetString | null = null

/** Tests swap the native clipboard for a spy (the module itself needs the native TurboModule). */
export function setClipboardForTests(fn: SetString | null) {
  override = fn
}

function nativeSetString(): SetString {
  // Resolved on first use so screens can import this file without the native module being present
  // (unit tests, web); `@react-native-clipboard/clipboard` has been a dependency since the scaffold.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('@react-native-clipboard/clipboard') as { default: { setString: SetString } }
  return (text) => mod.default.setString(text)
}

/** Copies a full wallet / token address and confirms with the "Address copied" toast. */
export function copyAddress(address: string): boolean {
  try {
    ;(override ?? nativeSetString())(address)
    toast(copy.addressCopied, 'success')
    return true
  } catch {
    toast(copy.copyFailed, 'error')
    return false
  }
}
