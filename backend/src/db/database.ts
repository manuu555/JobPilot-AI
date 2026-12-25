import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { createId } from '../utils/crypto.js';
import { mongooseModels, type CollectionName } from '../models/mongooseModels.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const localDbPath = path.resolve(__dirname, '../../storage/local-dev-db.json');

type AnyDoc = Record<string, any> & { _id: string; createdAt?: string; updatedAt?: string };
type Filter = Record<string, any>;

export interface QueryOptions {
  sort?: Record<string, 1 | -1>;
  limit?: number;
  skip?: number;
}

class LocalCollection {
  private docs: Map<string, AnyDoc> = new Map();

  constructor(private onChange: () => void) {}

  hydrate(items: AnyDoc[]) {
    this.docs = new Map(items.map((d) => [String(d._id), structuredClone(d)]));
  }

  dump(): AnyDoc[] {
    return Array.from(this.docs.values());
  }

  private matches(doc: AnyDoc, filter: Filter): boolean {
    if (!filter || Object.keys(filter).length === 0) return true;
    for (const [key, condition] of Object.entries(filter)) {
      if (key === '$or' && Array.isArray(condition)) {
        if (!condition.some((sub) => this.matches(doc, sub))) return false;
        continue;
      }
      if (key === '$and' && Array.isArray(condition)) {
        if (!condition.every((sub) => this.matches(doc, sub))) return false;
        continue;
      }

      const val = key.includes('.')
        ? key.split('.').reduce<any>((acc, part) => (acc == null ? undefined : acc[part]), doc)
        : doc[key];

      if (condition && typeof condition === 'object' && !Array.isArray(condition) && !(condition instanceof RegExp)) {
        if ('$in' in condition && Array.isArray(condition.$in)) {
          if (Array.isArray(val)) {
            if (!val.some((v) => condition.$in.includes(v))) return false;
          } else if (!condition.$in.includes(val)) return false;
        }
        if ('$nin' in condition && Array.isArray(condition.$nin)) {
          if (condition.$nin.includes(val)) return false;
        }
        if ('$ne' in condition && val === condition.$ne) return false;
        if ('$gte' in condition && !(val >= condition.$gte)) return false;
        if ('$lte' in condition && !(val <= condition.$lte)) return false;
        if ('$gt' in condition && !(val > condition.$gt)) return false;
        if ('$lt' in condition && !(val < condition.$lt)) return false;
        if ('$exists' in condition && Boolean(val !== undefined) !== Boolean(condition.$exists)) {
          return false;
        }
        if ('$regex' in condition) {
          const rx =
            condition.$regex instanceof RegExp
              ? condition.$regex
              : new RegExp(condition.$regex, condition.$options || 'i');
          if (!rx.test(String(val ?? ''))) return false;
        }
        continue;
      }

      if (condition instanceof RegExp) {
        if (!condition.test(String(val ?? ''))) return false;
        continue;
      }

      if (Array.isArray(val) && !Array.isArray(condition)) {
        if (!val.includes(condition)) return false;
        continue;
      }

      if (val !== condition) return false;
    }
    return true;
  }

  private sortDocs(items: AnyDoc[], sort?: Record<string, 1 | -1>): AnyDoc[] {
    if (!sort) return items;
    const entries = Object.entries(sort);
    return items.sort((a, b) => {
      for (const [k, dir] of entries) {
        const av = a[k] ?? '';
        const bv = b[k] ?? '';
        if (av < bv) return -1 * dir;
        if (av > bv) return 1 * dir;
      }
      return 0;
    });
  }

  find(filter: Filter = {}, options: QueryOptions = {}): AnyDoc[] {
    let items = Array.from(this.docs.values()).filter((d) => this.matches(d, filter));
    items = this.sortDocs(items, options.sort);
    if (options.skip) items = items.slice(options.skip);
    if (options.limit) items = items.slice(0, options.limit);
    return items.map((d) => structuredClone(d));
  }

  findOne(filter: Filter): AnyDoc | null {
    for (const d of this.docs.values()) {
      if (this.matches(d, filter)) return structuredClone(d);
    }
    return null;
  }

  findById(id: string): AnyDoc | null {
    const d = this.docs.get(String(id));
    return d ? structuredClone(d) : null;
  }

  count(filter: Filter = {}): number {
    let count = 0;
    for (const d of this.docs.values()) {
      if (this.matches(d, filter)) count += 1;
    }
    return count;
  }

