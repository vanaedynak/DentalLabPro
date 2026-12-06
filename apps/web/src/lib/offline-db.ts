import Dexie, { type Table } from 'dexie';

export interface CachedResponse {
  key: string;
  data: any;
  updatedAt: number;
}

export interface QueuedMutation {
  id?: number;
  method: string;
  path: string;
  body?: any;
  createdAt: number;
}

class DentalLabOfflineDB extends Dexie {
  cache!: Table<CachedResponse, string>;
  queue!: Table<QueuedMutation, number>;

  constructor() {
    super('DentalLabProOfflineDB');
    this.version(1).stores({
      cache: 'key, updatedAt',
      queue: '++id, createdAt',
    });
  }
}

export const offlineDb = new DentalLabOfflineDB();
