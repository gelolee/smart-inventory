/**
 * In-memory stand-in for the parts of firebase/firestore the services use.
 * Collections are maps of docId → data; queries support a single
 * `where(field, "==", value)` clause, which is all the services issue.
 */
export type Docs = Record<string, Record<string, unknown>>;

export const store: Record<string, Docs> = {};

export function resetStore(initial: Record<string, Docs> = {}) {
  for (const k of Object.keys(store)) delete store[k];
  for (const [name, docs] of Object.entries(initial)) {
    store[name] = { ...docs };
  }
}

const coll = (name: string) => (store[name] ??= {});

let autoId = 0;
// Firestore retries conflicting transactions, so the observable effect is
// that they run one after another. Model that by chaining them.
let txChain: Promise<unknown> = Promise.resolve();

const snapOf = (collection: string, id: string) => {
  const data = coll(collection)[id];
  return { id, exists: () => data !== undefined, data: () => data };
};

export const SERVER_TIMESTAMP = { __serverTimestamp: true };

export const firestoreMock = {
  collection: jest.fn((_db: unknown, name: string) => ({ collection: name })),
  doc: jest.fn((_db: unknown, collection: string, id: string) => ({
    collection,
    id,
  })),
  where: jest.fn((field: string, _op: string, value: unknown) => ({
    field,
    value,
  })),
  orderBy: jest.fn(() => ({ orderBy: true })),
  query: jest.fn((ref: { collection: string }, ...clauses: any[]) => ({
    collection: ref.collection,
    where: clauses.find((c) => c && "field" in c),
  })),
  getDocs: jest.fn(
    async (q: {
      collection: string;
      where?: { field: string; value: unknown };
    }) => {
      const docs = Object.keys(coll(q.collection))
        .filter(
          (id) =>
            !q.where || coll(q.collection)[id][q.where.field] === q.where.value,
        )
        .map((id) => snapOf(q.collection, id));
      return { empty: docs.length === 0, docs };
    },
  ),
  getDoc: jest.fn(async (ref: { collection: string; id: string }) =>
    snapOf(ref.collection, ref.id),
  ),
  addDoc: jest.fn(async (ref: { collection: string }, data: any) => {
    const id = `auto-${++autoId}`;
    coll(ref.collection)[id] = data;
    return { id };
  }),
  updateDoc: jest.fn(
    async (ref: { collection: string; id: string }, data: any) => {
      coll(ref.collection)[ref.id] = { ...coll(ref.collection)[ref.id], ...data };
    },
  ),
  runTransaction: jest.fn((_db: unknown, fn: (tx: any) => any) => {
    const run = txChain.then(() => runOne(fn));
    txChain = run.catch(() => {});
    return run;
  }),
  serverTimestamp: jest.fn(() => SERVER_TIMESTAMP),
  onSnapshot: jest.fn(),
  deleteDoc: jest.fn(),
};

async function runOne(fn: (tx: any) => any) {
  const writes: Array<() => void> = [];
  const tx = {
    get: async (ref: { collection: string; id: string }) =>
      snapOf(ref.collection, ref.id),
    set: (ref: { collection: string; id: string }, data: any) => {
      writes.push(() => {
        coll(ref.collection)[ref.id] = data;
      });
    },
  };
  const result = await fn(tx);
  writes.forEach((w) => w()); // commit only if fn didn't throw
  return result;
}
