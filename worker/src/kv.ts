/**
 * Best-effort KV write. KV is only a cache here: a failed put (daily write limit, transient error) is logged
 * and swallowed so it can never turn a good response into an error.
 */
export async function kvPut(kv: KVNamespace, key: string, value: string, options?: KVNamespacePutOptions): Promise<void> {
  try {
    await kv.put(key, value, options);
  } catch (err) {
    console.error('kv put failed', key, err);
  }
}