  insert(doc: Partial<AnyDoc>): AnyDoc {
    const now = new Date().toISOString();
    const record: AnyDoc = {
      ...structuredClone(doc),
      _id: doc._id ? String(doc._id) : createId(),
      createdAt: doc.createdAt || now,
      updatedAt: doc.updatedAt || now,
    };
    this.docs.set(record._id, record);
    this.onChange();
    return structuredClone(record);
  }

  updateOne(filter: Filter, update: Partial<AnyDoc>, upsert = false): AnyDoc | null {
    const existing = this.findOne(filter);
    const now = new Date().toISOString();
    if (!existing) {
      if (!upsert) return null;
      return this.insert({ ...filter, ...update });
    }
    const merged: AnyDoc = {
      ...existing,
      ...structuredClone(update),
      _id: existing._id,
      createdAt: existing.createdAt || now,
      updatedAt: now,
    };
    this.docs.set(merged._id, merged);
    this.onChange();
    return structuredClone(merged);
  }

  updateMany(filter: Filter, update: Partial<AnyDoc>): number {
    const now = new Date().toISOString();
    let count = 0;
    for (const [id, doc] of this.docs.entries()) {
      if (this.matches(doc, filter)) {
        this.docs.set(id, {
          ...doc,
          ...structuredClone(update),
          _id: id,
          updatedAt: now,
        });
        count += 1;
      }
    }
    if (count > 0) this.onChange();
    return count;
  }

  deleteOne(filter: Filter): boolean {
    const existing = this.findOne(filter);
    if (!existing) return false;
    this.docs.delete(existing._id);
    this.onChange();
    return true;
  }

  deleteMany(filter: Filter): number {
    let count = 0;
    for (const [id, doc] of this.docs.entries()) {
      if (this.matches(doc, filter)) {
        this.docs.delete(id);
        count += 1;
      }
    }
    if (count > 0) this.onChange();
    return count;
  }
}

export type DbMode = 'mongodb' | 'local-dev-store';

class DatabaseManager {
  public mode: DbMode = 'local-dev-store';
  private localCollections = new Map<CollectionName, LocalCollection>();
  private persistTimer: NodeJS.Timeout | null = null;
  private initialized = false;
  private disableDiskPersist = false;

  constructor() {
    const names = Object.keys(mongooseModels) as CollectionName[];
    for (const name of names) {
      this.localCollections.set(
        name,
        new LocalCollection(() => this.schedulePersist())
      );
    }
  }

