import { env } from '../config/env.js';
import { FileRepository } from './fileRepository.js';
import { MongoRepository } from './mongoRepository.js';
import { Repository } from './repository.js';

export function createRepository(options?: {
  mongoUri?: string;
  filePath?: string | null;
  inMemory?: boolean;
}): Repository {
  if (options?.inMemory) {
    return new FileRepository(null);
  }
  const mongoUri = options?.mongoUri ?? env.mongoUri;
  if (mongoUri) {
    return new MongoRepository(mongoUri);
  }
  return new FileRepository(options?.filePath ?? env.dataFilePath);
}

export type { Repository } from './repository.js';
export { DuplicateKeyError } from './repository.js';
