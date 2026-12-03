/**
 * `cloudflare:workers` only exists inside the Workers runtime. The OAuth
 * library imports WorkerEntrypoint from it at load time but the code under
 * test never uses it, so an empty class is enough to load the real library.
 */
export class WorkerEntrypoint {}
export class DurableObject {}