  private schedulePersist() {
    if (this.disableDiskPersist || env.isTest || this.mode !== 'local-dev-store') return;
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => {
      try {
        fs.mkdirSync(path.dirname(localDbPath), { recursive: true });
        const payload: Record<string, AnyDoc[]> = {};
        for (const [name, col] of this.localCollections.entries()) {
          payload[name] = col.dump();
        }
        fs.writeFileSync(localDbPath, JSON.stringify(payload, null, 2), 'utf8');
      } catch (err) {
        logger.error('Failed to persist local dev store', { err: String(err) });
      }
    }, 100);
  }

  private loadLocalFromDisk() {
    if (this.disableDiskPersist || env.isTest) return;
    if (!fs.existsSync(localDbPath)) return;
    try {
      const raw = JSON.parse(fs.readFileSync(localDbPath, 'utf8')) as Record<string, AnyDoc[]>;
      for (const [name, col] of this.localCollections.entries()) {
        if (Array.isArray(raw[name])) {
          col.hydrate(raw[name]);
        }
      }
      logger.info('Loaded persisted local dev database', { path: localDbPath });
    } catch (err) {
      logger.warn('Could not load local dev store file; starting fresh', { err: String(err) });
    }
  }

  async connect(options?: { forceLocalMemory?: boolean }) {
    if (this.initialized) return this.mode;
    if (options?.forceLocalMemory) {
      this.mode = 'local-dev-store';
      this.disableDiskPersist = true;
      this.initialized = true;
      return this.mode;
    }

    if (env.mongoUri && !env.isTest) {
      try {
        await mongoose.connect(env.mongoUri, {
          dbName: env.mongoDbName,
          serverSelectionTimeoutMS: 5000,
        });
        this.mode = 'mongodb';
        this.initialized = true;
        logger.info('Connected to MongoDB', { dbName: env.mongoDbName });
        return this.mode;
      } catch (err) {
        logger.warn('MongoDB unavailable; falling back to clearly-labelled local dev store', {
          err: String(err),
        });
      }
    }

    this.mode = 'local-dev-store';
    this.loadLocalFromDisk();
    this.initialized = true;
    logger.warn(
      'Database running in LOCAL DEV STORE mode (MONGODB_URI not configured or unreachable). Set MONGODB_URI for production MongoDB Atlas.'
    );
    return this.mode;
  }

  resetMemoryStore() {
    for (const col of this.localCollections.values()) {
      col.hydrate([]);
    }
  }

  async disconnect() {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    if (this.mode === 'mongodb' && mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    this.initialized = false;
  }

  private col(name: CollectionName): LocalCollection {
    const c = this.localCollections.get(name);
    if (!c) throw new Error(`Unknown collection: ${name}`);
    return c;
  }

  async find<T = AnyDoc>(name: CollectionName, filter: Filter = {}, options: QueryOptions = {}): Promise<T[]> {
    if (this.mode === 'mongodb') {
      let q = (mongooseModels[name] as any).find(filter);
      if (options.sort) q = q.sort(options.sort);
      if (options.skip) q = q.skip(options.skip);
      if (options.limit) q = q.limit(options.limit);
      return (await q.lean().exec()) as T[];
    }
    return this.col(name).find(filter, options) as T[];
  }

  async findOne<T = AnyDoc>(name: CollectionName, filter: Filter): Promise<T | null> {
    if (this.mode === 'mongodb') {
      return (await (mongooseModels[name] as any).findOne(filter).lean().exec()) as T | null;
    }
    return this.col(name).findOne(filter) as T | null;
  }

  async findById<T = AnyDoc>(name: CollectionName, id: string): Promise<T | null> {
    if (this.mode === 'mongodb') {
      return (await (mongooseModels[name] as any).findById(id).lean().exec()) as T | null;
    }
    return this.col(name).findById(id) as T | null;
  }

  async count(name: CollectionName, filter: Filter = {}): Promise<number> {
    if (this.mode === 'mongodb') {
      return (mongooseModels[name] as any).countDocuments(filter).exec();
    }
    return this.col(name).count(filter);
  }

  async insert<T = AnyDoc>(name: CollectionName, doc: Partial<T>): Promise<T> {
    const now = new Date().toISOString();
    const prepared = {
      ...(doc as AnyDoc),
      _id: (doc as AnyDoc)._id || createId(),
      createdAt: (doc as AnyDoc).createdAt || now,
      updatedAt: (doc as AnyDoc).updatedAt || now,
    };
    if (this.mode === 'mongodb') {
      const created = await (mongooseModels[name] as any).create(prepared);
      return (created.toObject ? created.toObject() : created) as T;
    }
    return this.col(name).insert(prepared) as T;
  }

  async updateOne<T = AnyDoc>(
    name: CollectionName,
    filter: Filter,
    update: Partial<T>,
    options: { upsert?: boolean } = {}
  ): Promise<T | null> {
    if (this.mode === 'mongodb') {
      const res = await (mongooseModels[name] as any)
        .findOneAndUpdate(
          filter,
          { $set: update },
          { new: true, upsert: Boolean(options.upsert), lean: true }
        )
        .exec();
      return res as T | null;
    }
    return this.col(name).updateOne(filter, update as AnyDoc, Boolean(options.upsert)) as T | null;
  }

  async updateMany(name: CollectionName, filter: Filter, update: Partial<AnyDoc>): Promise<number> {
    if (this.mode === 'mongodb') {
      const res = await (mongooseModels[name] as any).updateMany(filter, { $set: update }).exec();
      return res.modifiedCount || 0;
    }
    return this.col(name).updateMany(filter, update);
  }

  async deleteOne(name: CollectionName, filter: Filter): Promise<boolean> {
    if (this.mode === 'mongodb') {
      const res = await (mongooseModels[name] as any).deleteOne(filter).exec();
      return (res.deletedCount || 0) > 0;
    }
    return this.col(name).deleteOne(filter);
  }

  async deleteMany(name: CollectionName, filter: Filter): Promise<number> {
    if (this.mode === 'mongodb') {
      const res = await (mongooseModels[name] as any).deleteMany(filter).exec();
      return res.deletedCount || 0;
    }
    return this.col(name).deleteMany(filter);
  }
}

export const db = new DatabaseManager();
